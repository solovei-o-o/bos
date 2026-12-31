import {listen} from '../lib/browser-events'
import {requestTab,tabHeader} from '../lib/tab-session'

export type Outside='aio'|'adspower'
export type Destination='meta'|'google'|'snap'|'reddit'|'tiktok'|'other'
export type UiStep='work.open'|'finance.open'|'standards.open'|'planning.open'|'calendar.open'|'team.open'|'trading.open'|'customer.open'|'lead.open'|'crm.open'|
  'tracker.open'|'campaigns.open'|'tracker.copied'|'aio.open'|'aio.link'|'aio.dashboard'|'aio.sources'|'aio.campaigns'|
  'aio.destinations'|'aio.return'|'adspower.open'|'adspower.active'|'adspower.start'|'adspower.desktop'|'adspower.return'|`ads.${Destination}`
type Step=keyof typeof import('../lib/activity-tool.mjs').operations|UiStep|'agent.check'|'agent.received'|'agent.returned'|'agent.reply'|'finance.reviewed'|'finance.matched'|'finance.posted'|'lead.call'|'lead.comment'|'lead.assigned'|'lead.qualified'|'lead.updated'|'lead.started'|'customer.reply'|'customer.lesson'|'customer.guide'|'customer.follow'|'customer.document'|'customer.date'|
  'customer.point'|'customer.offer'|'task.done'|'task.created'|'task.started'|'task.changed'|'task.checked'|'task.unchecked'
export type Source='app'|'declared'|'server'|'demo'
export type WorkEvent={at:number;seq:number;event:Step;person:string;role:string;label:string|null;mine:boolean;source:Source}
export type WorkFrame={viewer:string;demo:boolean;sample?:boolean;people?:Pick<WorkEvent,'person'|'label'|'mine'>[];now:number;from:number;end:number;next?:number;days:number;team:boolean;events:WorkEvent[]}
export type Capabilities={viewer:string;days:number;outside:boolean;team:boolean;demo?:boolean}
// Bypass the shared GET cache. Playback reads and event beacons must not
// invalidate other people's inboxes, nor follow replica or assistant routes.
export async function officePost<T>(endpoint:'locker'|'work',action:string,params:Record<string,unknown>={},signal?:AbortSignal){
  const tab=await requestTab()
  const headers=new Headers({'Content-Type':'application/json',Accept:'application/json'})
  if(tab)headers.set(tabHeader,tab)
  const res=await fetch('/api/bos/'+endpoint,{method:'POST',signal,headers,cache:'no-store',credentials:'same-origin',redirect:'error',
    body:JSON.stringify({...params,requestId:crypto.randomUUID(),action})})
  if(!res.ok){
    const code=(await res.json().catch(()=>null) as {code?:string}|null)?.code
    throw Object.assign(new Error('workspace'),{status:res.status,code})
  }
  return await res.json() as T
}
export const work=<T,>(action:string,params:Record<string,unknown>={},signal?:AbortSignal)=>officePost<T>('work',action,params,signal)

// Share the existing bounded sign-out barrier with calls. Queue only writes
// already in flight, then stop producing telemetry as the session closes.
const recording=new Set<Promise<void>>()
let leaving=false
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
  listen('ym:logout',e=>{
    leaving=true
    const pending=(e as CustomEvent<Promise<unknown>[]>).detail
    if(Array.isArray(pending))pending.push(...recording)
  })
  listen('ym:logout-cancelled',()=>{leaving=false})
}

// Call explicitly at the point of success. Never inspect a clipboard or send
// arbitrary activity details. A failed report must not block the user's work.
export function record(event:UiStep,room?:string){
  if(leaving||typeof document==='undefined'||location.pathname==='/tour')return
  const job=work('record',{event,...(room?{room}:{})}).then(()=>{
    if(!leaving)window.dispatchEvent(new Event('bos:work-update'))
  },()=>{
    if(!leaving)window.dispatchEvent(new Event('bos:work-delayed'))
  }).finally(()=>{recording.delete(job)})
  recording.add(job)
}
export function logPage(view:string){
  const maps:Record<string,UiStep>={calendar:'calendar.open',plan:'planning.open',space:'work.open',campaigns:'campaigns.open',
    finance:'finance.open',expenses:'finance.open',standards:'standards.open',traffic:'tracker.open',insights:'tracker.open',leads:'crm.open',service:'crm.open',trading:'trading.open',staff:'team.open'}
  const event=maps[view]
  if(!event)return
  let seen=false
  const visit=()=>{
    if(document.hidden||seen)return
    seen=true
    record(event)
  }
  // Let navigation settle to avoid capturing immediately superseded panels.
  const timer=setTimeout(visit,140)
  document.addEventListener('visibilitychange',visit)
  return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',visit)}
}
