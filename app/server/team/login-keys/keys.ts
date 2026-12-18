import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import {crmWorkspaceId,resolveLinkedCredential,type ResolvedSiteActor} from '../../accounts.ts'
import {age,cookieValue,memberKey,openSession,sha,teamCookie,type LinkedLogin} from '../session.ts'
import {conflict,fail,forbidden,now,parse,type TeamEnv} from '../access.ts'
import {authenticate,hasKey,seal,unpack} from '../sealed.ts'

export const denial=()=>fail(401,'key','Не вдалося підтвердити вхід. Спробуйте ще раз.')
export const random=()=>randomBytes(32).toString('base64url')
export type KeyRow={id:string;seat:string;stamp:string;provider:LinkedLogin;reference:string;box:string;created_at:number;last_use:number|null;counter:number}
const identity=z.object({label:z.string().max(180),rp:z.string().max(256),
  credential:z.object({id:z.string(),publicKey:z.string(),handle:z.string(),backed:z.boolean(),multi:z.boolean()}).optional()})
export type Data=z.infer<typeof identity>
const context=(r:Pick<KeyRow,'seat'|'stamp'|'id'|'provider'|'reference'>)=>['login/v1',crmWorkspaceId,r.seat,r.stamp,r.id,r.provider,r.reference]
export const idFor=(env:TeamEnv,provider:LinkedLogin,rp:string,sub:string)=>authenticate(env,['account',crmWorkspaceId,provider],JSON.stringify([rp,sub]))
export const stamp=(a:ResolvedSiteActor)=>sha(JSON.stringify([a.workspaceId,memberKey(a),a.userId,a.appRole==='owner'?a.email:null]))
// Only the standalone installer can propose a brand-new scoped member.
// The key is committed together with the validated invitation and membership.
export function initialOpenAIKey(env:TeamEnv,seat:string,userId:string,rp:string,reference:string):KeyRow{
  if(!z.uuid().safeParse(seat).success||userId!=='member/'+seat||rp.length>256)throw forbidden()
  const id=crypto.randomUUID()
  const tag=sha(JSON.stringify([crmWorkspaceId,seat,userId,null]))
  const fields={seat,stamp:tag,id,provider:'openai' as const,reference}
  const box=seal(env,context(fields),JSON.stringify({label:'ChatGPT',rp}))
  return {...fields,box,created_at:Date.now(),last_use:null,counter:0}
}
export const decodeKey=(env:TeamEnv,row:KeyRow)=>parse(identity,JSON.parse(unpack(env,context(row),row.box)))
export const supported=(env:TeamEnv,url:URL)=>!!env.DB&&hasKey(env)&&url.protocol==='https:'&&
  [env.LEADGEN_CUSTOM_ORIGIN,env.LEADGEN_SITE_ORIGIN].includes(url.origin)&&
  !url.username&&!url.password&&/^[a-z0-9.-]+$/.test(url.hostname)&&!/^[\d.]+$/.test(url.hostname)
export const digest=(req:Request)=>sha(cookieValue(req,teamCookie))
export async function recent(req:Request,db:D1Database,a:ResolvedSiteActor){
  const token=cookieValue(req,teamCookie)
  if(!token||a.mobileGrant)return false
  const until=await db.prepare(`SELECT expires FROM lg_team_sessions WHERE hash=? AND workspace_id=? AND member_id=? AND user_id=?
    UNION ALL SELECT expires_at FROM lg_password_sessions WHERE token_hash=? AND workspace_id=? AND member_id=? LIMIT 1`)
    .bind(sha(token),a.workspaceId,memberKey(a),a.userId,sha(token),a.workspaceId,a.appRole==='owner'?'owner':memberKey(a))
    .first<number>('expires')
  const ageMs=until?Date.now()+age*1000-until:Infinity
  return ageMs>=-30000&&ageMs<=10*60000
}
export async function stepUp(req:Request,db:D1Database,a:ResolvedSiteActor){
  await a.validate(db)
  if(!await recent(req,db,a))throw fail(403,'recent','Для керування входом увійдіть знову на цьому пристрої.')
}
export async function list(env:TeamEnv,a:ResolvedSiteActor){
  const {results}=await env.DB!.prepare('SELECT * FROM lg_bos_login_keys WHERE workspace_id=? AND seat=? AND stamp=? ORDER BY created_at DESC')
    .bind(a.workspaceId,memberKey(a),stamp(a)).all<KeyRow>()
  return results.map(r=>({...r,data:decodeKey(env,r)}))
}
const log=(db:D1Database,a:ResolvedSiteActor,action:string,id:string)=>db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
  SELECT ?,?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),a.workspaceId,a.userId,'team.'+action,id,'{}',now())
export async function enroll(env:TeamEnv,a:ResolvedSiteActor,provider:LinkedLogin,reference:string,data:Data,counter=0){
  const db=env.DB!,seat=memberKey(a),id=crypto.randomUUID(),tag=stamp(a),at=Date.now()
  const box=seal(env,context({seat,id,stamp:tag,provider,reference}),JSON.stringify(data))
  await a.validate(db)
  const [r]=await db.batch([db.prepare(`INSERT INTO lg_bos_login_keys(workspace_id,id,seat,stamp,provider,reference,box,created_at,counter)
    SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM lg_bos_login_keys WHERE workspace_id=? AND seat=? AND stamp=? AND provider=?)<?
    AND ((?='@owner' AND EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND subject=? AND email=?))
      OR EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND user_id=? AND status='active' AND revision=?))
    ON CONFLICT DO NOTHING`).bind(a.workspaceId,id,seat,tag,provider,reference,box,at,counter,
      a.workspaceId,seat,tag,provider,provider==='passkey'?12:1,seat,a.workspaceId,a.userId,a.email??'',
      a.workspaceId,seat,a.userId,a.membershipRevision??0),log(db,a,provider+'.add',id)])
  if(!r.meta.changes)throw conflict()
  return id
}
export async function remove(req:Request,env:TeamEnv,a:ResolvedSiteActor,id:string){
  const db=env.DB!
  await stepUp(req,db,a)
  const item=(await list(env,a)).find(i=>i.id===id)
  if(!item)throw forbidden()
  const [r]=await db.batch([db.prepare(`DELETE FROM lg_bos_login_keys WHERE workspace_id=? AND seat=? AND stamp=? AND id=?
    AND NOT EXISTS(SELECT 1 FROM lg_team_sessions WHERE hash=? AND provider=? AND subject=?)`)
    .bind(a.workspaceId,item.seat,item.stamp,id,digest(req),item.provider,id),log(db,a,item.provider+'.remove',id)])
  if(!r.meta.changes)throw conflict()
  return {ok:true}
}
export async function find(env:TeamEnv,provider:LinkedLogin,rp:string,sub:string){
  const reference=idFor(env,provider,rp,sub)
  const row=await env.DB!.prepare('SELECT * FROM lg_bos_login_keys WHERE workspace_id=? AND provider=? AND reference=?')
    .bind(crmWorkspaceId,provider,reference).first<KeyRow>()
  if(!row)throw denial()
  const data=decodeKey(env,row)
  if(data.rp!==rp)throw denial()
  return {row,data}
}
export async function loginAs(env:TeamEnv,row:KeyRow,counter:number,tab=''){
  const db=env.DB!,owner=row.seat==='@owner',ownerEmail=env.LEADGEN_OWNER_EMAIL?.trim().toLowerCase(),w=crmWorkspaceId
  const memberId=owner?'owner':row.seat
  const userId=await (owner?db.prepare('SELECT subject AS sub FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?').bind(w,ownerEmail??''):
    db.prepare("SELECT user_id AS sub FROM lg_members WHERE workspace_id=? AND id=? AND status='active'").bind(w,row.seat)).first<string>('sub')
  if(!userId||env.BOS_CONFIRM_ACTOR&&!await env.BOS_CONFIRM_ACTOR(memberId,userId))throw denial()
  const a=await resolveLinkedCredential(env,{memberId,userId,ownerEmail:owner?ownerEmail:undefined,validate:async current=>{
    if(!await current.prepare('SELECT 1 FROM lg_bos_login_keys WHERE workspace_id=? AND id=? AND seat=? AND stamp=? AND reference=?')
      .bind(w,row.id,row.seat,row.stamp,row.reference).first())throw denial()
  }})
  if(stamp(a)!==row.stamp)throw denial()
  const used=await db.prepare(`UPDATE lg_bos_login_keys SET last_use=?,counter=? WHERE workspace_id=? AND id=? AND stamp=? AND counter=?`)
    .bind(Date.now(),counter,w,row.id,row.stamp,row.counter).run()
  if(!used.meta.changes)throw denial()
  a.authMethod=row.provider
  return openSession(env,a,row.provider,row.id,row.stamp,tab)
}
