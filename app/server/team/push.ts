import {z} from 'zod'
import {alertTopics,arrivals,rememberAlerts} from '../../lib/team-alerts.ts'
import {crmWorkspaceId,memberScope} from '../accounts.ts'
import {normalizedEmail} from '../identity.ts'
import {staffAccess,fail,input,invalid,sha,type Team,type TeamEnv} from './access.ts'
import {alertIdentity,alertRows,type Audience} from './alerts.ts'
import {sealValue,unsealValue} from './secrets.ts'

const minute=60_000,day=1440*minute
const config=z.object({
  publicKey:z.string().regex(/^B[A-Za-z0-9_-]{86}$/).refine(value=>Buffer.from(value,'base64url')[0]===4),
  privateKey:z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  subject:z.string().startsWith('mailto:').max(260).refine(v=>z.email().safeParse(v.slice(7)).success),
  sealKey:z.string().regex(/^[0-9a-f]{64}$/i),
}).strict()
type Config=z.infer<typeof config>
export function pushConfig(env:TeamEnv){
  if(!env.TEAM_PUSH)return null
  try{return config.parse(JSON.parse(env.TEAM_PUSH))}catch{return null}
}

// A registration URL is an opaque browser capability. Only known push services,
// HTTPS and their token paths are accepted. Never follow redirects or log it.
const endpoint=z.string().max(2048).regex(/^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm\/send|wp)\/|updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/|web\.push\.apple\.com\/)[A-Za-z0-9_:-]{20,1900}$/)
const topics=z.array(z.enum(alertTopics)).max(alertTopics.length)
const preference=z.object({
  action:z.enum(['subscribe','update']),endpoint,topics,quietUntil:z.number().int().nonnegative(),
}).strict()
const command=z.union([preference,z.object({action:z.literal('stop'),endpoint}).strict()])
const identityFor=(a:Audience)=>sha(JSON.stringify([alertIdentity(a),a.revision,a.actor.membershipRevision??0,
  a.actor.membershipRole??a.actor.appRole,a.department,a.approver]))
const aad=(id:string,identity:string)=>Buffer.from(JSON.stringify([id,identity]))
const toCursor=(checked:number,keys:Iterable<string>)=>JSON.stringify({checked,keys:[...keys]})

export async function alertDevice(req:Request,t:Team,env:TeamEnv){
  const action=await input(req,command)
  const {db,workspace,key,fence}=t
  const id=sha(action.endpoint)
  if(action.action==='stop'){
    await db.prepare('DELETE FROM lg_team_alert_devices WHERE id=? AND workspace_id=? AND member_id=?')
      .bind(id,workspace,key).run()
    return {ok:true}
  }
  const c=pushConfig(env)
  if(!c)throw fail(503,'push','Фонові сповіщення недоступні.')
  const at=Date.now()
  if(action.quietUntil>at+day)throw invalid()
  const identity=identityFor(t)
  const sealed=sealValue(c.sealKey,aad(id,identity),action.endpoint)
  const cursor=toCursor(at,(await alertRows(db,t,at)).map(row=>row.id))
  // Renewals cannot resurrect a subscription removed on another device or
  // reclaim an endpoint owned by another user. Re-enabling is an explicit action.
  const result=await db.prepare(`INSERT INTO lg_team_alert_devices
    (id,workspace_id,member_id,identity,sealed,cursor,topics,quiet_until,next_check,expires,revision)
    SELECT ?,?,?,?,?,?,?,?,?,?,1 WHERE (EXISTS(
      SELECT 1 FROM lg_team_alert_devices WHERE id=? AND workspace_id=? AND member_id=? AND (?=1 OR (identity=? AND expires>?)))
      OR (?=1 AND (SELECT count(*) FROM lg_team_alert_devices WHERE workspace_id=? AND member_id=? AND expires>?)<6))
      AND ${fence.sql}
    ON CONFLICT(id) DO UPDATE SET identity=excluded.identity,sealed=excluded.sealed,cursor=excluded.cursor,
      topics=excluded.topics,quiet_until=excluded.quiet_until,next_check=excluded.next_check,expires=excluded.expires,
      revision=revision+1 WHERE workspace_id=excluded.workspace_id AND member_id=excluded.member_id`)
    .bind(id,workspace,key,identity,sealed,cursor,JSON.stringify(action.topics),action.quietUntil,at+minute,at+30*day,
      id,workspace,key,+(action.action==='subscribe'),identity,at,+(action.action==='subscribe'),workspace,key,at,...fence.values).run()
  if(!result.meta.changes)throw fail(409,'device','Перевірте підключення фонових сповіщень.')
  return {ok:true}
}

type Device={id:string;workspace:string;member:string;identity:string;sealed:string;cursor:string;topics:string;quiet:number;revision:number}
async function audience(db:D1Database,env:TeamEnv,{workspace,member:key}:Device):Promise<Audience|null>{
  const email=normalizedEmail(env.LEADGEN_OWNER_EMAIL)
  if(!email||workspace!==crmWorkspaceId)return null
  const owner=key==='@owner'
  const [users,profiles]=await db.batch<Record<string,unknown>>([
    owner?db.prepare('SELECT subject FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?').bind(workspace,email)
      :db.prepare('SELECT id,user_id,revision,status,app_role,project_ids_json FROM lg_members WHERE workspace_id=? AND id=?').bind(workspace,key),
    db.prepare('SELECT department,approver,revision FROM lg_team_profiles WHERE workspace_id=? AND member_id=?').bind(workspace,key),
  ])
  const user=users.results[0],profile=profiles.results[0]
  if(!user)return null
  const base=owner&&user.subject?{userId:String(user.subject),appRole:'owner',role:'admin',projectIds:[]} as const:memberScope(user)
  if(!base||base.role==='supervisor')return null
  const actor={...base,workspaceId:workspace,ownerMailboxKey:'@owner/'+sha(email),projectIds:[...base.projectIds]}
  const scope=staffAccess(actor,profile?{department:profile.department,approver:profile.approver}:null)
  return {workspace,key,actor,owner,...scope,revision:Number(profile?.revision??0)}
}

const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url')
async function sendWake(c:Config,address:string,instant:number){
  // RFC 8292: the JWT audience is the push service origin, never the endpoint
  // token. A bodyless wake-up leaves all content in the authenticated app.
  const key=Buffer.from(c.publicKey,'base64url')
  const jwk={kty:'EC',crv:'P-256',x:key.subarray(1,33).toString('base64url'),y:key.subarray(33).toString('base64url'),d:c.privateKey}
  const signing=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
  const claims={aud:new URL(address).origin,sub:c.subject,exp:Math.floor(instant/1000)+3600}
  const unsigned=encode({typ:'JWT',alg:'ES256'})+'.'+encode(claims)
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},signing,new TextEncoder().encode(unsigned))
  const jwt=unsigned+'.'+Buffer.from(signature).toString('base64url')
  const headers={Authorization:'vapid t='+jwt+', k='+c.publicKey,TTL:'300',Topic:'bos-alerts',Urgency:'normal'}
  const result=await fetch(address,{method:'POST',body:'',headers,redirect:'manual',signal:AbortSignal.timeout(6000)})
  await result.body?.cancel()
  return result.status
}

async function checkDevice(db:D1Database,env:TeamEnv,c:Config,d:Device,at:number){
  const claim=await db.prepare(`UPDATE lg_team_alert_devices SET next_check=?,revision=revision+1
    WHERE id=? AND revision=? AND next_check<=? AND expires>?`).bind(at+minute,d.id,d.revision,at,at).run()
  if(!claim.meta.changes)return
  const revision=d.revision+1
  const remove=()=>db.prepare('DELETE FROM lg_team_alert_devices WHERE id=? AND revision=?').bind(d.id,revision).run()
  const a=await audience(db,env,d)
  if(!a||identityFor(a)!==d.identity)return remove()
  let address:string
  try{address=endpoint.parse(unsealValue(c.sealKey,aad(d.id,d.identity),d.sealed))}
  catch{return remove()}
  if(sha(address)!==d.id)return remove()
  const {keys,checked}=JSON.parse(d.cursor) as {checked:number;keys:string[]}
  const previous=new Set(keys)
  const rows=await alertRows(db,a,at)
  const fresh=arrivals(rows,previous,topics.parse(JSON.parse(d.topics)))
  // Skip the first digest straddling the quiet period so old items stay
  // in the center without a burst of notifications when the pause ends.
  if(fresh.length&&d.quiet<=checked){
    const current=await audience(db,env,d)
    if(!current||identityFor(current)!==d.identity)return remove()
    const active=await db.prepare('SELECT 1 FROM lg_team_alert_devices WHERE id=? AND revision=?').bind(d.id,revision).first()
    if(!active)return
    const status=await sendWake(c,address,at)
    if(status===404||status===410)return remove()
    if(status<200||status>=300){
      await db.prepare('UPDATE lg_team_alert_devices SET next_check=? WHERE id=? AND revision=?').bind(at+15*minute,d.id,revision).run()
      return
    }
  }
  await db.prepare('UPDATE lg_team_alert_devices SET cursor=? WHERE id=? AND revision=?')
    .bind(toCursor(at,rememberAlerts(previous,rows)),d.id,revision).run()
}

export async function drainAlerts(env:TeamEnv,at=Date.now()){
  const db=env.DB
  if(!db)return
  await db.batch([
    db.prepare('DELETE FROM lg_team_alert_reads WHERE seen_at<?').bind(new Date(at-60*day).toISOString()),
    db.prepare('DELETE FROM lg_team_alert_devices WHERE expires<=?').bind(at),
  ])
  const c=pushConfig(env)
  if(!c)return
  const {results}=await db.prepare(`SELECT id,workspace_id AS workspace,member_id AS member,identity,sealed,cursor,
    topics,quiet_until AS quiet,revision FROM lg_team_alert_devices WHERE next_check<=?
    ORDER BY next_check,id LIMIT 12`).bind(at).all<Device>()
  for(let i=0;i<results.length;i+=3){
    await Promise.all(results.slice(i,i+3).map(async device=>{
      try{await checkDevice(db,env,c,device,at)}
      catch{console.error('Notification check unavailable')}
    }))
  }
}
