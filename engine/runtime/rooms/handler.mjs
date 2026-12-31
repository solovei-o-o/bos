import {caseEvent} from '../work/events.mjs'
import {greeting} from './greeting.mjs'
import {contact,contactTime} from './contact.mjs'
import {browse,viewHint,trimBrowsers,canBrowse,closeBrowser} from './browse.mjs'
import {care,attention,revokeView} from './care.mjs'
import {welcome} from '../funnels.mjs'
import {customerSlots,teamContext} from '../core.mjs'
import {waitForUpdate} from './updates.mjs'
import {signals,quality,agenda} from './signals.mjs'
import {myBrief,updateBrief,discardExpiredBriefs} from './brief.mjs'
import {canUse} from '../market/policy.mjs'
import {terminal,simulateOrders} from './trading.mjs'
import {live,trimLive,rings,mode,stop} from './live.mjs'
import {templateView,templateChange} from './templates.mjs'
import {documentAction,openDocument,receipts} from './documents.mjs'
import {viewPage,addPages} from './pages.mjs'
import {available,requireThat,isId,command,rate,stamp,expireRoomAccess,permit,validates} from './base.mjs'
import {inquiry,caseRooms,staffCase,staffContext,guestContext,configure,linkLead,visitor,publicSettings,invite,
  redeem,signOut,makeRecovery,recover} from './reception.mjs'
import {assign,state,isFree,collaborate,readThrough} from './collaboration.mjs'

function enter(req,base,b){
  const guest=guestContext(req,base)
  if(b.action==='welcome')return {...(guest?publicSettings(base):welcome(base,b,publicSettings(base))),active:!!guest}
  if(b.action==='signOut'){
    if(guest){requireThat(guest.room.id===b.room,409,'case_changed');revokeView(guest);closeBrowser(guest.db,guest.room.id);stop(guest.db,guest.room.id)}
    return signOut(guest||base)
  }
  requireThat(!guest,409,'already_signed_in')
  if(b.action==='visit')return visitor(base,b)
  if(b.action==='redeem')return redeem(base,b)
  if(b.action==='recover')return recover(base,b)
  requireThat(false)
}
function enterRoom(req,base,b){
  const ctx=base.staff?{...base,room:staffCase(base,b.room)}:requireThat(guestContext(req,base),401,'client_session')
  // A tab retained across sign-out must never post into the next account.
  requireThat((!base.staff&&b.action==='identify')||ctx.room.id===b.room,409,'case_changed')
  return ctx
}
function changed(req,base,b){
  const ctx=enterRoom(req,base,b)
  // Suspending customer access invalidates the guest session. A team
  // member who still has read access must see the suspension event.
  permit(!isFree(ctx)&&(!!ctx.staff||!ctx.room.suspended))
  const visibility=ctx.staff?'':" AND visibility='shared'"
  const latest=ctx.db.prepare('SELECT max(seq) tail FROM bos_events WHERE room=?'+visibility).get(ctx.room.id).tail??0
  return {room:ctx.room.id,staff:!!ctx.staff,session:ctx.session,changed:latest!==b.after}
}
async function watch(req,base,b){
  const {db,env,workspace}=base
  requireThat(validates(b,['action','requestId','after','room'])&&isId(b.room)&&isId(b.requestId)&&
    Number.isSafeInteger(b.after)&&b.after>=0)
  const read=db.transaction(ctx=>changed(req,ctx,b))
  const view=read.deferred(base)
  if(view.changed)return Response.json({changed:true})
  // Do not keep a database transaction open during the wait.
  const pending=waitForUpdate(db,view,req.signal)
  if(!pending)return Response.json({changed:false,retry:true})
  await pending
  if(req.signal.aborted)return new Response(null,{status:204})
  const again=view.staff?await staffContext(req,env,workspace):base
  const now=read.deferred(again)
  permit(view.session===now.session&&view.staff===now.staff)
  return Response.json({changed:now.changed})
}
function handle(req,base,b,path){
  if(path==='/api/bos/visit')return enter(req,base,b)
  const staff=base.staff
  if(staff){
    if(b.action==='market')return terminal(base,b)
    if(['contactTime','changeZone'].includes(b.action))return contact(base,b)
    if(b.action==='inquiry')return {origin:inquiry(base,b.lead)}
    if(b.action==='signals')return signals(base)
    if(b.action==='agenda')return agenda(base,b)
    if(b.action==='quality')return quality(base,b)
    if(b.action==='list'){
      const state=caseRooms(base,b)
      for(const c of state.cases)c.ringing=rings(base,c.id)
      return state
    }
    if(b.action==='configure')return configure(base,b)
    if(b.action==='link')return command(base,b,'link/'+b.lead,()=>{
      const linked=linkLead(base,b)
      const ctx={...base,room:staffCase(base,linked.id)}
      if(isFree(ctx))assign(ctx,{...b,manager:base.staff.userId,leadRevision:ctx.room.lead_rev})
      return linked
    })
  }
  const ctx=enterRoom(req,base,b)
  const {db,room}=ctx
  if(b.action==='identify'&&!staff)return {id:room.id}
  if(b.action==='assign')return command(ctx,b,room.id,()=>{
    const assigned=assign(ctx,b);closeBrowser(db,room.id);stop(db,room.id);return assigned
  })
  permit(!isFree(ctx))
  if(b.action==='market')return terminal(ctx,b)
  requireThat(path.endsWith('/upload')===(b.action==='upload'),405,'invalid_route')
  if(b.action==='brief'||b.action==='eraseBrief'){
    permit(!room.suspended)
    return updateBrief(ctx,b,req)
  }
  if(b.action==='state')return {...state(ctx,b),...(b.before===undefined?{clock:contactTime(ctx),care:attention(ctx),browse:canBrowse(ctx)?{window:viewHint(ctx)}:undefined}:{}),brief:!room.suspended&&b.before===undefined?myBrief(ctx):null,transport:mode(ctx.env),...(b.before===undefined?receipts(ctx):{})}
  if(b.action==='page')return viewPage(ctx,b)
  if(b.action==='document')return openDocument(ctx,b)
  if(b.action==='read')return readThrough(ctx,b)
  if(b.action==='invite')return invite(ctx)
  if(b.action==='recovery'){const key=makeRecovery(ctx);revokeView(ctx);closeBrowser(db,room.id);stop(db,room.id);return key}
  if(['pulse','requestLive','endLive','acceptLive','focus','signal','connected','mute'].includes(b.action))return live(ctx,b)
  if(room.suspended&&!['access','note','personal','track'].includes(b.action))permit(false)
  if(b.action==='browse'||b.action==='care'){
    const result=b.action==='browse'?browse(ctx,b):care(ctx,b)
    caseEvent(ctx,b,result)
    return result
  }
  if(['templates','getTemplate','prepareTemplate'].includes(b.action))return templateView(ctx,b)
  const committed=command(ctx,b,room.id,()=>{
    if(b.action==='saveTemplate'||b.action==='retireTemplate')return templateChange(ctx,b)
    if(b.action==='upload')return addPages(ctx,b)
    if(['draft','issue','sign','returnDocument'].includes(b.action))return documentAction(ctx,b)
    const result=collaborate(ctx,b)
    if(b.action==='access'){closeBrowser(db,room.id);stop(db,room.id)}
    if(['message','propose','note'].includes(b.action))stamp(db,staff,'case.'+b.action)
    return result
  })
  caseEvent(ctx,b,committed)
  return committed
}
export async function customerApi(req,env,workspace){
  const u=new URL(req.url),path=u.pathname,db=env.DB.handle
  const fromSite=path==='/api/bos/visit'||path==='/api/bos/client'||path==='/api/bos/client/upload'
  available(fromSite||path==='/api/bos/clients'||path==='/api/bos/clients/upload')
  requireThat(req.method==='POST'&&!u.search,405,'post_required')
  const b=await req.json().catch(()=>null)
  requireThat(b&&typeof b==='object'&&!Array.isArray(b)&&typeof b.action==='string'&&b.action.length<=32)
  requireThat(path.endsWith('/upload')===(b.action==='upload'),405,'invalid_route')
  const ctx=fromSite?{db,workspace,env,person:'visit/'+req.headers.get('cf-connecting-ip')}:await staffContext(req,env,workspace)
  if(b.action==='market')permit(canUse(env,'trading'))
  if(!fromSite&&b.action!=='market'&&!canUse(env,'service')){
    // A still open tab can retire its call indicator after uninstall without
    // disclosing any previous counts or keeping a stale incoming-call alert.
    if(b.action==='signals')return Response.json({rooms:0,unread:0,unclaimed:0,due:0,signing:0,call:null})
    return Response.json({code:'package_inactive'},{status:404,headers:{'Cache-Control':'private, no-store'}})
  }
  if(fromSite)rate(ctx,'access',900,60000)
  if(b.action==='greeting'||b.action==='sendGreeting'){
    permit(!fromSite&&ctx.staff&&!ctx.staff.mobileGrant&&path==='/api/bos/clients')
    return Response.json(await greeting(req,ctx,b))
  }
  if(b.action==='suggestTime'){
    permit(ctx.staff&&!ctx.staff.mobileGrant)
    requireThat(Number.isInteger(b.minutes)&&b.minutes>=10&&b.minutes<=240)
    const authorize=()=>{
      const selected=enterRoom(req,ctx,b)
      permit(!isFree(selected)&&!selected.room.suspended)
    }
    authorize()
    const team=await teamContext(env.DB,ctx.staff,env)
    const slots=await customerSlots(team,b.minutes)
    authorize()
    return Response.json({slots})
  }
  if(b.action==='watch'&&path!=='/api/bos/visit')return watch(req,ctx,b)
  // No asynchronous gap between the fresh scope predicate and commit.
  const result=db.transaction(()=>handle(req,ctx,b,path)).immediate()
  return result instanceof Response?result:Response.json(result)
}
export const maintain=env=>expireRoomAccess(env.DB.handle)
export const trimCalls=env=>{discardExpiredBriefs(env.DB.handle);trimLive(env.DB.handle);trimBrowsers(env.DB.handle);simulateOrders(env.DB.handle)}
