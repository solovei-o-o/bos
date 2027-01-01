// HTTPS port of the scene contract. Session cookies and the active local
// membership are authoritative. There is no Sites token or fake SSO user.
import {createHmac} from 'node:crypto'
import {correspondence,handleSiteApi} from './core.mjs'
import {activityLog,priorities,summary,confirm,Problem,seatRoles,rulebookVersion,playbook} from './desk-views.mjs'
import {refreshDesk,waitForDesk} from './rooms/updates.mjs'
import {employee,identify,planEvent,who} from './work/events.mjs'
import {requireThat,permit,validates,one,rate,digest} from './rooms/base.mjs'
import {page,receipt,logAction,submit,revision,waiting} from './desk-queue.mjs'
import {hasKits,kitReply} from './agent-kits.mjs'
import {availableRoom,officeRooms} from './market/policy.mjs'
import {localWorker} from './local-model.mjs'

const asRole=role=>Object.keys(seatRoles).find(r=>seatRoles[r]===role)
const seatKey=(t,role=asRole(t.actor.membershipRole??t.actor.appRole))=>digest(JSON.stringify([identify(t.actor),t.revision,role]))
// Short-lived visual cues only. The canonical receipt stays in the audited MCP
// ledger. A disabled seat or a changed profile can no longer read the old cue.
const signals=new WeakMap()
export function notifyAgent(db,t,{client,area,review,at}){
  let active=signals.get(db)
  if(!active){active=new Map();signals.set(db,active)}
  const k=seatKey(t),prior=active.get(k)
  const cue={client,area,review,at}
  const batch=prior?.batch.filter(item=>item.at>=at-8000).slice(-7)??[]
  active.delete(k)
  if(active.size>=512)active.delete(active.keys().next().value)
  active.set(k,{batch:[...batch,cue],version:(prior?.version??0)+1})
  refreshDesk(db,'private/'+k)
}
const same=(req,path)=>new Request(new URL(path,req.url),{headers:req.headers})
const named=(id,role,name)=>({id,role,name,active:true})
async function contacts(ctx){
  const {env,t,ownerId}=ctx
  const rows=await correspondence(env.DB,t.actor,' SELECT id,label,role FROM peers ORDER BY label,id').all()
  return rows.results.map(p=>p.id==='@owner'?named(ownerId,'owner','Founder'):named(p.id,asRole(p.role)??'assistant',p.label))
}
async function account(ctx,d){
  const {db,k,worker,me,env}=ctx
  const company=db.prepare("SELECT title FROM lg_core_nodes WHERE workspace_id=? AND id='core'").get(ctx.t.workspace)?.title
  const seq=revision(ctx)
  const rooms=officeRooms(env,me.role)
  // Refresh open workspaces even when two apps share a room. Send an
  // opaque change marker only, never the list of other roles’ packages.
  const packageTag=env.BOS_PACKAGE_TAG?.()
  if(d.packageTag===packageTag&&d.rooms===rooms?.join('/')&&d.user===me.id&&d.seq===seq&&d.full!==true&&(d.route===undefined||d.route===(worker.route??null))&&d.compute===worker.state&&d.idleMinutes===worker.idleMinutes)return {status:'same',seq}
  const people=await contacts(ctx)
  const {list,more}=page(ctx)
  return {status:'ready',seq:revision(ctx),suite:true,people:[me,...people],me:rooms||packageTag?{...me,rooms,packageTag}:me,briefs:list,waiting:waiting(ctx),more:{brief:more},
    host:{company,kits:ctx.kits,...(ctx.t.owner&&!ctx.t.actor.mobileGrant&&env.BOS_SERVICE_IDS?.().length?{addons:true}:{}),model:worker.available&&!env.BOS_LOCAL_REHEARSAL,jobs:worker.mine(k),
      ...(worker.route&&!env.BOS_LOCAL_REHEARSAL?{processor:worker.processor,route:worker.route,compute:worker.state,idleMinutes:worker.idleMinutes}:{})}}
}
async function action(ctx,d){
  const {t,db,k,env,req,me}=ctx
  if(!['task','message'].includes(d.action))return submit(ctx,d,ctx.worker)
  permit(availableRoom(env,d.action==='message'?'team':'plan'))
  // Form submissions only. A model cannot call the workspace as this member.
  const allowed=d.action==='message'?['action','text','to','op']:['action','title','due','priority','op']
  requireThat(validates(d,allowed))
  if(d.action==='message')requireThat(typeof d.to==='string'&&d.to.length>0)
  const prior=receipt(ctx,d)
  if(prior)return prior
  rate({db,person:k},'desk-action',36)
  const people=[me,...await contacts(ctx)]
  const key={tag:(...parts)=>createHmac('sha256',Buffer.from(env.ASTRA_DATA_KEY,'hex')).update(JSON.stringify(['desk-action/1',k,...parts])).digest('base64url')}
  const office=async(_,path,body)=>{
    const headers=new Headers(req.headers)
    headers.delete('content-length')
    const work=new Request(new URL(path,req.url),{method:'POST',headers,body:JSON.stringify(body)})
    const plan=d.action==='task'?work.clone():null
    const response=await handleSiteApi(work,env)
    requireThat(response.ok,response.status,'action_failed')
    if(plan&&response.status===201)await planEvent(plan,env)
    return response.status===204?{}:response.json()
  }
  const id=await confirm({key,s:{people},p:me,office},d)
  await t.validate()
  return logAction(ctx,d,id)
}
async function tool(ctx,d){
  const {req,env,me,role}=ctx
  if(d.name==='bos_dot_inbox'&&d.input?.countOnly===true)return {pending:waiting(ctx),more:false}
  requireThat(d.name==='bos_my_work'&&validates(d.input,['view','locale','channel','currency']))
  const {view='priorities',locale,channel,currency}=d.input
  requireThat((channel===undefined||view==='traffic'&&one(channel,['meta','google','tiktok','chatgpt']))&&
    (currency===undefined||view==='finance'&&one(currency,['USD','EUR','GBP','ILS','UAH','CAD','AUD','USDT']))&&
    (locale===undefined||view==='standards'&&one(locale,['uk','ru','en','he'])))
  if(view==='priorities'){
    const r=await priorities(same(req,'/api/bos/priorities'),env)
    const v=await r.json()
    permit(r.ok)
    return {...v,role}
  }
  permit(availableRoom(env,view))
  if(view==='standards')return {source:'bOS',version:rulebookVersion,sections:playbook(one(locale,['uk','ru','en','he'])?locale:'uk')}
  permit(one(view,['traffic','leads','finance']))
  const params=new URLSearchParams({view})
  if(channel)params.set('channel',channel)
  if(currency)params.set('currency',currency)
  return (await summary(same(req,'/api/bos/summary?'+params),{env,context:{p:me}})).json()
}
// First half identifies only this person's drafts and local agent receipts. The other half tracks
// only the work log the seat can read. A colleague's draft must never wake
// the team, disclose its timing or change the owner's public count.
async function follow(ctx,d){
  const {db,k,t,env,req}=ctx
  requireThat(validates(d,['op','since','client'])&&d.op==='follow'&&typeof d.since==='string'&&
    (!d.since||/^[a-f0-9]{64}$/.test(d.since))&&typeof d.client==='string'&&/^[a-f0-9]{32}$/.test(d.client))
  rate({db,person:k},'desk-follow',180)
  const mine=identify(t.actor)
  const tag=(area,seq)=>createHmac('sha256',Buffer.from(env.ASTRA_DATA_KEY,'hex'))
    .update(JSON.stringify(['desk/follow/1',area,k,seq])).digest('hex').slice(0,32)
  let journalOnly=false
  function current(){
    const filter=t.owner?'':' AND person=? AND identity=?'
    const args=t.owner?[t.workspace]:[t.workspace,who(t.actor),mine]
    // The second row proves that the client saw the previous event in its
    // own authorised log. A gap, a commit, a new actor, or a reconnect must
    // still refresh the full workspace. Both reads use the desk indexes.
    const [latest,prior]=db.prepare("SELECT seq,source FROM bos_work_events WHERE workspace=? AND source!='demo'"+filter+" ORDER BY seq DESC LIMIT 2").all(...args)
    const pulse=signals.get(db)?.get(k)
    const self=tag('self',[revision(ctx),ctx.worker.route,ctx.worker.state,ctx.worker.idleMinutes,pulse?.version??0,pulse?.batch.at(-1)?.at??0])
    journalOnly=latest?.source==='app'&&d.since===self+tag('work',prior?.seq??0)
    return self+tag('work',latest?.seq??0)
  }
  let cursor=current()
  if(cursor===d.since){
    const room=t.owner?'team/'+t.workspace:'work/'+mine
    const pending=waitForDesk(db,{room,session:k,second:'private/'+k},req.signal)
    requireThat(pending,429,'slow_down')
    await pending
    requireThat(!req.signal.aborted,408,'closed')
    const next=await employee(req,env)
    permit(identify(next.actor)===mine&&next.revision===t.revision&&next.owner===t.owner)
    cursor=current()
  }
  const checkedAt=Date.now()
  const receipts=d.since&&cursor.slice(0,32)!==d.since.slice(0,32)?
    signals.get(db)?.get(k)?.batch.filter(item=>item.at>=checkedAt-8000&&item.at<=checkedAt):undefined
  return {cursor,checkedAt,...(journalOnly?{journalOnly:true}:{}),...(receipts?.length?{receipts}:{})}
}
async function dispatch(ctx,op,d){
  switch(op){
    case 'follow':return follow(ctx,d)
    case 'me':return account(ctx,d)
    case 'gpu-control':{
      permit(ctx.t.owner&&ctx.role==='owner'&&!ctx.env.BOS_LOCAL_REHEARSAL)
      requireThat(d.route===ctx.worker.route&&!!d.route,409,'compute_changed')
      requireThat(d.action==='pause'?validates(d,['route','action']):
        d.action==='configure'&&validates(d,['route','action','minutes','key','approve']))
      rate({db:ctx.db,person:ctx.k},'desk-power',8)
      await ctx.t.validate()
      const status=await ctx.worker.gpu(d,()=>ctx.t.validate())
      return {status,idleMinutes:ctx.worker.idleMinutes}
    }
    case 'check-model':{
      permit(ctx.t.owner&&ctx.role==='owner'&&!ctx.env.BOS_LOCAL_REHEARSAL)
      requireThat(validates(d,[]))
      rate({db:ctx.db,person:ctx.k},'desk-model',4)
      await ctx.t.validate()
      return {status:await ctx.worker.check()}
    }
    case 'history':
      requireThat(d.kind==='brief'&&Number.isSafeInteger(d.before)&&d.before>0)
      return page(ctx,d.before,d.states===true,d.waiting===true)
    case 'signal':{
      const latest=page(ctx).list[0]
      return {phase:!latest||Date.now()-(latest.answered??latest.at)>1800000?'ready':
        latest.status==='open'?'queued':latest.status==='answered'?'answered':'ready'}
    }
    case 'act':return action(ctx,d)
    case 'tool':return tool(ctx,d)
    default:requireThat(false,404,'missing')
  }
}
export async function localDesk(req,instance){
  try{
    const {env}=instance,url=new URL(req.url)
    if(url.pathname==='/api/bos/workspace-activity'){
      const {actor}=await employee(req,env)
      const feed=instance.activity??=activityLog(env.DB.handle)
      return feed.browser(identify(actor),req,env)
    }
    if(url.pathname==='/api/bos/priorities'){
      await employee(req,env)
      return priorities(req,env)
    }
    permit(!url.search&&req.method==='POST'&&req.headers.get('origin')===url.origin)
    const t=await employee(req,env)
    const role=asRole(t.actor.membershipRole??t.actor.appRole)
    permit(role)
    // Keep the durable deployment ID out of the roster returned to staff.
    const tag=createHmac('sha256',Buffer.from(env.ASTRA_DATA_KEY,'hex')).update('desktop-owner/1:'+instance.c.id).digest('hex')
    const ownerId=tag.slice(0,8)+'-'+tag.slice(8,12)+'-4'+tag.slice(13,16)+'-8'+tag.slice(17,20)+'-'+tag.slice(20,32)
    const me=named(t.owner?ownerId:t.actor.membershipId,role,t.name)
    const d=await req.json().catch(()=>null)
    requireThat(d&&typeof d==='object'&&!Array.isArray(d))
    const counts=async()=>{
      const v=await (await priorities(same(req,'/api/bos/priorities?view=space'),env)).json()
      return {tasks:v.totals.tasks,work:v.work}
    }
    const k=seatKey(t,role)
    const worker=instance.agent??localWorker()
    if(url.pathname==='/api/bos/desk/kit'){
      rate({db:env.DB.handle,person:k},'desk-kit',20)
      await t.validate()
      return kitReply(instance.c,d)
    }
    const ctx={t,db:env.DB.handle,req,env,me,k,worker,role,ownerId,counts,kits:hasKits(instance.c)}
    const result=await dispatch(ctx,url.pathname.slice('/api/bos/desk/'.length),d)
    await t.validate()
    return Response.json(result,{headers:{'Cache-Control':'private, no-store'}})
  }catch(error){
    if(error instanceof Problem)return Response.json({code:error.message},{status:error.status})
    throw error
  }
}
