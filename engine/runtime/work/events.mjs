import {resolveSiteActor,teamContext} from '../core.mjs'
import {available,digest,isId,one,permit,rate,requireThat,validates} from '../rooms/base.mjs'
import {refreshDesk} from '../rooms/updates.mjs'
import {asStaff,staffCase} from '../rooms/reception.mjs'

// This is an illustration of business events, not a screen recorder. Only
// bounded enums reach SQLite. No URL, query, title, lead, clipboard, input,
// model output, screenshot, credential or external account identifier.
export const days=30
const day=86400000
export const personal=t=>t.owner||!!t.actor.membershipId&&!t.actor.mobileGrant
export const selling=t=>t.full||['admin','manager','sales_head'].includes(t.actor.appRole)
// The signed roster contains active seats only. Never persist this grant in membership.
export function assistantAccess(env,actor){
  return !!env.workspaceAssistantSeat && actor.membershipId===env.workspaceAssistantSeat &&
    actor.appRole==='worker' && actor.membershipRole==='project_manager'
}

export const buying=t=>!!t.buyer
const roles=['owner','admin','tech','manager','sales_head','desk_supervisor','finance','affiliate','buying_head','affiliate_manager',
  'project_manager','worker','reviewer','assistant','operations','support','devops']
export const who=a=>a.appRole==='owner'?'@owner':a.membershipId
export const identify=a=>digest(a.workspaceId+'\u0000'+who(a)+'\u0000'+a.userId)
const tools=['aio','adspower']
const declared=['aio.link','ads.meta','ads.google','ads.tiktok','ads.snap','ads.reddit','ads.other']
const ownApps=['aio.open','aio.dashboard','aio.sources','aio.destinations','aio.campaigns','aio.return',
  'adspower.open','adspower.desktop','adspower.active','adspower.return','adspower.start']
const buyer=['tracker.open','tracker.copied','campaigns.open',...ownApps,...declared]
const sales=['crm.open','lead.open','customer.open']
const universal=['work.open','finance.open','standards.open','planning.open','calendar.open','team.open','trading.open']
export function workSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_work_events(
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace TEXT NOT NULL, person TEXT NOT NULL, identity TEXT NOT NULL,
    role TEXT NOT NULL, event TEXT NOT NULL, source TEXT NOT NULL, at INTEGER NOT NULL,
    nonce TEXT UNIQUE);
    CREATE INDEX IF NOT EXISTS bos_work_replay ON bos_work_events(workspace,at DESC,seq DESC);
    CREATE INDEX IF NOT EXISTS bos_work_mine ON bos_work_events(workspace,person,at DESC,seq DESC);
    CREATE INDEX IF NOT EXISTS bos_work_horizon ON bos_work_events(at);`)
  trimWork(db)
}
const nextPurge=new WeakMap()
export function trimWork(db){
  const now=Date.now()
  if((nextPurge.get(db)||0)>now)return
  db.prepare('DELETE FROM bos_work_events WHERE at<?').run(now-days*day)
  nextPurge.set(db,now+3600000)
}
export function append(db,actor,event,source='server',at=Date.now(),request){
  const person=who(actor)
  if(!person||actor.mobileGrant)return
  const role=roles.includes(actor.appRole)?actor.appRole:'staff'
  const identity=identify(actor)
  const prior=db.prepare('SELECT event,source,at FROM bos_work_events WHERE workspace=? AND person=? AND identity=? ORDER BY at DESC, seq DESC LIMIT 1')
    .get(actor.workspaceId,person,identity)
  if(!(source==='server'&&event.startsWith('task.'))&&!event.startsWith('finance.')&&!event.startsWith('agent.')&&prior&&prior.event===event&&prior.source===source&&Math.abs(at-prior.at)<(event.endsWith('.open')?15000:1200))return
  const change=db.prepare(`INSERT INTO bos_work_events(workspace,person,identity,role,event,source,at,nonce)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(nonce) DO NOTHING`).run(actor.workspaceId,person,identity,role,event,source,at,request?digest(identity+request):null)
  if(change.changes&&source!=='demo'){
    refreshDesk(db,'work/'+identity)
    refreshDesk(db,'team/'+actor.workspaceId)
  }
  trimWork(db)
}
// Called inside the transaction which commits the authorized action.
export function caseEvent(ctx,b,result){
  if(!ctx.staff||result?.replayed||!ctx.room)return
  const code=b.action==='message'?'customer.reply':b.action==='issue'?'customer.document':
    b.action==='offerTime'?'customer.date':b.action==='track'?'customer.follow':
    b.action==='care'&&b.op==='exercise'?'customer.lesson':
    b.action==='care'&&b.op==='guide'?'customer.guide':
    b.action==='browse'&&b.op==='invite'?'customer.offer':
    b.action==='browse'&&b.op==='mark'?'customer.point':null
  if(code)append(ctx.db,ctx.staff,code,'server',Date.now(),b.requestId)
}
export async function employee(req,env){
  const actor=await resolveSiteActor(req,env)
  permit(!actor.mobileGrant)
  const t=await teamContext(env.DB,actor,env)
  permit(personal(t)&&!['client','integration','team'].includes(actor.role))
  await t.validate()
  return t
}
function record(t,env,b){
  const {actor,workspace}=t,db=env.DB.handle
  requireThat(validates(b,['action','event','requestId','room'])&&isId(b.requestId))
  const e=b.event
  if(one(e,buyer))permit(buying(t)||assistantAccess(env,actor)&&(one(e,ownApps)||one(e,declared)||e==='tracker.open'))
  else if(one(e,sales))permit(selling(t))
  else requireThat(one(e,universal))
  if(b.room!==undefined){
    requireThat(e==='customer.open'&&isId(b.room))
    const row=staffCase(asStaff(actor,env,workspace,''),b.room)
    permit(actor.role!=='operator'||row.manager===actor.userId)
  }
  const source=one(e,declared)?'declared':'app'
  rate({db,person:t.key},'work.activity',90)
  append(db,actor,e,source,Date.now(),b.requestId)
  return {ok:true}
}
// Short, permission-checked projection for the office scene. This cannot
// be requested through a client-controlled replay size or MCP argument.
export function recentFrame(t,env,from,end,cursor,selection){
  return playback(t,env,{action:'replay',requestId:crypto.randomUUID(),stream:'log',from,end},true,cursor,selection)
}
function playback(t,env,b,short=false,cursor,selection){
  const {actor,workspace,key}=t,db=env.DB.handle
  const now=Date.now(),cutoff=now-days*day,from=Math.max(b.from??now-day,cutoff),end=b.end??now+1
  requireThat(validates(b,['action','from','end','before','after','who','stream','requestId'])&&
    (b.stream===undefined||one(b.stream,['auto','log','sample']))&&
    (b.from===undefined||Number.isSafeInteger(b.from))&&Number.isSafeInteger(from)&&Number.isSafeInteger(end)&&
    end>from&&end-from<=27*3600000&&end<=now+27*3600000&&
    (b.before===undefined||Number.isSafeInteger(b.before)&&b.before>0)&&
    (b.after===undefined||b.before===undefined&&Number.isSafeInteger(b.after)&&b.after>=0))
  if(short)rate({db,person:t.key},'work.scene',240)
  else rate({db,person:t.key},'work.read',100)
  trimWork(db)
  const team=t.owner
  // Selection is resolved by the authenticated scene endpoint only. A
  // cursor issued for one actor or feed is invalid in any other timeline.
  if(selection)permit(short&&(selection.agent||team&&selection.identity))
  const mine=identify(actor),viewer=digest('replay/'+mine+(selection?'/'+(selection.agent?'agent':selection.identity):''))
  const demo=!!(team&&env.BOS_LOCAL_REHEARSAL)
  if(b.stream==='sample')permit(demo)
  const sample=demo&&(b.stream==='sample'||b.stream==='auto')
  const stream=(sample?" AND e.source='demo'":" AND e.source!='demo'")+
    (selection?.agent?" AND e.event GLOB 'agent.*'":'')
  const base=` FROM bos_work_events e LEFT JOIN lg_members m ON m.workspace_id=e.workspace AND m.id=e.person AND m.status='active'
    WHERE e.workspace=? AND e.at>=? AND e.at<?`+stream
  function expose({identity,holder,name,person}){
    const isMe=key===person&&identity===mine
    const active=!!holder&&identify({membershipId:person,userId:holder,workspaceId:workspace})===identity
    return {person:isMe||active?person:'inactive-'+digest('retired/'+identity).slice(0,14),label:isMe?t.name:active?name:null,mine:isMe}
  }
  // Find everyone with events in the requested day, including participants
  // outside the newest 500. Never return a directory to non-owner seats.
  const roster=new Map()
  if(!short&&team&&(b.after===undefined||b.who!==undefined)){
    for(const row of db.prepare('SELECT DISTINCT e.person,e.identity,m.user_id holder,m.name'+base).all(workspace,from,end)){
      const info=expose(row)
      roster.set(info.person,{row,info})
    }
  }
  permit(team||b.who===undefined||b.who===key)
  if(b.who!==undefined)requireThat(typeof b.who==='string'&&b.who.length>0&&b.who.length<=120)
  const subject=selection?.identity?selection:team?(b.who!==undefined?roster.get(b.who)?.row:null):{person:key,identity:mine}
  const where=subject?' AND e.person=? AND e.identity=?':b.who!==undefined?' AND 0':''
  const prior=b.before?' AND e.seq<?':b.after!==undefined?' AND e.seq>?':''
  // Page by timestamp and sequence together. Two actions can legitimately
  // share one timestamp. The high-water mark excludes late journal writes
  // during a frozen replay. The ordinary 30-day viewer still uses its own
  // sequence cursor and role checks. A client cannot supply a SQL fragment.
  const newer=cursor?.direction==='later'
  const window=cursor?newer?' AND e.seq<=? AND (e.at,e.seq)>(?,?)':' AND e.seq<=? AND (e.at,e.seq)<(?,?)':''
  const sort=short?newer?' ORDER BY e.at,e.seq LIMIT 12':' ORDER BY e.at DESC,e.seq DESC LIMIT 12':' ORDER BY e.seq DESC LIMIT 501'
  const rows=db.prepare('SELECT e.seq,e.at,e.role,e.person,e.identity,e.event,e.source,m.user_id holder,m.name'+base+
    where+prior+window+sort)
    .all(workspace,from,end,...(subject?[subject.person,subject.identity]:[]),...(b.before?[b.before]:b.after!==undefined?[b.after]:[]),
      ...(cursor?[cursor.ceiling,cursor.time,cursor.seq]:[]))
  const next=rows.length>500?rows[499].seq:undefined
  const events=[]
  for(const {identity,holder,name,person,...row} of rows.slice(0,500)){
    const info=expose({identity,holder,name,person})
    if(!team&&!info.mine)continue
    events.push({...row,...info})
  }
  events.sort((a,b)=>a.at-b.at||a.seq-b.seq)
  const people=team&&b.after===undefined?[...roster.values()].map(p=>p.info):undefined
  return {events,next,days,from,end,team,now,viewer,demo,sample,people}
}
const crmChanges={calls:'lead.call',comments:'lead.comment',assign:'lead.assigned',qualify:'lead.qualified',answers:'lead.updated',start:'lead.started'}
export function crmWrite(path,request){
  if(request.method!=='POST')return
  const action=/^\/api\/leadgen\/leads\/[0-9a-f-]{36}\/(calls|comments|assign|qualify|answers|start)$/.exec(path)?.[1]
  if(!action)return
  const clone=request.clone()
  return async env=>{
    const b=await clone.json()
    const t=await employee(clone,env)
    if(selling(t))append(env.DB.handle,t.actor,crmChanges[action],'server',Date.now(),isId(b.requestId)?b.requestId:null)
  }
}
export async function planEvent(req,env,kind='plan'){
  const b=await req.json()
  if(kind==='step'){
    if(!['toggle','add','remove'].includes(b.action))return
    const {actor}=await employee(req,env)
    // An accepted checklist mutation is scoped by task, step, and revision.
    // The hashed receipt suppresses repeats. No label, object ID or text is retained.
    append(env.DB.handle,actor,b.action!=='toggle'?'task.changed':b.done?'task.checked':'task.unchecked','server',Date.now(),
      JSON.stringify(['step',b.action,b.task,b.id,b.revision]))
    return
  }
  const event=kind==='flow'&&b.action==='start'?'task.created':kind==='flow'&&b.action==='finish'?'task.done':
    kind==='flow'&&b.action==='detach'?'task.changed':
    b.action==='create_entry'&&b.kind==='task'?'task.created':
    b.action==='update_task'&&b.status==='done'?'task.done':
    b.action==='update_task'&&b.status==='active'?'task.started':null
  if(event){
    const {actor}=await employee(req,env)
    append(env.DB.handle,actor,event,'server',Date.now(),b.requestId)
  }
}
export async function workApi(req,env){
  requireThat(req.method==='POST'&&!new URL(req.url).search,405,'post_required')
  const b=await req.json().catch(()=>null)
  requireThat(b&&typeof b.action==='string')
  const t=await employee(req,env)
  if(b.action==='record')return Response.json(record(t,env,b))
  if(b.action==='replay')return Response.json(playback(t,env,b))
  if(b.action==='outside'){
    requireThat(validates(b,['action','app','requestId'])&&one(b.app,tools))
    permit(buying(t)||assistantAccess(env,t.actor))
    const demo=env.BOS_LOCAL_REHEARSAL===true
    // Opaque WebKit partition key. Stable across logins on this installation,
    // independent for different offices, memberships and accounts. Not a grant.
    const profile=!demo&&b.app==='aio'&&env.BOS_AGENT_STAMP
      ?env.BOS_AGENT_STAMP('external-storage/aio/v1',identify(t.actor)):undefined
    const destinations=buying(t)&&!demo&&b.app==='aio'?await env.BOS_DESTINATION_STATUS?.(t.owner):undefined
    return Response.json({app:b.app,allowed:true,demo,profile,destinations})
  }
  if(b.action==='capabilities'){
    requireThat(validates(b,['action','requestId']))
    return Response.json({outside:buying(t)||assistantAccess(env,t.actor),team:t.owner,days,viewer:digest('replay/'+identify(t.actor)),demo:env.BOS_LOCAL_REHEARSAL===true})
  }
  available(false)
}
