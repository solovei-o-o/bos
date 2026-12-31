// An existing work journal supplies both the desktop replay and the aggregate
// in ChatGPT. Never hand a browser or model database keys or per-person ids.
import {employee,append,identify,who,recentFrame,assistantAccess} from '../runtime/work/events.mjs'
import {privateJson} from '../runtime/private-response.mjs'
import {deny} from './bridge.mjs'
import {activityPath,activityInput,activityArea as area} from '../../app/lib/activity-tool.mjs'
export {activityTool,activityPath,activityInput} from '../../app/lib/activity-tool.mjs'
const category=(event,source)=>event.startsWith('agent.')?'agent':source==='declared'?'declared':source==='server'?'committed':'navigation'
const toEntry=r=>({area:area(r.event),kind:category(r.event,r.source),at:r.at})
// Preserve each person's last real motion when a noisy desk fills the
// 12-event player. Emit only a bounded view for the signed-in owner. Never
// expose retired actors, raw identities, historical positions or a directory
// to the integration. A hidden tab does not generate presence.
function recentPositions(db,t,frame,at,selection){
  const from=at-120000
  const toMarker=r=>({person:r.person,seq:r.seq,...toEntry(r),...(r.event==='standards.open'?{standards:true}:{})})
  if(selection?.identity||frame.length<12||frame[0].at<from){
    const unique=new Map()
    for(const row of frame)if(row.at>=from&&!row.person.startsWith('inactive-'))unique.set(row.person,toMarker(row))
    return [...unique.values()]
  }
  const mine=identify(t.actor)
  const rows=db.prepare(`WITH fresh AS (
    SELECT person,identity,seq,at,event,source,
      ROW_NUMBER() OVER (PARTITION BY identity ORDER BY at DESC,seq DESC) AS priority
    FROM bos_work_events WHERE workspace=? AND at>=? AND at<=? AND source!='demo'${selection?.agent?" AND event GLOB 'agent.*'":''})
    SELECT f.person,f.identity,f.seq,f.at,f.event,f.source,m.user_id holder FROM fresh f
    LEFT JOIN lg_members m ON m.workspace_id=? AND m.id=f.person AND m.status='active'
    WHERE f.priority=1 ORDER BY f.at DESC, f.seq DESC LIMIT 96`).all(t.workspace,from,at,t.workspace)
  return rows.filter(r=>r.person===t.key?r.identity===mine:
    !!r.holder&&identify({membershipId:r.person,workspaceId:t.workspace,userId:r.holder})===r.identity).map(toMarker)
}
// Resolve one active member in the signed workspace. Never take a workspace,
// user id, role or an identity stamp from a filter, client or plugin.
function select(db,t,value){
  if(value===undefined)return
  if(value==='agent')return {agent:true}
  if(!t.owner||typeof value!=='string')return false
  if(value==='@owner')return {person:t.key,identity:identify(t.actor)}
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(value))return false
  const holder=db.prepare("SELECT user_id holder FROM lg_members WHERE workspace_id=? AND id=? AND status='active'").get(t.workspace,value)?.holder
  if(!holder)return false
  return {person:value,identity:identify({membershipId:value,workspaceId:t.workspace,userId:holder})}
}
function read(db,viewer,{minutes=60},at,stamp,selection){
  const from=at-minutes*60000
  const member=viewer.team?selection?.identity?[selection.person,selection.identity]:[]:[viewer.person,viewer.stamp]
  const filter=" FROM bos_work_events WHERE workspace=? AND at>=? AND at<=? AND source!='demo'"+
    (selection?.agent?" AND event GLOB 'agent.*'":'')+(member.length?' AND person=? AND identity=?':'')
  const args=[viewer.workspace,from,at,...member]
  const rows=db.prepare('SELECT event,source,COUNT(*) n'+filter+' GROUP BY event,source').all(...args)
  const places={dot:0,workspace:0,plan:0,sales:0,traffic:0,finance:0}
  const kinds={agent:0,committed:0,navigation:0,declared:0}
  let total=0
  for(const {event,source,n} of rows){
    total+=n
    places[area(event)]+=n
    kinds[category(event,source)]+=n
  }
  const {n:participants,ceiling}=db.prepare('SELECT COUNT(DISTINCT identity) n,MAX(seq) ceiling'+filter).get(...args)
  if(stamp)stamp.ceiling=ceiling??0
  const recent=db.prepare('SELECT event,source,at'+filter+' ORDER BY at DESC,seq DESC LIMIT 12').all(...args).map(toEntry)
  return {status:'verified',scope:viewer.team?'team':'mine',at,minutes,total,participants,places,kinds,recent}
}
export function activityLog(db,clock=Date.now){
  const open=new Map()
  function remember(user,actor,env,wake){
    const t=clock()
    for(const [id,p] of open)if(p.until<=t)open.delete(id)
    const viewer={team:actor.appRole==='owner',workspace:actor.workspaceId,person:who(actor),stamp:identify(actor)}
    viewer.reader=viewer.stamp+(assistantAccess(env,actor)?"/assigned":"/standard")
    const last=open.get(user)
    const current=last&&Object.keys(viewer).every(k=>last[k]===viewer[k])?last:viewer
    current.until=t+24000
    if(wake)current.wake=wake
    open.set(user,current)
  }
  async function connect(user,req,env,wake){
    const {actor}=await employee(req,env)
    remember(user,actor,env,wake)
  }
  // No journal writes. Reporting on the journal must not increase its
  // own counts. The encrypted receipt cannot refresh a disconnected grant.
  async function reviewed(user,result,stamp,source,save){
    const viewer=open.get(user),now=clock()
    if(!viewer||viewer!==stamp.viewer||viewer.until<=now||result.at<=now-90000)return
    const {at,minutes,total,participants}=result
    const changed=await save(viewer.reader,{at,minutes,total,participants,source},stamp.ceiling)
    if(changed&&viewer===open.get(user)&&viewer.wake)await viewer.wake()
  }
  function report(user,args,stamp){
    if(!activityInput(args))return
    const viewer=open.get(user),at=clock()
    if(!viewer||viewer.until<=at)return {status:'panel_required'}
    if(stamp)stamp.viewer=viewer
    return read(db,viewer,args,at,stamp)
  }
  async function browser(user,req,env,latest){
    if(req.method!=='POST'||req.url.length>4096)return deny(405)
    const input=await req.clone().json().catch(()=>null)
    const extra=Object.hasOwn(input??{},'filter')?1:0
    if(input?.view==='scene'&&Object.keys(input).length===2+extra&&typeof input.minutes==='number'&&activityInput({minutes:input.minutes})){
      const saved=!extra&&latest?await latest(user).catch(()=>undefined):undefined
      const team=await employee(req,env)
      remember(user,team.actor,env)
      // No callback, subscription or tool can call this branch. Derive
      // summaries and event labels from one database turn and time base.
      const stamp={}
      const selection=select(db,team,input.filter)
      if(selection===false)return deny(403)
      const totals=read(db,open.get(user),input,clock(),stamp,selection)
      if(totals?.status!=='verified')return deny(403)
      const {events:frame,viewer}=recentFrame(team,env,totals.at-totals.minutes*60000,totals.at+1,undefined,selection)
      const positions=team.owner?recentPositions(db,team,frame,totals.at,selection):undefined
      const check=!selection&&saved?.reader===open.get(user)?.reader&&saved?.check
      const fresh=check&&check.at<=totals.at&&check.at>totals.at-90000
      return privateJson({totals,frame,viewer,ceiling:stamp.ceiling,...(positions?{positions}:{}),...(fresh?{check}:{})})
    }
    if(input?.view==='page'){
      const {minutes,at,viewer,ceiling,direction,time,seq}=input
      const now=clock()
      if(Object.keys(input).length!==8+extra||typeof minutes!=='number'||!activityInput({minutes})||
         ![at,ceiling,time,seq].every(n=>Number.isSafeInteger(n)&&n>0)||seq>ceiling||
         !['earlier','later'].includes(direction)||typeof viewer!=='string'||viewer.length>128||
         at>now||at<now-86400000||time<at-minutes*60000||time>at)return deny(400)
      const team=await employee(req,env)
      // The client supplies only the window boundary. Every page rechecks
      // the current role in the same journal query as the live frame.
      const selection=select(db,team,input.filter)
      if(selection===false)return deny(403)
      const page=recentFrame(team,env,at-minutes*60000,at+1,{ceiling,direction,time,seq},selection)
      if(viewer!==page.viewer)return deny(409)
      return privateJson({frame:page.events,viewer,team:page.team})
    }
    if(!activityInput(input))return deny(400)
    await connect(user,req,env)
    return privateJson(report(user,input))
  }
  // Verified panel receipts only. Grant- and run-bound idempotence covers
  // simultaneous tabs and retransmission when the client misses an ACK.
  async function receipt(user,req,env,response){
    const data=await req.clone().json()
    if(data?.op!=='receipt'||!data.counts||!response.ok||!(await response.clone().json()).ok)return false
    const {actor}=await employee(req,env)
    remember(user,actor,env)
    append(db,actor,'agent.check','server',clock(),'dot-check/'+data.run)
    return true
  }
  async function reply(user,req,env,seq,at){
    const {actor}=await employee(req,env)
    // Only the D1 gateway can assert a committed draft. Manual paste,
    // a queued request, a progress tick or an MCP call by itself is not a reply.
    append(db,actor,'agent.reply','server',at,'dot-reply/'+seq)
  }
  async function handoff(req,env,legacy){
    const d=await req.clone().json()
    const sent=d.op==='supply'
    // These are distinct from the original question or a confirmed D1
    // answer. Only a scoped MCP pull can request a supply or a draft ACK.
    // On new gateways the signed commit already records the answer.
    if(!sent&&!(legacy&&d.op==='ack'))return false
    const {actor}=await employee(req,env)
    const event=sent?'agent.received':'agent.returned'
    append(db,actor,event,'server',clock(),event+'/'+d.seq)
    return true
  }
  return {connect,browser,report,reviewed,receipt,reply,handoff}
}
