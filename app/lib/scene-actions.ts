// Ephemeral effects for one visible application. Never use these hints for
// audit, progression, authorization, delivery reports or saving work. The
// subscriber receives only a closed vocabulary. It cannot see URLs, payloads,
// response bodies, customer details, account identifiers or DOM input.
export type Prop='plan'|'messages'|'phone'|'campaign'|'chart'|'team'|'person'|'doc'|'appointment'|'gear'|'network'|'creative'|'rocket'|'star'|'mail'|'target'
export type Gesture='begin'|'answer'|'failure'|'inspect'
export type Motion='send'|'edit'|'open'|'react'|'add'|'move'|'attach'|'plan'|'review'|'finish'|'hide'|'connect'
export type Hint=Motion|'background'
type Sink=(gesture:Gesture,prop:Prop,request?:symbol,motion?:Motion)=>void

// These hints are selected at the request boundary. No raw action, key or
// text can be promoted to a label. A poll, read receipt or sync is silent.
const hints:Record<string,Hint>={
  active:'background',arrive:'background',seen:'background',status:'background',sync:'background',
  draft:'background',typing:'background',receipt:'background',read:'background',list:'background',preview:'background',
  search:'background',ping:'background',heartbeat:'background',signals:'background',secret:'background',
  unlock:'background',rotate:'background',pair:'background',subscribe:'background',credentials:'background',
  topUp:'background',saveSpend:'background',createFunding:'background',recording_access:'background',
  add:'add',create:'add',create_task:'add',create_node:'add',create_entry:'add',generate:'add',
  update_task:'edit',update:'edit',edit:'edit',save:'edit',configure:'edit',style:'edit',
  react:'react',like:'react',vote:'react',highlight:'react',pin:'react',equip:'react',claim:'react',
  open:'open',select:'open',visit:'open',browse:'open',focus:'open',inquiry:'open',
  file:'attach',upload:'attach',link:'attach',sign:'attach',returnDocument:'attach',import:'attach',
  send:'send',sendGreeting:'send',share:'send',message:'send',reply:'send',propose:'send',respond:'send',deliver:'send',
  move:'move',transfer:'move',assign:'move',route:'move',rebind:'move',
  bookTime:'plan',schedule:'plan',offerTime:'plan',track:'plan',changeZone:'plan',
  review:'review',accept:'review',assess:'review',verify:'review',approve:'review',
  finish:'finish',complete:'finish',close:'finish',endLive:'finish',
  mute:'hide',archive:'hide',remove:'hide',delete:'hide',cancel:'hide',cancelTime:'hide',leave:'hide',
  connect:'connect',disconnect:'connect',unlink:'connect',revoke:'connect',invite:'connect'
}
export function identify(action:unknown){
  if(view&&typeof action==='string'&&Object.hasOwn(hints,action))return hints[action]
}
let view:Sink|undefined
export function observeActions(next:Sink){
  view=next
  return ()=>{if(view===next)view=undefined}
}
function display(sink:Sink,gesture:Gesture,prop:Prop,request?:symbol,motion?:Motion){
  // A rendering fault must never prevent an edit from reaching the server.
  try{if(view===sink)sink(gesture,prop,request,motion)}catch{/* a closed view has no effect */}
}
export function inspect(prop:Prop){
  if(view)display(view,'inspect',prop)
}
function signal(prop?:Prop,hint?:Hint){
  const sink=view
  if(!sink||!prop||hint==='background')return
  // This handle is non-serializable. Concurrent replies are paired by
  // identity, never inferred from their labels, sequence or arrival time.
  const ticket=Symbol()
  display(sink,'begin',prop,ticket,hint)
  let ended=false
  return (ok:boolean)=>{
    if(ended)return
    ended=true
    display(sink,ok?'answer':'failure',prop,ticket,hint)
  }
}

const app:Record<string,Prop>={
  'core/planning':'plan','core/worker-assignment':'team','core/client-handoff':'mail',
  'core/worker-handoff':'mail','core/handoffs':'mail','core/campaign-links':'network',
  'core/direction':'target','core/goals':'target','core/owner-decision':'doc','core/feed':'messages',
  'core/community':'team','core/materials':'creative','core/node-work':'doc','core/comms':'messages',
  'core/symbiotic':'team','core/display-preferences':'gear','core/growth':'chart',
  'core/shared-mail':'mail','core/onboarding':'star','core/publishing':'rocket','core/inbox':'mail',
  'team/messenger':'messages','team/poll':'messages','team/day':'plan','team/hours':'appointment',
  'team/google-requests':'messages','team/google-mirror':'appointment','team/arrival':'star',
  'team/alerts':'mail','team/directory':'team','team/calendar':'appointment','team/google-events':'appointment','team/icloud-events':'appointment',
  'team/workflows':'plan','team/task':'plan','team/work-items':'plan','team/work-time':'plan','team/work-views':'plan',
  'team/messages':'messages','team/chat-file':'doc','team/chat-sources':'network',
  'team/guide':'doc','team/outcomes':'target','team/google-docs':'doc','team/mail':'mail',
  'team/outbox':'mail','team/highlight':'star','team/preferences':'gear','team/staff':'team',
  'team/folders':'doc','team/portrait':'person','team/routine':'plan','team/companion':'star',
  'team/traffic':'campaign','team/review-roster':'team','team/spaces':'team',
  'team/slack':'network','team/telegram':'network','team/connected-agent':'gear',
  'leadgen/manager-desk':'phone','leadgen/sales-routing':'network','leadgen/telegram-sales':'messages',
  'leadgen/traffic-review':'chart','leadgen/zapier-forms':'network','leadgen/events':'network',
  'leadgen/supervisor':'phone','leadgen/production-release':'rocket','leadgen/leads':'person','leadgen/buying':'campaign','leadgen/shifts':'phone',
  'leadgen/ops':'plan','leadgen/technical':'gear','leadgen/projects':'plan',
  'leadgen/desks':'team','leadgen/sources':'network','leadgen/integrations':'network',
  'leadgen/assignments':'team','leadgen/teams':'team','leadgen/partners':'team',
  'leadgen/campaigns':'campaign','leadgen/callbacks':'phone','leadgen/jobs':'plan',
  'bos/company':'doc','bos/studio':'creative','bos/development':'rocket','bos/aio-links':'network',
  'bos/connectors':'network','bos/routing':'network','bos/mail':'mail'
}
export function visualRequest(path:string,method?:string,hint?:Hint){
  if(!view||!method||!['POST','PATCH','PUT','DELETE'].includes(method.toUpperCase()))return
  if(hint==='background'||/\/(?:spend|finance|auth|payments?|access|wallets?|budget|funding|credentials|signins|secrets?|tokens?|telemetry)(?:[/\x3F]|$)/.test(path))return
  const key=/^\/api\/(?:admin\/)?([a-z]+\/[a-z-]+)(?:[/?]|$)/.exec(path)?.[1]
  if(!key||!Object.hasOwn(app,key))return
  // Only public job categories cross the bridge. No path, verb or metadata
  // from a profile or chat is passed to the renderer or the activity log.
  const part=path.split('?')[0]
  const prop=key==='leadgen/leads'&&/\/(?:calls?|dial|callback)$/.test(part)?'phone':
    key==='core/comms'&&hint==='attach'?'doc':app[key]
  return signal(prop,hint)
}
const service:Record<string,Prop>={
  ask:'messages',deliver:'mail',respond:'messages',finish:'plan',endLive:'phone',
  share:'network',unshare:'network',review:'star',
  message:'messages',sendGreeting:'messages',note:'doc',assess:'star',sign:'doc',
  bookTime:'appointment',cancelTime:'appointment',offerTime:'appointment',changeZone:'appointment',
  assign:'team',track:'plan',visit:'person',browse:'network',care:'messages',propose:'doc',
  link:'network',returnDocument:'doc',market:'chart',configure:'gear',retireTemplate:'doc'
}
export function serviceRequest(action:string){
  if(view&&Object.hasOwn(service,action))return signal(service[action],identify(action))
}
