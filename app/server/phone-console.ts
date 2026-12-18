import {z} from 'zod';
import {createHash,timingSafeEqual} from 'node:crypto';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {RequestDenied,privateHeaders,boundMutationBody} from './identity.ts';
import {matchesProviderDomain,phoneProviderKinds,phoneProviderProfiles,type PhoneProviderKind} from '../lib/phone-providers.ts';
import {telnyxProviderId} from '../lib/telnyx.ts';
import {aduReserveLines,isLineReviewAdu} from './adu-phone-lines.ts';
import {garageAgents,garagePhoneDesk,garageReserveLines} from './garage-phone-routing';

const text=z.string().trim().min(1).max(120);
const id=z.guid();
const extension=z.string().regex(/^\d{1,12}$/);
const rev=z.number().int().min(0);
const changes=z.discriminatedUnion('action',[
 z.object({action:z.literal('provider'),id,name:text,domain:z.string().trim().min(1).max(253),wss:z.string().trim().max(512),kind:z.enum(phoneProviderKinds),enabled:z.boolean(),revision:rev}).strict(),
 z.object({action:z.literal('group'),projectId:text,providerId:id.nullable(),revision:rev}).strict(),
 z.object({action:z.literal('line'),projectId:text,providerId:id,extension,userId:text.nullable(),enabled:z.boolean(),revision:rev}).strict()
]);
const samples=z.object({providerId:id,observedAt:z.number().int(),lines:z.array(z.object({extension,status:z.enum(['online','offline','ringing','in_call'])}).strict()).max(400)}).strict();
export const phoneMonitorPath='/api/leadgen/phone/telemetry';
export type PhoneEnvironment={LEADGEN_PHONE_MONITOR_KEYS?:string};
const result=(body:unknown)=>Response.json(body,{headers:privateHeaders});
const bad=()=>new RequestDenied(422,'phone_input','Проверьте настройки линии или провайдера.');
const conflict=()=>new RequestDenied(409,'phone_changed','Настройки изменились. Обновите список.');
export function validatedRoute(domain:string,wss:string,kind:PhoneProviderKind='sip'){
 if(!matchesProviderDomain(kind,domain) || (wss && !phoneProviderProfiles[kind].supportsWss))throw bad();
 if(wss){let u;try{u=new URL(wss)}catch{throw bad()}if(u.protocol!=='wss:'||u.username||u.password||u.search||u.hash||u.hostname!==domain&&!u.hostname.endsWith('.'+domain))throw bad()}
}
type Sample={extension:string;status:'online'|'offline'|'ringing'|'in_call'};
// A collector supplies a complete snapshot. Omitted lines and expired samples are unknown.
export async function receivePhoneSnapshot(request:Request,db:D1Database|undefined,env:PhoneEnvironment){
 if(request.method!=='POST')throw new RequestDenied(405,'phone_method','Use POST.');
 const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
 const denied=()=>new RequestDenied(401,'phone_sender','Нужен ключ провайдера.');
 if(!token||!env.LEADGEN_PHONE_MONITOR_KEYS)throw denied();
 let keys:Record<string,{workspaceId:string;sha256:string}>;
 try{keys=JSON.parse(env.LEADGEN_PHONE_MONITOR_KEYS)}catch{throw denied()}
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw bad();
 const bounded=await boundMutationBody(request,65536);
 const parsed=samples.safeParse(await bounded.json().catch(()=>null));
 if(!parsed.success)throw bad();
 const s=parsed.data,entry=keys?.[s.providerId];
 if(!entry||typeof entry.workspaceId!=='string'||!(/^[a-f0-9]{64}$/).test(entry.sha256)||!timingSafeEqual(Buffer.from(entry.sha256,'hex'),createHash('sha256').update(token).digest()))throw denied();
 const now=Date.now();
 if(s.observedAt<now-90_000||s.observedAt>now+5_000||new Set(s.lines.map(l=>l.extension)).size!==s.lines.length)throw bad();
 if(!db)throw new RequestDenied(503,'phone_db','Хранилище недоступно.');
 const r=await db.prepare(`INSERT INTO lg_phone_snapshots(workspace_id,provider_id,observed_at,lines_json)
 SELECT workspace_id,id,?,? FROM lg_phone_providers WHERE workspace_id=? AND id=? AND enabled=1
 ON CONFLICT(workspace_id,provider_id) DO UPDATE SET observed_at=excluded.observed_at,lines_json=excluded.lines_json WHERE excluded.observed_at>lg_phone_snapshots.observed_at`).bind(s.observedAt,JSON.stringify(s.lines),entry.workspaceId,s.providerId).run();
 return result({accepted:!!r.meta.changes});
}

export async function phoneConsole(request:Request,db:D1Database,actor:ResolvedSiteActor,sipRoutes?:string){
 if(new URL(request.url).pathname!=='/api/admin/leadgen/phone/console')return null;
 if(!['owner','admin'].includes(actor.appRole))throw new RequestDenied(403,'phone_admin','Требуется доступ администратора.');
 await actor.validate(db);
 const w=actor.workspaceId,f=membershipFence(actor);
 if(request.method==='GET'){
  const query=(sql:string)=>db.prepare(sql).bind(w);
  const [providers,groups,lines,operators,stats,snapshots,activeCalls]=await db.batch<Record<string,string|number|null>>([
   query('SELECT id,name,domain,wss,kind,enabled,revision FROM lg_phone_providers WHERE workspace_id=? ORDER BY name'),
   query('SELECT p.id,p.name,g.provider_id AS providerId,coalesce(g.revision,0) AS revision FROM lg_projects p LEFT JOIN lg_phone_groups g ON g.workspace_id=p.workspace_id AND g.project_id=p.id WHERE p.workspace_id=? AND p.active=1 ORDER BY p.name'),
   query('SELECT provider_id AS providerId,extension,project_id AS projectId,user_id AS userId,enabled,revision FROM lg_phone_lines WHERE workspace_id=? ORDER BY extension'),
   query("SELECT g.project_id AS projectId,g.user_id AS userId,m.name FROM lg_operator_grants g JOIN lg_members m ON m.workspace_id=g.workspace_id AND m.user_id=g.user_id WHERE g.workspace_id=? AND g.active=1 AND m.status='active' AND m.app_role='manager' ORDER BY m.name"),
   query("SELECT l.project_id AS projectId,c.outcome,count(*) AS calls,sum(c.duration_seconds) AS seconds FROM lg_calls c JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id WHERE c.workspace_id=? AND l.is_test=0 AND c.occurred_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days') GROUP BY l.project_id,c.outcome ORDER BY l.project_id,calls DESC"),
   query('SELECT provider_id,observed_at,lines_json FROM lg_phone_snapshots WHERE workspace_id=?'),
   query(`SELECT c.call_id AS id,c.project_id AS projectId,m.name AS operatorName,a.extension,c.direction,
     c.state,c.offered_at AS offeredAt FROM lg_agent_shift_calls c
     LEFT JOIN lg_members m ON m.workspace_id=c.workspace_id AND m.user_id=c.user_id
     LEFT JOIN lg_shift_outbound_attempts a ON a.workspace_id=c.workspace_id AND a.call_id=c.call_id
     WHERE c.workspace_id=? AND c.ended_at IS NULL AND c.state IN ('offered','answered','on_call','ringing')
       AND c.offered_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-8 hours')
     ORDER BY c.offered_at DESC LIMIT 200`)
  ]);
  const health=new Map<string,{observedAt:number;states:Map<string,string>}>();
  for(const s of snapshots.results){const states=new Map<string,string>();if(Number(s.observed_at)>=Date.now()-90_000)for(const x of JSON.parse(String(s.lines_json)) as Sample[])states.set(x.extension,x.status);health.set(String(s.provider_id),{observedAt:Number(s.observed_at),states})}
  await actor.validate(db);
  let defaults:Record<string,{domain?:string}>={};
  try{defaults=JSON.parse(sipRoutes||'{}')||{}}catch{}
  return result({providers:providers.results,groups:groups.results.map(g=>({...g,defaultDomain:defaults[String(g.id)]?.domain||null})),operators:operators.results,stats:stats.results,activeCalls:activeCalls.results,lines:lines.results.map(l=>{const snap=health.get(String(l.providerId));const active=providers.results.some(p=>p.id===l.providerId&&p.enabled===1);return {...l,status:active&&l.enabled?snap?.states.get(String(l.extension))||'unknown':'disabled',observedAt:snap?.observedAt||null}})});
 }
 if(request.method!=='POST')throw new RequestDenied(405,'phone_method','Метод недоступен.');
 const input=changes.safeParse(await request.json().catch(()=>null));if(!input.success)throw bad();
 const b=input.data;
 let change:D1PreparedStatement;
 if(b.action==='provider'){
  const domain=b.domain.toLowerCase();validatedRoute(domain,b.wss,b.kind);
  if(b.id===telnyxProviderId&&(b.name!=='Telnyx'||domain!=='sip.telnyx.com'||b.kind!=='sip'||b.wss))throw bad();
  const fields=[b.name,domain,b.wss||null,b.kind,Number(b.enabled)];
  change=b.revision===0?db.prepare(`INSERT INTO lg_phone_providers(workspace_id,id,name,domain,wss,kind,enabled) SELECT ?,?,?,?,?,?,? WHERE ${f.sql} ON CONFLICT DO NOTHING`).bind(w,b.id,...fields,...f.values):db.prepare(`UPDATE lg_phone_providers SET name=?,domain=?,wss=?,kind=?,enabled=?,revision=revision+1 WHERE workspace_id=? AND id=? AND revision=? AND ${f.sql}`).bind(...fields,w,b.id,b.revision,...f.values);
 }else{
  const project=await db.prepare('SELECT 1 FROM lg_projects WHERE workspace_id=? AND id=? AND active=1').bind(w,b.projectId).first();
  if(!project)throw bad();
  if(b.action==='group'&&!b.providerId){change=db.prepare(`DELETE FROM lg_phone_groups WHERE workspace_id=? AND project_id=? AND revision=? AND ${f.sql}`).bind(w,b.projectId,b.revision,...f.values)}
  else{
   const where=`EXISTS(SELECT 1 FROM lg_phone_providers WHERE workspace_id=? AND id=? AND enabled=1) AND ${f.sql}`;
   const guard=[w,b.providerId,...f.values];
   if(b.action==='group'){
    if(b.providerId===telnyxProviderId)throw bad(); // Telnyx is assigned per agent, alongside the desk's existing provider.
    change=b.revision===0?db.prepare(`INSERT INTO lg_phone_groups(workspace_id,project_id,provider_id) SELECT ?,?,? WHERE ${where} ON CONFLICT DO NOTHING`).bind(w,b.projectId,b.providerId,...guard):db.prepare(`UPDATE lg_phone_groups SET provider_id=?,revision=revision+1 WHERE workspace_id=? AND project_id=? AND revision=? AND ${where}`).bind(b.providerId,w,b.projectId,b.revision,...guard);
   }else{
    // Both roles can work leads. Only active sales managers can receive a line.
    // Recheck the membership in the write if the picker predates a role change.
    let assignee=`(? IS NULL OR EXISTS(SELECT 1 FROM lg_operator_grants g
      JOIN lg_members m ON m.workspace_id=g.workspace_id AND m.user_id=g.user_id
      WHERE g.workspace_id=? AND g.user_id=? AND g.project_id=? AND g.active=1
        AND m.status='active' AND m.app_role='manager'))`;
    const lineGuard=[...guard,b.userId,w,b.userId,b.projectId];
    if(b.providerId===telnyxProviderId){
      const garageAgent=b.projectId===garagePhoneDesk?Object.values(garageAgents).find(agent=>'member/'+agent.member===b.userId):undefined;
      const lineReview=isLineReviewAdu(b.projectId,b.userId);
      const aduReserve=aduReserveLines.some(line=>line.extension===b.extension);
      if(aduReserve && b.userId!==null && !lineReview)throw bad();
      const matchingReserve=aduReserve || garageReserveLines.some(line=>line.extension===b.extension)&&garageAgent?.extensions.includes(b.extension);
      assignee+=` AND (?=1 OR EXISTS(SELECT 1 FROM lg_telnyx_pool WHERE workspace_id=? AND extension=?))
        AND (? IS NULL OR (SELECT count(*) FROM lg_phone_lines WHERE workspace_id=? AND provider_id=? AND user_id=?
          AND enabled=1 AND extension<>? AND (?=0 OR extension<>'9706'))<?)`;
      lineGuard.push(+Boolean(matchingReserve),w,b.extension,b.enabled?b.userId:null,w,b.providerId,b.userId,b.extension,
        +Boolean(garageAgent),garageAgent?.extensions.length??(lineReview?5:3));
    }
    change=b.revision===0?db.prepare(`INSERT INTO lg_phone_lines(workspace_id,provider_id,extension,project_id,user_id,enabled) SELECT ?,?,?,?,?,? WHERE ${where} AND ${assignee} ON CONFLICT DO NOTHING`).bind(w,b.providerId,b.extension,b.projectId,b.userId,Number(b.enabled),...lineGuard):db.prepare(`UPDATE lg_phone_lines SET project_id=?,user_id=?,enabled=?,revision=revision+1 WHERE workspace_id=? AND provider_id=? AND extension=? AND revision=? AND ${where} AND ${assignee}`).bind(b.projectId,b.userId,Number(b.enabled),w,b.providerId,b.extension,b.revision,...lineGuard);
   }
  }
 }
 if(!(await change.run()).meta.changes)throw conflict();
 return result({saved:true});
}
