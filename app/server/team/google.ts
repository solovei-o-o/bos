import {providerText,providerJson,providerOptions} from './provider.ts';
import {ownerGoogleAddress} from './session.ts';
import { z } from 'zod';
import {createPublicKey,verify} from 'node:crypto';
import {sealValue,unsealValue} from './secrets.ts';
import type {GooglePurpose} from '../../lib/team.ts';
import {crmWorkspaceId,resolveLinkedCredential} from '../accounts.ts';
import {domain,fail,forbidden,isCompanyEmail,memberEmail,memberKey,now,parse,type Team,type TeamEnv} from './access.ts';

const grantScopes={
  docs:['drive.file'],
  calendar:['calendar.events.owned'],
  mirror:['calendar.app.created'],
  mail:['gmail.readonly','gmail.send'],
  directory:['admin.directory.user','admin.directory.user.alias'],
};
export type Purpose=GooglePurpose|'login';
export const googleScopes=(p:Purpose)=>p==='login'?[]:grantScopes[p].map(scope=>'https://www.googleapis.com/auth/'+scope);
export const googleConfigured=(env:TeamEnv)=>!!(env.TEAM_GOOGLE_CLIENT_ID&&env.TEAM_GOOGLE_CLIENT_SECRET);
const readyKey=(env:TeamEnv)=>/^[a-f0-9]{64}$/i.test(env.TEAM_GOOGLE_KEY??'');
export const grantsConfigured=(env:TeamEnv)=>googleConfigured(env)&&readyKey(env);
export const reconnect=()=>fail(409,'reconnect','Під’єднайте корпоративний акаунт Google для цього розділу.');
const providerError=()=>fail(502,'google','Google не підтвердив операцію. Перевірте доступ і спробуйте ще раз.');
const googleDenied=()=>fail(403,'google_identity','Не вдалося підтвердити робочий обліковий запис.');
export async function exchange(env:TeamEnv,params:Record<string,string>){
  if(!googleConfigured(env))throw reconnect();
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',...providerOptions,signal:AbortSignal.timeout(12000),
    body:new URLSearchParams({...params,client_id:env.TEAM_GOOGLE_CLIENT_ID!,client_secret:env.TEAM_GOOGLE_CLIENT_SECRET!})});
  if(!response.ok)throw reconnect();
  return parse(z.object({access_token:z.string().min(1),id_token:z.string().optional(),scope:z.string().optional(),
    refresh_token:z.string().optional(),expires_in:z.number().positive()}),await providerJson(response));
}
function decode(segment:string){
  try{return JSON.parse(Buffer.from(segment,'base64url').toString('utf8')) as unknown;}catch{throw googleDenied();}
}
export async function verifyGoogle(token:string,env:TeamEnv,nonce:string){
  const [head,payload,sig,extra]=token.split('.');
  if(!head||!payload||!sig||extra!==undefined||token.length>16000)throw googleDenied();
  const header=parse(z.object({alg:z.literal('RS256'),kid:z.string().min(1)}),decode(head));
  const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{...providerOptions,signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw providerError();
  const {keys}=parse(z.object({keys:z.array(z.object({kid:z.string(),use:z.string(),alg:z.string(),kty:z.string(),n:z.string(),e:z.string()}))}),await providerJson(response));
  const jwk=keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&k.use==='sig'&&k.alg==='RS256');
  if(!jwk||!verify('RSA-SHA256',Buffer.from(head+'.'+payload),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(sig,'base64url')))throw googleDenied();
  const claims=parse(z.object({iss:z.enum(['https://accounts.google.com','accounts.google.com']),
    aud:z.string(),azp:z.string().optional(),exp:z.number(),iat:z.number(),nonce:z.string(),email:z.email().toLowerCase(),
    email_verified:z.literal(true),hd:z.string(),sub:z.string().min(1).max(256)}),decode(payload));
  const time=Date.now()/1000;
  if(claims.aud!==env.TEAM_GOOGLE_CLIENT_ID||claims.azp&&claims.azp!==claims.aud||claims.exp<=time||claims.iat>time+60
    ||claims.iat<time-900||claims.nonce!==nonce||claims.hd.toLowerCase()!==domain(env)||!isCompanyEmail(claims.email,env))throw googleDenied();
  return claims;
}

// Login is never a provisioning event. The existing CRM member and projects remain authoritative.
export async function googleActor(env:TeamEnv,email:string,sub:string,expected?:string|null){
  const db=env.DB!,workspace=crmWorkspaceId;
  const pinEmail=env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase();
  if(!pinEmail||!isCompanyEmail(email,env))throw googleDenied();
  const owner=email===ownerGoogleAddress(env);
  const memberRows=await db.prepare(`SELECT m.id,m.user_id FROM lg_members m LEFT JOIN lg_team_profiles p
      ON p.workspace_id=m.workspace_id AND p.member_id=m.id WHERE m.workspace_id=? AND m.status='active' AND m.user_id IS NOT NULL
      AND lower(CASE WHEN p.member_id IS NULL THEN m.email ELSE p.google_email END)=? LIMIT 2`)
    .bind(workspace,email).all<{id:string;user_id:string}>();
  if(owner?memberRows.results.length!==0:memberRows.results.length!==1||email===pinEmail)throw googleDenied();
  // When the CRM owner uses a personal login, a different corporate address must
  // first be linked from an authenticated owner session. A config change alone
  // must never elevate an employee signing in with Google.
  if(owner&&email!==pinEmail&&(expected!=='@owner'||!!env.BOS_OWNER_PIN)){
    if(!await db.prepare("SELECT 1 FROM lg_team_google WHERE workspace_id=? AND member_id='@owner' AND email=? AND subject=?")
      .bind(workspace,email,sub).first())throw googleDenied();
  }
  const row=owner?await db.prepare("SELECT '@owner' AS id,subject AS user_id FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?")
    .bind(workspace,pinEmail).first<{id:string;user_id:string}>():memberRows.results[0];
  if(!row||expected&&row.id!==expected)throw googleDenied();
  await db.prepare(`INSERT INTO lg_team_google(workspace_id,member_id,email,subject,created_at)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM lg_team_provider_state
      WHERE workspace_id=? AND member_id=? AND provider='google' AND disconnected=1) ON CONFLICT DO NOTHING`)
    .bind(workspace,row.id,email,sub,now(),workspace,row.id).run();
  const validate=async(current:D1Database)=>{
    const pin=await current.prepare('SELECT 1 FROM lg_team_google WHERE workspace_id=? AND member_id=? AND subject=? AND email=?')
      .bind(workspace,row.id,sub,email).first();
    if(!pin||await memberEmail(current,workspace,row.id,env)!==email)throw googleDenied();
  };
  await validate(db);
  const actor=await resolveLinkedCredential(env,{memberId:owner?'owner':row.id,userId:row.user_id,ownerEmail:owner?pinEmail:undefined,validate});
  actor.authMethod='google';
  return actor;
}

type Token={access:string;refresh:string;expires:number};
function additional(env:TeamEnv,key:string,purpose:GooglePurpose,sub:string){
  if(!readyKey(env))throw reconnect();
  return Buffer.from(JSON.stringify([crmWorkspaceId,key,purpose,sub,env.TEAM_GOOGLE_CLIENT_ID]));
}
function seal(env:TeamEnv,aad:Buffer,token:Token){
  return sealValue(env.TEAM_GOOGLE_KEY!,aad,token);
}
function open(env:TeamEnv,aad:Buffer,sealed:string):Token{
  try{return unsealValue(env.TEAM_GOOGLE_KEY!,aad,sealed) as Token;}
  catch{throw reconnect();}
}
export async function saveGrant(env:TeamEnv,key:string,purpose:GooglePurpose,sub:string,token:Awaited<ReturnType<typeof exchange>>){
  const scopes=new Set(token.scope?.split(' '));
  if(!googleScopes(purpose).every(s=>scopes.has(s)))throw googleDenied();
  const aad=additional(env,key,purpose,sub);
  // Google sometimes omits a refresh token on renewed consent. Never
  // carry a refresh grant across principals, purposes, clients or revocation.
  let refresh=token.refresh_token;
  let previous:string|null=null;
  if(!refresh){
    previous=await env.DB!.prepare('SELECT sealed FROM lg_team_grants WHERE workspace_id=? AND member_id=? AND purpose=? AND subject=?')
      .bind(crmWorkspaceId,key,purpose,sub).first<string>('sealed');
    if(!previous)throw googleDenied();
    refresh=open(env,aad,previous).refresh;
  }
  if(!refresh)throw googleDenied();
  const sealed=seal(env,aad,{access:token.access_token,refresh,expires:Date.now()+token.expires_in*1000});
  const result=await env.DB!.prepare(`INSERT INTO lg_team_grants(workspace_id,member_id,purpose,subject,sealed,created_at)
    SELECT workspace_id,member_id,?,subject,?,? FROM lg_team_google WHERE workspace_id=? AND member_id=? AND subject=?
    AND (member_id='@owner' OR EXISTS (SELECT 1 FROM lg_members m WHERE m.workspace_id=lg_team_google.workspace_id
        AND m.id=lg_team_google.member_id AND m.status='active'
        AND (?<>'directory' OR m.app_role IN ('devops','founder_assistant'))))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_team_grants old WHERE old.workspace_id=lg_team_google.workspace_id
      AND old.member_id=lg_team_google.member_id AND old.purpose=? AND old.subject=lg_team_google.subject AND old.sealed=?))
    ON CONFLICT(workspace_id,member_id,purpose) DO UPDATE SET subject=excluded.subject,sealed=excluded.sealed,created_at=excluded.created_at`)
    .bind(purpose,sealed,now(),crmWorkspaceId,key,sub,purpose,previous,purpose,previous).run();
  if(!result.meta.changes)throw googleDenied();
}
// A Drive grant may be valid even when the project has not enabled the
// Docs API. Never mistake a denied file ACL for an unavailable editor.
async function disabledEditor(response:Response){
  const detail=await providerJson(new Response(response.body,{status:200}),32_768).catch(()=>null)
  const err=z.object({error:z.object({
    details:z.array(z.object({reason:z.string().optional(),metadata:z.object({service:z.string().optional()}).optional()})).optional(),
    errors:z.array(z.object({reason:z.string().optional()})).optional()
  })}).safeParse(detail)
  return err.success&&(err.data.error.details?.some(x=>x.reason==='SERVICE_DISABLED'&&x.metadata?.service==='docs.googleapis.com')
    ||err.data.error.errors?.some(x=>x.reason==='accessNotConfigured'))
}
export async function grant(t:Team,env:TeamEnv,purpose:GooglePurpose,beforeWrite?:()=>void){
  if(purpose==='directory'&&!t.full)throw forbidden();
  const {db,key,workspace}=t;
  const email=await memberEmail(db,workspace,key,env);
  if(!email||!isCompanyEmail(email,env))throw reconnect();
  const record=await db.prepare(`SELECT r.subject,r.sealed,r.created_at AS issued FROM lg_team_grants r JOIN lg_team_google g
    ON g.workspace_id=r.workspace_id AND g.member_id=r.member_id AND g.subject=r.subject
    WHERE r.workspace_id=? AND r.member_id=? AND r.purpose=? AND g.email=?`)
    .bind(workspace,key,purpose,email).first<{subject:string;sealed:string;issued:string}>();
  if(!record)throw reconnect();
  t.endChecks.add(async()=>{
    const alive=await db.prepare(`SELECT 1 FROM lg_team_grants WHERE workspace_id=? AND member_id=? AND purpose=?
      AND subject=? AND created_at=?`).bind(workspace,key,purpose,record.subject,record.issued).first();
    if(!alive)throw reconnect();
  });
  const aad=additional(env,key,purpose,record.subject);
  const token=open(env,aad,record.sealed);
  if(token.expires<Date.now()+60000){
    const fresh=await exchange(env,{grant_type:'refresh_token',refresh_token:token.refresh});
    token.access=fresh.access_token;token.expires=Date.now()+fresh.expires_in*1000;
    if(fresh.refresh_token)token.refresh=fresh.refresh_token;
    await db.prepare('UPDATE lg_team_grants SET sealed=? WHERE workspace_id=? AND member_id=? AND purpose=? AND sealed=?')
      .bind(seal(env,aad,token),workspace,key,purpose,record.sealed).run();
  }
  const root={docs:'https://www.googleapis.com/drive/v3',mail:'https://gmail.googleapis.com/gmail/v1/users/me',directory:'https://admin.googleapis.com/admin/directory/v1',
    calendar:'https://www.googleapis.com/calendar/v3/calendars/primary',mirror:'https://www.googleapis.com/calendar/v3/calendars'}[purpose];
  return {email,subject:record.subject,issued:record.issued,async call(path:string,method='GET',data?:unknown,etag?:string){
    // A caller can atomically recheck a specific CRM record and reserve its
    // idempotency key after validation, immediately before the provider call.
    if(method!=='GET'){await t.validate();beforeWrite?.()}
    const editor=purpose==='docs'&&path.startsWith('/documents/')
    const preview=purpose==='docs'&&method==='GET'&&/^\/files\/[\w-]+\/export\?mimeType=text%2Fplain$/.test(path)
    const media=purpose==='docs'&&method==='POST'&&path.startsWith('/files?uploadType=multipart&')&&data instanceof Blob&&data.type.startsWith('multipart/related;')
    const base=editor?'https://docs.googleapis.com/v1':media?'https://www.googleapis.com/upload/drive/v3':root;
    const response=await fetch(base+path,{method,...providerOptions,signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer '+token.access,'Content-Type':media?data.type:'application/json',...(etag?{'If-Match':etag}:{})},
      ...(data?{body:media?data:JSON.stringify(data)}:{})});
    if(response.status===401)throw reconnect();
    if(purpose==='docs'&&response.status===400&&method==='POST'&&path.endsWith(':batchUpdate'))
      throw fail(409,'docs_changed','Перевірте останню версію документа в Google. Ваша правка залишилася в чернетці.');
    if(purpose==='docs'&&response.status===404)throw fail(404,'docs_removed','Google більше не надає доступу до цього документа.');
    if(response.status===403&&editor&&method==='GET'&&await disabledEditor(response))
      throw fail(503,'docs_api','Google Docs API не ввімкнено. Доступний перегляд через Диск.');
    if(response.status===403)throw fail(403,'google_access','Google відхилив дію. Перевірте дозволи та роль у Google Workspace.');
    if(response.status===412)throw fail(409,'update','Зміни в Google ще не завантажено. Оновіть календар.');
    if(response.status===409)throw fail(409,'exists','Такий запис уже є в Google.');
    if(!response.ok)throw providerError();
    if(response.status===204||method==='DELETE'){await response.body?.cancel();return {};}
    if(preview){
      if(!/^text\/plain\b/i.test(response.headers.get('content-type')??''))throw providerError()
      return providerText(response,1_000_000)
    }
    return providerJson(response,4_000_000);
  }};
}
export async function connections(t:Team,env:TeamEnv){
  const email=await memberEmail(t.db,t.workspace,memberKey(t.actor),env);
  const permitted=!!email&&isCompanyEmail(email,env);
  const rows=await t.db.prepare(`SELECT r.purpose FROM lg_team_grants r JOIN lg_team_google g ON g.workspace_id=r.workspace_id
    AND g.member_id=r.member_id AND g.subject=r.subject WHERE g.email=? AND r.workspace_id=? AND r.member_id=?`)
    .bind(email??'',t.workspace,t.key).all<{purpose:GooglePurpose}>();
  return {email:permitted?email:null,configured:grantsConfigured(env),connected:rows.results.map(r=>r.purpose)};
}
