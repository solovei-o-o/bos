import {positionLabel,type Position} from './team-roles.ts'
// Presentation only. The Sites gateway and the company runtime both check
// the active seat. Changing the html attribute never grants capabilities.
export const serverSeat=typeof document!=='undefined'&&document.documentElement.dataset.bosServer==='1'
// Self-hosted HTTPS shares the scene, never the Sites identity or grant flow.
export const localSeat=typeof document!=='undefined'&&document.documentElement.dataset.bosLocal==='1'&&!serverSeat
export const serverCare=localSeat&&document.documentElement.dataset.bosCare==='1'
export const officeMail=serverSeat&&document.documentElement.dataset.bosMail==='1'
export const jobLabel=(position:Position)=>serverSeat&&position==='project_manager'?'Owner’s Assistant':positionLabel[position]
export const showSidecar=(pane:'dot'|'team'='dot',draft?:string,wide=false)=>{
  if(!serverSeat)return false
  window.dispatchEvent(new CustomEvent('bos:sidebar',{detail:{pane,draft,wide}}))
  return true
}

export const officeRoutes:Readonly<Record<string,string>>={day:'/crm',tasks:'/crm?view=plan',chat:'/crm?view=chat',costs:'/crm?view=finance',space:'/crm?view=space&mode=cloud',activity:'/crm?view=space&mode=cloud&panel=activity',
  suite:'/crm?view=suite',calendar:'/crm?view=calendar',mail:'/crm?view=mail',docs:'/crm?view=docs',
  profile:'/crm?view=profile',resources:'/crm?view=resources',aio:'/crm?view=aio',adspower:'/crm?view=adspower',studio:'/crm?view=studio',
  leads:'/admin?tab=leads',ledger:'/crm?view=finance&show=ledger',tracker:'/buyer?view=insights',locker:'/crm?view=locker'}

export function officeDestination(route:unknown,detail?:{id?:unknown;due?:unknown}){
  if(typeof route!=='string'||!Object.hasOwn(officeRoutes,route))return
  const url=officeRoutes[route]
  if(!detail||typeof detail.id!=='string'||!/^[\w.-]{1,160}$/.test(detail.id))return url
  if(route==='costs')return url+'&request='+encodeURIComponent(detail.id)
  if(route==='tasks'&&typeof detail.due==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(detail.due))
    return url+'&entry='+encodeURIComponent(detail.id)+'&day='+detail.due
  return url
}
