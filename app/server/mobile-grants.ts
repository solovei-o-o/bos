import {createHash, randomBytes} from 'node:crypto';
import {crmWorkspaceId, resolveLinkedCredential, resolveSiteActor, type AccountEnvironment, type ResolvedSiteActor} from './accounts.ts';
import {passwordSessionDigest} from './password-auth.ts';
import {authorizeMutation, boundMutationBody, privateHeaders, readNativeSiteIdentity, RequestDenied} from './identity.ts';

export type MobileEnvironment = AccountEnvironment & {DOT_MOBILE_TRUSTED_ORIGIN?:string; DOT_SITE_OWNER_EMAIL_SHA256?:string};
type Grant = {
  id:string; workspace_id:string; member_id:string; user_id:string; role:string; member_revision:number|null;
  credential_version:string; subject_hash:string; origin:string; created_at:string; owner_email:string|null;
};
const expiresIn = 10 * 60_000;
const fail = () => new RequestDenied(403, 'dot_pair_required', 'Для підключення використайте одноразовий код або активуйте попередній дозвіл власника через Dot у ChatGPT. Код доступний на /dot-connect.');
const hash = (type:string,value:string) => createHash('sha256').update(type+'\x00'+value).digest('hex');
export function trustedMobileOrigin(env:MobileEnvironment,url:URL) {
  const origin = env.DOT_MOBILE_TRUSTED_ORIGIN;
  return url.protocol==='https:' && url.hostname.endsWith('.chatgpt.site') &&
    url.origin===origin && origin===env.LEADGEN_SITE_ORIGIN;
}
function store(env:MobileEnvironment) {
  if (!env.DB) throw new RequestDenied(503,'dot_storage','Сховище Dot недоступне.');
  return env.DB;
}
export function siteSubject(request:Request,env:MobileEnvironment) {
  const url=new URL(request.url);
  if (!trustedMobileOrigin(env,url) || url.pathname!=='/mcp' || request.method!=='POST') throw fail();
  const from = request.headers.get('origin'), site = request.headers.get('sec-fetch-site');
  if (site && !['same-origin','none'].includes(site) || from && from!==url.origin && from!=='https://chatgpt.com') throw fail();
  const identity=readNativeSiteIdentity(request,env);
  return hash('sites-dot-subject',url.origin+'\x00'+identity.userId);
}
// Both redemption and subsequent calls require the same enabled credential, role and membership revision.
const credentialsJoin = `JOIN lg_password_credentials c ON c.workspace_id=g.workspace_id
  AND c.member_id=g.member_id AND c.version=g.credential_version
  LEFT JOIN lg_members m ON m.workspace_id=g.workspace_id AND m.id=g.member_id`;
const currentAccount = `((g.member_id='owner' AND g.role='owner' AND c.owner_user_id=g.user_id AND c.owner_email=? AND EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity pin WHERE pin.workspace_id=g.workspace_id AND pin.email=c.owner_email AND pin.subject=g.user_id))
  OR (g.member_id!='owner' AND m.status='active' AND m.user_id=g.user_id AND m.app_role=g.role AND m.app_role NOT IN ('supervisor','shift_lead')
    AND m.revision=g.member_revision))`;
export async function redeemPairing(request:Request,env:MobileEnvironment,input:{code?:string;claimSiteOwner?:boolean}) {
  const subject=siteSubject(request,env),db=store(env),origin=new URL(request.url).origin;
  const ownerClaim=input.claimSiteOwner===true && !input.code;
  let codeHash:string;
  if(ownerClaim){
    const email=readNativeSiteIdentity(request,env).email;
    const digest=createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
    if(digest!==env.DOT_SITE_OWNER_EMAIL_SHA256)throw fail();
    codeHash=hash('sites-dot-owner-preapproval',origin+'\x00'+digest);
  }else{
    if(input.claimSiteOwner!==undefined || !input.code || !/^DOT-[a-zA-Z0-9_-]{32}$/.test(input.code))throw fail();
    codeHash=hash('sites-dot-pair',input.code);
  }
  const grantId=crypto.randomUUID(),at=new Date().toISOString();
  const inserted = await db.batch([
    db.prepare(`INSERT INTO lg_mobile_dot_grants
      (id,workspace_id,member_id,user_id,role,member_revision,credential_version,origin,subject_hash,created_at)
      SELECT ?,g.workspace_id,g.member_id,g.user_id,g.role,g.member_revision,g.credential_version,g.origin,?,?
      FROM lg_mobile_dot_pairing g ${credentialsJoin}
      WHERE g.workspace_id=? AND g.origin=? AND g.code_hash=? AND g.purpose=? AND (g.purpose='code' OR (g.member_id='owner' AND g.role='owner')) AND g.expires_at>? AND ${currentAccount}
      ON CONFLICT DO NOTHING`).bind(grantId,subject,at,crmWorkspaceId,origin,codeHash,ownerClaim?'site_owner':'code',Date.now(),env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()??''),
    db.prepare('DELETE FROM lg_mobile_dot_pairing WHERE code_hash=? AND EXISTS(SELECT 1 FROM lg_mobile_dot_grants WHERE id=?)').bind(codeHash,grantId),
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,workspace_id,user_id,'dot.paired',member_id,'{}',? FROM lg_mobile_dot_grants WHERE id=?`).bind(crypto.randomUUID(),at,grantId),
  ]);
  if (inserted[0].meta.changes!==1) throw fail();
  return {linked:true, next:'dot_mobile_brief'};
}
export async function mobileActor(request:Request,env:MobileEnvironment):Promise<ResolvedSiteActor> {
  const sub=siteSubject(request,env),origin=new URL(request.url).origin,db=store(env);
  const lookup=(database:D1Database) => database.prepare(`SELECT g.*,c.owner_email FROM lg_mobile_dot_grants g ${credentialsJoin}
    WHERE g.workspace_id=? AND g.origin=? AND g.subject_hash=? AND ${currentAccount}`).bind(crmWorkspaceId,origin,sub,env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()??'').first<Grant>();
  const g=await lookup(db);if(!g) throw fail();
  const principal={memberId:g.member_id,userId:g.user_id,ownerEmail:g.owner_email??undefined,
    async validate(database:D1Database){if((await lookup(database))?.id!==g.id) throw fail();}};
  const actor=await resolveLinkedCredential(env,principal);
  if(actor.workspaceId!==g.workspace_id || (actor.membershipRole??actor.appRole)!==g.role) throw fail();
  return {...actor,authMethod:'chatgpt',mobileGrant:{id:g.id,subjectHash:sub,origin}};
}
export async function passwordActor(request:Request,env:MobileEnvironment) {
  if(!trustedMobileOrigin(env,new URL(request.url)))throw new RequestDenied(503,'dot_host_unconfigured','Підключення доступне на корпоративному ChatGPT Site.');
  // Identity headers represent a Sites subject, never the password proof required for enrollment.
  const headers=new Headers(request.headers);
  for(const key of Array.from(headers.keys()))if(key.startsWith('oai-authenticated-'))headers.delete(key);
  const actor=await resolveSiteActor(new Request(request.url,{headers}),env);
  if(actor.authMethod!=='password')throw fail();
  return actor;
}
export async function readMobilePairing(env:MobileEnvironment,actor:ResolvedSiteActor,origin:string) {
  const params=[actor.workspaceId,actor.membershipId??'owner'] as const;
  const row=await store(env).prepare(`SELECT g.created_at AS linkedAt, EXISTS(SELECT 1 FROM lg_mobile_dot_grants g ${credentialsJoin}
    WHERE g.workspace_id=? AND g.member_id=? AND g.origin=? AND ${currentAccount}) AS active
    FROM lg_mobile_dot_grants g WHERE g.workspace_id=? AND g.member_id=?`)
    .bind(...params,origin,env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()??'',...params).first<{linkedAt:string;active:number}>();
  return {linkedAt:row?.linkedAt??null,active:row?.active===1};
}
export async function pairingApi(request:Request,env:MobileEnvironment,actor:ResolvedSiteActor) {
  const db=store(env),member=actor.membershipId??'owner',origin=new URL(request.url).origin;
  const params=[actor.workspaceId,member] as const;
  const session=passwordSessionDigest(request);
  const sessionValid=`EXISTS(SELECT 1 FROM lg_password_sessions s JOIN lg_password_credentials c
    ON s.workspace_id=c.workspace_id AND s.member_id=c.member_id AND s.version=c.version
    WHERE s.workspace_id=? AND s.member_id=? AND s.token_hash=? AND s.expires_at>?)`;
  const sessionParams=[...params,session,Date.now()] as const;
  await actor.validate(db);
  if(request.method==='GET'){
    return Response.json({role:actor.appRole,...await readMobilePairing(env,actor,origin)},{headers:privateHeaders});
  }
  if(request.method!=='POST')throw new RequestDenied(405,'dot_method','Використайте POST.');
  authorizeMutation(request,env);
  const body=await (await boundMutationBody(request,1024)).json().catch(()=>null) as {action?:unknown}|null;
  if(!body||Object.keys(body).length!==1)throw new RequestDenied(422,'dot_input','Оберіть дію.');
  if(body.action==='revoke'){
    const now=new Date().toISOString();
    await db.batch([db.prepare('DELETE FROM lg_mobile_dot_pairing WHERE workspace_id=? AND member_id=? AND '+sessionValid).bind(...params,...sessionParams),
      db.prepare('DELETE FROM lg_mobile_dot_grants WHERE workspace_id=? AND member_id=? AND '+sessionValid).bind(...params,...sessionParams),
      db.prepare("INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at) SELECT ?,?,?,'dot.revoked',?,'{}',? WHERE "+sessionValid)
        .bind(crypto.randomUUID(),actor.workspaceId,actor.userId,member,now,...sessionParams)]);
    await actor.validate(db);
    return Response.json({linked:false},{headers:privateHeaders});
  }
  const preauthorize=body.action==='authorize_site_owner';
  if(preauthorize && (actor.appRole!=='owner'||member!=='owner'||!/^[0-9a-f]{64}$/.test(env.DOT_SITE_OWNER_EMAIL_SHA256??'')))throw fail();
  if(body.action!=='issue' && !preauthorize)throw new RequestDenied(422,'dot_input','Оберіть дію.');
  const code='DOT-'+randomBytes(24).toString('base64url'),expiresAt=Date.now()+(preauthorize?72*3600_000:expiresIn);
  const codeHash=preauthorize?hash('sites-dot-owner-preapproval',origin+'\x00'+env.DOT_SITE_OWNER_EMAIL_SHA256):hash('sites-dot-pair',code);
  const out=await db.batch([
    db.prepare('DELETE FROM lg_mobile_dot_pairing WHERE expires_at<=?').bind(Date.now()),
    db.prepare(`INSERT INTO lg_mobile_dot_pairing(workspace_id,member_id,user_id,role,credential_version,member_revision,origin,purpose,code_hash,expires_at)
      SELECT c.workspace_id,c.member_id,?,?,c.version,?,?,?,?,? FROM lg_password_credentials c
      WHERE c.workspace_id=? AND c.member_id=? AND EXISTS(SELECT 1 FROM lg_password_sessions s WHERE s.workspace_id=c.workspace_id AND s.member_id=c.member_id AND s.version=c.version AND s.token_hash=? AND s.expires_at>?) AND NOT EXISTS(SELECT 1 FROM lg_mobile_dot_grants WHERE workspace_id=? AND member_id=?)
      ON CONFLICT(workspace_id,member_id) DO UPDATE SET user_id=excluded.user_id,role=excluded.role,credential_version=excluded.credential_version,
      member_revision=excluded.member_revision,origin=excluded.origin,purpose=excluded.purpose,code_hash=excluded.code_hash,expires_at=excluded.expires_at`)
      .bind(actor.userId,actor.membershipRole??actor.appRole,actor.membershipRevision??null,origin,preauthorize?'site_owner':'code',codeHash,expiresAt,...params,passwordSessionDigest(request),Date.now(),...params),
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,workspace_id,user_id,?,member_id,'{}',? FROM lg_mobile_dot_pairing WHERE workspace_id=? AND member_id=? AND code_hash=? AND expires_at=? AND ${sessionValid}`)
      .bind(crypto.randomUUID(),preauthorize?'dot.owner_preapproved':'dot.code_issued',new Date().toISOString(),...params,codeHash,expiresAt,...sessionParams),
  ]);
  if(out[1].meta.changes!==1)throw new RequestDenied(409,'dot_already_linked','Спочатку відкличте попереднє підключення.');
  await actor.validate(db);
  return Response.json({...(preauthorize?{claimSiteOwner:true}:{code}),expiresAt:new Date(expiresAt).toISOString()},{headers:privateHeaders});
}
