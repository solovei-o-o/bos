import {aduPartnerDesk} from './adu-partner.ts'

// Use only a verified membership or the signed session here. A display name,
// email, local storage or a profile's chat department never grants a right.
export const crmProjects = {
  garage: '00000000-0000-4000-8000-5783cbb445c4',
  adu: aduPartnerDesk,
} as const
export type Position = 'founder' | 'founder_assistant' | 'devops' | 'meta_ads' | 'project_manager' | 'finance' | 'garage' | 'adu' | 'staff'
type Scope = {
  appRole?: string
  membershipRole?: string
  capabilities?: readonly string[]
  projectIds?: readonly string[]
}
export function fullWorkspace(a:Scope) {
  return a.appRole==='owner'||(a.appRole==='admin'&&(
    a.membershipRole==='founder_assistant'||a.membershipRole==='devops'||a.capabilities?.includes('workspace.full')===true))
}
export function monitoring(a:Scope) {
  return a.membershipRole==='project_manager'||a.capabilities?.includes('planning.monitor')===true
}
export const buyingLeadHelp='Руководитель баинга работает с разрешёнными проектами и каналами. По умолчанию согласует запросы отдела. Управление ролями и настройки владельца недоступны.'
export function buyingLead(a:Scope) {
  return a.membershipRole==='buying_head'||a.capabilities?.includes('buying.manage')===true
}
export function projectTeam(a:Scope) {
  if(!['worker','manager','sales_head'].includes(a.appRole??'')||a.projectIds?.length!==1)return
  if(a.projectIds[0]===crmProjects.garage)return 'garage' as const
  if(a.projectIds[0]===crmProjects.adu)return 'adu' as const
}
export function position(a:Scope):Position {
  if(a.appRole==='owner')return 'founder'
  if(fullWorkspace(a))return a.membershipRole==='devops'||a.capabilities?.includes('technical.devops')?'devops':'founder_assistant'
  if(monitoring(a))return 'project_manager'
  if(a.appRole==='finance')return 'finance'
  if(buyingLead(a)||a.appRole==='buying_head')return 'meta_ads'
  return projectTeam(a)??'staff'
}
export const positionLabel:Record<Position,string>={
  founder:'Founder',founder_assistant:"Founder's Assistant",devops:'DevOps',meta_ads:'Meta Ads · Head of Buying',
  project_manager:'Project Manager',finance:'Finance',garage:'Client services',adu:'Partnerships',staff:'Workspace bOS',
}
