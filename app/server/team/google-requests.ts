import {z} from 'zod'
import type {ResolvedSiteActor} from '../accounts.ts'
import {membershipFence} from '../accounts.ts'
import {context,conflict,forbidden,input,isCompanyEmail,memberKey,now,sha,type Team,type TeamEnv} from './access.ts'
import {ownerGoogleAddress} from './session.ts'
import {hasKey,seal,unpack} from './sealed.ts'

// A verified address may be proposed from an existing staff session. It
// cannot resolve a login until a different, authorised human approves it.
// No OAuth token or identity document belongs in the review queue.
const lifetime=2*86400000
const kind='google-request-v1'
const bucket=(workspace:string)=>sha(JSON.stringify([kind,workspace]))
export function trimGoogleRequests(db:D1Database,workspace:string){
  return db.prepare('DELETE FROM ym_native_inbox WHERE channel=? AND kind=? AND at<=?')
    .bind(bucket(workspace),kind,Date.now()-lifetime).run()
}
const item=(member:string)=>sha(JSON.stringify([kind,member]))
const key=(workspace:string,member:string,revision:number)=>[kind,workspace,member,String(revision)]
const ready=(e:TeamEnv)=>!!(e.BOS_AGENT_STAMP&&e.TEAM_GOOGLE_CLIENT_ID&&e.TEAM_GOOGLE_CLIENT_SECRET)&&hasKey(e)
const reviewer=(t:Team,e:TeamEnv)=>ready(e)&&!t.actor.mobileGrant&&t.owner&&(!e.BOS_OWNER_PIN||
  t.actor.authMethod==='chatgpt'&&e.BOS_OWNER_PIN(t.actor.userId,t.actor.email?.toLowerCase()??''))
const reserved=(e:TeamEnv,address:string)=>!isCompanyEmail(address,e)||
  [ownerGoogleAddress(e),e.LEADGEN_OWNER_EMAIL?.trim().toLowerCase()].includes(address)
type Pending={id:string;member:string;email:string;subject:string;revision:number;user:string;role:string;
  profile:number;department:string;approver:boolean;expires:number;stamp:string}
type Row={item:string;revision:number;box:string}
const unpackRow=(row:Row,w:string,m:string,env:TeamEnv):Pending|null=>{
  // One expired, rotated or unreadable request must not block the staff list.
  try{
    const v=JSON.parse(unpack(env,key(w,m,row.revision),row.box)) as Pending
    if(v.member!==m||reserved(env,v.email)||!Number.isSafeInteger(v.expires)||v.expires<=Date.now())return null
    return v
  }catch{return null}
}
async function pending(db:D1Database,w:string,m:string,env:TeamEnv){
  const row=await db.prepare('SELECT item,revision,box FROM ym_native_inbox WHERE channel=? AND kind=? AND item=? AND at>?')
    .bind(bucket(w),kind,item(m),Date.now()-lifetime).first<Row>()
  const value=row&&unpackRow(row,w,m,env)
  return row&&value?{row,value}:null
}
type Unmapped={email:string|null;state:unknown}
export function canRequest(a:ResolvedSiteActor,env:TeamEnv,pin:Unmapped){
  return !!(ready(env)&&!a.mobileGrant&&memberKey(a)&&memberKey(a)!=='@owner'&&!pin.email&&!pin.state&&
    a.membershipId&&a.membershipRevision!=null&&a.authMethod!=='google')
}
export async function myRequest(db:D1Database,a:ResolvedSiteActor,env:TeamEnv,pin:Unmapped){
  if(!canRequest(a,env,pin))return undefined
  const row=await pending(db,a.workspaceId,memberKey(a),env)
  const v=row?.value
  if(!v||v.revision!==a.membershipRevision||v.user!==a.userId)return {available:true}
  return {available:true,id:v.id,email:v.email,expires:v.expires}
}

export async function proposeGoogle(db:D1Database,a:ResolvedSiteActor,env:TeamEnv,email:string,subject:string){
  const t=await context(db,a,env),{key:m,workspace:w}=t
  if(t.owner||a.mobileGrant||a.authMethod==='google'||!ready(env)||!a.membershipId||a.membershipRevision==null||!m||!subject||reserved(env,email))throw forbidden()
  const stamp=await env.BOS_AGENT_STAMP!(m,a.userId)
  if(!stamp)throw forbidden()
  const at=Date.now()
  const old=await db.prepare('SELECT revision FROM ym_native_inbox WHERE channel=? AND kind=? AND item=? AND at>?')
    .bind(bucket(w),kind,item(m),at-lifetime).first<number>('revision')
  const revision=(old??0)+1
  const data:Pending={id:crypto.randomUUID(),member:m,email,subject,revision:a.membershipRevision!,user:a.userId,role:a.appRole,
    profile:t.revision,department:t.department,approver:t.approver,expires:at+lifetime,stamp}
  const box=seal(env,key(w,m,revision),JSON.stringify(data))
  const collection=bucket(w),slot=item(m)
  const create=db.prepare(`INSERT INTO ym_native_inbox(channel,kind,item,at,revision,box)
    SELECT ?,?,?,?,?,? WHERE ${t.fence.sql}
      AND NOT EXISTS (SELECT 1 FROM lg_team_profiles WHERE workspace_id=? AND member_id=? AND google_email IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM lg_team_google WHERE workspace_id=? AND (member_id=? OR email=? OR subject=?))
      AND NOT EXISTS (SELECT 1 FROM lg_team_provider_state WHERE workspace_id=? AND member_id=? AND provider='google')
      AND NOT EXISTS (SELECT 1 FROM lg_members WHERE workspace_id=? AND id<>? AND (lower(email)=? OR lower(chatgpt_email)=?))
      AND NOT EXISTS (SELECT 1 FROM lg_team_profiles WHERE workspace_id=? AND google_email=?)
      AND coalesce((SELECT revision FROM ym_native_inbox WHERE channel=? AND kind=? AND item=?),0)=?
    ON CONFLICT(channel,kind,item) DO UPDATE SET revision=excluded.revision,at=excluded.at,box=excluded.box`)
    .bind(collection,kind,slot,at,revision,box,...t.fence.values,w,m,w,m,email,subject,w,m,w,m,email,email,w,email,collection,kind,slot,revision-1)
  await t.validate()
  const result=await db.batch([
    db.prepare('DELETE FROM ym_native_inbox WHERE channel=? AND kind=? AND at<=?').bind(collection,kind,at-lifetime),create,
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,?,?,'team.google.requested',?,'{}',? WHERE changes()=1`).bind(crypto.randomUUID(),w,a.userId,m,now())
  ])
  if(result[1].meta.changes!==1)throw conflict()
}
export async function requests(t:Team,env:TeamEnv){
  if(!reviewer(t,env))return []
  const {workspace:w}=t
  const [queue,members]=await Promise.all([
    t.db.prepare('SELECT item,revision,box FROM ym_native_inbox WHERE channel=? AND kind=? AND at>? ORDER BY at LIMIT 100')
      .bind(bucket(w),kind,Date.now()-lifetime).all<Row>(),
    t.db.prepare(`SELECT m.id,m.user_id,m.revision,m.name,coalesce(p.revision,0) AS profile FROM lg_members m
      LEFT JOIN lg_team_profiles p ON p.workspace_id=m.workspace_id AND p.member_id=m.id
      WHERE m.workspace_id=? AND m.status='active' AND p.google_email IS NULL`)
      .bind(w).all<{id:string;name:string;user_id:string;revision:number;profile:number}>()
  ])
  const lookup=new Map(members.results.map(m=>[item(m.id),m]))
  return queue.results.flatMap(r=>{
    const m=lookup.get(r.item)
    if(!m)return []
    const x=unpackRow(r,w,m.id,env)
    if(!x||x.user!==m.user_id||x.revision!==m.revision||x.profile!==m.profile)return []
    return [{id:x.id,name:m.name,member:m.id,email:x.email,expires:x.expires}]
  })
}
const command=z.object({action:z.enum(['cancel','accept','reject']),member:z.string().min(1).max(160).optional(),id:z.uuid()}).strict()
export async function reviewGoogle(req:Request,t:Team,env:TeamEnv){
  if(req.method!=='POST'||!ready(env)||t.actor.mobileGrant)throw forbidden()
  const {action,member,id}=await input(req,command)
  const own=action==='cancel',m=own?t.key:member
  if(!m||m==='@owner'||(own?!!member:!reviewer(t,env)||m===t.key))throw forbidden()
  const {workspace:w,db}=t
  const current=await pending(db,w,m,env)
  if(!current||current.value.id!==id||own&&current.value.user!==t.actor.userId)throw conflict()
  const {row,value:v}=current
  const check=membershipFence(t.actor)
  const args=[bucket(w),kind,item(m),row.revision,row.box] as const
  const live='channel=? AND kind=? AND item=? AND revision=? AND box=?'
  const batch:D1PreparedStatement[]=[]
  if(action==='accept'){
    if(await env.BOS_AGENT_STAMP!(m,v.user)!==v.stamp)throw conflict()
    const stamp=now()
    // Bind the verified Google sub before admitting a Google login. All
    // guards use the same database transaction. The CRM membership and its
    // project grants are never written. Existing department flags survive.
    batch.push(db.prepare(`INSERT INTO lg_team_profiles(workspace_id,member_id,department,approver,google_email,revision,updated_at)
      SELECT ?,?,?,?,?,?,? WHERE ${t.fence.sql}
      AND EXISTS(SELECT 1 FROM ym_native_inbox WHERE ${live} AND at>?)
      AND EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND revision=? AND user_id=?)
      AND coalesce((SELECT revision FROM lg_team_profiles WHERE workspace_id=? AND member_id=?),0)=?
      AND NOT EXISTS(SELECT 1 FROM lg_team_google WHERE workspace_id=? AND (email=? OR member_id=? OR subject=?))
      AND NOT EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id<>? AND (lower(email)=? OR lower(chatgpt_email)=?))
      AND NOT EXISTS(SELECT 1 FROM lg_team_profiles WHERE workspace_id=? AND google_email=?)
      AND NOT EXISTS(SELECT 1 FROM lg_team_provider_state WHERE workspace_id=? AND member_id=? AND provider='google')
      ON CONFLICT(workspace_id,member_id) DO UPDATE SET google_email=excluded.google_email,
        revision=excluded.revision,updated_at=excluded.updated_at WHERE google_email IS NULL`)
      .bind(w,m,v.department,+v.approver,v.email,v.profile+1,stamp,...t.fence.values,...args,Date.now()-lifetime,
        w,m,v.revision,v.user,w,m,v.profile,w,v.email,m,v.subject,w,m,v.email,v.email,w,v.email,w,m))
    batch.push(db.prepare(`INSERT INTO lg_team_google(workspace_id,member_id,email,subject,created_at)
      SELECT ?,?,?,?,? WHERE changes()=1`).bind(w,m,v.email,v.subject,stamp))
    batch.push(db.prepare(`INSERT INTO lg_team_provider_state(workspace_id,member_id,provider,stamp,address,proof,created_at,disconnected)
      SELECT ?,?,'google',?,?,?,?,0 WHERE changes()=1`).bind(w,m,crypto.randomUUID(),sha(v.email),sha(v.subject),stamp))
  }
  batch.push(db.prepare('DELETE FROM ym_native_inbox WHERE '+live+' AND '+check.sql+(batch.length?' AND changes()=1':''))
    .bind(...args,...check.values))
  batch.push(db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
    SELECT ?,?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),w,t.actor.userId,'team.google.'+action,m,'{}',now()))
  await t.validate()
  const result=await db.batch(batch)
  if(result.some(r=>r.meta.changes!==1))throw conflict()
  return {ok:true}
}
