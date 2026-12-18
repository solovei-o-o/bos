import {manualContactSql} from './manual-contact.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {boundMutationBody,privateHeaders,RequestDenied} from './identity.ts';
import {ApiError,receiveFeedback} from './leadgen.ts';

const week=7*86400000;
const delivery=z.string().trim().min(1).max(160);
const deskQuery=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),filter:z.enum(['all','active','awaiting']).default('awaiting')}).strict();
const staffChange=z.object({action:z.enum(['issue','revoke']),deliveryId:delivery,revision:z.number().int().nonnegative()}).strict();
const statuses=['contacted','appointment_scheduled','appointment_held','sale','rejected'] as const;
type Status=typeof statuses[number];
const feedback=z.object({
  requestId:z.guid(),version:z.number().int().nonnegative(),status:z.enum(statuses),
  reason:z.string().trim().min(1).max(250).refine(s=>!/[\u0000-\u001f\u007f]/.test(s)).optional(),
}).strict().refine(v=>v.status!=='rejected'||!!v.reason);
const path='/api/core/client-handoff';
export const clientPortalPath='/api/core/client-portal';
const unauthorized=()=>new RequestDenied(404,'handoff_unavailable','This handoff is unavailable.');
const conflict=()=>new RequestDenied(409,'handoff_changed','The handoff changed. Refresh it before continuing.');
const officeRoles=['owner','admin','sales_head','manager'];
const joinData=`FROM lg_deliveries d
  JOIN lg_leads l ON l.workspace_id=d.workspace_id AND l.id=d.lead_id AND l.project_id=d.project_id
  JOIN lg_projects p ON p.workspace_id=d.workspace_id AND p.id=d.project_id
  JOIN lg_clients c ON c.workspace_id=d.workspace_id AND c.id=d.client_id AND c.project_id=d.project_id
  JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id AND s.project_id=l.project_id AND s.team_id=l.team_id
  JOIN lg_teams t ON t.workspace_id=l.workspace_id AND t.id=l.team_id`;
const linked='g.workspace_id=d.workspace_id AND g.delivery_id=d.id';
const recipientBinding=`${linked} AND g.lead_id=d.lead_id AND g.client_id=d.client_id
  AND g.project_id=d.project_id AND g.source_id=l.source_id AND g.team_id=l.team_id`;
const eligible=`d.state IN ('queued','accepted') AND ${manualContactSql('l')} AND l.is_test=0
  AND l.confirmation_status IN ('confirmed','bypassed') AND c.active=1 AND p.active=1 AND s.active=1 AND t.active=1`;
const currentGrant=`${recipientBinding} AND ${eligible} AND g.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')`;
const totalFeedback='(SELECT count(*) FROM lg_feedback f WHERE f.workspace_id=d.workspace_id AND f.delivery_id=d.id)';
const allowed:Record<Status|'new',readonly Status[]>={
  new:statuses,contacted:['appointment_scheduled','appointment_held','sale','rejected'],
  appointment_scheduled:['appointment_held','sale','rejected'],appointment_held:['sale','rejected'],sale:[],rejected:[],
};
function operatorFence(a:ResolvedSiteActor){
  const f=membershipFence(a);
  if(a.appRole==='owner'||a.appRole==='admin')return f;
  const project=`EXISTS(SELECT 1 FROM lg_members m,json_each(m.project_ids_json) j
    WHERE m.workspace_id=l.workspace_id AND m.id=? AND j.value=l.project_id)`;
  if(a.appRole==='sales_head')return {sql:f.sql+' AND '+project,values:[...f.values,a.membershipId!]};
  return {sql:`${f.sql} AND ${project} AND l.operator_id IS NOT NULL AND EXISTS(SELECT 1 FROM lg_operator_grants op
    WHERE op.workspace_id=l.workspace_id AND op.user_id=? AND op.project_id=l.project_id AND op.active=1)`,
    values:[...f.values,a.membershipId!,a.userId]};
}
type LinkInfo={deliveryId:string;eligible:number;revision:number;expiresAt:string|null;present:number;bindingMatches:number};
function publicMetadata(r:LinkInfo){
  const status=!r.eligible?'unavailable':!r.revision?'unissued':!r.present?'revoked':
    !r.bindingMatches?'unavailable':Date.parse(r.expiresAt!)<=Date.now()?'expired':'active';
  return {deliveryId:r.deliveryId,revision:r.revision,status,expiresAt:r.expiresAt};
}
function parsePublicOrigin(config?:string){
  try{const u=new URL(config??'');
    if(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/v1/leads'&&!u.search&&!u.hash)return u.origin;
  }catch{/* Missing configuration is actionable to the issuing office. */}
  throw new RequestDenied(503,'handoff_origin','Configure the public intake origin.');
}
async function digest(token:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function handleClientHandoff(req:Request,db:D1Database,a:ResolvedSiteActor,configuredIntake?:string){
  const url=new URL(req.url);if(url.pathname!==path)return null;
  if(!officeRoles.includes(a.appRole))throw new RequestDenied(403,'handoff_staff','Client handoffs require sales access.');
  await a.validate(db);
  const scope=operatorFence(a);
  const staffJoin=joinData+' LEFT JOIN lg_client_handoff_links g ON '+linked;
  const where='d.workspace_id=? AND d.id=? AND '+scope.sql;
  try{
    if(req.method!=='GET'&&req.method!=='POST')throw new RequestDenied(405,'handoff_method','Use GET or POST.');
    const metadata=`d.id AS deliveryId,(${eligible}) AS eligible,coalesce(g.revision,0) AS revision,
      g.expires_at AS expiresAt,(g.digest IS NOT NULL) AS present,(${recipientBinding}) AS bindingMatches`;
    if(req.method==='GET'&&!url.searchParams.has('deliveryId')){
      const {page,filter}=deskQuery.parse(Object.fromEntries(url.searchParams));
      const predicate=filter==='active'?` AND g.digest IS NOT NULL AND ${currentGrant}`:
        filter==='awaiting'?` AND ${eligible} AND coalesce(d.outcome,'new') NOT IN ('sale','rejected')`:'';
      const result=await db.prepare(`SELECT ${metadata},c.name AS clientName,p.name AS projectName,
        trim(l.first_name||' '||l.last_name) AS leadName,d.outcome
        ${staffJoin} WHERE d.workspace_id=? AND ${scope.sql}${predicate} ORDER BY d.created_at DESC,d.id DESC LIMIT 21 OFFSET ?`)
        .bind(a.workspaceId,...scope.values,(page-1)*20).all<LinkInfo & {clientName:string;projectName:string;leadName:string;outcome:Status|null}>();
      await a.validate(db);
      return Response.json({items:result.results.slice(0,20).map(r=>({...publicMetadata(r),clientName:r.clientName,projectName:r.projectName,leadName:r.leadName,outcome:r.outcome})),page,more:result.results.length>20},{headers:privateHeaders});
    }
    const v=req.method==='POST'?staffChange.parse(await req.json()):null;
    const deliveryId=v?.deliveryId??z.object({deliveryId:delivery}).strict().parse(Object.fromEntries(url.searchParams)).deliveryId;
    const args=[a.workspaceId,deliveryId,...scope.values];
    const read=()=>db.prepare(`SELECT ${metadata} ${staffJoin} WHERE ${where}`).bind(...args).first<LinkInfo>();
    const current=await read();if(!current)throw unauthorized();
    if(!v||v.action==='revoke'&&!current.present&&v.revision===current.revision){
      await a.validate(db);return Response.json(publicMetadata(current),{headers:privateHeaders});
    }
    if(current.revision!==v.revision)throw conflict();
    let issuedUrl:string|undefined;
    const now=new Date(),at=now.toISOString();
    if(v.action==='issue'){
      if(!current.eligible)throw conflict();
      const origin=parsePublicOrigin(configuredIntake);
      const token='hnd_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
      const hash=await digest(token),expiry=new Date(now.getTime()+week).toISOString();
      const result=await db.prepare(`INSERT INTO lg_client_handoff_links
        (workspace_id,delivery_id,lead_id,client_id,project_id,source_id,team_id,digest,revision,expires_at,updated_at)
        SELECT d.workspace_id,d.id,d.lead_id,d.client_id,d.project_id,l.source_id,l.team_id,?,coalesce(g.revision,0)+1,?,?
        ${staffJoin} WHERE ${where} AND ${eligible} AND coalesce(g.revision,0)=?
        ON CONFLICT(workspace_id,delivery_id) DO UPDATE SET
          lead_id=excluded.lead_id,client_id=excluded.client_id,project_id=excluded.project_id,source_id=excluded.source_id,team_id=excluded.team_id,
          digest=excluded.digest,revision=excluded.revision,expires_at=excluded.expires_at,updated_at=excluded.updated_at
        WHERE lg_client_handoff_links.revision=?`).bind(hash,expiry,at,...args,v.revision,v.revision).run();
      if(!result.meta.changes)throw conflict();issuedUrl=origin+'/client#'+token;
    }else{
      const updated=await db.prepare(`UPDATE lg_client_handoff_links SET digest=NULL,revision=revision+1,updated_at=?
        WHERE workspace_id=? AND delivery_id=? AND revision=? AND digest IS NOT NULL AND EXISTS(SELECT 1 ${joinData} WHERE ${where})`)
        .bind(at,a.workspaceId,deliveryId,v.revision,...args).run();
      if(!updated.meta.changes)throw conflict();
    }
    const saved=await read();await a.validate(db);
    if(!saved||saved.revision!==v.revision+1||issuedUrl&&publicMetadata(saved).status!=='active')throw conflict();
    return Response.json({...publicMetadata(saved),...(issuedUrl?{url:issuedUrl}:{})},{headers:privateHeaders});
  }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'handoff_input','Check the handoff and revision.');throw e;}
}

type HandoffRow={
  workspaceId:string;deliveryId:string;clientId:string;
  project:string;client:string;firstName:string;lastName:string;phone:string;email:string|null;address:string;zip:string;
  fields:string;answers:string;state:'queued'|'accepted';outcome:Status|null;reason:string|null;version:number;expiresAt:string;
};
function view(row:HandoffRow){
  const fields=JSON.parse(row.fields) as Array<{key:string;label:string}>;
  const answers=JSON.parse(row.answers) as Record<string,unknown>;
  const qualification=fields.flatMap(f=>{
    if(!Object.hasOwn(answers,f.key))return [];
    const value=answers[f.key];
    return ['string','boolean','number'].includes(typeof value)?[{label:f.label,value}]:[];
  });
  return {project:row.project,client:row.client,contact:{firstName:row.firstName,lastName:row.lastName,phone:row.phone,email:row.email,address:row.address,zip:row.zip},
    qualification,state:row.state,outcome:row.outcome,reason:row.reason,version:row.version,allowedStatuses:allowed[row.outcome??'new']??[],expiresAt:row.expiresAt};
}
async function readGranted(db:D1Database,hash:string){
  const row=await db.prepare(`SELECT d.workspace_id AS workspaceId,d.id AS deliveryId,d.client_id AS clientId,
    p.name AS project,c.name AS client,l.first_name AS firstName,l.last_name AS lastName,l.phone,l.email,l.address,l.zip,
    p.qualification_json AS fields,l.answers_json AS answers,d.state,d.outcome,d.reason,${totalFeedback} AS version,g.expires_at AS expiresAt
    ${joinData} JOIN lg_client_handoff_links g ON ${linked} WHERE g.digest=? AND ${currentGrant}`).bind(hash).first<HandoffRow>();
  if(!row)throw unauthorized();return row;
}
export async function serveClientPortal(req:Request,db:D1Database){
  const url=new URL(req.url);
  if(url.pathname!==clientPortalPath||url.search)throw unauthorized();
  if(req.method!=='GET'&&req.method!=='POST')throw new RequestDenied(405,'handoff_method','Use GET or POST.');
  const bearer=/^Bearer (hnd_[a-f0-9]{64})$/.exec(req.headers.get('authorization')??'');
  if(!bearer)throw unauthorized();
  const hash=await digest(bearer[1]),current=await readGranted(db,hash);
  if(req.method==='GET')return Response.json(view(current),{headers:privateHeaders});
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new RequestDenied(415,'handoff_format','Send JSON.');
  try{
    const input=feedback.parse(await (await boundMutationBody(req,4096)).json());
    const prior=Object.entries(allowed).filter(([,permitted])=>permitted.includes(input.status)).map(([key])=>key);
    const sql=`EXISTS(SELECT 1 ${joinData} JOIN lg_client_handoff_links g ON ${linked}
      WHERE g.digest=? AND d.workspace_id=? AND d.id=? AND ${currentGrant} AND ${totalFeedback}=?
        AND coalesce(d.outcome,'new') IN (SELECT value FROM json_each(?)))`;
    await receiveFeedback(db,{workspaceId:current.workspaceId,role:'client',scopeId:current.clientId,userId:'client-portal:'+current.clientId},
      current.deliveryId,{requestId:'handoff:'+current.deliveryId+':'+input.requestId,status:input.status,...(input.reason?{reason:input.reason}:{})},
      {sql,values:[hash,current.workspaceId,current.deliveryId,input.version,JSON.stringify(prior)],version:input.version});
  }catch(e){
    if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'handoff_input','Check the status and reason.');
    if(e instanceof ApiError){await readGranted(db,hash);throw conflict();}
    throw e;
  }
  return Response.json(view(await readGranted(db,hash)),{headers:privateHeaders});
}
