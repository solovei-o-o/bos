import { createHash } from 'node:crypto';
import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { financeCurrencies } from '../components/corporate/finance-types.ts';
import { paymentCategories, type PaymentCalendar, type PlannedPayment } from '../components/corporate/payment-types.ts';

const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\u0000-\u001f\u007f]+$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(date) && new Date(date).toISOString().slice(0,10) === value;
});
const onDay = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0,10);
export const paymentRange = z.object({
  from: day.default(() => onDay(0)), to: day.default(() => onDay(34)),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).strict().refine(p => p.from <= p.to && Date.parse(p.to) - Date.parse(p.from) <= 366 * 86400_000);
export const paymentFields = z.object({
  title: text(140), nodeId: text(160), category: z.enum(paymentCategories),
  amountMinor: z.number().int().positive().max(100_000_000_000), currency: z.enum(financeCurrencies),
  dueFrom: day, dueTo: day, note: z.string().trim().max(1800).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/),
}).strict().refine(p => p.dueFrom <= p.dueTo);
const change = {id: text(160), version: z.number().int().positive().max(1000000), requestId: text(160)};
const recordPayment = z.object({action:z.literal('record'), ...change, bookedOn:day.refine(d => d <= onDay(0)), reference:text(140),
  projectId:text(160).nullable(), sourceId:text(160).nullable()}).strict();
const voidPayment = z.object({action:z.literal('void'), ...change, reason:text(240)}).strict();
export const calendarPosting = z.discriminatedUnion('action',[recordPayment,voidPayment]);
export const paymentCommand = z.discriminatedUnion('action', [
  z.object({action:z.literal('create'), requestId:text(160), values:paymentFields}).strict(),
  z.object({action:z.literal('edit'), ...change, values:paymentFields}).strict(),
  z.object({action:z.literal('cancel'), ...change, reason:text(240)}).strict(),
  z.object({action:z.literal('restore'), ...change}).strict(),
  recordPayment, voidPayment,
]);

type P = string | number | null;
const q = (db: D1Database, sql: string, ...params:P[]) => db.prepare(sql).bind(...params);
function deny(status:number,code:string):never{throw new RequestDenied(status,code,'Payment calendar action could not be completed.');}
function access(a:ResolvedSiteActor){if(!['owner','admin','finance'].includes(a.appRole))deny(403,'finance_forbidden');}
const latest = 'NOT EXISTS (SELECT 1 FROM lg_core_payment_versions next WHERE next.workspace_id=p.workspace_id AND next.plan_id=p.plan_id AND next.revision>p.revision)';
const view = `SELECT p.plan_id id,p.revision version,p.state,p.title,p.node_id nodeId,p.category,p.amount_minor amountMinor,
  p.currency,p.due_from dueFrom,p.due_to dueTo,p.note,p.reason,p.entry_id entryId,e.booked_on bookedOn,e.reference
  FROM lg_core_payment_versions p LEFT JOIN lg_core_finance_entries e ON e.workspace_id=p.workspace_id AND e.id=p.entry_id`;

// A void corrects the original booking period. Both the source transaction and the correcting calendar revision remain in the audit trail.
export const validBooking = 'NOT EXISTS (SELECT 1 FROM lg_core_payment_versions void WHERE void.workspace_id=e.workspace_id AND void.reversed_entry_id=e.id)';
export async function readPaymentCalendar(db:D1Database,a:ResolvedSiteActor,raw:unknown):Promise<PaymentCalendar> {
  access(a); await a.validate(db);
  const {from,to,page}=paymentRange.parse(raw);
  const fence=membershipFence(a),size=50;
  const match='p.workspace_id=? AND p.due_from<=? AND p.due_to>=? AND '+latest;
  const args=[a.workspaceId,to,from];
  const results=await db.batch([
    q(db,view+' WHERE '+match+' ORDER BY p.due_from,p.due_to,p.title,p.plan_id LIMIT ? OFFSET ?',...args,size+1,(page-1)*size),
    q(db,`SELECT p.currency,sum(CASE WHEN p.state='planned' THEN p.amount_minor ELSE 0 END) planned,
      sum(CASE WHEN p.state='recorded' THEN p.amount_minor ELSE 0 END) recorded FROM lg_core_payment_versions p
      WHERE ${match} AND p.state!='cancelled' GROUP BY p.currency ORDER BY p.currency`,...args),
    q(db,'SELECT 1 allowed WHERE '+fence.sql,...fence.values),
  ]);
  if(!results[2].results.length)deny(403,'finance_forbidden');
  const totals=results[1].results as PaymentCalendar['totals'];
  if(totals.some(row=>!Number.isSafeInteger(row.planned)||!Number.isSafeInteger(row.recorded)))deny(422,'finance_total_out_of_range');
  return {from,to,page,more:results[0].results.length>size,rows:results[0].results.slice(0,size) as PlannedPayment[],totals};
}

export async function mutatePaymentCalendar(db:D1Database,a:ResolvedSiteActor,raw:unknown) {
  access(a); await a.validate(db);
  const c=paymentCommand.parse(raw), fence=membershipFence(a),w=a.workspaceId;
  const hash=createHash('sha256').update(JSON.stringify(c)).digest('hex');
  async function receipt() {
    const saved=await q(db,`SELECT plan_id id,revision version,state,entry_id entryId,request_hash hash FROM lg_core_payment_versions
      WHERE workspace_id=? AND created_by=? AND request_id=? AND ${fence.sql}`,w,a.userId,c.requestId,...fence.values)
      .first<{id:string;version:number;state:string;entryId:string|null;hash:string}>();
    if(saved?.hash && saved.hash!==hash)deny(409,'payment_retry_conflict');
    return saved ? {id:saved.id,version:saved.version,state:saved.state,entryId:saved.entryId} : null;
  }
  const previous=await receipt();
  if(previous)return {...previous,replayed:true};
  const planId=c.action==='create'?crypto.randomUUID():c.id, version=c.action==='create'?0:c.version;
  const current=c.action==='create'?null:await q(db,view+' WHERE p.workspace_id=? AND p.plan_id=? AND p.revision=?',w,planId,version).first<PlannedPayment>();
  if(c.action!=='create'&&!current)deny(409,'payment_changed');
  if(current && current.state!==(c.action==='restore'?'cancelled':c.action==='void'?'recorded':'planned'))deny(409,'payment_changed');
  const v='values' in c?c.values:current!;
  const rowId=crypto.randomUUID(), state=c.action==='record'?'recorded':c.action==='cancel'?'cancelled':'planned';
  const stamp=new Date().toISOString(),entry=c.action==='record'?crypto.randomUUID():null;
  const reversed=c.action==='void'?current!.entryId:null, why='reason' in c?c.reason:'';
  const args:P[]=[rowId,w,planId,version+1,c.action,state,v.title,v.nodeId,v.category,v.amountMinor,v.currency,v.dueFrom,v.dueTo,v.note,entry,reversed,why,a.userId,stamp,c.requestId,hash];
  const clauses=[fence.sql,'(SELECT coalesce(max(revision),0) FROM lg_core_payment_versions WHERE workspace_id=? AND plan_id=?)=?',
    'EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id=?)'];
  const guards:P[]=[...fence.values,w,planId,version,w,v.nodeId];
  if(c.action==='record') {
    if(v.category==='media'){
      if(!c.projectId||!c.sourceId)deny(422,'finance_source_required');
      clauses.push(`EXISTS(SELECT 1 FROM lg_sources s JOIN lg_core_node_projects np ON np.workspace_id=s.workspace_id AND np.project_id=s.project_id
        WHERE s.workspace_id=? AND s.id=? AND s.project_id=? AND np.node_id=?)`);
      guards.push(w,c.sourceId,c.projectId,v.nodeId);
    } else if(c.projectId||c.sourceId){deny(422,'payment_invalid');}
  }
  const statements=[q(db,`INSERT INTO lg_core_payment_versions(id,workspace_id,plan_id,revision,action,state,title,node_id,category,amount_minor,currency,due_from,due_to,note,entry_id,reversed_entry_id,reason,created_by,created_at,request_id,request_hash)
    SELECT ${args.map(()=>'?').join(',')} WHERE ${clauses.join(' AND ')} ON CONFLICT DO NOTHING`,...args,...guards)];
  if(c.action==='record'){
    const reference=c.reference.normalize('NFKC').trim();
    statements.push(q(db,`INSERT INTO lg_core_finance_entries(id,workspace_id,node_id,project_id,source_id,kind,amount_minor,currency,booked_on,reference,reference_key,accrual_id,request_id,payload,created_by,created_at)
      SELECT entry_id,workspace_id,CASE WHEN ? IS NULL THEN node_id ELSE NULL END,?,?,?,amount_minor,currency,?,?,?,NULL,?,?,?,? FROM lg_core_payment_versions WHERE workspace_id=? AND id=?`,
      c.projectId,c.projectId,c.sourceId,v.category==='media'?'media_spend':'expense',c.bookedOn,reference,reference.toLocaleLowerCase('en-US'),'payment/'+rowId,hash,a.userId,stamp,w,rowId));
    if(v.category==='media') statements.push(q(db,`INSERT INTO lg_spend(id,workspace_id,project_id,source_id,request_id,payload_hash,amount_minor,currency,occurred_at,note,created_at)
      SELECT id,workspace_id,project_id,source_id,'core-finance:'||id,id,amount_minor,currency,booked_on||'T00:00:00.000Z',reference,created_at
      FROM lg_core_finance_entries WHERE workspace_id=? AND id=?`,w,entry));
  }
  if(c.action==='void') statements.push(q(db,`DELETE FROM lg_spend WHERE workspace_id=? AND request_id='core-finance:'||id
    AND id=(SELECT reversed_entry_id FROM lg_core_payment_versions WHERE workspace_id=? AND id=?)`,w,w,rowId));
  let inserted = false;
  try { inserted = (await db.batch(statements))[0].meta.changes > 0; }
  catch(err){if(/unique constraint/i.test(String(err)))deny(409,'finance_post_unavailable');throw err;}
  const saved=await receipt();
  if(!saved){await a.validate(db);deny(409,'payment_changed');}
  return {...saved,replayed:!inserted};
}

export async function handlePaymentCalendar(req:Request,db:D1Database,a:ResolvedSiteActor) {
  access(a);
  try {
    if(req.method==='GET')return Response.json(await readPaymentCalendar(db,a,Object.fromEntries(new URL(req.url).searchParams)));
    if(req.method==='POST'){const r=await mutatePaymentCalendar(db,a,await req.json());return Response.json(r,{status:r.replayed?200:201});}
    return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
  }catch(err){if(err instanceof z.ZodError || err instanceof SyntaxError)deny(422,'payment_invalid');throw err;}
}
