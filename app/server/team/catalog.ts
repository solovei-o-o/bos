import {visibleViews} from './work-views.ts'
import {inboxStatus} from '../garage-public-chat.ts'
import {canRecord} from './context-history.ts'
import {ownerActions} from '../../lib/owner-actions.ts'
import {canMonitor,destinations} from '../../lib/team-navigation.ts'
import {crmProjects} from '../../lib/team-roles.ts'
import {createLinks,widgets,type Layout,type Widget} from '../../lib/workspace-agent.ts'
import type {Notebook} from '../../lib/journey.ts'
import {canOpenAioTracker} from '../aio-tracker.ts'
import type {Team,TeamEnv} from './access.ts'
import {reviewAccess} from './acceptance.ts'
import {advertisingChannels,personalSources} from './navigation.ts'
import {connections} from './google.ts'
import {canSeeIntake,type Business} from './leads.ts'
import {buyingProjects} from './outcomes.ts'

export async function deskRights(t:Team,env:TeamEnv){
  const [buying,personal,reviewScope,visitors]=await Promise.all([advertisingChannels(t),personalSources(t),reviewAccess(t),
    ['owner','admin','sales_head','manager'].includes(t.actor.appRole)&&t.actor.membershipRole!=='desk_supervisor'
      ? inboxStatus(t.db,{workspaceId:t.workspace,actor:t.actor,role:'manager',isTest:false}).catch(()=>null)
      : null])
  const scope={garageInbox:!!visitors?.available,visitors:visitors?.available?visitors:undefined,
    reviewScope,personal,buying,wallets:t.finance,buyer:t.buyer&&(t.full||personal||buying.length>0),
    tracker:canOpenAioTracker(t.actor,env.AIO_BUYER_PILOT_PRINCIPAL),owner:t.owner,full:t.full,monitor:t.monitor}
  const installed=env.BOS_INSTALLED?.()
  if(!installed)return {...scope,installed:undefined}
  // Do not hand a member the inventory of other roles.
  const allowed=destinations(t.actor,{...scope,installed:[...installed],review:!!reviewScope})
  return {...scope,installed:allowed.filter(p=>installed.includes(p.id)).map(p=>p.id)}
}
export async function homeLayout(t:Team,book:Pick<Notebook,'home'|'homeView'>={},env?:TeamEnv):Promise<Layout>{
  const enabled=env?.BOS_INSTALLED?.()
  const has=(...ids:string[])=>!enabled||ids.some(id=>enabled.includes(id))
  const requested=has('leads','adLeads')&&canSeeIntake(t)?t.buyer?await buyingProjects(t):t.actor.projectIds:[]
  const garage=requested.includes(crmProjects.garage),adu=requested.includes(crmProjects.adu)
  const department=!t.full&&!t.monitor&&(['manager','tech','worker','finance','affiliate_manager'].includes(t.actor.appRole)||
    t.buyer&&requested.length>0)
  const pinned=has('plan')&&book.homeView&&(await visibleViews(t)).find(v=>v.id===book.homeView&&v.layout==='dashboard')?.id
  const allowed:Record<Widget,boolean>={garage:false,leads:garage,adu,
    team:has('staff')&&canMonitor(t.actor),plan:has('plan'),stats:has('plan','finance','chat'),week:has('plan'),deadlines:has('plan'),department:department&&has('leads','adLeads','plan','finance','jobs'),calendar:has('calendar'),work:!!pinned}
  const available=widgets.filter(k=>allowed[k])
  const prominent:Widget=t.monitor?'team':t.position==='adu'?'adu':allowed.garage?'garage':department?'department':'plan'
  const standard=[...new Set<Widget>([prominent,'plan','stats','deadlines','calendar','week','department'])].filter(k=>allowed[k])
  const visible=book.home?book.home.filter(k=>allowed[k]):standard
  return {available,visible,default:standard,...pinned?{work:pinned}:{}}
}
export async function catalog(t:Team,env:TeamEnv){
  const [scope,google]=await Promise.all([deskRights(t,env),connections(t,env)])
  const pages=destinations(t.actor,{...scope,review:!!scope.reviewScope})
  return {pages,create:createLinks(pages,google.connected.includes('mail'))}
}
export async function workspaceTools(t:Team,env:TeamEnv,book:Notebook){
  const [{pages,create},board]=await Promise.all([catalog(t,env),homeLayout(t,book,env)])
  const businesses:Business[]=[]
  if(board.available.includes('leads'))businesses.push('garage')
  if(board.available.includes('adu'))businesses.push('adu')
  return {version:1,position:t.position,
    read:['conversation','history','tools','autopilot',...canRecord(env)?['context']:[],...businesses.length?['leads',...t.buyer?['studio']:[]]:[],...t.owner?['usage','owner']:[]],
    businesses,board,
    ...(t.owner?{owner:ownerActions(pages,'uk').map(({id,href,section,operations})=>({id,href,section,operations}))}:{}),
    pages:pages.map(({id,href,group,parent})=>({id,href,group,parent})),
    compose:create.map(({id,href})=>({id,href,requiresConfirmation:true})),
    // No module can declare a web URL, executable instruction or publication authority.
    publish:false,studio:t.buyer?businesses:[]}
}
