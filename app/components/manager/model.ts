import {clientWall} from '../../lib/callback-time.ts'
import { hasContactBasis } from '../leadgen/contact.ts'
import type { Lead, Snapshot } from '../leadgen/types.ts'

export type ManagerScope = 'workload' | 'mine' | 'unassigned' | 'all'
export type ManagerFilters = { projectId: string; search: string; scope: ManagerScope; includeTests?: boolean }
export type CallbackBucket = 'overdue' | 'today' | 'upcoming' | 'none'
export type PipelineStage = 'new' | 'contacting' | 'callback' | 'confirmed' | 'closed'

/** Presentation filters never replace the authenticated API's object scopes. */
export function filterManagerLeads(snapshot: Snapshot, userId: string | undefined, filters: ManagerFilters): Lead[] {
  const search = filters.search.trim().toLocaleLowerCase()
  const projects = new Map(snapshot.projects.map(project => [project.id, project.name]))
  const sources = new Map(snapshot.sources.map(source => [source.id, source.name]))
  return snapshot.leads.filter(lead => {
    if (!filters.includeTests && lead.isTest) return false
    if (filters.projectId && lead.projectId !== filters.projectId) return false
    const assigned = Boolean(lead.operatorId)
    if (filters.scope === 'mine' && (!userId || lead.operatorId !== userId)) return false
    if (filters.scope === 'unassigned' && assigned) return false
    if (filters.scope === 'workload' && (!userId || assigned && lead.operatorId !== userId)) return false
    if (!search) return true
    return [lead.firstName, lead.lastName, lead.phone, lead.email, lead.externalId, lead.zip,
      lead.address, lead.campaign, lead.creative, lead.subid, projects.get(lead.projectId),
      lead.sourceId ? sources.get(lead.sourceId) : ''].filter(Boolean).join(' ').toLocaleLowerCase().includes(search)
  })
}

function contactAllowed(lead: Lead): boolean {
  return lead.qualityStatus === 'valid' && !lead.isDuplicate && !lead.isTest && hasContactBasis(lead)
}

export function isNewManagerLead(lead:Lead):boolean {
  return contactAllowed(lead) && !lead.firstCallAt && ['pending','new','not_started'].includes(lead.confirmationStatus)
}

function ongoing(lead: Lead): boolean {
  return !lead.soldAt && !lead.cold && contactAllowed(lead) && !['confirmed', 'bypassed', 'rejected'].includes(lead.confirmationStatus)
}

function sameLocalDate(left: number, right: number): boolean {
  return Number.isFinite(left) && Number.isFinite(right) && clientWall(left).slice(0,10) === clientWall(right).slice(0,10)
}

export function callbackBucket(lead: Lead, now: number): CallbackBucket {
  if (!ongoing(lead) || lead.confirmationStatus !== 'callback' || !lead.callbackAt) return 'none'
  const due = Date.parse(lead.callbackAt)
  if (!Number.isFinite(due)) return 'none'
  if (due <= now) return 'overdue'
  return clientWall(due).slice(0,10)===clientWall(now).slice(0,10) ? 'today' : 'upcoming'
}

/** Adapted from AI-CRM's ordered work queue: current records determine priority. */
export function workQueue(leads: Lead[], now: number): Lead[] {
  const seen = new Set<string>()
  return leads.filter(lead => {
    if (seen.has(lead.id) || !ongoing(lead)) return false
    seen.add(lead.id)
    return lead.confirmationStatus !== 'callback' || callbackBucket(lead, now) === 'overdue'
  }).sort((left, right) => {
    const priority = (lead: Lead) => isNewManagerLead(lead) ? -1 : lead.confirmationStatus === 'callback' ? 0 : !lead.firstCallAt ? 1 : 2
    const order = priority(left) - priority(right)
    if (order) return order
    const timestamp = (lead: Lead) => Date.parse(lead.confirmationStatus === 'callback' ? lead.callbackAt || lead.createdAt : lead.createdAt)
    const leftTime = timestamp(left), rightTime = timestamp(right)
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) return leftTime - rightTime
    return left.id.localeCompare(right.id)
  })
}

export function pipelineStage(lead: Lead): PipelineStage {
  if (!contactAllowed(lead) || lead.confirmationStatus === 'rejected') return 'closed'
  if (['confirmed', 'bypassed'].includes(lead.confirmationStatus)) return 'confirmed'
  if (lead.confirmationStatus === 'callback') return 'callback'
  if (['contacting','no_answer'].includes(lead.confirmationStatus) || Boolean(lead.firstCallAt)) return 'contacting'
  return 'new'
}

export function managerMetrics(leads: Lead[], snapshot: Snapshot, _userId: string | undefined, now: number) {
  const leadIds = new Set(leads.filter(lead => !lead.isTest).map(lead => lead.id))
  const current = leads.filter(contactAllowed)
  const callsToday = snapshot.calls.filter(call => leadIds.has(call.leadId) && sameLocalDate(Date.parse(call.occurredAt || call.createdAt), now))
  const countOutcome = (outcomes: string[]) => new Set(snapshot.deliveries
    .filter(delivery => leadIds.has(delivery.leadId) && delivery.state === 'accepted' && outcomes.includes(delivery.outcome || ''))
    .map(delivery => delivery.leadId)).size
  return {
    active: current.filter(ongoing).length,
    newLeads: current.filter(isNewManagerLead).length,
    callbacksToday: current.filter(lead => ongoing(lead) && lead.confirmationStatus === 'callback' && Boolean(lead.callbackAt)
      && clientWall(lead.callbackAt!).slice(0,10)===clientWall(now).slice(0,10)).length,
    overdueCallbacks: current.filter(lead => callbackBucket(lead, now) === 'overdue').length,
    confirmed: current.filter(lead => lead.confirmationStatus === 'confirmed').length,
    appointments: countOutcome(['appointment_scheduled', 'appointment_held']),
    sales: countOutcome(['sale']),
    callsToday: new Set(callsToday.map(call => call.id)).size,
    connectedToday: new Set(callsToday.filter(call => call.outcome === 'connected').map(call => call.id)).size,
  }
}

export type ManagerFocus = 'cold' | 'all' | 'work' | 'contact' | 'handoff' | 'feedback' | 'partner' | 'duplicate'
export const managerDetailTabs = ['questionnaire', 'qualification', 'calls', 'deliveries', 'work-order', 'internal', 'sales', 'history', 'browser', 'greeting'] as const
export type ManagerDetailTab = typeof managerDetailTabs[number]
export type ManagerAction = { kind: 'contact' | 'qualify' | 'handoff' | 'feedback' | 'partner' | 'scheduled' | 'closed' | 'review'; label: string; detail: string; tab: ManagerDetailTab; priority: number }

/** A suggested screen, never a state transition or proof of external acceptance. */
export function managerAction(lead: Lead, deliveries: Snapshot['deliveries'], now: number, calls:Snapshot['calls']=lead.calls || []): ManagerAction {
  if (!contactAllowed(lead) || lead.confirmationStatus === 'rejected') return {kind:'review',label:'Проверить ограничения',detail:'Контакт недоступен. Проверьте качество, согласие и результат.',tab:'qualification',priority:7}
  if (ongoing(lead)) {
    if (lead.confirmationStatus === 'callback') {
      if(!lead.callbackAt || !Number.isFinite(Date.parse(lead.callbackAt)))return {kind:'qualify',label:'Уточнить перезвон',detail:'Укажите действительные дату и время перезвона.',tab:'qualification',priority:2}
      return callbackBucket(lead,now) === 'overdue'
        ? {kind:'contact',label:'Записать перезвон',detail:'Срок перезвона наступил.',tab:'calls',priority:0}
        : {kind:'scheduled',label:'Проверить перезвон',detail:'Контакт запланирован. Очередь покажет его после наступления срока.',tab:'qualification',priority:6}
    }
    if(lead.confirmationStatus==='no_answer')return {kind:'contact',label:'Повторить контакт',detail:'Нет ответа',tab:'calls',priority:2}
    let lastCall: Snapshot['calls'][number] | undefined
    let lastTime = -Infinity
    for (const call of calls) {
      if (call.leadId !== lead.id) continue
      const time = Date.parse(call.occurredAt || call.createdAt)
      if (time <= now && (time > lastTime || (time === lastTime && lastCall && call.id.localeCompare(lastCall.id) > 0))) {
        lastTime = time
        lastCall = call
      }
    }
    if(lastCall && lastCall.outcome!=='connected') return {kind:'contact',label:'Повторить контакт',detail:'Предыдущая попытка не завершилась разговором. Выполните контакт отдельно и запишите результат.',tab:'calls',priority:2}
    if(lastCall?.outcome==='connected' || lead.confirmationStatus==='contacting') return {kind:'qualify',label:'Продолжить квалификацию',detail:'Заполните ответы проекта и сохраните следующий шаг.',tab:'qualification',priority:2}
    return {kind:'contact',label:lead.firstCallAt?'Проверить контакт':'Записать первый контакт',detail:lead.firstCallAt?'Нет подтверждённого результата разговора. Проверьте контакт и запишите факт.':'Выполните звонок отдельно и сохраните его результат.',tab:'calls',priority:1}
  }
  let current: Snapshot['deliveries'][number] | undefined
  for (const delivery of deliveries) {
    if (delivery.leadId !== lead.id || !['queued', 'accepted', 'unknown'].includes(delivery.state)) continue
    if (current) {
      const byDate = String(delivery.updatedAt || delivery.createdAt).localeCompare(String(current.updatedAt || current.createdAt))
      if (byDate < 0 || (byDate === 0 && delivery.id.localeCompare(current.id) <= 0)) continue
    }
    current = delivery
  }
  if (!current && lead.partnerStatus) return {kind:'partner',label:'Передано партнёру',detail:partnerStage(lead.partnerStatus),tab:'qualification',priority:5}
  if (!current) return {kind:'handoff',label:'Подобрать клиента',detail:'Квалификация готова. Проверьте доступного клиента.',tab:'deliveries',priority:3}
  if (['sale','rejected'].includes(current.outcome || '') && current.state !== 'unknown') return {kind:'closed',label:'Посмотреть результат',detail:'Итог клиента записан в CRM.',tab:'deliveries',priority:8}
  return {kind:'feedback',label:'Уточнить результат клиента',detail:current.state==='unknown'?'Нужна сверка передачи с клиентом.':current.state==='queued'?'Лид во внутренней очереди клиента. Внешнее принятие не подтверждено.':'Обновите результат на основании обратной связи клиента.',tab:'deliveries',priority:4}
}

export function partnerStage(status:NonNullable<Lead['partnerStatus']>){
 return status==='completed'?'Партнёр завершил работу':status==='in_progress'?'Партнёр в работе':'Передано партнёру'
}

/** Index facts once so rendering and queue sorting do not rescan every call for every row. */
export function managerActions(leads: Lead[], snapshot:Snapshot, now:number):Map<string,ManagerAction> {
  const byLead=new Map<string,Snapshot['deliveries']>(),callsByLead=new Map<string,Snapshot['calls']>()
  for(const item of snapshot.deliveries){const values=byLead.get(item.leadId)||[];values.push(item);byLead.set(item.leadId,values)}
  for(const item of snapshot.calls){const values=callsByLead.get(item.leadId)||[];values.push(item);callsByLead.set(item.leadId,values)}
  return new Map(leads.map(lead=>[lead.id,managerAction(lead,byLead.get(lead.id)||[],now,callsByLead.get(lead.id)||lead.calls||[])]))
}
function rankedManagerLeads(leads:Lead[],actions:ReadonlyMap<string, ManagerAction>,focus:ManagerFocus,tasksOnly:boolean):Lead[] {
  const seen=new Set<string>()
  return leads.filter(lead=>{
    if(seen.has(lead.id))return false
    seen.add(lead.id)
    const action=actions.get(lead.id)!
    const active=['contact','qualify','handoff','feedback'].includes(action.kind)
    if(focus==='cold')return Boolean(lead.cold)
    if(lead.cold||lead.soldAt)return !tasksOnly&&focus==='all'
    if(focus==='work')return active
    if(tasksOnly&&!active)return false
    if(focus==='partner')return Boolean(lead.partnerStatus)
    return focus==='all' || focus==='duplicate' && (lead.isDuplicate || lead.qualityStatus==='duplicate') || focus==='contact' && ['contact','qualify'].includes(action.kind) || action.kind===focus
  }).sort((a,b)=>{
    const order=Number(isNewManagerLead(b))-Number(isNewManagerLead(a)) || actions.get(a.id)!.priority-actions.get(b.id)!.priority
    if(order)return order
    const aTime=Date.parse(a.confirmationStatus==='callback'?a.callbackAt || a.createdAt:a.createdAt)
    const bTime=Date.parse(b.confirmationStatus==='callback'?b.callbackAt || b.createdAt:b.createdAt)
    return Number.isFinite(aTime)&&Number.isFinite(bTime)&&aTime!==bTime?aTime-bTime:a.id.localeCompare(b.id)
  })
}
export function managerFocusList(leads: Lead[], snapshot: Snapshot, focus: ManagerFocus, now: number): Lead[] {
  return rankedManagerLeads(leads,managerActions(leads,snapshot,now),focus,false)
}
export function managerTaskQueue(leads: Lead[], snapshot: Snapshot, focus: ManagerFocus, now: number, actions = managerActions(leads, snapshot, now)): Lead[] {
  return rankedManagerLeads(leads,actions,focus,true)
}

/** Navigation follows the opened list, even when saving changes live priorities. */
export function nextManagerLeadId(orderedIds:readonly string[],currentId:string|null,eligibleIds:ReadonlySet<string>):string|undefined {
 return orderedIds.slice(orderedIds.indexOf(currentId || '')+1).find(id=>id!==currentId&&eligibleIds.has(id))
}
