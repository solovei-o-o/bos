import {parser} from '../parse-input.ts'
import {bindRecords} from './private-records.ts'
import type {Space} from '../../lib/messenger.ts'
import { memberEmail,memberKey,ownerGoogleAddress } from './session.ts';
export { sha,memberEmail,memberKey } from './session.ts';
import {assignedBuyingLead} from '../astra-assignment.ts';
import {buyingLead,fullWorkspace, monitoring, projectTeam, position} from '../../lib/team-roles.ts';
import { z } from 'zod';
import { departments, type Department } from '../../lib/team.ts';
import { membershipFence, type ResolvedSiteActor } from '../accounts.ts';
import { RequestDenied, type IdentityEnvironment } from '../identity.ts';

export type TeamEnv = IdentityEnvironment & {
  BOS_UNBOUNDED?:(member:string)=>boolean;
  BOS_INSTALLED?:()=>readonly string[];
  workspaceAssistantSeat?:string;
  AIO_BUYER_PILOT_PRINCIPAL?:string; DB?:D1Database; BUCKET?:R2Bucket; TEAM_GOOGLE_CLIENT_ID?:string; TEAM_GOOGLE_CLIENT_SECRET?:string;
  BOS_BOT_MANAGER?:{
    step:(action:'reserve'|'status')=>Promise<{stage:'available'|'verify'|'create'|'ready'|'expired'|'held'|'unavailable';until?:number;url?:string;handle?:string;id?:number}>
    invoke:(id:number,method:string,args:object)=>Promise<{ok?:boolean;result?:unknown;error_code?:number}>
  };
  BOS_TELEGRAM_BOOTSTRAP?:string; BOS_ICLOUD_OWNER_EMAIL?:string;
  BOS_APPLE_SERVICE_ID?:string; BOS_APPLE_TEAM_ID?:string; BOS_APPLE_KEY_ID?:string; BOS_APPLE_KEY?:string;
  BOS_OPENAI_CLIENT_ID?:string; BOS_OPENAI_CLIENT_SECRET?:string; BOS_OPENAI_AUTH_METHOD?:string;
  BOS_AGENT_STAMP?:(member:string,user:string)=>Promise<string|null>;
  BOS_VERIFY_HOME?:(proof:string,user:string,email:string,issuer?:string)=>Promise<boolean>;
  BOS_OWNER_PIN?:(subject:string,account:string)=>boolean;
  BOS_KEY_SECRET?:string; BOS_CONFIRM_ACTOR?:(id:string,user:string)=>Promise<boolean>;
  // An internal, per-seat proof for provider grants only. A fresh Sites
  // assertion and the one-use OAuth browser proof are still required.
  BOS_SITES_SESSION?:string;
  BOS_SLACK_CLIENT_ID?:string; BOS_SLACK_CLIENT_SECRET?:string; BOS_SLACK_TEAM_ID?:string; BOS_VERIFY_SESSION?:(req:Request)=>Promise<boolean>;
  TEAM_GOOGLE_DOMAIN?:string; TEAM_GOOGLE_OWNER_EMAIL?:string; TEAM_GOOGLE_KEY?:string; TEAM_CHATGPT_SITE?:string;
  // Set only after the authenticated replica bridge has selected an allowed origin.
  ASTRA_MOBILE_ORIGIN?:string;
  ASTRA_OFFICE_SOURCE?:boolean; ASTRA_TEAM_GATEWAY?:string; ASTRA_INTERNAL_REVIEW?:string; ASTRA_CHAT?:Pick<Fetcher,'fetch'>; ASTRA_HISTORY?:Pick<Fetcher,'fetch'>; ASTRA_DAILY?:Pick<Fetcher,'fetch'>; ASTRA_LOCAL?:Pick<Fetcher,'fetch'>; ASTRA_API_KEY?:string; ASTRA_MODEL?:string;
  TEAM_REOWN_PROJECT_ID?:string; ASTRA_DATA_KEY?:string; TEAM_PUSH?:string; TEAM_TRONGRID_KEY?:string; TEAM_ICLOUD_KEY?:string; LEADGEN_CLICKUP_CONFIG?:string;
};
export const fail=(status:number,code:string,message:string)=>new RequestDenied(status,'team_'+code,message);
export const forbidden=()=>fail(403,'access','Немає доступу до цього розділу.');
export const conflict=()=>fail(409,'revision','Запис змінився. Оновіть дані й повторіть дію.');
export const invalid=()=>fail(422,'input','Перевірте заповнені поля.');
export const unavailable=()=>fail(404,'missing','Запис недоступний.');
export const now=()=>new Date().toISOString();
export {privateJson as json} from '../identity.ts';
export const line=(len:number)=>z.string().trim().min(1).max(len).regex(/^[^\p{Cc}]+$/u);
export const body=(len:number)=>z.string().trim().min(1).max(len).refine(v=>!/\p{Cc}/u.test(v.replace(/[\n\r\t]/g,'')));
export const parse=parser(invalid);
export async function input<T>(req:Request,schema:z.ZodType<T>){
  if(req.method!=='POST') throw fail(405,'method','Потрібен POST.');
  return parse(schema,await req.json().catch(()=>null));
}

export function roleDepartment(role:string):Department {
  if(['buying_head','affiliate_manager','affiliate'].includes(role))return 'buying';
  if(role==='devops')return 'tech';
  if(role==='founder_assistant'||role==='project_manager')return 'management';
  if(role==='finance'||role==='tech')return role;
  if(['manager','sales_head','desk_supervisor','shift_lead','supervisor'].includes(role))return 'calls';
  return 'operations';
}
export const defaultReviewer=(role:string)=>['buying_head','sales_head'].includes(role);
type Seat=Pick<ResolvedSiteActor,'appRole'|'membershipRole'|'projectIds'>&Partial<Pick<ResolvedSiteActor,'capabilities'>>;
export function staffAccess(a:Seat,profile?:{department:unknown;approver:unknown}|null){
  const role=a.membershipRole??a.appRole;
  const full=fullWorkspace(a);
  const project=projectTeam(a);
  const requested=profile?.department?parse(z.enum(departments),profile.department):null;
  // A stale chat preference cannot follow a transfer to an unrelated project.
  const allowed=requested&&(!['garage','adu'].includes(requested)||full||project===requested);
  const department=project??(allowed?requested:roleDepartment(role));
  return {department,position:position(a),full,monitor:monitoring(a),
    approver:full||(!monitoring(a)&&(profile?!!profile.approver:defaultReviewer(role)||buyingLead(a))),
    finance:full||a.appRole==='finance',
    buyer:full||['buying_head','affiliate'].includes(a.appRole)};
}
export function domain(env:TeamEnv){
  return (env.TEAM_GOOGLE_DOMAIN||'workspace.invalid').trim().toLowerCase();
}
export function isCompanyEmail(email:string,env:TeamEnv){
  return z.email().safeParse(email).success && email.endsWith('@'+domain(env));
}
export async function context(db:D1Database,actor:ResolvedSiteActor,env:TeamEnv={}){
  const workspace=actor.workspaceId, key=memberKey(actor), owner=actor.appRole==='owner';
  if(!key || actor.role==='supervisor')throw forbidden();
  await actor.validate(db);
  const profile=await db.prepare('SELECT department,approver,revision FROM lg_team_profiles WHERE workspace_id=? AND member_id=?')
    .bind(workspace,key).first<{department:Department;approver:number;revision:number}>();
  const scope=staffAccess(actor,profile);
  const revision=profile?.revision??0;
  const membership=membershipFence(actor);
  const fence={sql:membership.sql+' AND COALESCE((SELECT revision FROM lg_team_profiles WHERE workspace_id=? AND member_id=?),0)=?',
    values:[...membership.values,workspace,key,revision]};
  const endChecks=new Set<()=>Promise<void>>();
  const validate=async()=>{
    await actor.validate(db);
    for(const check of endChecks)await check();
    if(!await db.prepare('SELECT 1 WHERE '+fence.sql).bind(...fence.values).first())throw forbidden();
  };
  const spaces=new Map<string,Space>()
  const assistantFinance=!!env.workspaceAssistantSeat&&env.workspaceAssistantSeat===actor.membershipId&&
    actor.appRole==='worker'&&actor.membershipRole==='project_manager'&&!actor.mobileGrant
  return bindRecords({db,actor,key,workspace,assistantFinance,...scope,owner,revision,fence,validate,endChecks,spaces,name:owner?'Founder':actor.label},env);
}
export type Team=Awaited<ReturnType<typeof context>>;
export function audit(t:Team,action:string,target:string,data:Record<string,unknown>={},changes=1){
  return t.db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
    SELECT ?,?,?,?,?,?,? WHERE changes()=?`).bind(crypto.randomUUID(),t.workspace,t.actor.userId,'team.'+action,target,JSON.stringify(data),now(),changes);
}
export async function staff(req:Request,t:Team,env:TeamEnv){
  if(!t.full)throw forbidden();
  const {db,workspace}=t;
  if(req.method==='GET'){
    const rows=await db.prepare(`SELECT m.id,m.name,m.app_role AS role,m.project_ids_json AS projects,m.email,m.chatgpt_email AS chatgpt ,
      m.revision AS crmRevision,p.department,p.approver,p.revision,p.google_email AS google,
      g.subject IS NOT NULL AS connected FROM lg_members m
      LEFT JOIN lg_team_profiles p ON p.workspace_id=m.workspace_id AND p.member_id=m.id
      LEFT JOIN lg_team_google g ON g.workspace_id=m.workspace_id AND g.member_id=m.id
      WHERE m.workspace_id=? AND m.status='active' ORDER BY m.name`).bind(workspace)
      .all<{id:string;name:string;role:string;projects:string;email:string;chatgpt:string|null;crmRevision:number;department:Department|null;approver:number|null;revision:number|null;google:string|null;connected:number}>();
    const head=await assignedBuyingLead(db,env,workspace);
    return {domain:domain(env),people:rows.results.map(({email,projects,...m})=>{
      const lead=m.id===head&&m.role==='affiliate';
      const role=m.role==='desk_supervisor'?'manager':lead?'buying_head':m.role;
      const project=projectTeam({appRole:role,projectIds:JSON.parse(projects)});
      const fixed=['founder_assistant','devops'].includes(role);
      return {...m,role:lead?'buying_head':m.role,project,department:project??(m.department&&!['garage','adu'].includes(m.department)?m.department:roleDepartment(role)),
        protected:!t.owner&&(fixed||m.id===t.key||role==='admin'),approver:fixed||role!=='project_manager'&&(m.approver===null?defaultReviewer(role):!!m.approver),
        revision:m.revision??0,google:m.revision?m.google:isCompanyEmail(email.toLowerCase(),env)?email.toLowerCase():null}
    })};
  }
  const p=await input(req,z.object({member:line(160),revision:z.number().int().nonnegative(),
    department:z.enum(departments),approver:z.boolean(),google:z.email().toLowerCase().nullable()}).strict());
  if(p.google&&(!isCompanyEmail(p.google,env)||p.google===ownerGoogleAddress(env)||p.google===env.LEADGEN_OWNER_EMAIL?.toLowerCase()))throw invalid();
  const target=await db.prepare("SELECT app_role AS role,project_ids_json AS projects,revision FROM lg_members WHERE workspace_id=? AND id=? AND status='active'")
    .bind(workspace,p.member).first<{role:string;projects:string;revision:number}>();
  if(!target||(!t.owner&&(p.member===t.key||['admin','founder_assistant','devops'].includes(target.role))))throw forbidden();
  const project=projectTeam({appRole:target.role==='desk_supervisor'?'manager':target.role,projectIds:JSON.parse(target.projects)});
  if((project||['garage','adu'].includes(p.department))&&p.department!==project)throw forbidden();
  if(p.approver&&target.role==='project_manager')throw forbidden();
  const previous=await memberEmail(db,workspace,p.member,env);
  const token=now();
  const save=db.prepare(`INSERT INTO lg_team_profiles(workspace_id,member_id,department,approver,google_email,revision,updated_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND revision=?)
    AND ${t.fence.sql} AND COALESCE((SELECT revision FROM lg_team_profiles WHERE workspace_id=? AND member_id=?),0)=?
    AND NOT EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id<>? AND lower(email)=?)
    ON CONFLICT(workspace_id,member_id) DO UPDATE SET department=excluded.department,approver=excluded.approver,
    google_email=excluded.google_email,revision=excluded.revision,updated_at=excluded.updated_at`)
    .bind(workspace,p.member,p.department,Number(p.approver),p.google,p.revision+1,token,workspace,p.member,target.revision,...t.fence.values,workspace,p.member,p.revision,workspace,p.member,p.google);
  const batch=[save,audit(t,'profile',p.member,{department:p.department,approver:p.approver})];
  if(previous!==p.google){
    for(const table of ['lg_team_sessions','lg_team_grants','lg_team_google']){
      batch.push(db.prepare(`DELETE FROM ${table} WHERE workspace_id=? AND member_id=? AND EXISTS(
        SELECT 1 FROM lg_team_profiles WHERE workspace_id=? AND member_id=? AND revision=? AND updated_at=?)`)
        .bind(workspace,p.member,workspace,p.member,p.revision+1,token));
    }
  }
  try{
    const [result]=await db.batch(batch);
    if(!result.meta.changes)throw conflict();
  }catch(e){if(/UNIQUE/.test(String(e)))throw conflict();throw e;}
  return {ok:true};
}
