// Optional interactive surfaces. Login, offboarding, provider disconnects,
// consent withdrawal, recovery, delivery to existing public routes, history
// and shared records keep their own lifecycle. Installation never grants a role.
const needed=new Map()
function gates(area,keys,features){
  for(const key of keys.split(' '))needed.set('/api/'+area+'/'+key,features.split(' '))
}
gates('team','calendar icloud icloud-events google-mirror google-events','calendar')
gates('team','google-docs','docs')
gates('team','work-views work-items work-time task','plan')
gates('team','chat-sources poll folders spaces chat-watch chat-file messenger messages telegram slack','chat')
gates('team','ap-document ap-period payables payment-orders finance','finance')
gates('team','treasury','wallets finance')
gates('team','wallets','wallets')
gates('team','directory','directory')
gates('team','mail','mail')
gates('team','traffic','traffic insights campaigns')
gates('team','review-roster','review')
gates('bos','enterprise','erp')
gates('bos','finance','finance')
gates('bos','locker','locker')
gates('bos','studio','studio')
gates('bos','company','resources')
gates('bos','clients','service trading')
gates('bos','clients/upload','service')
gates('leadgen','buying/campaigns','campaigns')
gates('leadgen','buying/tracker','traffic insights')
gates('leadgen','buying/meta-submissions','adLeads quality')
gates('leadgen','buying/campaign-performance','campaigns traffic quality insights')
gates('leadgen','admin/shift-review','shiftReview')
gates('leadgen','owner-overview','control')
gates('leadgen','technical/tools','tools')
gates('admin/leadgen','zapier-forms','zapier integrations')
gates('core','planning','plan calendar')
gates('core','client-handoff','core-client-handoffs')
gates('core','finance','core-finance core-budget core-growth')
gates('core','shared-mail','mail')
for(const tab of ['audit','budget','community','goals','growth','handoffs','inbox','materials','node-work','onboarding','publishing'])
  gates('core',tab,'core-'+tab)
export function inactive(inventory,path,method){
  if(!inventory)return false
  if(path.startsWith('/api/leadgen/technical/tools/'))return !inventory.allows('tools')
  // Analytics and the tracking screen render the campaign lookup, but
  // creating and editing a campaign still needs the Campaigns application.
  if(path==='/api/leadgen/buying/campaigns'&&method==='GET')
    return !['campaigns','traffic','insights'].some(inventory.allows)
  if(path==='/api/team/treasury'&&method!=='GET')return !inventory.allows('wallets')
  if(path==='/api/team/workflows')return method!=='GET'&&!inventory.allows('plan')
  const ids=needed.get(path)??(path.startsWith('/api/core/planning/')?['plan']:undefined)
  return ids!==undefined&&!ids.some(inventory.allows)
}
export function canUse(env,...keys){
  const active=env?.BOS_INSTALLED?.()
  return !active||keys.some(id=>active.includes(id))
}
export function availableRoom(env,id){
  const byRoom={plan:['plan'],team:['chat'],finance:['finance'],expenses:['finance'],standards:['resources'],
    leads:['leads','adLeads'],traffic:['traffic','insights','campaigns','aio','adspower','adLeads','spend','quality','studio']}
  return id==='dot'||Object.hasOwn(byRoom,id)&&canUse(env,...byRoom[id])
}

// A seat sees only the rooms it could use even in a full office. Only a
// reduced projection is sent, so a complete installation keeps its wire shape.
export function officeRooms(env,role){
  const seats=['dot','plan','team',...['owner','buyer'].includes(role)?['traffic']:[],
    ...role==='owner'?['leads']:[],['owner','finance'].includes(role)?'finance':'expenses','standards']
  const active=seats.filter(id=>availableRoom(env,id))
  return active.length===seats.length?undefined:active
}
