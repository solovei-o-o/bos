import {Buffer} from 'node:buffer'
import {z} from 'zod'
import {verifyAgent,agentProof,pairCode,type Protocol} from './agent-proof.ts'
import {areas,choices,clients,type Activity,type Area,type Client,type Control,type Grant} from '../../lib/frontier.ts'
import {kyivDay} from '../../lib/team.ts'
import {resolveLinkedCredential,type AccountEnvironment} from '../accounts.ts'
import {passwordSessionByDigest,passwordSessionDigest} from '../password-auth.ts'
import {teamDigest,teamSessionByDigest} from './session.ts'
import {hasKey,seal,unpack} from './sealed.ts'
import {audit,conflict,context,forbidden,input,invalid,json,sha,unavailable,type Team,type TeamEnv} from './access.ts'
import {preferences} from './privacy.ts'
import {allowedReport,reportFor,salesSummary} from './product-summary.ts'
import {myCounts} from './work-items.ts'
import {requestSummary} from './requests.ts'

const key=z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const code=z.string().regex(pairCode)
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('allow'),code,areas:z.array(z.enum(areas)).min(1).max(3),
    minutes:z.union([z.literal(5),z.literal(15),z.literal(30)]),allowReview:z.boolean()}).strict(),
  z.object({action:z.literal('close'),id:digest}).strict(),
  z.object({action:z.literal('review'),id:z.uuid(),decision:z.enum(['opened','dismissed'])}).strict()
])
const proof=z.object({key,auth:agentProof.optional(),client:z.enum(clients),id:z.uuid(),at:z.number().int().positive(),
  action:z.enum(['read','status',...choices]),area:z.enum(areas),ref:z.union([z.uuid(),z.literal('')]),
  sig:z.string().regex(/^[A-Za-z0-9_-]{86}$/)}).strict()
type Frame=z.infer<typeof proof>
type Bound={protocol?:Protocol;issuer:string;client:Client;areas:Area[];allowReview:boolean;stamp:string;profile:number;session:string;sso:boolean}
type Row={id:string;seat:string;created:number;expires:number;bound:string;uses:number;last:number}
const maxCalls=90, lifetime=30*60000
const source=(env:TeamEnv)=>env.ASTRA_OFFICE_SOURCE?'office':'crm'
const address=(env:TeamEnv,row:Pick<Row,'id'|'seat'|'created'|'expires'>)=>
  ['frontier/1',source(env),row.seat,row.id,String(row.created),String(row.expires)]
const seatOf=(t:Team)=>sha(JSON.stringify(['frontier/1',t.workspace,t.key,t.actor.userId]))
const subject=(key:string,protocol:Protocol)=>sha((protocol==='BOS2'?'bos.frontier/2:':'bos.frontier/1:')+key)
const boundTo=(env:TeamEnv,row:Row)=>JSON.parse(unpack(env,address(env,row),row.bound)) as Bound
const configured=(env:TeamEnv)=>env.ASTRA_TEAM_GATEWAY==='6.5.0'&&!!env.BOS_AGENT_STAMP&&hasKey(env)
export const isRoot=(t:Team,env:TeamEnv)=>t.owner&&t.actor.authMethod==='chatgpt'&&
  !!env.BOS_OWNER_PIN?.(t.actor.userId,t.actor.email?.toLowerCase()??'')
async function permitted(t:Team,area:Area){return allowedReport(t,area)}
async function lock(t:Team,env:TeamEnv):Promise<Control['blocked']>{
  if(t.actor.mobileGrant||!configured(env))return 'session'
  if(t.owner&&(!t.actor.email||t.actor.email.toLowerCase()!==env.LEADGEN_OWNER_EMAIL?.toLowerCase()))return 'pin'
  const {flags}=await preferences(t)
  return flags.attachments&&flags.work?null:'settings'
}
async function identify(t:Team,env:TeamEnv){
  const stamp=await env.BOS_AGENT_STAMP?.(t.owner?'owner':t.key,t.actor.userId)
  if(!stamp)throw forbidden()
  return stamp
}
const canonical=(s:string,n:number)=>{
  const raw=Buffer.from(s,'base64url')
  if(raw.length!==n||raw.toString('base64url')!==s)throw invalid()
  return new Uint8Array(raw)
}
async function store(req:Request,t:Team,env:TeamEnv,seat:string){
  const p=await input(req,command)
  const {db,fence}=t,now=Date.now()
  if(p.action==='allow'){
    if(await lock(t,env))throw forbidden()
    const sso=teamDigest(req),session=sso??passwordSessionDigest(req)
    if(!session)throw forbidden()
    if(new Set(p.areas).size!==p.areas.length)throw invalid()
    for(const name of p.areas)if(!await permitted(t,name))throw forbidden()
    const [,client,publicKey]=p.code.split('.')
    const protocol=p.code.startsWith('BOS2.')?'BOS2':'BOS1'
    canonical(publicKey,32)
    const row={id:subject(publicKey,protocol),seat,created:now,expires:now+p.minutes*60000}
    const bound:Bound={protocol,issuer:new URL(req.url).origin,session,sso:!!sso,profile:t.revision,client:client as Client,stamp:await identify(t,env),
      areas:p.areas,allowReview:p.allowReview}
    const box=seal(env,address(env,row),JSON.stringify(bound))
    await t.validate()
    // Cap active keys per person. INSERT OR IGNORE makes a code single-use
    // even across tabs and after manual revocation or a logout.
    const [r]=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO ym_frontier_grants(id,seat,bound,created,expires)
        SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM ym_frontier_grants
        WHERE seat=? AND closed IS NULL AND expires>?)<5 AND ${fence.sql}`)
        .bind(row.id,seat,box,now,row.expires,seat,now,...fence.values),
      audit(t,'frontier.allow',row.id,{client,areas:p.areas,minutes:p.minutes,review:p.allowReview})
    ])
    if(!r.meta.changes)throw conflict()
  }else if(p.action==='close'){
    const [r]=await db.batch([
      db.prepare(`UPDATE ym_frontier_grants SET closed=?,bound='' WHERE seat=? AND id=? AND closed IS NULL AND ${fence.sql}`)
        .bind(now,seat,p.id,...fence.values),audit(t,'frontier.close',p.id)
    ])
    if(!r.meta.changes)throw conflict()
  }else{
    const [r]=await db.batch([
      db.prepare(`UPDATE ym_frontier_events SET decision=?,reviewed=? WHERE id=? AND seat=? AND decision IS NULL
        AND action NOT IN ('read','status') AND at>=? AND ${fence.sql}`)
        .bind(p.decision,now,p.id,seat,now-86400000,...fence.values),audit(t,'frontier.'+p.decision,p.id)
    ])
    if(!r.meta.changes)throw conflict()
  }
  return {ok:true}
}

async function status(t:Team,env:TeamEnv,seat:string):Promise<Control>{
  const now=Date.now()
  const [rows,events,blocked,allowed]=await Promise.all([
    t.db.prepare(`SELECT * FROM ym_frontier_grants WHERE seat=? AND closed IS NULL AND expires>? ORDER BY expires DESC LIMIT 5`)
      .bind(seat,now).all<Row>(),
    t.db.prepare(`SELECT id,client,action,area,at,decision,reviewed FROM ym_frontier_events WHERE seat=? AND action!='status' AND at>=?
      ORDER BY (action!='read' AND decision IS NULL AND at>=?) DESC,at DESC LIMIT 40`)
      .bind(seat,now-30*86400000,now-86400000).all<Activity>(),
    lock(t,env),Promise.all(areas.map(a=>permitted(t,a)))
  ])
  const grants:Grant[]=rows.results.map(row=>{
    const {id,created,expires,uses}=row
    const {client,areas,allowReview,protocol='BOS1'}=boundTo(env,row)
    return {id,created,expires,client,uses,areas,allowReview,protocol}
  })
  return {at:now,events:events.results,grants,areas:areas.filter((_,i)=>allowed[i]),ready:!blocked,blocked}
}

// For a signed-in native user. This projection never includes an agent key,
// a task title, an employee/client name, a phone, an amount or a drill-down URL.
// The decision IDs stay on the native side. No model can make a review choice.
export async function nativePulse(t:Team,env:TeamEnv,wanted:string|null){
  if(!configured(env)||t.actor.mobileGrant)throw forbidden()
  if(wanted!==null&&wanted!=='sales')throw invalid()
  const now=new Date(),day=kyivDay(now)
  const [control,work,money]=await Promise.all([status(t,env,seatOf(t)),myCounts(t,day),requestSummary(t)])
  const visible=control.areas.filter(a=>a==='sales')
  if(wanted&&!visible.includes(wanted))throw forbidden()
  const report=visible.length?await salesSummary(t,now):null
  const reviews=control.events.filter(e=>e.action!=='read'&&e.decision===null&&e.at>=control.at-86400000&&
    control.areas.includes(e.area)).map(({id,action,area,client,at})=>({id,action,area,client,at}))
  return {version:1,day,asOf:now.toISOString(),allowContext:control.ready,visible,work,
    requests:money?{pending:money.pending,review:money.review}:null,reviews,
    intake:report?{area:report.area,...report.today,delta:report.delta,lastSync:report.asOf,stale:false,visits:null}:null}
}

export async function frontierPulse(t:Team,env:TeamEnv){
  if(!configured(env))return undefined
  const row=await t.db.prepare(`SELECT count(*) count,max(at) last FROM ym_frontier_events WHERE seat=?
      AND decision IS NULL AND action NOT IN ('read','status') AND at>=?`).bind(seatOf(t),Date.now()-86400000)
    .first<{count:number;last:number|null}>()
  return {...row??{count:0,last:null},pinned:isRoot(t,env)}
}

export async function frontier(req:Request,t:Team,env:TeamEnv){
  if(!configured(env))throw unavailable()
  const seat=seatOf(t),url=new URL(req.url),part=url.searchParams.get('part')
  let result:unknown
  if(req.method==='POST'&&!url.search)result=await store(req,t,env,seat)
  else if(req.method==='GET'&&part==='report'){
    const area=url.searchParams.get('area')
    if((area!=='sales'&&area!=='traffic')||url.searchParams.getAll('area').length!==1||
      url.searchParams.getAll('part').length!==1||[...url.searchParams.keys()].some(k=>k!=='part'&&k!=='area'))throw invalid()
    result=await reportFor(t,area)
  }
  else if(req.method==='GET'&&part==='pulse'){
    result=await frontierPulse(t,env)
  }else if(req.method==='GET'&&!url.search){
    result=await status(t,env,seat)
  }else throw invalid()
  await t.validate()
  return result
}

function verifyFrame(env:TeamEnv,p:Frame){
  if(Math.abs(Date.now()-p.at)>60000||!!p.ref!==(p.action==='status'))return null
  return verifyAgent(p,'frontier',[source(env)],[p.area,p.ref])
}
const no=()=>json({code:'not_allowed'},403)
type Installed=TeamEnv&AccountEnvironment&{DB:D1Database}

async function fromGrant(env:Installed,row:Row,b:Bound){
  const check=env.BOS_VERIFY_HOME
  const scoped=check?{...env,BOS_VERIFY_HOME:(box:string,user:string,mail:string)=>check(box,user,mail,b.issuer)}:env
  const principal=b.sso?await teamSessionByDigest(b.session,scoped):await passwordSessionByDigest(b.session,env.DB)
  if(!principal)throw forbidden()
  const actor=await resolveLinkedCredential(env,principal)
  if('provider' in principal)actor.authMethod=principal.provider as typeof actor.authMethod
  const t=await context(env.DB,actor,env)
  if(seatOf(t)!==row.seat||t.revision!==b.profile||await lock(t,env)||await identify(t,env)!==b.stamp)throw forbidden()
  return t
}

async function resolveCall(t:Team,row:Row,b:Bound,p:Frame){
  if(!b.areas.includes(p.area)||!await permitted(t,p.area))throw forbidden()
  if(p.action==='read'){
    const at=new Date()
    return p.area==='work'?{area:p.area,day:kyivDay(at),counts:await myCounts(t,kyivDay(at))}:reportFor(t,p.area,at)
  }
  if(!b.allowReview)throw forbidden()
  if(p.action==='status'){
    const event=await t.db.prepare(`SELECT decision,reviewed FROM ym_frontier_events WHERE id=? AND grant_id=?
        AND seat=? AND area=? AND action NOT IN ('read','status')`).bind(p.ref,row.id,row.seat,p.area).first()
    if(!event)throw forbidden()
    return {area:p.area,id:p.ref,...event}
  }
  const target={tasks:'work',intake:'sales',callbacks:'sales',sources:'traffic'} as const
  if(target[p.action]!==p.area)throw forbidden()
  if(p.action==='callbacks'&&!t.full&&t.actor.appRole!=='manager')throw forbidden()
  return {area:p.area,id:p.id,review:'pending'}
}

export async function frontierTool(req:Request,env:Installed){
  // Require a short-lived signed proof. Browser cookies, model tokens
  // and caller-supplied identities cannot authorize this endpoint.
  if(!configured(env)||req.headers.has('cookie')||req.method!=='POST'||req.headers.get('content-type')!=='application/json')return no()
  const checked=proof.safeParse(await req.json().catch(()=>null))
  if(!checked.success)return no()
  const protocol=verifyFrame(env,checked.data)
  if(!protocol)return no()
  const p=checked.data,id=subject(p.key,protocol),db=env.DB
  try{
    const row=await db.prepare('SELECT * FROM ym_frontier_grants WHERE id=?').bind(id).first<Row&{closed:number|null}>()
    if(!row)return json({code:'pair_first'},404)
    const now=Date.now()
    if(row.closed!==null||row.expires<=now||row.created>now||row.expires-row.created>lifetime||row.uses>=maxCalls)return no()
    const b=boundTo(env,row)
    if((b.protocol??'BOS1')!==protocol||b.client!==p.client||!b.areas.includes(p.area))return no()
    // Each accepted frame reserves one call, ahead of the expensive CRM
    // work. No duplicate, concurrent or late reply can bypass revocation.
    const used=await db.prepare(`UPDATE ym_frontier_grants SET uses=uses+1,last=? WHERE id=? AND uses=?
      AND closed IS NULL AND expires>? AND last<=? AND NOT EXISTS(SELECT 1 FROM ym_frontier_events WHERE id=?)`)
      .bind(now,id,row.uses,now,now-300,p.id).run()
    if(used.meta.changes!==1)return json({code:'wait_or_replay'},429)
    const t=await fromGrant(env,row,b)
    const data=await resolveCall(t,row,b,p)
    await t.validate()
    if(await lock(t,env))return no()
    const finished=Date.now()
    // Record receipt lookups for replay protection too. They do not create
    // extra review requests or appear as new user-facing activity.
    const {fence}=t
    const [result]=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO ym_frontier_events(id,seat,grant_id,client,action,area,at)
        SELECT ?,?,?,?,?,?,? FROM ym_frontier_grants WHERE id=? AND seat=? AND closed IS NULL AND expires>? AND ${fence.sql}`)
        .bind(p.id,row.seat,id,b.client,p.action,p.area,finished,id,row.seat,finished,...fence.values),
      audit(t,'frontier.'+p.action,p.id,{area:p.area,client:b.client})
    ])
    return result.meta.changes===1?json(data):no()
  }catch{return no()}
}

export async function trimFrontier(db:D1Database,time=Date.now()){
  // Clear sealed session references on expiry. Retain only a one-way key
  // tombstone to prevent re-pairing an old code, and a 30-day activity feed.
  await db.batch([
    db.prepare(`UPDATE ym_frontier_grants SET bound='',closed=expires WHERE id IN
      (SELECT id FROM ym_frontier_grants WHERE closed IS NULL AND expires<=? LIMIT 100)`).bind(time),
    db.prepare(`DELETE FROM ym_frontier_events WHERE id IN
      (SELECT id FROM ym_frontier_events WHERE at<? ORDER BY at LIMIT 250)`).bind(time-30*86400000)
  ])
}
