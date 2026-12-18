import {customerNumberSql} from './desk-outcomes.ts';
import {manualContactSql} from './manual-contact.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {boundMutationBody,privateHeaders,RequestDenied,deniedResponse} from './identity.ts';
import {garageDesk,garageNotes,garageServiceCompany,garageWallTimes,garageZone,isGarageProject,savedGarageQualification,savedGarageRequest,visitWorkType} from '../lib/garage-visit.ts';
import {visitDetailsInput} from './field-order-input.ts';
import {appointmentText,fieldTimeUtc,normalizeWorkerPhone,ticketText,visitDefaults,type VisitDetails,type FieldOrder,type WorkerTicket} from '../lib/field-order.ts';
import type {SharedComment} from '../lib/lead-comments.ts';
import {readWorkerComments,scopedCommentColumn} from './shared-lead-comments.ts';
import {sendOrderTemplate,whatsAppReady,type WhatsAppEnvironment} from './order-whatsapp.ts';
import {aduPartnerDesk} from '../lib/adu-partner.ts';
import {aduWorkerOrderSql} from './adu-partner-handoff.ts';

type Db = D1Database;
type Actor = ResolvedSiteActor;
type HandoffEnv = WhatsAppEnvironment & {LEADGEN_CUSTOM_ORIGIN?:string;LEADGEN_SITE_ORIGIN?:string};
type Link = {jobId:string; revision:number; digest:string|null; expiresAt:string|null; whatsappState:string|null; linkWorker:string|null};
type Row = Link & {customerNumber:number|null;workspace:string; leadId:string; projectId:string; recipient:string; status:string; jobRevision:number; report:string; company:string; name:string;
 phone:string; location:string; zip:string; title:string; details:string|null; assignee:string; enabled:number};
// These project IDs also identify the Garage and ADU intake routes.
const dispatchCompanies: Record<string,string> = {
  [garageDesk]: 'Emergency Workers Co',
  '00000000-0000-4000-8000-97acf235353a': 'ADU',
};
const selector = z.string().trim().min(1).max(160);
const draftChange=z.object({leadId:selector,revision:z.number().int().nonnegative(),details:visitDetailsInput}).strict();
const draftEligible=`${manualContactSql('l')} AND l.confirmation_status<>'rejected' AND (l.is_test=0 OR (l.is_test=1 AND l.team_id='sales-practice/team' AND l.id LIKE 'sales-practice/%'))`;
const whatsappRecipient=z.object({phone:z.string().max(40).transform(normalizeWorkerPhone).pipe(z.string()),optIn:z.literal(true)}).strict();
const manualChange=z.object({jobId:selector,revision:z.number().int().positive(),action:z.literal('prepare_whatsapp'),token:z.string().regex(/^job_[a-f0-9]{64}$/),whatsapp:whatsappRecipient}).strict();
const linkChange = z.object({jobId:selector,revision:z.number().int().nonnegative(),action:z.enum(['issue','revoke']),
  whatsapp:whatsappRecipient.optional()}).strict().refine(v=>v.action==='issue'||!v.whatsapp);
const reportInput=z.object({revision:z.number().int().positive(),requestId:z.guid(),status:z.enum(['in_progress','completed']),
  report:z.string().trim().max(2000).refine(v=>!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)).default('')}).strict().refine(v=>v.status!=='completed'||!!v.report);

const recipient="CASE WHEN j.worker_member_id IS NULL THEN 'external/'||j.external_worker_name ELSE 'member/'||j.worker_member_id END";
const eligibility=`${manualContactSql('l')} AND l.confirmation_status='confirmed' AND p.active=1 AND
 ((j.worker_member_id IS NULL AND length(j.external_worker_name)>0) OR (m.status='active' AND m.app_role='worker'
 AND m.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM json_each(m.project_ids_json) WHERE value=j.project_id)))`;
const enabled=eligibility+` AND l.is_test=0 AND j.project_id<>'${aduPartnerDesk}'`;
const assignedPreview=eligibility+` AND ${aduWorkerOrderSql('j')} AND (l.is_test=0 OR (l.is_test=1 AND l.team_id='sales-practice/team' AND l.id LIKE 'sales-practice/%' AND j.created_by='service:sales-training'))`;
const base=`FROM lg_field_jobs j JOIN lg_leads l ON j.workspace_id=l.workspace_id AND j.lead_id=l.id AND j.project_id=l.project_id
 JOIN lg_projects p ON p.workspace_id=j.workspace_id AND p.id=j.project_id
 LEFT JOIN lg_members m ON m.workspace_id=j.workspace_id AND m.id=j.worker_member_id`;
const joined=base+' LEFT JOIN lg_field_job_links g ON g.workspace_id=j.workspace_id AND g.job_id=j.id';
const allowed=`g.digest=? AND g.worker_key=(${recipient}) AND g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND ${enabled}`;
const fields=`${customerNumberSql} AS customerNumber,j.workspace_id AS workspace,j.lead_id AS leadId,j.project_id AS projectId,j.id AS jobId,j.status,j.revision AS jobRevision,j.report,p.name AS company,
 trim(l.first_name||' '||coalesce(l.last_name,'')) AS name,l.phone,j.location,l.zip,j.title,j.order_json AS details,
 coalesce(m.name,j.external_worker_name) AS assignee,(${recipient}) AS recipient,(${enabled}) AS enabled,g.worker_key AS linkWorker,
 coalesce(g.revision,0) AS revision,g.digest,g.expires_at AS expiresAt,g.whatsapp_state AS whatsappState`;
const unavailable=()=>new RequestDenied(404,'work_order_unavailable','Заявка недоступна.');
const conflict=()=>new RequestDenied(409,'work_order_changed','Заявка изменилась. Обновите страницу.');
const error=(e:unknown)=>e instanceof z.ZodError||e instanceof SyntaxError?new RequestDenied(422,'work_order_input','Проверьте поля заявки.'):e;
async function hash(value:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}

function scope(a:Actor,projectAlias:'j'|'l'='j') {
  const f=membershipFence(a);
  if(a.appRole==='owner'||a.appRole==='admin')return f;
  if(a.appRole!=='manager'&&a.appRole!=='sales_head')throw new RequestDenied(403,'work_order_role','Нет прав для передачи заявки.');
  const sql=f.sql+' AND '+projectAlias+'.project_id IN (SELECT value FROM json_each(?))';
  const values=[...f.values,JSON.stringify(a.projectIds)];
  return a.appRole==='sales_head'?{sql,values}:{sql:sql+' AND l.operator_id IS NOT NULL AND EXISTS(SELECT 1 FROM lg_operator_grants op WHERE op.workspace_id=l.workspace_id AND op.user_id=? AND op.project_id=l.project_id AND op.active=1)',values:[...values,a.userId]};
}
function ticket(r:Row):WorkerTicket{
  const d:FieldOrder|null=r.details?JSON.parse(r.details):null;
  return {...(r.customerNumber&&r.projectId===aduPartnerDesk?{customerNumber:r.customerNumber}:{}),company:d?.company||r.company,pdl:d?.pdl||'',name:d?.garage?.name??r.name,phone:d?.garage?.phone??r.phone,address:r.location,
    description:r.title,workType:visitWorkType(r.company,d?.workType||''),appointment:d?appointmentText(d):'',notes:d?.garage?garageNotes(d.garage,d.notes):d?.notes||''};
}
function summary(r:Row){
  return {jobId:r.jobId,status:r.status,assignee:r.assignee,report:r.report,ticket:ticket(r),linkRevision:r.revision,expiresAt:r.expiresAt,
    linkActive:!!r.digest&&r.enabled===1&&r.recipient===r.linkWorker&&Date.parse(r.expiresAt||'')>Date.now(),whatsappState:r.whatsappState};
}
function orderOrigin(env:HandoffEnv){
  const origin=env.LEADGEN_CUSTOM_ORIGIN||env.LEADGEN_SITE_ORIGIN;
  if(!origin||new URL(origin).origin!==origin)throw new RequestDenied(503,'work_order_origin','Адрес CRM не настроен.');
  return origin;
}

export async function handleWorkerHandoff(req:Request, db:Db,a:Actor,env:HandoffEnv,transport:typeof fetch=fetch){
  const url=new URL(req.url);
  if(url.pathname!=='/api/core/worker-handoff'&&url.pathname!=='/api/core/worker-assignment')return null;
  try{
    await a.validate(db);
    if(url.pathname==='/api/core/worker-assignment'){
      if(req.method!=='GET')throw new RequestDenied(405,'work_order_method','Use GET.');
      if(a.appRole!=='worker'||!a.membershipId)throw unavailable();
      const {jobId}=z.object({jobId:selector}).strict().parse(Object.fromEntries(url.searchParams));
      const f=membershipFence(a);
      const assigned=await db.prepare(`SELECT ${fields},${scopedCommentColumn('worker')} ${joined} WHERE j.workspace_id=? AND j.id=? AND j.worker_member_id=?
        AND j.status IN ('assigned','in_progress') AND ${assignedPreview} AND ${f.sql}`)
        .bind(a.workspaceId,jobId,a.membershipId,...f.values).first<Row & {shared_comments:string}>();
      if(!assigned)throw unavailable();
      await a.validate(db);
      return Response.json({ticket:ticket(assigned),sharedComments:JSON.parse(assigned.shared_comments) as SharedComment[]},{headers:privateHeaders});
    }
    const guard=scope(a);
    if(req.method==='GET'){
      const {leadId}=z.object({leadId:selector}).strict().parse(Object.fromEntries(url.searchParams));
      const access=scope(a,'l');
      const lead=await db.prepare(`SELECT ${scopedCommentColumn('worker','lead')},l.project_id AS project,l.address,l.zip,l.answers_json,p.name AS company,d.details_json,d.revision AS draft_revision,
        (${draftEligible} AND p.active=1) AS can_prepare,trim(l.first_name||' '||coalesce(l.last_name,'')) AS name,l.phone
        FROM lg_leads l JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id
        LEFT JOIN lg_visit_drafts d ON d.workspace_id=l.workspace_id AND d.lead_id=l.id
        WHERE l.workspace_id=? AND l.id=? AND ${access.sql}`)
        .bind(a.workspaceId,leadId,...access.values).first<{project:string;company:string;address:string;zip:string;answers_json:string;
          details_json:string|null;draft_revision:number|null;can_prepare:number;name:string;phone:string;shared_comments:string}>();
      if(!lead)throw unavailable();
      const workers=lead.project===garageDesk?[]:(await db.prepare(`SELECT id,name FROM lg_members WHERE workspace_id=? AND app_role='worker' AND status='active'
        AND user_id IS NOT NULL AND EXISTS(SELECT 1 FROM json_each(project_ids_json) WHERE value=?) ORDER BY name,id`).bind(a.workspaceId,lead.project).all<{id:string;name:string}>()).results;
      const row=await db.prepare(`SELECT ${fields} ${joined} WHERE j.workspace_id=? AND j.lead_id=? AND ${guard.sql}`).bind(a.workspaceId,leadId,...guard.values).first<Row>();
      await a.validate(db);
      const answers=JSON.parse(lead.answers_json) as Record<string, unknown>;
      const qualification=isGarageProject(lead.company)&&!lead.details_json?savedGarageQualification(answers):null;
      const draft=lead.can_prepare&&!row?{
        name:lead.name,phone:lead.phone,revision:lead.draft_revision??0,
        details:lead.details_json?JSON.parse(lead.details_json) as VisitDetails:visitDefaults(lead.company,lead.address,lead.zip,answers)
      }:null;
      if(draft&&qualification){
        const request=savedGarageRequest(answers);
        const garage={name:qualification.name,phone:lead.phone,date:qualification.date,window:qualification.window,issues:request?.issues??[]};
        draft.details={...draft.details,...garageWallTimes(garage),garage,address:qualification.address,
          company:request?.company??garageServiceCompany,notes:request?.notes??draft.details.notes,timeZone:garageZone};
      }
      if(draft)draft.details.workType=visitWorkType(lead.company,draft.details.workType)
      const companies = draft && isGarageProject(lead.company)
        ? (await db.prepare('SELECT DISTINCT name FROM lg_clients WHERE workspace_id=? AND project_id=? AND active=1 ORDER BY name')
            .bind(a.workspaceId,lead.project).all<{name:string}>()).results.map(c=>c.name)
        : [];
      await a.validate(db);
      return Response.json({job:row?summary(row):null,draft,companies:[...new Set([dispatchCompanies[lead.project],...companies].filter(Boolean))],sharedComments:lead.can_prepare&&row?.status!=='completed'?JSON.parse(lead.shared_comments) as SharedComment[]:[],workers,whatsappReady:whatsAppReady(env),whatsappTicket:!!env.LEADGEN_WA_TICKET_TEMPLATE},{headers:privateHeaders});
    }
    if(req.method==='PUT'){
      const {leadId,revision,details}=draftChange.parse(await req.json());
      const start=fieldTimeUtc(details.start,details.timeZone),end=fieldTimeUtc(details.end,details.timeZone);
      if((details.start&&!start)||(details.end&&!end)||(start&&end&&start>=end))
        throw new RequestDenied(422,'work_order_window','Проверьте начало, конец и часовой пояс выезда.');
      const access=scope(a,'l'),at=new Date().toISOString();
      const saved=await db.prepare(`INSERT INTO lg_visit_drafts(workspace_id,lead_id,details_json,revision,updated_by,updated_at)
        SELECT l.workspace_id,l.id,?,?,?,? FROM lg_leads l JOIN lg_projects p ON p.id=l.project_id AND p.workspace_id=l.workspace_id
        LEFT JOIN lg_visit_drafts d ON d.workspace_id=l.workspace_id AND d.lead_id=l.id
        WHERE l.workspace_id=? AND l.id=? AND ${access.sql} AND ${draftEligible} AND p.active=1 AND coalesce(d.revision,0)=?
          AND NOT EXISTS(SELECT 1 FROM lg_field_jobs j WHERE j.workspace_id=l.workspace_id AND j.lead_id=l.id)
        ON CONFLICT(workspace_id,lead_id) DO UPDATE SET details_json=excluded.details_json,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
        .bind(JSON.stringify(details),revision+1,a.userId,at,a.workspaceId,leadId,...access.values,revision).run();
      if(!saved.meta.changes)throw conflict();
      return Response.json({revision:revision+1,details},{headers:privateHeaders});
    }
    if(req.method!=='POST')throw new RequestDenied(405,'work_order_method','Use GET, PUT or POST.');
    const input=z.union([manualChange,linkChange]).parse(await req.json());
    const where=`j.workspace_id=? AND j.id=? AND ${guard.sql}`, args=[a.workspaceId,input.jobId,...guard.values];
    const read=()=>db.prepare(`SELECT ${fields} ${joined} WHERE ${where}`).bind(...args).first<Row>();
    const row=await read();if(!row)throw unavailable();
    if(row.projectId===garageDesk&&input.action!=='revoke')
      throw new RequestDenied(409,'garage_manual_handoff','Скопируйте данные заявки и отправьте их исполнителю в WhatsApp.');
    if(row.revision!==input.revision)throw conflict();
    if(input.action==='prepare_whatsapp'){
      const digest=await hash(input.token);
      const active=await db.prepare(`SELECT ${fields},${scopedCommentColumn('worker')} ${joined} WHERE ${where} AND ${allowed} AND j.status<>'completed'`)
        .bind(...args,digest).first<Row & {shared_comments:string}>();
      if(!active)throw unavailable();
      await a.validate(db);
      const link=orderOrigin(env)+'/work-order#'+input.token;
      const message=ticketText(ticket(active),JSON.parse(active.shared_comments) as SharedComment[])+'\n\n'+link;
      return Response.json({url:'https://wa.me/'+input.whatsapp.phone.slice(1)+'?text='+encodeURIComponent(message)},{headers:privateHeaders});
    }
    if(input.whatsapp&&!whatsAppReady(env))throw new RequestDenied(503,'work_order_whatsapp_unavailable','Автоотправка WhatsApp ещё не подключена.');
    const at=new Date().toISOString(),expires=new Date(Date.now()+7*86400000).toISOString();
    let orderUrl:string|undefined;
    let sendState:string|null=null;
    if(input.action==='revoke'){
      const removed=await db.prepare(`UPDATE lg_field_job_links SET digest=NULL,revision=revision+1,updated_at=?,updated_by=?,whatsapp_state=NULL
        WHERE workspace_id=? AND job_id=? AND revision=? AND digest IS NOT NULL AND EXISTS(SELECT 1 ${base} WHERE ${where})`)
        .bind(at,a.userId,a.workspaceId,input.jobId,input.revision,...args).run();
      if(!removed.meta.changes)throw conflict();
    }else{
      if(!row.enabled||row.status==='completed')throw unavailable();
      // The office's configured origin, never a Host header, is sent to the worker.
      const origin=orderOrigin(env);
      const token='job_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      const digest=await hash(token);
      const issued=await db.prepare(`INSERT INTO lg_field_job_links(workspace_id,job_id,worker_key,digest,expires_at,revision,updated_at,updated_by,whatsapp_state)
        SELECT j.workspace_id,j.id,(${recipient}),?,?,?, ?,?,? ${joined} WHERE ${where} AND ${enabled} AND j.status<>'completed' AND coalesce(g.revision,0)=?
        ON CONFLICT(workspace_id,job_id) DO UPDATE SET worker_key=excluded.worker_key,digest=excluded.digest,expires_at=excluded.expires_at,
        revision=excluded.revision,updated_at=excluded.updated_at,updated_by=excluded.updated_by,whatsapp_state=excluded.whatsapp_state`)
        .bind(digest,expires,input.revision+1,at,a.userId,input.whatsapp?'sending':null,...args,input.revision).run();
      if(!issued.meta.changes)throw conflict();
      orderUrl=origin+'/work-order#'+token;
      if(input.whatsapp) {
        const active=await db.prepare(`SELECT ${fields} ${joined} WHERE ${where} AND ${allowed} AND j.status<>'completed'`)
          .bind(...args,digest).first<Row>();
        if(!active)throw unavailable();
        await a.validate(db);
        sendState=await sendOrderTemplate(env,input.whatsapp.phone,orderUrl,transport,ticket(active));
        await db.prepare('UPDATE lg_field_job_links SET whatsapp_state=? WHERE workspace_id=? AND job_id=? AND digest=?')
          .bind(sendState,a.workspaceId,input.jobId,digest).run();
      }
    }
    const updated=await read();await a.validate(db);
    if(!updated||updated.revision!==input.revision+1)throw conflict();
    return Response.json({job:summary(updated),url:orderUrl,whatsapp:sendState},{headers:privateHeaders});
  }catch(e){throw error(e);}
}

export async function serveWorkerOrder(req:Request,db?:Db){
  try{
    if(!db)throw new RequestDenied(503,'database_unavailable','Storage unavailable.');
    if(new URL(req.url).search)throw unavailable();
    const token=/^Bearer (job_[a-f0-9]{64})$/.exec(req.headers.get('authorization')||'')?.[1];
    if(!token)throw unavailable();
    const digest=await hash(token),read=()=>db.prepare(`SELECT ${fields} ${joined} WHERE ${allowed}`).bind(digest).first<Row>();
    let row=await read();if(!row)throw unavailable();
    if(req.method==='POST'){
      if(req.headers.get('content-type')?.split(';')[0]!=='application/json')throw new RequestDenied(415,'work_order_json','Send JSON.');
      const input=reportInput.parse(await (await boundMutationBody(req,10_000)).json());
      const id=crypto.randomUUID(),at=new Date().toISOString(),actor='worker-link/'+row.jobId+'/'+row.revision;
      const fingerprint=await hash(JSON.stringify(input)),prior=input.status==='in_progress'?'assigned':'in_progress';
      await db.batch([
        db.prepare(`INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at)
          SELECT ?,j.workspace_id,?,?,'link-field-report',?,j.id,? ${joined}
          WHERE ${allowed} AND j.revision=? AND j.status=? ON CONFLICT(workspace_id,created_by,request_id) DO NOTHING`)
          .bind(id,input.requestId,actor,fingerprint,at,digest,input.revision,prior),
        db.prepare(`UPDATE lg_field_jobs SET status=?,report=?,updated_at=?,completed_at=?,revision=revision+1
          WHERE workspace_id=? AND id=? AND EXISTS(SELECT 1 FROM lg_ops_requests WHERE id=?)`)
          .bind(input.status,input.report,at,input.status==='completed'?at:null,row.workspace,row.jobId,id),
      ]);
      const receipt=await db.prepare('SELECT payload_hash FROM lg_ops_requests WHERE workspace_id=? AND created_by=? AND request_id=?')
        .bind(row.workspace,actor,input.requestId).first<{payload_hash:string}>();
      row=await read();if(!row)throw unavailable();
      if(receipt?.payload_hash!==fingerprint)throw conflict();
    }else if(req.method!=='GET')throw new RequestDenied(405,'work_order_method','Use GET or POST.');
    const sharedComments=row.status==='completed'?[]:await readWorkerComments(db,row.workspace,row.leadId);
    row=await read();if(!row)throw unavailable();
    return Response.json({status:row.status,revision:row.jobRevision,report:row.report,ticket:row.status==='completed'?null:ticket(row),sharedComments:row.status==='completed'?[]:sharedComments},
      {headers:{...privateHeaders,'Referrer-Policy':'no-referrer'}});
  }catch(e){return deniedResponse(error(e));}
}
