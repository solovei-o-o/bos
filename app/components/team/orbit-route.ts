import {stopHint,type Stop} from '../../lib/orbit'
import type {t} from './astra-text'
import type {NavigationHelp} from './orbit-actions'

export type Hint=Parameters<typeof t>[0]
type Field={selector:string;hint:Hint}
export type Trip=NavigationHelp&{page:string;sectionTitle?:string;step:number;form?:boolean;job?:string;report?:boolean;index?:number}
export type Landing={element:HTMLElement;tip:Hint;advance?:'field'|'create'|'tour'|'reveal'}
export const itinerary:Stop[]=['overview','plan','calendar','finance','chat','talk']
export const at=(trip:Trip)=>trip.index===undefined?trip.stop:itinerary[trip.index]
const markers={
  overview:'.ax-day-head h2',plan:'[data-orbit=plan]',calendar:'[data-orbit=calendar]',finance:'[data-orbit=finance]',
  chat:'.or-chat-tab',talk:'.aj-compose textarea',profile:'[data-orbit=profile]',tree:'[data-aj-skill]',arena:'.ax-period',
} as const
export function routeKey(trip:Trip){return at(trip)==='tools'?trip.section??'tools':at(trip)}
export const forms={
  mail:'[data-orbit-form=mail]',wallets:'[data-orbit-form=wallets]',
  plan:'[data-orbit-form=plan]',calendar:'[data-orbit=meeting]',finance:'[data-orbit-form=finance]',next:'[data-orbit-form=next]',
} as const
const save:Field={selector:'form.ym-form button.ym-primary',hint:'orConfirm'}
const steps:Record<Exclude<keyof typeof forms,'next'>,Field[]>={
  plan:[{selector:'input[name=title]',hint:'orTitleHint'},{selector:'[data-orbit=date]',hint:'orDueHint'},save],
  calendar:[{selector:'[data-orbit=meeting]',hint:'orEventHint'},{selector:'input[name=starts]',hint:'orWhenHint'},
    {selector:'[data-orbit=guests],textarea[name=emails]',hint:'orGuestsHint'},save],
  mail:[{selector:'input[name=to]',hint:'orToHint'},{selector:'input[name=subject]',hint:'orSubjectHint'},{selector:'textarea[name=body]',hint:'orBodyHint'},save],
  wallets:[{selector:'input[name=name]',hint:'orWalletName'},{selector:'input[name=address]',hint:'orPublic'},save],
  finance:[{selector:'textarea[name=purpose]',hint:'orPurposeHint'},{selector:'input[name=amount]',hint:'orAmountHint'},save],
}
export function onForm(dialog:HTMLDialogElement,trip:Trip){
  const stop=routeKey(trip)
  if(!Object.hasOwn(forms,stop))return false
  const root=dialog.querySelector<HTMLElement>(forms[stop as keyof typeof forms])
  return !!root&&(!trip.job||root.dataset.orbitId===trip.job)
}
function direct(element:HTMLElement,tip:Hint,advance?:Landing['advance']):Landing{
  const details=element.closest('details')
  if(details&&!details.open)details.open=true
  return {element:element.closest('label')??element,tip,advance}
}
function task(dialog:HTMLDialogElement,trip:Trip){
  const mark=trip.target
  const get=(sel:string)=>dialog.querySelector<HTMLElement>(sel)
  const result=get('textarea[name=progress]') as HTMLTextAreaElement|null
  const status=get('select[name=status]')
  if(!result||!status||get('.ya-checklist .ym-loading,.ya-checklist .ym-warning'))return
  const check=get('.ya-checklist input[type=checkbox]:not(:checked)')
  const complete=status.matches(':valid')&&(status as unknown as HTMLSelectElement).value==='done'
  const need=trip.report&&!result.value.trim()
  const items:[HTMLElement|null,Hint][]=[
    [check,'orCheckHint'],[need?result:null,'orReportHint'],[!complete?status:null,'orStatusHint'],
    [get(save.selector),'orConfirm'],
  ]
  const fields=items.filter(([el])=>el!==null)
  let index=trip.step
  if(mark&&mark.isConnected){
    const start=fields.findIndex(([el])=>el&&mark.contains(el))
    if(start>=0)index+=start
  }
  const entry=fields[Math.min(index,fields.length-1)]
  if(entry?.[0])return direct(entry[0],entry[1],index<fields.length-1?'field':undefined)
}
export function landing(trip:Trip,dialog:HTMLDialogElement|null):Landing|undefined{
  const stop=at(trip)
  if(stop==='tour')return
  if(trip.form){
    if(!dialog||!onForm(dialog,trip))return
    if(stop==='next')return task(dialog,trip)
    const fields=steps[routeKey(trip) as keyof typeof steps]
    const field=fields?.[trip.step]
    const el=field&&dialog.querySelector<HTMLElement>(field.selector)
    if(field?.hint==='orGuestsHint'){
      if(el)return direct(el,el.matches('textarea')?'orEventMailHint':'orGuestsHint','field')
      const call=dialog.querySelector<HTMLElement>('input[name=link]')
      if(call)return direct(call,'orEventAppleHint','field')
    }
    if(el)return direct(el,field.hint,trip.step<fields.length-1?'field':undefined)
    return
  }
  if(dialog||stop==='next')return
  if(trip.result){
    const options:Record<NonNullable<Trip['result']>,Field>={
      leads:{selector:'[data-home-result] .ym-intake[data-business=garage] .ym-intake-data',hint:'orReport'},
      adu:{selector:'[data-home-result] .ym-intake[data-business=adu] .ym-intake-data',hint:'orReport'},
      visits:{selector:'.ym-home-agent .aj-advice[data-next=department]',hint:'orResult'},
      brief:{selector:'[data-studio-brief]',hint:'orStudio'},
      draft:{selector:'[data-studio-check]',hint:'orDraftResult'},
      review:{selector:'[data-studio-review]',hint:'orReviewRelease'},
    }
    if(!Object.hasOwn(options,trip.result))return
    const {selector,hint}=options[trip.result]
    const item=document.querySelector<HTMLElement>('.ym.ya '+selector)
    if(item?.getClientRects().length)return direct(item,hint)
    return
  }
  if(stop==='tools')return workspaceTool(trip)
  const el=document.querySelector<HTMLElement>('.ym.ya '+markers[stop])
  if(!el||!el.getClientRects().length||el.matches(':disabled')){
    if(trip.local&&trip.section)return workspaceTool(trip)
    return
  }
  return direct(el,stopHint[stop],trip.index!==undefined&&trip.index<itinerary.length-1?'tour':
    trip.index===undefined&&Object.hasOwn(steps,stop)?'create':undefined)
}

const crmSearch='.ma-search input'
const deliverySearch='#ops-filters .lux-search-field input'
export const filterToggle='button.ops-filter-toggle[type=button][aria-controls=ops-filters][aria-expanded=false]'
const technicalSearch='#role-filters .lux-search-field input'
const toolMarks:Record<string,Field>={
  studio:{selector:'[data-studio-brief]',hint:'orStudio'},
  leads:{selector:crmSearch+',.admin-search-field input,'+deliverySearch,hint:'orFindLead'},
  deskLeads:{selector:crmSearch,hint:'orFindLead'},
  projectLeads:{selector:deliverySearch,hint:'orFindLead'},
  calls:{selector:crmSearch,hint:'orCalls'},
  callbacks:{selector:crmSearch,hint:'orCallbacks'},
  salesPlan:{selector:crmSearch,hint:'orCallPlan'},
  jobs:{selector:'.partner-search input,'+deliverySearch,hint:'orJobs'},
  partners:{selector:deliverySearch,hint:'orPartner'},
  projects:{selector:technicalSearch,hint:'orProject'},
  sources:{selector:technicalSearch,hint:'orSources'},
  tools:{selector:technicalSearch,hint:'orService'},
  review:{selector:'[data-orbit=review]',hint:'orReviewProject'},
  resources:{selector:'.ya-documents a[href="/charter.html"]',hint:'orDocs'},
  integrations:{selector:'.ig-tabs [aria-pressed=true]',hint:'orIntegrations'},
  'core-goals':{selector:'.core-goals .plan-header h2',hint:'orGoals'},
  'core-handoffs':{selector:'[data-orbit=exchanges]',hint:'orExchangeNote'},
  calendar:{selector:'[data-orbit=calendars]',hint:'orCalendarsHint'},
  wallets:{selector:'[data-orbit=wallets]',hint:'orWalletHint'},
  directory:{selector:'[data-orbit=directory]',hint:'orDirectoryHint'},
  mail:{selector:'[data-orbit=mail]',hint:'orMailHint'},
  traffic:{selector:'[data-orbit=traffic]',hint:'orTraffic'},
  staff:{selector:'[data-orbit=staff]',hint:'orStaffHint'},
  profile:{selector:'.ax-connections h2',hint:'orAccountHint'},
  campaigns:{selector:'[data-orbit=campaigns]',hint:'orCampaignHint'},
  insights:{selector:'[data-orbit=insights]',hint:'orInsightsHint'},
  adLeads:{selector:'#buyer-lead-register',hint:'orLeads'},
  plan:{selector:'.ya-clickup :is(h2,h3,summary)',hint:'orClickUp'},
}
function workspaceTool(trip:Trip){
  const workspace=document.querySelector<HTMLElement>('.ym.ya')
  if(!workspace||!trip.section||workspace.dataset.page!==trip.section)return
  const connection=workspace.querySelector<HTMLElement>('[data-orbit-connect]')
  if(connection?.getClientRects().length)return direct(connection,'orConnectHint')
  const mark=toolMarks[trip.section]
  const field=mark&&workspace.querySelector<HTMLElement>(mark.selector)
  if(field?.getClientRects().length&&!field.matches(':disabled')){
    const create=trip.section==='wallets'||trip.section==='mail'
    return direct(field,mark.hint,create?'create':undefined)
  }
  if(field?.closest('#ops-filters')&&!field.getClientRects().length){
    const reveal=workspace.querySelector<HTMLElement>(filterToggle)
    if(reveal?.getClientRects().length&&!reveal.matches(':disabled'))return direct(reveal,'orRevealHint','reveal')
  }
  // Review needs the current roster before it can mount its project selector.
  // Pointing at the heading during that fetch briefly labelled the wrong control.
  if(trip.section==='review'&&!workspace.querySelector('.ya-review .ym-warning'))return
  const h=workspace.querySelector<HTMLElement>('.ym-page-heading h1')
  if(h?.getClientRects().length)return direct(h,'orDeskHint')
}
