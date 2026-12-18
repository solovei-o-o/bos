import {createHash,randomBytes} from 'node:crypto';
import type { ResolvedSiteActor } from '../accounts.ts';
import type {TeamEnv} from './access.ts';
import {RequestDenied} from '../identity.ts';

export const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
export const memberKey=(actor:ResolvedSiteActor)=>actor.appRole==='owner'?'@owner':actor.membershipId!;
export const ownerGoogleAddress=(env:TeamEnv)=>(env.TEAM_GOOGLE_OWNER_EMAIL||env.LEADGEN_OWNER_EMAIL)?.trim().toLowerCase();
export async function memberEmail(db:D1Database,workspace:string,key:string,env:TeamEnv){
  if(key==='@owner')return ownerGoogleAddress(env);
  return db.prepare(`SELECT lower(CASE WHEN p.member_id IS NULL THEN m.email ELSE p.google_email END) AS email
    FROM lg_members m LEFT JOIN lg_team_profiles p ON p.workspace_id=m.workspace_id AND p.member_id=m.id
    WHERE m.workspace_id=? AND m.id=? AND m.status='active'`).bind(workspace,key).first<string>('email');
}

export const teamCookie='__Host-leadgen_session';
export type LinkedLogin='passkey'|'apple'|'openai';
export type LoginProvider='google'|'chatgpt'|LinkedLogin;
export const age=12*3600;
export function cookieValue(request:Request,name:string) {
  const matches=(request.headers.get('cookie')||'').split(';').map(c=>c.trim()).filter(c=>c.startsWith(name+'='));
  return matches.length===1?matches[0].slice(name.length+1):'';
}
export const cookie=(name:string,value:string,seconds:number)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;
export function teamDigest(request:Request){
  const token=cookieValue(request,teamCookie);
  return /^sso\.[\da-f]{64}$/.test(token)?sha(token):null;
}
const expired=()=>new RequestDenied(401,'team_login_expired','Увійдіть у свій кабінет ще раз.');
export async function openSession(env:TeamEnv,a:ResolvedSiteActor,provider:LoginProvider,subject:string,email:string,tab:string,loginEvent:string=crypto.randomUUID()){
  const db=env.DB!,secret='sso.'+randomBytes(32).toString('hex');
  await a.validate(db);
  await db.batch([
    db.prepare('DELETE FROM lg_team_sessions WHERE expires<=?').bind(Date.now()),
    db.prepare(`INSERT INTO lg_team_sessions(hash,workspace_id,member_id,user_id,revision,provider,expires,email,subject)
      VALUES(?,?,?,?,?,?,?,?,?)`).bind(sha(secret),a.workspaceId,memberKey(a),a.userId,a.membershipRevision??0,provider,Date.now()+age*1000,email,subject),
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      VALUES(?,?,?,?,?,'{}',?)`).bind(loginEvent,a.workspaceId,a.userId,'team.login.'+provider,memberKey(a),new Date().toISOString()),
  ]);
  return cookie(teamCookie+(tab?'-'+tab:''),secret,age);
}

export async function readTeamPrincipal(request:Request,env:TeamEnv){
  return teamSessionByDigest(teamDigest(request),env)
}
// Only use a digest recovered from a server-sealed grant. Never accept one
// in the request body or headers as a substitute for a login cookie.
export async function teamSessionByDigest(digest:string|null,env:TeamEnv){
  if(!digest||!env.DB)return null;
  const read=async(db:D1Database)=>{
    const row=await db.prepare(`SELECT s.workspace_id,s.member_id,s.user_id,s.email,s.provider,s.subject FROM lg_team_sessions s
      LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.id=s.member_id
      LEFT JOIN lg_team_google g ON g.workspace_id=s.workspace_id AND g.member_id=s.member_id
      LEFT JOIN lg_bos_login_keys k ON k.workspace_id=s.workspace_id AND k.seat=s.member_id AND k.provider=s.provider
        AND k.id=s.subject AND k.stamp=s.email
      WHERE s.hash=? AND s.expires>? AND s.workspace_id='leadgen-sites-v1'
      AND ((s.member_id='@owner' AND (s.provider='google' OR k.id IS NOT NULL OR s.email=?) AND EXISTS (SELECT 1 FROM lg_owner_chatgpt_identity pin
          WHERE pin.workspace_id=s.workspace_id AND pin.email=? AND pin.subject=s.user_id)
          AND (s.provider='google' OR k.id IS NOT NULL OR s.subject=s.user_id
            OR (s.provider='chatgpt' AND substr(s.subject,1,4)='bf1.')))
        OR (m.status='active' AND m.revision=s.revision AND m.user_id=s.user_id
          AND (s.provider='google' OR k.id IS NOT NULL OR (m.chatgpt_subject=s.subject AND m.chatgpt_email=s.email))))
      AND (s.provider='chatgpt' OR (k.id IS NOT NULL AND s.provider IN ('apple','openai','passkey')) OR (s.provider='google' AND g.subject=s.subject AND g.email=s.email))`)
      .bind(digest,Date.now(),env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()??'',env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()??'')
      .first<{workspace_id:string;member_id:string;user_id:string;email:string;provider:LoginProvider;subject:string}>();
    if(!row||row.provider==='google'&&await memberEmail(db,row.workspace_id,row.member_id,env)!==row.email)throw expired();
    // Only the isolated replica binds this function. A mapped seat always
    // needs its signed parent verification on the original ChatGPT Site.
    const home=row.provider==='chatgpt'&&row.member_id==='@owner'&&row.subject!==row.user_id
    if(home&&(!row.subject.startsWith('bf1.')||!await env.BOS_VERIFY_HOME?.(row.subject,row.user_id,row.email)))throw expired()
    return {...row,home};
  };
  const row=await read(env.DB),owner=row.member_id==='@owner';
  return {memberId:owner?'owner':row.member_id,userId:row.user_id,ownerEmail:owner?env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase():undefined,
    provider:row.provider,home:row.home,async validate(db:D1Database){
      const next=await read(db)
      if(next.user_id!==row.user_id||next.member_id!==row.member_id||next.provider!==row.provider||next.subject!==row.subject)throw expired()
    }};
}
