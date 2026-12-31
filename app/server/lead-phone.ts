import {voiceMomAllowance} from './telnyx.ts';
import {requireOpen} from './voice-release.ts'
import {phoneProjects,projectRoutes,voiceMomTestNumber,type SipEnvironment} from './lead-phone-routes.ts';
export {type SipEnvironment,phoneAvailability} from './lead-phone-routes.ts';
import {dialFingerprint} from './phone-attempt.ts';
import {type browserGateway,browserDial,type RecordedAttempt} from './browser-gateway.ts';
import {prepareShiftDial,registerOutboundAttempt,shiftAttemptFence} from './shift-outbound.ts';
import {usesDeskRotation} from '../lib/telnyx.ts';
import {manualContactSql,noContactWithdrawal} from './manual-contact.ts';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

export const phoneSocketPath = '/api/leadgen/phone/socket';
const dialInput = z.object({
  mode: z.enum(['auto', 'softphone', 'browser']),
  attemptId: z.uuidv4().optional(),
}).strict().refine(input => input.mode !== 'auto' || !input.attemptId);
async function managedDial(projectId: string, gateway: NonNullable<ReturnType<typeof browserGateway>>, digits?: string, attempt?:RecordedAttempt) {
  const params = new URLSearchParams({projectId, extension:gateway.extension});
  return {...await browserDial(gateway,digits,attempt), browserSocketPath:phoneSocketPath+'?'+params.toString()};
}
export async function assignedSocketGateway(db:D1Database,actor:ResolvedSiteActor,env:SipEnvironment,projectId:string,extension:string) {
  if(actor.appRole!=='manager')throw new RequestDenied(403,'phone_forbidden','Доступ к звонкам ограничен.');
  const {gateways}=await projectRoutes(db,actor,env);
  const gateway=gateways.get(projectId);
  const [project]=await phoneProjects(db,actor,projectId);
  if(!project||!gateway||gateway.extension!==extension)throw new RequestDenied(403,'phone_socket_unassigned','Линия не назначена вашему аккаунту.');
  return gateway.wss;
}

async function recordCallAttempt(db: D1Database, actor: ResolvedSiteActor, leadId: string, attemptId: string,
  phone: string, leadQuery: string, leadArgs: Array<string | number | null>, shiftId:string|null,fingerprint:string,reserve?:Awaited<ReturnType<typeof voiceMomAllowance>>) {
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  const requestId = 'phone:' + actor.userId + ':' + attemptId;
  const eligibleLead = `${leadQuery} AND l.phone=? AND p.active=1 AND l.is_test=0
    AND l.confirmation_status<>'rejected' AND ${manualContactSql('l')} AND ${noContactWithdrawal('l')}`;
  const fence=shiftId?shiftAttemptFence:'',fenceArgs=shiftId?[shiftId,requestId]:[];
  const [insert] = await db.batch([
    db.prepare(`INSERT INTO lg_calls (id,workspace_id,lead_id,operator_id,request_id,payload_hash,
      outcome,duration_seconds,note,occurred_at,created_at)
      SELECT ?,l.workspace_id,l.id,?,?,?,'attempted',0,'',?,? ${eligibleLead}${fence}${reserve?' AND ('+reserve.sql+')':''}
      ON CONFLICT (workspace_id,lead_id,request_id) DO NOTHING`)
      .bind(id, actor.userId, requestId, fingerprint, at, at, ...leadArgs, phone,...fenceArgs,...(reserve?.values??[])),
    db.prepare(`UPDATE lg_leads SET first_call_at=?
      WHERE workspace_id=? AND id=? AND (first_call_at IS NULL OR first_call_at>?)
      AND EXISTS (SELECT 1 FROM lg_calls WHERE workspace_id=? AND id=?)`)
      .bind(at, actor.workspaceId, leadId, at, actor.workspaceId, id),
  ]);
  if (insert.meta.changes) return {id,at};
  const existing = await db.prepare(`SELECT c.id,c.occurred_at AS at FROM lg_calls c
    WHERE c.workspace_id=? AND c.lead_id=? AND c.request_id=? AND c.operator_id=? AND c.payload_hash=?
      AND EXISTS (SELECT 1 ${eligibleLead})`)
    .bind(actor.workspaceId,leadId,requestId,actor.userId,fingerprint,...leadArgs,phone).first<{id:string;at:string}>();
  const expiry=existing?Math.floor(Date.parse(existing.at)/1000)+90:0;
  if (!existing||!Number.isFinite(expiry)||expiry<=Math.floor(Date.now()/1000))
    throw new RequestDenied(409, 'phone_unavailable', 'Звонок сейчас недоступен.');
  return existing;
}

export async function handleLeadPhone(request:Request,db:D1Database,actor:ResolvedSiteActor,env:SipEnvironment) {
  const pathname=new URL(request.url).pathname;
  const setup=/^\/api\/(?:admin\/)?leadgen\/phone\/(status|test)$/.exec(pathname);
  const match=/^\/api\/(?:admin\/)?leadgen\/leads\/([^/]+)\/phone$/.exec(pathname);
  if(!setup&&!match)return null;
  if(actor.membershipRole==='desk_supervisor'||!['owner','admin','manager'].includes(actor.appRole))throw new RequestDenied(403,'phone_forbidden','Доступ к звонкам ограничен.');
  if(setup){
    const test=setup[1]==='test';
    if(request.method!==(test?'POST':'GET'))throw new RequestDenied(405,'phone_method','Метод недоступен.');
    const {routes,gateways,blockedRoutes}=await projectRoutes(db,actor,env);
    const routeFor=(id:string)=>routes.get(id)||null;
    if(test){
      await requireOpen(db);
      const data=z.object({projectId:z.string().min(1).max(160),mode:z.enum(['auto','browser']).optional()}).strict().safeParse(await request.json().catch(()=>null));
      if(!data.success)throw new RequestDenied(422,'phone_input','Выберите проект.');
      const [project]=await phoneProjects(db,actor,data.data.projectId);
      if(!project)throw new RequestDenied(404,'phone_project_missing','Проект недоступен.');
      const route=routeFor(project.id),number=voiceMomTestNumber(route);
      if(!route||!number)throw new RequestDenied(409,'phone_test_unavailable','Тестовый номер не настроен для этого проекта.');
      const gateway=gateways.get(project.id);
      if(data.data.mode==='browser'&&!route.wss&&!gateway)throw new RequestDenied(409,'phone_browser_unavailable','Браузерная телефония недоступна.');
      return Response.json({sipUri:'sip:'+number+'@'+route.domain,...(data.data.mode?route:{}),...(data.data.mode&&gateway?await managedDial(project.id,gateway,number):{})},{headers:privateHeaders});
    }
    const projects=await phoneProjects(db,actor);
    return Response.json({projects:projects.map(project=>{
      const route=routeFor(project.id);
      return {...project,...(blockedRoutes.has(project.id)?{reason:blockedRoutes.get(project.id)}:{}),softphoneConfigured:!!route,browserConfigured:!!route?.wss||gateways.has(project.id),testNumber:voiceMomTestNumber(route),...(route?.extensions?.length?{extensions:route.extensions}:{})};
    }),registration:'device_only',recording:false},{headers:privateHeaders});
  }
  if(!match)return null;
  if(!['GET','POST'].includes(request.method))throw new RequestDenied(405,'phone_method','Метод недоступен.');
  const isDial=request.method==='POST';
  if(isDial)await requireOpen(db);
  const input=isDial?dialInput.safeParse(await request.json().catch(()=>null)):null;
  if(input&&!input.success)throw new RequestDenied(422,'phone_input','Выберите способ звонка.');
  const f=membershipFence(actor),manager=actor.appRole==='manager';
  const leadId=decodeURIComponent(match[1]);
  const leadQuery=`FROM lg_leads l JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id
    WHERE l.workspace_id=? AND l.id=? AND ${f.sql}`+
    (manager?` AND l.operator_id IS NOT NULL AND EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=l.workspace_id
      AND g.project_id=l.project_id AND g.user_id=? AND g.active=1)`:'');
  const leadArgs=[actor.workspaceId,leadId,...f.values,...(manager?[actor.userId]:[])];
  const row=await db.prepare(`SELECT l.project_id,l.phone,l.confirmation_status,l.is_test,
    (${manualContactSql('l')} AND ${noContactWithdrawal('l')}) AS manual_allowed,p.active AS project_active ${leadQuery}`)
    .bind(...leadArgs).first<{project_id:string;phone:string;
      confirmation_status:string;is_test:number;manual_allowed:number;project_active:number}>();
  if(!row)throw new RequestDenied(404,'phone_lead_missing','Заявка недоступна.');
  await actor.validate(db);
  const number=parsePhoneNumberFromString(row.phone,'US');
  const {routes,gateways,blockedRoutes}=await projectRoutes(db,actor,env);
  const route=routes.get(row.project_id),gateway=gateways.get(row.project_id);
  const blocked=!row.project_active||row.is_test||!row.manual_allowed||row.confirmation_status==='rejected'||!number?.isValid()||number.country!=='US'||number.ext;
  if(blocked||!route||!number) {
    if(isDial)throw new RequestDenied(409,'phone_unavailable','Звонок сейчас недоступен.');
    return Response.json({enabled:false,reason:blocked?'ineligible':blockedRoutes.get(row.project_id)||'unconfigured'},{headers:privateHeaders});
  }
  // A pending VoiceMOM fallback (or a stale tab) may predate the confirmation.
  let reserve:Awaited<ReturnType<typeof voiceMomAllowance>>|undefined;
  if(isDial&&manager&&usesDeskRotation(row.project_id)){
    reserve=await voiceMomAllowance(db,actor.workspaceId,actor.userId,row.project_id,leadId,new Date(),input?.success?input.data.attemptId:undefined);
    if(input?.success&&input.data.mode!=='auto'&&!input.data.attemptId)throw new RequestDenied(422,'phone_input','Missing attempt ID.');
  }
  if(input?.success && input.data.mode==='browser'&&!route.wss&&!gateway)
    throw new RequestDenied(409,'phone_browser_unavailable','Браузерная телефония недоступна.');
  let shiftCallId:string|null=null;
  let recorded:RecordedAttempt|undefined;
  if(input?.success&&input.data.attemptId){
    const attempt=input.data.attemptId;
    const onShift=await prepareShiftDial(db,actor,row.project_id,attempt);
    const extension=input.data.mode==='browser'&&gateway?gateway.extension:route.extensions?.length===1?route.extensions[0]:null;
    const fingerprint=dialFingerprint('phone:'+actor.userId+':'+attempt,row.phone,input.data.mode,route.domain,gateway?.domain,extension);
    recorded=await recordCallAttempt(db,actor,leadId,attempt,row.phone,leadQuery,leadArgs,onShift,fingerprint,reserve);
    shiftCallId=await registerOutboundAttempt(db,actor,row.project_id,leadId,attempt,number.number,extension,!!onShift);
  }
  const credentials=input?.success&&input.data.mode!=='softphone'&&gateway
    ? await managedDial(row.project_id,gateway,input.data.mode==='browser'?number.number.slice(1):undefined,recorded) : {};
  return Response.json({enabled:true,...(shiftCallId?{shiftCallId}:{}),sipUri:'sip:'+number.number+'@'+route.domain,...route,...credentials},{headers:privateHeaders});
}
