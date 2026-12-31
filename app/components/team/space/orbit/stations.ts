import {localSeat} from '../../../../lib/server-seat'
import type {Session} from '../../../leadgen/types'
import type {Desk} from '../../tools'
import {uniqueApps} from '../../../../lib/product-suite'
import {destinations,type Page} from '../../../../lib/team-navigation'
import type {Area} from '../activity'
import type {Lens} from './projector'

// A guide can point to an existing shelf item. It never carries a launch URL.
export type AppAim={id:string;lens:Lens}
export type ShelfTarget={area:Area;page?:Pick<Page,'id'>}
// A workflow hint lives in this open application only. Never include a
// task title, ID or user-supplied step text in a route or stored preference.
export type Instrument={page:Page;area:Area;alerts?:'list'|'settings';workflow?:string}
const placement:Record<string,Area>={
  overview:'plan',plan:'plan',calendar:'plan',chat:'team',mail:'team',docs:'standards',
  profile:'dot',resources:'standards',review:'plan',suite:'dot',assistant:'dot',locker:'dot',
  'core-handoffs':'plan','core-audit':'standards','core-node-work':'standards','core-community':'team',
  'core-onboarding':'standards','core-client-handoffs':'leads','core-goals':'plan',
  'core-planning':'plan','core-inbox':'plan','core-updates':'plan','core-telephony':'leads',
  accessMap:'team',agentHub:'dot',erp:'plan',processStudio:'dot',campaigns:'traffic',projects:'plan',development:'dot',numbers:'leads',partners:'team',
  teams:'team',control:'dot',tools:'dot',team:'team',staff:'team'
}
const homes:Record<Page['group'],Area>={
  money:'finance',sales:'leads',ads:'traffic',personal:'plan',tools:'dot',people:'team',delivery:'plan'
}
export function localStation(page:Page,areas:Area[]):Area{
  const area=placement[page.id]??homes[page.group]
  if(areas.includes(area))return area
  if(area==='finance'&&areas.includes('expenses'))return 'expenses'
  return (area==='leads'||area==='traffic')&&areas.includes('plan')?'plan':'dot'
}

// Navigation is derived from the exact same current desk as the full office.
// Never generate a module URL from a search term, a chat message or a hash.
export function instruments(session:Session,desk:Desk,areas:Area[]):Instrument[]{
  if(!session.appRole||session.appRole!==desk.role||(!session.managed&&!localSeat))return []
  const {buyer,wallets,owner,tracker,garageInbox,buying,reviewScope}=desk
  const pages=destinations(session,{installed:desk.installed,buyer,wallets,owner,tracker,garageInbox,buying,review:!!reviewScope})
  return uniqueApps(pages).map(page=>({page,area:localStation(page,areas)}))
}
