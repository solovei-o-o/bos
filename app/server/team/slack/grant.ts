import {z} from 'zod'
import {resolveSiteActor} from '../../accounts.ts'
import {privateHeaders} from '../../identity.ts'
import {audit,conflict,context,forbidden,sha,type Team,type TeamEnv} from '../access.ts'
import {cookieValue,memberEmail,teamCookie,cookie} from '../session.ts'
import {authenticate,hasKey,seal,unpack} from '../sealed.ts'
import {api,denied,profile,relink,remoteId,required,teamId} from './network.ts'
import {randomBytes} from 'node:crypto'

const path='/team-auth/slack'
const chat='/crm?view=chat&mode=slack'
const pin=(env:TeamEnv)=>env.BOS_SLACK_TEAM_ID!
export const available=(env:TeamEnv)=>hasKey(env)&&!!env.BOS_SLACK_CLIENT_SECRET&&
  /^\d{3,24}\.\d{3,24}$/.test(env.BOS_SLACK_CLIENT_ID??'')&&teamId.safeParse(pin(env)).success
const random=()=>randomBytes(32).toString('base64url')
const name=(state:string)=>'__Host-yud-'+state.slice(0,16)
const fields='seat,grant_version,payload,stamp,external_id,lease_until,lease'
const table='lg_bos_slack_grants'
type Row={seat:string;grant_version:string;payload:string;stamp:string;external_id:string;lease_until:number;lease:string|null}
type Grant={access:string;user:string;team:string;title:string;expires:number;refresh?:string}
const seat=(t:Team,env:TeamEnv)=>authenticate(env,['slack/seat',t.workspace],t.key)
const version=(t:Team,env:TeamEnv)=>authenticate(env,['slack/grant',t.workspace],
  JSON.stringify([t.key,t.actor.userId,t.actor.membershipRevision??0,t.revision,t.actor.appRole,pin(env),env.BOS_SLACK_CLIENT_ID]))
const scope=(t:Team,r:Omit<Row,'payload'|'lease_until'|'lease'>)=>['slack/1',t.workspace,r.seat,r.grant_version,r.external_id,r.stamp]
const find=(t:Team,env:TeamEnv)=>t.db.prepare('SELECT '+fields+' FROM '+table+' WHERE workspace_id=? AND seat=?')
  .bind(t.workspace,seat(t,env)).first<Row>()
const access=z.string().min(12).max(4096).regex(/^[\w.-]+$/)
const credentials=z.object({access_token:access,refresh_token:access.optional(),token_type:z.literal('user').optional(),scope:z.string().optional(),
  expires_in:z.number().positive().int().optional()})
const profileProof=z.object({team_id:teamId,user_id:remoteId,team:z.string().optional(),bot_id:z.string().optional()})
function parse(g:z.output<typeof credentials>){
  if(g.scope&&required.some(s=>!g.scope?.split(',').includes(s))||g.expires_in&&!g.refresh_token)throw denied()
  return {access:g.access_token,...(g.refresh_token?{refresh:g.refresh_token}:{}),expires:g.expires_in?Date.now()+g.expires_in*1000:0}
}
function decode(t:Team,env:TeamEnv,row:Row){
  const g=JSON.parse(unpack(env,scope(t,row),row.payload)) as Grant
  if(g.team!==pin(env)||row.grant_version!==version(t,env))throw relink()
  return g
}
export async function slackStatus(t:Team,env:TeamEnv){
  if(!available(env)||t.actor.mobileGrant)return {available:false,connected:false}
  const row=await find(t,env)
  if(!row||row.grant_version!==version(t,env))return {available:true,connected:false}
  const g=decode(t,env,row)
  return {available:true,connected:true,title:g.title,stamp:row.stamp}
}
async function allowed(t:Team,env:TeamEnv,g:Grant){
  const [proof,me,email,local]=await Promise.all([
    api('auth.test',g.access,{},profileProof,g.team),profile(g.access,g.user,g.team),memberEmail(t.db,t.workspace,t.key,env),
    t.owner?env.LEADGEN_OWNER_EMAIL:t.db.prepare("SELECT email FROM lg_members WHERE workspace_id=? AND id=? AND user_id=? AND status='active'")
      .bind(t.workspace,t.key,t.actor.userId).first<string>('email'),
  ])
  if(g.team!==pin(env)||proof.bot_id||proof.user_id!==g.user||proof.team_id!==g.team||me.id!==g.user||me.team_id!==g.team||
    me.deleted||me.is_bot||me.is_stranger||!me.profile?.email||![email,local].some(a=>a&&a.toLowerCase()===me.profile?.email?.toLowerCase()))throw denied()
}
export async function startSlack(req:Request,env:TeamEnv,tab:string){
  if(!available(env)||!env.DB)throw forbidden()
  const actor=await resolveSiteActor(req,env)
  const t=await context(env.DB,actor,env)
  const secret=env.BOS_SITES_SESSION||cookieValue(req,teamCookie)
  if(!secret||actor.mobileGrant)throw forbidden()
  const {origin}=new URL(req.url)
  const state=random(),browser=random(),old=await find(t,env)
  const proof=sha(JSON.stringify([sha(secret),version(t,env)]))
  await t.validate()
  await t.db.batch([
    t.db.prepare('DELETE FROM lg_team_login_state WHERE expires<=?').bind(Date.now()),
    t.db.prepare(`INSERT INTO lg_team_login_state(state,origin,tab,browser,verifier,nonce,provider,purpose,member_id,session,expires)
      VALUES(?,?,?,?,'',?,'slack','messages',?,?,?)`).bind(sha(state),origin,tab,sha(browser),old?.stamp??'-',t.key,proof,Date.now()+600000)
  ])
  const params=new URLSearchParams({client_id:env.BOS_SLACK_CLIENT_ID!,redirect_uri:origin+path,state,team:pin(env),
    user_scope:required.join(',')})
  return Response.json({url:'https://slack.com/oauth/v2/authorize?'+params},{headers:{...privateHeaders,'Set-Cookie':cookie(name(state),browser,600)}})
}
export async function finishSlack(req:Request,env:TeamEnv){
  const url=new URL(req.url),query=url.searchParams,origin=url.origin
  const state=query.get('state')??''
  const fallback=()=>new Response(null,{status:303,headers:{...privateHeaders,'Referrer-Policy':'no-referrer',Location:chat+'&slack=denied'}})
  if(!available(env)||!env.DB||req.method!=='GET'||url.pathname!==path||!/^[\w-]{43}$/.test(state)||
    ![env.LEADGEN_SITE_ORIGIN,env.LEADGEN_CUSTOM_ORIGIN].includes(origin)||query.getAll('state').length!==1)return fallback()
  try{
    const browser=cookieValue(req,name(state))
    if(!browser)throw forbidden()
    const f=await env.DB.prepare(`DELETE FROM lg_team_login_state WHERE state=? AND origin=? AND provider='slack' AND purpose='messages'
      AND browser=? AND expires>? RETURNING member_id,tab,session,nonce`)
      .bind(sha(state),origin,sha(browser),Date.now()).first<{member_id:string;tab:string;session:string;nonce:string}>()
    const code=query.get('code')
    if(!f||!code||code.length>4000||query.has('error')||query.getAll('code').length!==1)throw forbidden()
    const token=env.BOS_SITES_SESSION||cookieValue(req,teamCookie+(f.tab?'-'+f.tab:''))
    if(!token)throw forbidden()
    const local=env.BOS_SITES_SESSION?req:new Request(origin+'/api/team/slack',{headers:{cookie:teamCookie+'='+token}})
    if(env.BOS_VERIFY_SESSION&&!await env.BOS_VERIFY_SESSION(local))throw denied()
    const t=await context(env.DB,await resolveSiteActor(local,env),env)
    if(t.key!==f.member_id||t.actor.mobileGrant||sha(JSON.stringify([sha(token),version(t,env)]))!==f.session)throw forbidden()
    const grant=await api('oauth.v2.access',env,{code,redirect_uri:origin+path},z.object({
      authed_user:credentials.extend({id:remoteId,scope:z.string(),token_type:z.literal('user')}),
      team:z.object({id:teamId,name:z.string().min(1).max(200)}),
    }),pin(env))
    if(grant.team.id!==pin(env))throw denied()
    const g={...parse(grant.authed_user),team:grant.team.id,title:grant.team.name,user:grant.authed_user.id}
    await allowed(t,env,g)
    const key=seat(t,env),external=authenticate(env,['slack/pair',t.workspace],JSON.stringify([g.team,g.user]))
    const row={seat:key,grant_version:version(t,env),external_id:external,stamp:crypto.randomUUID()}
    const payload=seal(env,scope(t,row),JSON.stringify(g))
    await t.validate()
    if(env.BOS_VERIFY_SESSION&&!await env.BOS_VERIFY_SESSION(local))throw denied()
    const [added]=await t.db.batch([t.db.prepare(`INSERT INTO ${table}(workspace_id,seat,stamp,grant_version,external_id,payload)
      SELECT ?,?,?,?,?,? WHERE ${t.fence.sql} AND COALESCE((SELECT stamp FROM ${table} WHERE workspace_id=? AND seat=?),'-')=?
      ON CONFLICT(workspace_id,seat) DO UPDATE SET payload=excluded.payload,grant_version=excluded.grant_version,stamp=excluded.stamp,
      external_id=excluded.external_id,lease_until=0,lease=NULL WHERE lease_until<=?`)
      .bind(t.workspace,key,row.stamp,row.grant_version,external,payload,...t.fence.values,t.workspace,key,f.nonce,Date.now()),audit(t,'slack.connected',row.stamp)])
    if(added.meta.changes!==1)throw conflict()
    return new Response(null,{status:303,headers:{...privateHeaders,'Referrer-Policy':'no-referrer',Location:chat,
      'Set-Cookie':cookie(name(state),'',0)}})
  }catch{return fallback()}
}

async function refresh(t:Team,env:TeamEnv,row:Row,g:Grant){
  if(!g.refresh)throw relink()
  const {db,workspace}=t,lease=crypto.randomUUID()
  // Slack rotates refresh tokens on use. Claim one generation before exchange,
  // and let another device retry instead of redeeming the same token twice.
  const lock=await db.prepare(`UPDATE ${table} SET lease=?,lease_until=? WHERE workspace_id=? AND seat=? AND stamp=? AND
    payload=? AND lease_until<=? AND ${t.fence.sql}`).bind(lease,Date.now()+35000,workspace,row.seat,row.stamp,row.payload,
      Date.now(),...t.fence.values).run()
  if(!lock.meta.changes)throw conflict()
  try{
    const result=await api('oauth.v2.access',env,{grant_type:'refresh_token',refresh_token:g.refresh},credentials,g.team)
    const current={user:g.user,team:g.team,title:g.title,...parse(result)}
    await allowed(t,env,current)
    const changed=await db.prepare(`UPDATE ${table} SET payload=?,lease=NULL,lease_until=0 WHERE workspace_id=? AND seat=? AND lease=?
      AND stamp=? AND ${t.fence.sql}`).bind(seal(env,scope(t,row),JSON.stringify(current)),workspace,row.seat,lease,row.stamp,...t.fence.values).run()
    if(!changed.meta.changes)throw conflict()
    return current
  }catch(e){
    await db.prepare(`UPDATE ${table} SET lease=NULL,lease_until=0 WHERE workspace_id=? AND seat=? AND lease=?`)
      .bind(workspace,row.seat,lease).run()
    throw e
  }
}
export async function session(t:Team,env:TeamEnv,stamp:string){
  if(!available(env)||t.actor.mobileGrant)throw denied()
  const row=await find(t,env)
  if(!row||row.stamp!==stamp)throw relink()
  const grant=decode(t,env,row)
  await t.validate()
  const g=grant.expires&&grant.expires<Date.now()+90000?await refresh(t,env,row,grant):grant
  t.endChecks.add(async()=>{
    if(!await t.db.prepare(`SELECT 1 FROM ${table} WHERE workspace_id=? AND seat=? AND stamp=? AND grant_version=?`)
      .bind(t.workspace,row.seat,row.stamp,version(t,env)).first())throw relink()
  })
  return {...g,seat:row.seat,stamp:row.stamp}
}
export type Slack=Awaited<ReturnType<typeof session>>
export async function disconnect(t:Team,env:TeamEnv,stamp:string){
  if(!available(env)||t.actor.mobileGrant)throw denied()
  const row=await find(t,env)
  if(!row||row.stamp!==stamp)throw conflict()
  const g=decode(t,env,row)
  await t.validate()
  const [m]=await t.db.batch([
    t.db.prepare(`DELETE FROM ${table} WHERE workspace_id=? AND seat=? AND stamp=? AND ${t.fence.sql}`)
      .bind(t.workspace,row.seat,stamp,...t.fence.values),audit(t,'slack.disconnected',stamp)])
  if(!m.meta.changes)throw conflict()
  const revoked=await api('auth.revoke',g.access,{},z.object({revoked:z.boolean()}),g.team)
    .then(r=>r.revoked).catch(()=>false)
  return {connected:false,revoked}
}
