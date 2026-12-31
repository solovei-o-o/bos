import {bookingWrites} from './sale-booking.ts';
import {privateHeaders} from './identity.ts';
import {manualContactSql} from './manual-contact.ts';
import { z } from 'zod';
import { grossMargin } from '../lib/sales-amounts.ts';
import { membershipFence } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import type { LeadgenActor } from './leadgen.ts';

const acceptedStatus = "m.status IN ('active','pending') AND m.app_role IN ('manager','desk_supervisor') AND json_array_length(m.project_ids_json)=1";
const assignedProject = "json_extract(m.project_ids_json,'$[0]')";
const projectGrant = `(m.status='pending' OR EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=m.workspace_id
  AND g.user_id=m.user_id AND g.project_id=${assignedProject} AND g.active=1))`;
const eligible = acceptedStatus + ' AND ' + projectGrant;
const executive = (actor: LeadgenActor) => actor.role === 'admin' && (actor.appRole === 'owner' || actor.appRole === 'admin');
const forbidden = () => new RequestDenied(403,'sales_access_denied','Недостаточно прав для этого действия.');
const missing = () => new RequestDenied(404,'sales_lead_missing','Эта заявка недоступна.');
const conflict = () => new RequestDenied(409,'sales_revision_conflict','Данные изменились. Обновите форму.');
const routingInput = z.object({memberId:z.string().min(1).max(160).nullable(),revision:z.number().int().nonnegative(),requestId:z.guid().optional()}).strict();

// Only a newly inserted receipt has this random lead ID. A replay never runs assignment for an old card.
export function buyerAssignment(db:D1Database, workspace:string, leadId:string, at:string) {
  return [
    db.prepare(`UPDATE lg_leads AS l SET operator_id=(
      SELECT coalesce(m.user_id,'member/'||m.id) FROM lg_sales_routing r JOIN lg_members m
        ON m.workspace_id=r.workspace_id AND m.id=r.member_id
      WHERE r.workspace_id=l.workspace_id AND r.project_id=l.project_id AND ${eligible} AND ${assignedProject}=l.project_id)
      WHERE l.workspace_id=? AND l.id=? AND l.operator_id IS NULL AND l.is_test=0 AND l.duplicate_of IS NULL
        AND ${manualContactSql('l')}`)
      .bind(workspace,leadId),
    db.prepare(`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at)
      SELECT ?,workspace_id,id,'lead.assign','{"assigned":true,"automatic":true}','service:project-routing',?
      FROM lg_leads WHERE workspace_id=? AND id=? AND operator_id IS NOT NULL`).bind(crypto.randomUUID(),at,workspace,leadId),
  ];
}

type ProjectRow = {id:string; name:string; memberId:string|null; revision:number};
type Candidate = {id:string; projectId:string; name:string; status:'active'|'pending'};

export async function salesRouting(req:Request,db:D1Database,actor:LeadgenActor,projectId?:string) {
  if (!executive(actor)) throw forbidden();
  const f=membershipFence(actor);
  if (req.method==='GET' && !projectId) {
    const [projects,members]=await db.batch([
      db.prepare(`SELECT p.id,p.name,r.member_id AS memberId,coalesce(r.revision,0) AS revision FROM lg_projects p
        LEFT JOIN lg_sales_routing r ON r.workspace_id=p.workspace_id AND r.project_id=p.id
        WHERE p.workspace_id=? AND p.active=1 AND ${f.sql} ORDER BY p.name,p.id`).bind(actor.workspaceId,...f.values),
      db.prepare(`SELECT m.id,m.name,m.status,${assignedProject} AS projectId FROM lg_members m
        WHERE m.workspace_id=? AND ${eligible} AND ${f.sql} ORDER BY m.name,m.id`).bind(actor.workspaceId,...f.values),
    ]);
    const people=members.results as Candidate[];
    return Response.json({projects:(projects.results as ProjectRow[]).map(p=>({...p,eligible:people.filter(m=>m.projectId===p.id)}))});
  }
  if (req.method!=='PUT' || !projectId) throw new RequestDenied(405,'sales_method','Метод недоступен.');
  const input=routingInput.parse(await req.json());
  const targetValues = [actor.workspaceId, input.memberId, projectId];
  const activeTarget = `EXISTS(SELECT 1 FROM lg_members m WHERE m.workspace_id=? AND m.id=? AND ${assignedProject}=? AND ${eligible})`;
  await actor.validate?.(db);
  const projectGuard=`p.workspace_id=? AND p.id=? AND p.active=1 AND ${f.sql}
    AND (? IS NULL OR ${activeTarget}) AND coalesce((SELECT r.revision FROM lg_sales_routing r WHERE r.workspace_id=p.workspace_id AND r.project_id=p.id),0)=?`;
  const guardParams=[actor.workspaceId,projectId,...f.values,input.memberId,...targetValues,input.revision];
  const receiptId=input.requestId?'sales-routing/'+actor.workspaceId+'/'+input.requestId:null;
  const data=JSON.stringify({memberId:input.memberId,previousRevision:input.revision,revision:input.revision+1});
  const receiptGuard=receiptId?` AND EXISTS(SELECT 1 FROM lg_access_audit receipt WHERE receipt.id=? AND receipt.workspace_id=p.workspace_id
    AND receipt.target_id=p.id AND receipt.actor_id=? AND receipt.action='sales.routing.default' AND receipt.data_json=?)`:'';
  const update=db.prepare(`INSERT INTO lg_sales_routing(workspace_id,project_id,member_id,revision)
    SELECT p.workspace_id,p.id,?,?+1 FROM lg_projects p WHERE ${projectGuard}${receiptGuard}
    ON CONFLICT(workspace_id,project_id) DO UPDATE SET member_id=excluded.member_id,revision=excluded.revision`)
    .bind(input.memberId,input.revision,...guardParams,...(receiptId?[receiptId,actor.userId,data]:[]));
  const result=receiptId?(await db.batch([
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,p.workspace_id,?,'sales.routing.default',p.id,?,? FROM lg_projects p WHERE ${projectGuard}
      ON CONFLICT(id) DO NOTHING`).bind(receiptId,actor.userId,data,new Date().toISOString(),...guardParams),
    update,
  ]))[1]:await update.run();
  if (!result.meta.changes) {
    if(receiptId){
      const receipt=await db.prepare('SELECT actor_id,target_id,data_json FROM lg_access_audit WHERE id=? AND workspace_id=?').bind(receiptId,actor.workspaceId).first();
      if(receipt){
        if(receipt.actor_id!==actor.userId||receipt.target_id!==projectId||receipt.data_json!==data)throw conflict();
        return Response.json({projectId,memberId:input.memberId,revision:input.revision+1,replayed:true});
      }
    }
    if (input.memberId && !await db.prepare('SELECT 1 WHERE '+activeTarget).bind(...targetValues).first()) {
      throw new RequestDenied(422,'sales_routing_target','Выберите менеджера только этого проекта.');
    }
    throw conflict();
  }
  return Response.json({projectId,memberId:input.memberId,revision:input.revision+1});
}

const amount = z.number().int().min(0).max(100_000_000_000).nullable();
const salesInput = z.object({
  revision:z.number().int().nonnegative(),meeting:z.enum(['unknown','scheduled','held','no_show','cancelled']),
  feedback:z.string().trim().max(3000),currency:z.literal('USD'),quoteMinor:amount,estimateCostMinor:amount,collectedMinor:amount,
  finalPriceMinor:amount,actualCostMinor:amount,
}).strict();
type SalesFields = Omit<z.infer<typeof salesInput>, 'revision'>;
type SalesRecord = SalesFields & {revision:number;updatedAt:string|null};
const emptyRecord:SalesRecord = {revision:0,meeting:'unknown',feedback:'',currency:'USD',quoteMinor:null,estimateCostMinor:null,
  collectedMinor:null,finalPriceMinor:null,actualCostMinor:null,updatedAt:null};
const selectResult = `s.revision,s.meeting,s.feedback,s.currency,s.quote_minor AS quoteMinor,s.estimate_cost_minor AS estimateCostMinor,
  s.collected_minor AS collectedMinor,s.final_price_minor AS finalPriceMinor,s.actual_cost_minor AS actualCostMinor,s.updated_at AS updatedAt`;

export async function salesResult(req:Request,db:D1Database,actor:LeadgenActor,leadId:string,channel:'crm'|'assistant') {
  const manager=actor.role==='operator' && actor.appRole==='manager';
  if (!manager && !executive(actor)) throw forbidden();
  const f=membershipFence(actor);
  // The desk UI supports collaboration. Assistant tools promise an assigned lead only.
  // Use the same fence for reads, the conditional write and its idempotent replay.
  const assignment=channel==='crm'?'':' AND l.operator_id=g.user_id';
  const scope=`l.workspace_id=? AND l.id=? AND ${f.sql}`+(manager?` AND l.operator_id IS NOT NULL AND EXISTS(SELECT 1 FROM lg_operator_grants g
    WHERE g.workspace_id=l.workspace_id AND g.project_id=l.project_id AND g.user_id=? AND g.active=1${assignment})`:'');
  const params=[actor.workspaceId,leadId,...f.values,...(manager?[actor.userId]:[])];
  const read=async()=>{
    const row=await db.prepare(`SELECT ${selectResult} FROM lg_leads l LEFT JOIN lg_sales_results s
      ON s.workspace_id=l.workspace_id AND s.lead_id=l.id WHERE ${scope}`).bind(...params).first<SalesRecord>();
    if (!row) throw missing();
    const result=row.revision==null?emptyRecord:row;
    if(manager)return {revision:result.revision,updatedAt:result.updatedAt,meeting:result.meeting,feedback:result.feedback,
      currency:'USD',quoteMinor:null,estimateCostMinor:null,collectedMinor:null,finalPriceMinor:null,actualCostMinor:null,
      estimatedGrossMargin:null,finalGrossMargin:null};
    return {...result,estimatedGrossMargin:grossMargin(result.quoteMinor,result.estimateCostMinor),
      finalGrossMargin:grossMargin(result.finalPriceMinor,result.actualCostMinor)};
  };
  if (req.method==='GET') return Response.json(await read(),{headers:privateHeaders});
  if (req.method!=='PUT') throw new RequestDenied(405,'sales_method','Метод недоступен.');
  const input=salesInput.parse(await req.json());
  if(manager && [input.quoteMinor,input.estimateCostMinor,input.collectedMinor,input.finalPriceMinor,input.actualCostMinor].some(n=>n!==null))
    throw forbidden();
  const previous=await read();
  const at=new Date().toISOString();
  const values=[input.meeting,input.feedback,input.currency,input.quoteMinor,input.estimateCostMinor,input.collectedMinor,input.finalPriceMinor,input.actualCostMinor];
  await actor.validate?.(db);
  const write=db.prepare(`INSERT INTO lg_sales_results(workspace_id,lead_id,meeting,feedback,currency,quote_minor,estimate_cost_minor,collected_minor,
    final_price_minor,actual_cost_minor,revision,updated_by,updated_at)
    SELECT l.workspace_id,l.id,?,?,?,?,?,?,?,?,?+1,?,? FROM lg_leads l WHERE ${scope} AND l.is_test=0 AND l.quality_status='valid'
    AND coalesce((SELECT s.revision FROM lg_sales_results s WHERE s.workspace_id=l.workspace_id AND s.lead_id=l.id),0)=?
    AND NOT EXISTS(SELECT 1 FROM lg_sold_orders closed WHERE closed.workspace_id=l.workspace_id AND closed.lead_id=l.id
      AND (?<>'held' OR (?=0 AND closed.total_minor IS NOT ?)))
    ON CONFLICT(workspace_id,lead_id) DO UPDATE SET meeting=excluded.meeting,feedback=excluded.feedback,currency=excluded.currency,
    ${manager?'':`quote_minor=excluded.quote_minor,estimate_cost_minor=excluded.estimate_cost_minor,collected_minor=excluded.collected_minor,
    final_price_minor=excluded.final_price_minor,actual_cost_minor=excluded.actual_cost_minor,`}revision=excluded.revision,
    updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .bind(...values,input.revision,actor.userId,at,...params,input.revision,input.meeting,Number(manager),input.finalPriceMinor);
  const [saved]=await db.batch([write,...(input.meeting==='scheduled'&&previous.revision===input.revision&&!['scheduled','held'].includes(previous.meeting)
    ?bookingWrites(db,actor,leadId,at,{kind:'scheduled',revision:input.revision+1}):[])]);
  const current=await read();
  if (!saved.meta.changes) {
    // A lost successful response may be retried with the same revision and values.
    const fields=Object.keys(emptyRecord).filter(k=>k!=='revision'&&k!=='updatedAt') as (keyof SalesFields)[];
    if (current.revision!==input.revision+1 || fields.some(k=>current[k]!==input[k])) throw conflict();
  }
  return Response.json(current,{headers:privateHeaders});
}
