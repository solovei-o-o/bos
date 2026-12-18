'use client'
import {PrimaryTools} from '../integrations/primary-tools'
import {WorkMenuButton} from '../work-menu/context'
import {openLink} from '../team/tools'
import {ClipboardPlus,Globe2} from 'lucide-react'
import {ui} from '../i18n/interface'
import {usePanel} from '../team/panel'
import {ukText,registerLanguages} from '../i18n/uk.ts'
import {LeadCallSummaryLine} from '../leadgen/lead-telnyx-history'
import {LeadMarkers,ZipFilters} from '../leadgen/desk-outcomes'
import { bulkEligible, bulkItem, bulkWords, BulkActions, BulkStatusDialog, PageCheckbox, type SelectedLead } from './bulk-status'
import {DeskRelease} from '../display/desk-release'
import {RowStatus} from './quick-status'
import {deskStatusLabel, DeskStatusFilters} from './desk-status'
import {isDeskStatus, type StatusCounts, type StatusFilter} from '../../lib/desk-status'
import {QuickButtons,quickActionAllowed,quickWords,type QuickMode} from './quick-lead'
import {RowEditor} from './row-editor'
import {LeadFormPopover} from './lead-form-popover'
import {AgentAttendance} from '../shifts/attendance'
import {RecordActionRow} from '../ios-kit/row'
import {hasContactBasis} from '../leadgen/contact'
import {useSalesStyle} from '../display/desk-style'
import { formatLeadCount, tr } from '../i18n/core'
import { useI18n } from '../i18n'


import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, Check, ClipboardList, Clock3, ContactRound, FileText, LayoutDashboard, Users, Phone, Plus, Search, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { adminBase, errorText } from '../leadgen/api'
import { LeadDetail } from '../leadgen/detail'
import { canReadQuestionnaire } from '../leadgen/questionnaire'
import {TelnyxCallHistory,TelnyxMissedCallsButton,TelnyxPhoneButton,useTelnyxHistory} from '../leadgen/telnyx-phone'
import { ProjectPhoneStatus } from '../leadgen/lead-phone'
import { isDeskSupervisor } from './desk-access'
import { ManualLeadDialog } from '../leadgen/manual'
import { useVisiblePolling } from '../leadgen/polling'
import type { Api, Lead, Session, Snapshot } from '../leadgen/types'
import { Alert, Badge, Busy, date, text } from '../leadgen/ui'
import { CallbackTimes, clockWords } from './callback-clock'
import {clientDayBounds} from '../../lib/callback-time'
import { aduPartnerDesk } from '../../lib/adu-partner'
import { partnerStage, callbackBucket, isNewManagerLead, managerActions, managerDetailTabs, nextManagerLeadId, type ManagerAction, managerTaskQueue, type ManagerFocus, type ManagerDetailTab } from './model'

type DeskPage=Snapshot & {statusCounts?:StatusCounts;stats:Record<string,number>;total:number;page:number;pageSize:number;more:boolean;observedAt:string};
const pagingText=registerLanguages({
 en:{previous:'Previous',next:'Next',range:'Showing',of:'of',other:'See another page.',pages:'Result pages'},
 ru:{previous:'Назад',next:'Далее',range:'Показано',of:'из',other:'Записи на другой странице.',pages:'Страницы результатов'},
 he:{previous:'הקודם',next:'הבא',range:'מוצגים',of:'מתוך',other:'הרשומות בעמוד אחר.',pages:'עמודי תוצאות'},
});
const TeamDesk = lazy(()=>import('../shifts/team-desk'))
type Tab = 'work' | 'leads' | 'callbacks' | 'calls' | 'team'
type Scope = 'mine' | 'unassigned' | 'workload' | 'all'
const navigation = [
  { id: 'work' as const, label: 'Рабочий стол', icon: LayoutDashboard },
  { id: 'leads' as const, label: 'Мои лиды', icon: ContactRound },
  { id: 'callbacks' as const, label: 'Перезвоны', icon: CalendarClock },
  { id: 'calls' as const, label: 'Звонки', icon: Phone },
  { id: 'team' as const, label: 'Команда деска', icon: Users },
]
const nameOf = (lead: Lead) => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.externalId
const dateChoices={
  uk:['Усі дати','Сьогодні','Прострочено'],en:['All dates','Today','Overdue'],
  ru:['Все даты','Сегодня','Просрочено'],he:['כל התאריכים','היום','באיחור'],
} as const
const focusOptions = [{id:'all',label:'Все лиды'},{id:'work',label:'Требуют действия'},{id:'contact',label:'Контакт сейчас'},{id:'handoff',label:'Готовы клиенту'},{id:'feedback',label:'Обратная связь'},{id:'partner',label:'Передано партнёру'},{id:'duplicate',label:'Дубли'},{id:'cold',label:'Cold Leads'}] as const
type ListPosition = { account:string; search:string; page:number; filtersOpen:boolean; id:string; scroll:number; mainScroll:number }
function initialLocation(canSeeAll:boolean, defaultScope:Scope, account:string, canSupervise:boolean) {
 const query=typeof window==='undefined'?new URLSearchParams():new URLSearchParams(window.location.search)
 const view=query.get('tab') || query.get('view'),focus=query.get('focus'),scope=query.get('scope')
 const status=query.get('status')
 const state=typeof window==='undefined'?null:window.history.state
 const list:ListPosition|null=state?.managerList?.account===account?state.managerList:null
 return {tab:focus==='duplicate'||focus==='partner'||focus==='cold'||view==='pipeline'?'leads' as Tab:navigation.some(item=>item.id===view && (view!=='team'||canSupervise))?view as Tab:'leads' as Tab,focus:focusOptions.some(item=>item.id===focus)?focus as ManagerFocus:'all' as ManagerFocus,projectId:query.get('project') || '',scope:['mine','unassigned','workload'].includes(scope || '') || canSeeAll&&scope==='all'?scope as Scope:defaultScope,
   area:['covered','missing','outside','david','moran'].includes(query.get('area')||'')?query.get('area')||'':'',
   zipSort:['asc','desc'].includes(query.get('zipSort')||'')?query.get('zipSort')||'':'',
   todayOnly:view==='callbacks'&&query.get('period')==='today',   period:view==='callbacks'?(query.get('period')==='today'?'today':query.get('period')==='overdue'?'overdue':''):'',
   status:isDeskStatus(status)?status:'all' as const,selected:query.get('lead'),section:managerDetailTabs.find(section=>section===query.get('section')),list,
   order:list&&Array.isArray(state.managerOrder)?state.managerOrder as string[]:[],index:Number(state?.managerIndex)||0}
}
function leadUrl(id:string|null,section?:ManagerDetailTab) {
 const url=new URL(window.location.href)
 if(id)url.searchParams.set('lead',id);else url.searchParams.delete('lead')
 if(id&&section)url.searchParams.set('section',section);else url.searchParams.delete('section')
 return url
}
function isPlainClick(event:React.MouseEvent<HTMLAnchorElement>) {
 return event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey
}
function LeadLink({lead,section,onOpen,children,className,title,label}:{
 lead:Lead;section?:ManagerDetailTab;onOpen:(lead:Lead,section?:ManagerDetailTab)=>void;
 children:React.ReactNode;className:string;title:string;label?:string
}) {
 const href=typeof window==='undefined'?'?'+new URLSearchParams({lead:lead.id,...(section?{section}:{})}):leadUrl(lead.id,section).href
 return <a href={href} data-record-action data-lead-id={lead.id} className={className} title={title} aria-label={label}
   onClick={event=>{if(isPlainClick(event)){event.preventDefault();onOpen(lead,section)}}}>{children}</a>
}
function actionLabel(lead:Lead,action:ManagerAction,session:Session) {
  if(session.appRole==='manager'&&!lead.operatorId&&action.kind==='contact')return tr('Открыть свободный лид')
  return tr(action.label)
}
export function ManagerWorkspace({ session, apiClient }: { session: Session; apiClient: Api }) {
 const {locale}=useI18n();const labels=pagingText[locale]
 const [personalStyle]=useSalesStyle(false,session.role==='operator'?'ocean':'onyx')

  const [response,setResponse]=useState<{key:string;data:DeskPage}|null>(null)
  const deskManager=session.appRole==='manager'
  const leadTabLabel=deskManager?'Лиды деска':'Мои лиды'
  const canSupervise=session.capabilities?.includes('shift.read')===true
  const canSeeAll=session.role==='admin'||deskManager
  const defaultScope:Scope=session.appRole==='owner'||deskManager?'all':'workload'
  const account=session.tenantId+'/'+session.userId
  const [initial]=useState(()=>initialLocation(canSeeAll,defaultScope,account,canSupervise))
  const [tab, setTab] = useState<Tab>(initial.tab), [scope, setScope] = useState<Scope>(initial.scope)
  const [projectId, setProjectId] = useState(initial.projectId), [search, setSearch] = useState(initial.list?.search || ''), [focus,setFocus]=useState<ManagerFocus>(initial.focus)
  const [area,setArea]=useState(initial.area),[zipSort,setZipSort]=useState(initial.zipSort)
  const [status,setStatus]=useState<StatusFilter>(initial.status)
  const [querySearch,setQuerySearch]=useState(initial.list?.search.trim() || '')
  const [page,setPage]=useState(initial.list?.page || 1)
  const [filtersOpen,setFiltersOpen]=useState(initial.list?.filtersOpen || false)
  const [missedOnly,setMissedOnly]=useState(false)
  const [dateFilter,setDateFilter]=useState(initial.period)
  const period=tab==='callbacks'?dateFilter:''
  const visibleFocus=tab==='work'||tab==='leads'
  const filterCount=Number(!!area)+Number(!!zipSort)+Number(Boolean(projectId))+Number(scope!==defaultScope)+Number(visibleFocus&&focus!=='all')+Number(tab==='leads'&&status!=='all')
  useEffect(()=>{
    const nextSearch=search.trim()
    if (nextSearch===querySearch) return
    const timeout=setTimeout(()=>{setQuerySearch(nextSearch);setPage(1)},180)
    return ()=>clearTimeout(timeout)
  },[search,querySearch])
  const query=new URLSearchParams({tab:tab==='team'?'leads':tab,focus,scope,projectId,search:querySearch,...(period?{period}:{}),...(tab==='leads'&&status!=='all'?{status}:{})}).toString()
  const requestKey=query+'&page='+page
  const data=response?.key===requestKey?response.data:null
  const [selectedTab,setSelectedTab]=useState<ManagerDetailTab|undefined>(initial.section)
  const [orderedIds,setOrderedIds]=useState(initial.order)
  const detailDirty=useRef(false), rowDirty=useRef(false)
  const markDetailDirty=useCallback((value:boolean)=>{detailDirty.current=value},[])
  const markRowDirty=useCallback((value:boolean)=>{rowDirty.current=value},[])
  const mayLeave=useCallback(()=>!(detailDirty.current||rowDirty.current)||window.confirm(tr('Перейти без сохранения изменений?')),[])
  const main=useRef<HTMLElement>(null)
  const restoring=useRef<ListPosition|null>(initial.selected?null:initial.list)
  const historyIndex=useRef(initial.index),undoingPop=useRef(false)
  const searchRef=useRef<HTMLInputElement>(null)
  const [refreshing,setRefreshing]=useState(false), [error,setError]=useState(''), [notice,setNotice]=useState('')
  const loading=refreshing||(!data&&!error)
  const [selected, setSelected] = useState(initial.selected), [manualOpen, setManualOpen] = useState(false)
  const {incoming}=useTelnyxHistory()
  const [inboundDraft,setInboundDraft]=useState<{phone:string;projectId?:string}>({phone:''})
  useEffect(()=>{
    const url=new URL(window.location.href)
    if(session.appRole==='manager')url.pathname='/manager'
    url.searchParams.delete('view')
    const params={tab,period,area:tab==='leads'?area:'',zipSort:tab==='leads'?zipSort:'',status:tab==='leads'&&status!=='all'?status:'',focus:focus==='all'?'':focus,project:projectId,scope:scope===defaultScope?'':scope,lead:selected,section:selected?selectedTab:undefined}
    for(const [key,value] of Object.entries(params)){
      if(value)url.searchParams.set(key,value)
      else url.searchParams.delete(key)
    }
    const list:ListPosition|null=history.state?.managerList?.account===account?history.state.managerList:null
    const listChanged=!selected&&list&&(list.search!==search||list.page!==page||list.filtersOpen!==filtersOpen)
    if(url.href!==window.location.href||history.state?.managerIndex==null||listChanged){
      history.replaceState({...history.state,managerIndex:historyIndex.current,...(listChanged?{managerList:{...list,search,page,filtersOpen}}:{})},'',url)
    }
  },[account,tab,period,area,zipSort,status,focus,projectId,scope,selected,selectedTab,session.appRole,defaultScope,page,search,filtersOpen])
  const [now, setNow] = useState(() => Date.now()), [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const sequence = useRef(0), foreground = useRef(false)
  const isAdmin = session.role === 'admin'
  const load = useCallback(async (signal?: AbortSignal, background = false) => {
    if (background && (foreground.current||rowDirty.current)) return
    const epoch = ++sequence.current
    if (!background) foreground.current=true
    const dates=new URLSearchParams(clientDayBounds(Date.now()))
    return apiClient<DeskPage>(`${adminBase}/manager-desk?${requestKey}&${dates}`,{signal}).then(result=>{
      if (signal?.aborted || epoch !== sequence.current || (background&&rowDirty.current)) return
      if(!result.leads.length&&page>1&&result.total<=(page-1)*result.pageSize){
        setPage(Math.max(1,Math.ceil(result.total/result.pageSize)));return
      }
      setError('');setResponse({key:requestKey,data:result});setUpdatedAt(result.observedAt);setNow(Date.parse(result.observedAt))
    }).catch(cause=>{
      if (!signal?.aborted && epoch === sequence.current) {
        const status = cause && typeof cause === 'object' && 'status' in cause ? cause.status : undefined
        if (status === 401 || status === 403) { setResponse(null); setSelected(null); setManualOpen(false); setError(errorText(cause)) }
        else if (!background) setError(errorText(cause))
      }
    }).finally(()=>{
      if (epoch === sequence.current && !background) { foreground.current = false; if (!signal?.aborted) setRefreshing(false) }
    })
  }, [apiClient,page,requestKey])
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort() }, [load])
  useVisiblePolling(signal => load(signal, true), !selected && !manualOpen)
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => { if (!selected) void load(controller.signal, true) }
    window.addEventListener('crm:call-attempt', refresh)
    return () => { controller.abort(); window.removeEventListener('crm:call-attempt', refresh) }
  }, [load, selected])
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer) }, [])
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(timer) }, [notice])
  const leads=useMemo(()=>data?.leads??[],[data])
  const actions=useMemo(()=>data?managerActions(leads,data,now):new Map<string,ManagerAction>(),[leads,data,now])
  const focusedLeads=leads
  const queue=useMemo(()=>data?managerTaskQueue(leads,data,focus,now,actions):[],[leads,data,focus,now,actions])
  const metrics=data?.stats
  const actionCounts={cold:metrics?.matchCold,all:metrics?.matchAll,work:metrics?metrics.matchContact+metrics.matchHandoff+metrics.matchFeedback:undefined,contact:metrics?.matchContact,handoff:metrics?.matchHandoff,feedback:metrics?.matchFeedback,partner:metrics?.matchPartner,duplicate:metrics?.matchDuplicate}
  const leadMap = useMemo(() => new Map(leads.map(lead => [lead.id, lead])), [leads])
  const calls = useMemo(() => (data?.calls || []).filter(call => leadMap.has(call.leadId)).sort((a, b) => Date.parse(b.occurredAt||b.createdAt)-Date.parse(a.occurredAt||a.createdAt)||b.id.localeCompare(a.id)), [data, leadMap])
  const callbacks = useMemo(() => leads.filter(lead => callbackBucket(lead, now) !== 'none').sort((a, b) => Date.parse(a.callbackAt!)-Date.parse(b.callbackAt!)||a.id.localeCompare(b.id)), [leads, now])
  const projects=response?.data.projects || []
  const showPartners=focus==='partner'||projects.some(item=>item.id===aduPartnerDesk&&(!projectId||projectId===item.id))
  const queues=focusOptions.filter(item=>item.id!=='partner'||showPartners)
  const projectName = projects.find(project => project.id === projectId)?.name || (projects.length===1?projects[0].name:tr(deskManager?'Все дески':'Все проекты'))
  const next = queue[0]
  const nextAction=next?actions.get(next.id):undefined
  const showLead=useCallback((id:string,section?:ManagerDetailTab,order?:string[])=>{
    if(!selected){
      if(!mayLeave())return
      const managerList:ListPosition={account,search,page,filtersOpen,id,scroll:window.scrollY,mainScroll:main.current?.scrollTop||0}
      history.replaceState({...history.state,managerList},'',location.href)
      history.pushState({...history.state,managerIndex:++historyIndex.current,managerDetail:true,managerOrder:order},'',leadUrl(id,section))
    } else {
      history.replaceState({...history.state,managerOrder:order??history.state?.managerOrder},'',leadUrl(id,section))
    }
    detailDirty.current=false
    if(order)setOrderedIds(order)
    setSelectedTab(section);setSelected(id)
    main.current?.scrollTo(0,0);window.scrollTo(0,0)
  },[selected,account,search,page,filtersOpen,mayLeave])
  function closeLead(){
    detailDirty.current=false
    if(history.state?.managerDetail){history.back();return}
    history.replaceState(history.state,'',leadUrl(null))
    setSelected(null);setSelectedTab(undefined)
  }
  useEffect(()=>{
    function pop(){
      const next=initialLocation(canSeeAll,defaultScope,account,canSupervise)
      if(undoingPop.current){undoingPop.current=false;return}
      if(!mayLeave()){
        const steps=historyIndex.current-next.index
        if(steps){undoingPop.current=true;history.go(steps)}
        return
      }
      historyIndex.current=next.index
      if(!next.selected)restoring.current=next.list
      setTab(next.tab);setScope(next.scope);setFocus(next.focus);setStatus(next.status);setArea(next.area);setZipSort(next.zipSort);setProjectId(next.projectId);setDateFilter(next.period)
      setSearch(next.list?.search||'');setQuerySearch(next.list?.search.trim()||'');setPage(next.list?.page||1);setFiltersOpen(next.list?.filtersOpen||false)
      setSelected(next.selected);setSelectedTab(next.section);setOrderedIds(next.order)
    }
    function beforeUnload(event:BeforeUnloadEvent){if(rowDirty.current){event.preventDefault();event.returnValue=''}}
    window.addEventListener('popstate',pop);window.addEventListener('beforeunload',beforeUnload)
    return ()=>{window.removeEventListener('popstate',pop);window.removeEventListener('beforeunload',beforeUnload)}
  },[account,canSeeAll,canSupervise,defaultScope,mayLeave])
  useEffect(()=>{
    const position=restoring.current
    if(selected||!data||!position)return
    restoring.current=null
    const link=main.current?.querySelector<HTMLElement>('a[data-lead-id="'+CSS.escape(position.id)+'"]')
    link?.focus({preventScroll:true});main.current?.scrollTo(0,position.mainScroll);window.scrollTo(0,position.scroll)
  },[selected,data])
  const sequenceLeads=tab==='callbacks'?callbacks:tab==='calls'?[...new Set(calls.map(call=>leadMap.get(call.leadId)!))]:tab==='leads'?focusedLeads:queue
  const open=(lead:Lead,section?:ManagerDetailTab)=>showLead(lead.id,section,sequenceLeads.map(item=>item.id))
  const selectedIndex=orderedIds.indexOf(selected || '')
  const cardList=sequenceLeads
  const eligibleIds=new Set(cardList.map(lead=>lead.id))
  const nextId=nextManagerLeadId(orderedIds,selected,eligibleIds)
  const nextInList=nextId?cardList.find(lead=>lead.id===nextId):undefined
  useEffect(()=>{function keyboard(event:KeyboardEvent){if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||selected||manualOpen)return;const target=event.target as HTMLElement | null;if(target?.closest('input,textarea,select,[contenteditable=true]'))return;if(target?.closest('dialog[open],[role="menu"],[role="menuitem"]')||document.querySelector('dialog[open]'))return;if(event.key==='/'){event.preventDefault();searchRef.current?.focus()}else if(event.key.toLowerCase()==='n'&&next&&nextAction){event.preventDefault();showLead(next.id,nextAction.tab,queue.map(lead=>lead.id))}}document.addEventListener('keydown',keyboard);return()=>document.removeEventListener('keydown',keyboard)},[tab,selected,manualOpen,next,nextAction,queue,showLead])
  const chooseFocus=(value:ManagerFocus)=>{if(!mayLeave())return;setPage(1);setFocus(value);setStatus('all');setTab('leads')}
  const navigate = (nextTab: Tab) => {
    if(!mayLeave())return false
    if(selected){
      const url=leadUrl(null);url.searchParams.set('tab',nextTab)
      history.pushState({...history.state,managerIndex:++historyIndex.current,managerDetail:false,managerOrder:null,managerList:null},'',url)
      detailDirty.current=false;setSelected(null);setSelectedTab(undefined)
      main.current?.scrollTo(0,0);window.scrollTo(0,0)
    }
    setPage(1)
    if(nextTab!=='leads'||tab!=='leads'){setFocus('all');setStatus('all')}
    setDateFilter('');setTab(nextTab);setNotice('')
    return true
  }
  function resetFilters(){
    setArea('');setZipSort('')
    setPage(1);setSearch('');setQuerySearch('');setProjectId('');setFocus('all');setStatus('all');setScope(defaultScope);setDateFilter('')
  }
  const sourceReady = data?.sources.some(source => source.active && (!projectId || source.projectId === projectId))
  usePanel(tab,()=>{setRefreshing(true);void load()},manualOpen)

  return <div className="lr-workspace manager-workspace" data-sales-style={personalStyle.classic?'classic':'modern'} data-sales-accent={personalStyle.accent} data-dot-context={'/manager?tab='+tab}><a className="ma-skip" href="#manager-main">{tr("К рабочему столу")}</a>
    <main ref={main} className="ma-main" id="manager-main">
      {deskManager && !canSupervise && session.role === 'operator' && <AgentAttendance apiClient={apiClient}/>}
      <div className="ma-header-actions ya-contact-tools">
        {deskManager&&<button type="button" className="ma-secondary ma-add-lead" aria-label={tr('Добавить лид')} title={tr('Добавить лид')}
          disabled={!response?.data.projects.some(project=>project.active)} onClick={()=>{if(mayLeave()){setInboundDraft(incoming??{phone:''});setManualOpen(true)}}}>
          <Plus size={18} aria-hidden="true"/><span>{tr('Добавить лид')}</span>
        </button>}
        <TelnyxMissedCallsButton onlyMissed={tab==='calls'&&!selected&&missedOnly} hideWhenEmpty={tab!=='calls'||Boolean(selected)}
          onChange={value=>{if(navigate('calls'))setMissedOnly(value)}}/>
        <TelnyxPhoneButton/>
      </div>
      {selected ? (response ? <LeadDetail presentation="page" key={selected} id={selected} base={adminBase} apiClient={apiClient} session={session} snapshot={response.data} initialTab={selectedTab} onClose={closeLead} onChanged={load}
      onDirtyChange={markDetailDirty} onSectionChange={setSelectedTab} onOpenLead={id=>{if(mayLeave())showLead(id)}} onNext={nextInList?()=>showLead(nextInList.id):undefined} position={selectedIndex>=0?{index:selectedIndex+1,total:orderedIds.length}:undefined}/>
      : error ? <Alert error>{tr(error)}<button onClick={closeLead}>{labels.previous}</button><button onClick={()=>void load()}>{tr('Повторить')}</button></Alert> : <Busy label={tr('Загружаем рабочее место…')}/>)
      : <>
      <div className="ma-heading"><div><span className="ma-eyebrow">{projectName}</span><h1>{tr(tab==='leads'?leadTabLabel:navigation.find(item => item.id === tab)?.label || '')}</h1></div>
        {isAdmin&&<div className="ma-header-actions">
          {isAdmin&&<button className="ma-secondary ma-add-lead" aria-label={tr("Добавить лид")} disabled={!sourceReady} onClick={() => {if(mayLeave())setManualOpen(true)}}><Plus size={18} aria-hidden="true"/><span>{tr("Добавить лид")}</span><span className="ma-add-short" aria-hidden="true">{tr("Лид")}</span></button>}
        </div>}
      </div>
      {error ? <Alert error>{tr(error)}<button className="ma-inline" onClick={() => void load()}>{tr("Повторить")}</button></Alert> : null}{notice ? <Alert>{tr(notice)}</Alert> : null}
      {tab==='team' && canSupervise ? <Suspense fallback={<Busy/>}><TeamDesk/></Suspense> : <>
      {tab==='work' && metrics && <section className="ma-day-summary" aria-labelledby="lead-summary-title">
        <h2 id="lead-summary-title">{tr('Сводка по лидам')}</h2>
        <div className="ma-metrics">
          <Metric label={tr("Требуют действия")} value={actionCounts.work??0} detail={tr("Контакт или работа с клиентом")} icon={ContactRound} onClick={() => chooseFocus('work')} />
          <Metric label={tr("Контакт сейчас")} value={metrics.matchContact} detail={tr("Новые, перезвоны и квалификация")} icon={Phone} onClick={() => chooseFocus('contact')} />
          <Metric label={tr("Перезвоны сегодня")} value={metrics.matchCallbacksToday}
            detail={metrics.matchOverdueToday ? tr('Просрочено сегодня (LA) · {0}',metrics.matchOverdueToday) : tr('Сегодня по Лос-Анджелесу')}
            icon={CalendarClock} onClick={() => {if(navigate('callbacks'))setDateFilter('today')}} warning={metrics.matchOverdueToday > 0} />
          <Metric label={tr('Готовы клиенту')} value={metrics.matchHandoff} detail={tr('Ожидают передачи')} icon={Check} onClick={() => chooseFocus('handoff')} />
        </div>
        <section className="ma-panel ma-results">
          <SectionHeading title={tr("Результат портфеля")} detail={tr("Текущие статусы выбранных лидов")} />
          <dl>
            <div><dt>{tr("Подтверждено Confirmation")}</dt><dd>{metrics.confirmed}</dd></div>
            <div><dt>{tr("Назначенные / прошедшие встречи")}</dt><dd>{metrics.appointments}</dd></div>
            <div><dt>{tr("Продажи")}</dt><dd>{metrics.sales}</dd></div>
          </dl>
          <p>{tr("Результаты клиентов сохраняются вручную в карточке.")}</p>
        </section>
      </section>}
      {tab==='work'&&data&&next&&nextAction&&<section className="ma-next ma-start" aria-labelledby="ma-next-name">
        <div className="ma-start-contact"><span className="ma-section-kicker">{tr('Следующее действие')}</span>
          <h2 id="ma-next-name">{nameOf(next)}</h2>
          <p>{data.projects.find(project=>project.id===next.projectId)?.name}
            {next.confirmationStatus==='callback'&&next.callbackAt&&<> · <time dateTime={next.callbackAt}><CallbackTimes stamp={next.callbackAt}/></time></>}</p></div>
        <button type="button" className="ma-primary" onClick={()=>open(next,nextAction.tab)}>{actionLabel(next,nextAction,session)}</button>
      </section>}
      {tab==='calls'&&session.replica&&!isDeskSupervisor(session)&&<PrimaryTools origin={session.primaryDesk} mode="calls"/>}
      {tab==='calls' && !session.replica && !missedOnly && !isDeskSupervisor(session) && ['owner','admin','manager'].includes(session.appRole || '') &&
        <ProjectPhoneStatus apiClient={apiClient} projectId={projectId}/>}
      {tab==='calls'&&<TelnyxCallHistory missedOnly={missedOnly}/>}
      {(tab!=='calls'||!missedOnly)&&<>
      <div className={'ma-filter-toolbar'+(tab==='calls'?' desk-call-toolbar':'')}>
        {tab==='calls'&&<h2 id="call-history-title">{tr('Журнал звонков')}</h2>}
        <label className="ma-search"><Search size={18} aria-hidden="true"/><span className="lg-sr-only">{tr("Поиск лида")}</span>
          <input ref={searchRef} type="search" value={search} maxLength={180} onChange={event=>{if(mayLeave())setSearch(event.target.value)}} placeholder={({uk:'Ім’я або #ID',en:'Name or #ID',ru:'Имя или #ID',he:'שם או מזהה'})[locale]}/></label>
        <button type="button" className={'ma-secondary ma-filter-toggle'+(tab==='leads'?' ma-leads-toggle':'')} aria-expanded={filtersOpen} aria-controls="ma-filter-panel" onClick={()=>setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal size={17} aria-hidden="true"/>{tr('Фильтры')}{filterCount>0&&<b>{filterCount}</b>}</button>
      </div>
      <div id="ma-filter-panel" className={'ma-filter-panel'+(tab==='leads'&&!filtersOpen?' ma-leads-collapsed':'')} hidden={tab!=='leads'&&!filtersOpen}>
        <div className="ma-filters">
          <label><span>{tr(deskManager?'Деск':'Проект')}</span><select value={projectId} onChange={event=>{
            if(!mayLeave())return
            const next=event.target.value
            if(focus==='partner'&&next&&next!==aduPartnerDesk)setFocus('all')
            setPage(1);setArea('');setZipSort('');setProjectId(next)
          }}>
            <option value="">{tr(deskManager?'Все дески':'Все проекты')}</option>{projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}
          </select></label>
          <label><span>{tr('Ответственный')}</span><select value={scope} onChange={event=>{if(mayLeave()){setPage(1);setScope(event.target.value as Scope)}}}>
            <option value="workload">{tr('Мои и свободные')}</option><option value="mine">{tr('Только мои')}</option>
            <option value="unassigned">{tr('Без ответственного')}</option>{canSeeAll&&<option value="all">{tr(deskManager?'Все лиды деска':'Все доступные')}</option>}
          </select></label>
          {tab==='leads'&&<label><span>{tr('Рабочие очереди')}</span><select value={focus} onChange={event=>{if(mayLeave()){setPage(1);setStatus('all');setFocus(event.target.value as ManagerFocus)}}}>
            {queues.map(option=><option key={option.id} value={option.id}>{tr(option.label)}{actionCounts[option.id]!==undefined?' · '+actionCounts[option.id]:''}</option>)}
          </select></label>}
          {tab==='leads'&&<ZipFilters coverage={Boolean(area||showPartners)} area={area} order={zipSort}
            onArea={v=>{if(mayLeave()){setPage(1);setArea(v)}}} onOrder={v=>{if(mayLeave()){setPage(1);setZipSort(v)}}}/>}
        </div>
        {tab==='leads'&&<div className="ym-cold-row">
          <button type="button" className="ym-cold-switch" aria-pressed={focus==='cold'} onClick={()=>{
            if(!mayLeave())return
            setPage(1);setStatus('all');setFocus(focus==='cold'?'all':'cold')
          }}>{locale==='ru'?'Холодные лиды':locale==='he'?'לידים קרים':'Cold Leads'} <b>{actionCounts.cold??'…'}</b></button>
          {focus==='cold'&&<span className="ym-cold-note">{locale==='ru'?'Без ответа от 14 дней. Сначала обработайте свежие заявки.':locale==='he'?'ללא מענה 14 ימים לפחות. פנו תחילה ללידים חדשים.':'No answer for 14+ days. Work fresh leads first.'}</span>}
        </div>}
        {tab==='leads'&&<DeskStatusFilters value={status} counts={data?.statusCounts} onChange={next=>{if(mayLeave()){setPage(1);setStatus(next)}}}/>}
        {tab==='work'&&data&&<div className="ma-focus-bar"><div role="group" aria-label={tr('Рабочие очереди')}>{queues.map(option=>
          <button key={option.id} aria-pressed={focus===option.id} onClick={()=>{if(!mayLeave())return;setPage(1);if(option.id==='duplicate'||option.id==='partner'||option.id==='cold')setTab('leads');setFocus(option.id)}}>
            {tr(option.label)}<span>{actionCounts[option.id]}</span></button>)}</div></div>}
        {(area||zipSort||search||projectId||scope!==defaultScope||focus!=='all'||tab==='leads'&&status!=='all')&&<button className="ma-inline" onClick={()=>{if(mayLeave())resetFilters()}}>{tr('Сбросить фильтры')}</button>}
      </div>
      {loading && !data ? <Busy label={tr("Загружаем рабочее место…")} /> : data && metrics ? <>
        {tab === 'work' ? <>
          <div className="ma-work-grid"><section className="ma-panel ma-queue"><SectionHeading title={tr('Очередь действий')} detail={tr('Готовы к работе: {0}', data.total)} action={<button className="ma-inline" onClick={() => navigate('leads')}>{tr("Все лиды")}</button>} />{queue.length ? <LeadList onDirtyChange={markRowDirty} mayLeave={mayLeave} leads={queue} data={data} session={session} now={now} onOpen={open} apiClient={apiClient} onChanged={()=>load()} notify={setNotice} /> : <EmptyState icon={ClipboardList} title={(search||filterCount) ? tr("Нет лидов по вашему запросу") : tr("Очередь разобрана")} detail={(search||filterCount) ? tr("Попробуйте другое имя или измените фильтры.") : tr("Новые заявки и наступившие перезвоны появятся здесь. Будущие контакты находятся в разделе «Перезвоны».")} />}</section></div>
          {!data.projects.length ? <section className="ma-setup"><ShieldCheck size={25} aria-hidden="true" /><div><h2>{tr("Подготовьте первый проект")}</h2><p>{tr("Добавьте проект с анкетой Group B, команду, источник и клиента. Затем можно принимать лиды в работу.")}</p></div>{isAdmin ? <a className="ma-secondary" href="/admin">{tr("Настроить CRM")}</a> : null}</section> : null}
        </> : null}
        {tab === 'leads' ? <section className="ma-panel ma-live-contacts"><SectionHeading title={tr("Лиды")} detail={formatLeadCount(locale, data.total)} />{focusedLeads.length ? <LeadList key={account+':'+requestKey} enableBulk={deskManager} onDirtyChange={markRowDirty} mayLeave={mayLeave} leads={focusedLeads} data={data} session={session} now={now} onOpen={open} apiClient={apiClient} onChanged={()=>load()} notify={setNotice} /> : <EmptyState icon={ContactRound} title={tr("Лиды не найдены")} detail={({uk:ukText("Измените поиск, проект или ответственного."), ru:"Измените поиск, проект или ответственного.",en:"Try another search, project or assignee.",he:"נסו חיפוש, פרויקט או אחראי אחרים."})[locale]} />}</section> : null}
        {tab==='callbacks'&&<>
          <div className="desk-callback-dates" role="group" aria-label={tr('Даты перезвонов')}>
            {(['','today','overdue'] as const).map((key,i)=>
              <button type="button" key={key} className="ma-secondary" aria-pressed={period===key}
                data-period={key||'all'} title={key==='today'?tr('Сегодня по Лос-Анджелесу'):undefined}
                onClick={()=>{setDateFilter(key);setPage(1)}}>
                <span>{dateChoices[locale][i]}</span>
                <bdi>{[metrics.matchCallbacks,metrics.matchCallbacksToday,metrics.matchOverdue][i]}</bdi>
              </button>)}
          </div>
          <p className="desk-zone-note"><Clock3 size={15} aria-hidden="true"/>{clockWords[locale].day}</p>
          {data.total===0?<p className="desk-no-records">{tr('Перезвонов нет')}</p>:<div className="ma-callback-grid desk-callback-groups">
            {[{id:'overdue',title:tr('Требуют внимания')},{id:'today',title:tr('Позже сегодня')},{id:'upcoming',title:tr('Следующие дни')}].map(group=>{
              const items=callbacks.filter(lead=>callbackBucket(lead,now)===group.id)
              return items.length>0&&<section className={'ma-panel ma-callback-group '+group.id} key={group.id}>
                <SectionHeading title={group.title} detail="" count={metrics['bucket_'+group.id]}/>
                {items.map(lead=><CallbackCard key={lead.id} lead={lead} data={data} onOpen={open}/>)}
              </section>
            })}
          </div>}
        </>}
        {tab==='calls'&&<section className="desk-call-history" aria-labelledby="call-history-title">
          {calls.length?<table><thead><tr>
            <th scope="col">{tr('Лид / контакт')}</th><th scope="col">{{uk:ukText('Результат'), en:'Outcome',ru:'Результат',he:'תוצאה'}[locale]}</th>
            <th className="desk-call-duration" scope="col">{{uk:ukText('Длительность'), en:'Duration',ru:'Длительность',he:'משך'}[locale]}</th>
            <th scope="col">{{uk:ukText('Время'), en:'Time',ru:'Время',he:'שעה'}[locale]}</th>
          </tr></thead><tbody>{calls.map(call=>{
            const lead=leadMap.get(call.leadId)!
            const stamp=call.occurredAt||call.createdAt
            const seconds=call.durationSeconds
            const duration=typeof seconds==='number'&&(call.outcome!=='attempted'||seconds>0)
              ?tr('{0} мин {1} сек',Math.floor(seconds/60),seconds%60):null
            return <tr key={call.id}>
              <th scope="row"><LeadLink lead={lead} section="calls" onOpen={open} className="ma-name" title={tr('Открыть страницу лида')}>{nameOf(lead)}</LeadLink>
                {lead.phone&&<small><bdi dir="ltr">{lead.phone}</bdi></small>}
                <small>{call.operatorName ? tr('Звонил {0}',call.operatorName) : tr('Звонивший неизвестен')}</small>
                {call.note&&<small className="desk-call-note">{call.note}</small>}</th>
              <td><Badge value={call.outcome}/>{duration&&<small className="desk-call-mobile-duration">{duration}</small>}</td>
              <td className="desk-call-duration"><bdi>{duration??'—'}</bdi></td>
              <td><time dateTime={stamp}>{date(stamp)}</time></td>
            </tr>
          })}</tbody></table>:<div className="desk-empty-log"><Phone size={18} aria-hidden="true"/>
            <div><strong>{search||filterCount?({uk:ukText('По этим фильтрам звонков нет'), en:'No matching calls',ru:'По этим фильтрам звонков нет',he:'אין שיחות שתואמות לסינון'})[locale]:tr('Звонков пока нет')}</strong>
              <p>{search||filterCount?tr('Попробуйте другое имя или измените фильтры.'):({uk:ukText('Здесь появятся сохранённые результаты звонков.'), en:'Saved call results appear here.',ru:'Здесь появятся сохранённые результаты звонков.',he:'כאן יופיעו תוצאות השיחות שנשמרו.'})[locale]}</p></div></div>}
        </section>}
      </> : null}
      <nav className="ma-pager" aria-label={labels.pages} hidden={!data||data.total<=data.pageSize}>{data&&<>
        <span>{labels.range} {Math.min((page-1)*data.pageSize+1,data.total)}–{Math.min(page*data.pageSize,data.total)} {labels.of} {data.total}</span>
        <button type="button" className="ma-secondary" disabled={page<=1||loading} onClick={()=>{if(mayLeave())setPage(page-1)}}>{labels.previous}</button>
        <button type="button" className="ma-secondary" disabled={!data.more||loading} onClick={()=>{if(mayLeave())setPage(page+1)}}>{labels.next}</button></>}</nav>
      </>}
      </>}
      <footer className="ma-footer"><span><ShieldCheck size={15} aria-hidden="true" />{tr("Данные сохраняются на сервере")}</span><DeskRelease astra={!!session.replica} role="manager"/><span>{updatedAt ? tr("Обновлено {0}", date(updatedAt)) : tr("Ожидание данных")}</span></footer>
    </>}</main>

    {(isAdmin||deskManager)&&manualOpen&&response ? <ManualLeadDialog data={response.data} apiClient={apiClient} projectId={projectId} inbound={deskManager?inboundDraft:undefined} onClose={() => setManualOpen(false)} onSaved={async id => { setManualOpen(false); await load();showLead(id,'qualification',[id,...queue.filter(lead=>lead.id!==id).map(lead=>lead.id)]); setNotice("Лид добавлен в CRM") }} /> : null}
  </div>
}

function SectionHeading({ title, detail, action, count }: { title: string; detail?: string; action?: React.ReactNode; count?: number }) {
 useI18n()
 return <header className="ma-section-heading"><div><h2>{title}</h2>{detail ? <p>{detail}</p> : null}</div>{count !== undefined ? <strong className="ma-count">{count}</strong> : action}</header> }
function Metric({ label, value, detail, icon: Icon, onClick, warning = false }: { label: string; value: number; detail: string; icon: typeof ContactRound; onClick: () => void; warning?: boolean }) {
 useI18n()
 return <button className={`ma-metric ${warning ? 'warning' : ''}`} onClick={onClick}><div><span>{label}</span><Icon size={19} aria-hidden="true" /></div><strong>{value}</strong><small>{detail}</small></button> }
function EmptyState({ icon: Icon, title, detail }: { icon: typeof ContactRound; title: string; detail: string }) {
 useI18n()
 return <div className="ma-empty"><div><Icon size={27} aria-hidden="true" /></div><h3>{title}</h3>{detail&&<p>{detail}</p>}</div> }
function LeadQualificationStatus({lead}:{lead:Lead}) {
 const {t}=useI18n()
 const state=lead.deskStatus
 const label=state?deskStatusLabel(state,t):undefined
 if(state==='sold'||lead.soldAt)return <Badge value="confirmed">Sold</Badge>
 if(state==='review'||(!state&&lead.qualityReason==='review_required'))return <Badge value="unverified">{label||t('На проверке')} · {t('Согласие на связь не подтверждено')}</Badge>
 if(state==='duplicate'||(!state&&(lead.isDuplicate||lead.qualityStatus==='duplicate')))return <>
   <Badge value="duplicate">{label}</Badge>
   {lead.qualityStatus!=='duplicate'&&<Badge value={lead.qualityStatus}>{lead.qualityReason?text(lead.qualityReason):undefined}</Badge>}
   {lead.consentWithdrawn?<Badge value="rejected">{t('Согласие отозвано')}</Badge>:lead.consent?.allowed!==true?<Badge value="blocked">{t('Нет согласия')}</Badge>:null}
 </>
 if(state==='withdrawn'||(!state&&lead.consentWithdrawn))return <Badge value="rejected">{label||t('Согласие отозвано')}</Badge>
 if(state==='blocked'||(!state&&!hasContactBasis(lead)))return <Badge value="blocked">{label||t('Нет согласия')}</Badge>
 if(state)return <Badge value={state}>{label}{state==='invalid'&&lead.qualityReason?' · '+text(lead.qualityReason):''}</Badge>
 return <Badge value={lead.qualityStatus==='valid'?lead.confirmationStatus:lead.qualityStatus}>{lead.qualityStatus!=='valid'&&lead.qualityReason?text(lead.qualityReason):lead.confirmationStatus==='bypassed'?t('Без Confirmation'):undefined}</Badge>
}
export function LeadList({ leads, data, session, now, onOpen,apiClient,onChanged,notify,onDirtyChange,mayLeave,enableBulk=false }: {
  enableBulk?:boolean
  onDirtyChange:(dirty:boolean)=>void;mayLeave:()=>boolean
  apiClient:Api;onChanged:()=>Promise<void>;notify:(message:string)=>void
  leads: Lead[]; data: Snapshot; session: Session; now:number
  onOpen: (lead: Lead, tab?: ManagerDetailTab) => void
}) {
  const { t,locale } = useI18n(),w=quickWords[locale]
  type RowMode=QuickMode|'questionnaire'
  const [editor,setEditor]=useState<{id:string;name:string;projectId:string;mode:RowMode;row:Lead;button:HTMLButtonElement}|null>(null)
  const trigger=useRef<HTMLButtonElement|null>(null)
  function edit(lead:Lead,mode:RowMode,button:HTMLButtonElement) {
    if(!mayLeave())return
    trigger.current=button
    setEditor({id:lead.id,name:nameOf(lead),projectId:lead.projectId,mode,row:lead,button})
  }
  function closeEditor(restoreFocus=true) {
    setEditor(null)
    const button=trigger.current
    if(restoreFocus)requestAnimationFrame(()=>{if(button?.isConnected)button.focus({preventScroll:true})})
  }
  const [selection,setSelection]=useState<Map<string,SelectedLead>>(()=>new Map())
  const [bulkDialog,setBulkDialog]=useState<SelectedLead[]|null>(null)
  const eligible=enableBulk?leads.filter(lead=>bulkEligible(lead,session)):[]
  const selected=eligible.flatMap(lead=>selection.get(lead.id)??[])
  const bulk=bulkWords[locale]
  // Retain the revision that the user selected. Drop hidden or ineligible
  // rows before a new action can start, but never replace the open dialog.
  if(enableBulk&&!bulkDialog&&selected.length<selection.size){
    setSelection(new Map(selected.map(item=>[item.id,item])))
  }
  function toggleOne(lead:Lead) {
    setSelection(previous=>{
      const next=new Map(previous)
      if(next.has(lead.id))next.delete(lead.id)
      else next.set(lead.id,bulkItem(lead))
      return next
    })
  }
  function togglePage() {
    if(selected.length===eligible.length){setSelection(new Map());return}
    setSelection(previous=>new Map(eligible.map(lead=>[lead.id,previous.get(lead.id)??bulkItem(lead)])))
  }
  function openBulk() {
    if(!selected.length || !mayLeave())return
    setEditor(null)
    setBulkDialog(selected)
  }
  useEffect(()=>{
    if(!bulkDialog)return
    onDirtyChange(true)
    return ()=>onDirtyChange(false)
  },[bulkDialog,onDirtyChange])
  function closeBulk(applied:string[]|null) {
    setBulkDialog(null)
    if(applied){
      setSelection(previous=>{
        const next=new Map(previous)
        for(const id of applied) next.delete(id)
        return next
      })
      void onChanged()
    }
  }
  const latestCalls = new Map(data.calls.map(call => [call.leadId, call]))
  const columnLabels = registerLanguages({
    ru:{origin:'Проект / источник',activity:'Получен / перезвон',test:'Тестовый лид'},
    en:{origin:'Project / source',activity:'Received / callback',test:'Test lead'},
    he:{origin:'פרויקט / מקור',activity:'התקבל / שיחה חוזרת',test:'ליד לבדיקה'},
  })[locale]
  return <div className="ma-lead-list">
    {enableBulk&&<div className="desk-mobile-select"><label><PageCheckbox total={eligible.length} selected={selected.length} onChange={togglePage}/>{bulk.all}</label></div>}
    {enableBulk&&selected.length>0&&<BulkActions count={selected.length} onOpen={openBulk}/>}
    {bulkDialog&&<BulkStatusDialog items={bulkDialog} apiClient={apiClient} onClose={closeBulk}/>}
    {editor&&(editor.mode==='comment'||editor.mode==='qualification')&&<RowEditor key={editor.id+editor.mode} lead={editor.row} anchor={editor.button}
      name={editor.name} mode={editor.mode} project={data.projects.find(project=>project.id===editor.projectId)}
      session={session} apiClient={apiClient} onDirtyChange={onDirtyChange} onClose={closeEditor} onChanged={onChanged} onSaved={notify}/>}
    <table className="desk-lead-table">
    <caption className="lg-sr-only">{t('Лиды')}</caption>
    <thead><tr>
      <th scope="col">{enableBulk&&<PageCheckbox total={eligible.length} selected={selected.length} onChange={togglePage}/>}{t('Лид / контакт')}</th><th scope="col">{t('Статус')}</th>
      <th scope="col" className="desk-origin">{columnLabels.origin}</th>
      <th scope="col" className="desk-activity">{columnLabels.activity}</th><th scope="col">{w.actions}</th>
    </tr></thead>
    <tbody>{leads.map(lead => {
      const callback = lead.confirmationStatus === 'callback' && lead.callbackAt
      const example = lead.isTest
      const fresh = lead.deskStatus?lead.deskStatus==='new':!example&&isNewManagerLead(lead)
      const project=data.projects.find(item=>item.id===lead.projectId)
      const assigned=t(lead.operatorId===session.userId?'Мой лид':lead.operatorId?'Назначен':'Свободный')
      const name=nameOf(lead)
      const caller=latestCalls.get(lead.id)?.operatorName
      const badge=fresh?<strong className="ma-new-badge">{w.new}</strong>:<LeadQualificationStatus lead={lead}/>
      const statusLabel=lead.deskStatus?deskStatusLabel(lead.deskStatus,t):fresh?w.new:lead.confirmationStatus==='bypassed'?t('Без Confirmation'):text(lead.confirmationStatus)
      return <RecordActionRow key={lead.id} tableRow className={'ma-lead-row'+(fresh?' ma-lead-new':'')+(enableBulk&&selection.has(lead.id)&&bulkEligible(lead,session)?' desk-row-checked':'')} label={name}>
          <th scope="row" className="desk-contact">
            {enableBulk&&<input type="checkbox" className="desk-select-check" aria-label={bulk.select+' '+name} disabled={!bulkEligible(lead,session)}
              checked={selection.has(lead.id)&&bulkEligible(lead,session)} onChange={()=>toggleOne(lead)}/>}
            <LeadLink lead={lead} onOpen={onOpen} className="ma-name" title={t('Открыть страницу лида')}>{name}</LeadLink>
            <div className="desk-contact-meta"><small><bdi dir="ltr">{lead.phone||lead.externalId}</bdi></small>
              {(!!lead.questionnaireCount||lead.hasFormComment)&&canReadQuestionnaire(session,lead)&&<LeadFormPopover key={lead.id} leadId={lead.id} name={name}
                count={lead.questionnaireCount??0} apiClient={apiClient} anchor={editor?.id===lead.id&&editor.mode==='questionnaire'?editor.button:null}
                onOpen={button=>edit(lead,'questionnaire',button)}
                onClose={()=>setEditor(previous=>previous?.id===lead.id&&previous.mode==='questionnaire'?null:previous)}/>}
              {example&&<strong className="ma-example-label">{columnLabels.test}</strong>}
            </div>
            <LeadMarkers lead={lead}/>
          </th>
          <td className="desk-stage" data-desk-status={lead.deskStatus}><div>
            {quickActionAllowed('status',lead,session)?<RowStatus lead={lead} session={session} apiClient={apiClient}
              label={[w.status,statusLabel,name].join(' · ')} badge={badge} open={editor?.id===lead.id&&editor.mode==='status'}
              onOpen={button=>edit(lead,'status',button)} close={()=>setEditor(previous=>previous?.id===lead.id&&previous.mode==='status'?null:previous)}
              mayLeave={mayLeave} onDirtyChange={onDirtyChange} onChanged={onChanged} notify={notify}/>:badge}
          </div>{lead.partnerStatus&&<small className="desk-handoff-stage" dir="auto">{t(partnerStage(lead.partnerStatus))}</small>}</td>
          <td className="desk-origin"><span>{project?.name||t('Проект')}</span><small>{data.sources.find(source=>source.id===lead.sourceId)?.name||t('Источник не указан')} · {assigned}</small></td>
          <td className={'desk-activity'+(callback?' has-callback':'')}>{callback?
            <time className="ma-callback-time" dateTime={callback} data-overdue={callbackBucket(lead,now)==='overdue'}>
              <span className="lg-sr-only">{t('Перезвон')} </span><CallbackTimes stamp={callback} compact/>
            </time>:<time className="ma-received" dateTime={lead.createdAt}>{date(lead.createdAt)}</time>}
            <LeadCallSummaryLine summary={lead.callSummary}/>{!lead.callSummary&&caller&&<small className="desk-last-caller">{t('Последний звонок от {0}',caller)}</small>}
          </td>
          <td className="desk-actions"><div className="desk-row-actions"><QuickButtons lead={lead} session={session} apiClient={apiClient}
            current={editor?.id===lead.id&&editor.mode!=='questionnaire'?editor.mode:null} onChanged={onChanged} notify={notify}
            edit={(mode,button)=>edit(lead,mode,button)}/>
            <LeadLink lead={lead} onOpen={onOpen} className="desk-open-lead" title={t('Открыть страницу лида')} label={t('Открыть страницу лида')}><FileText size={16} aria-hidden="true"/></LeadLink>
            <WorkMenuButton record name={name} items={[
              !lead.isTest&&lead.qualityStatus==='valid'&&lead.qualityReason!=='review_required'&&!lead.isDuplicate&&
                (session.appRole==='owner'||session.appRole==='manager'&&!!session.userId&&lead.operatorId===session.userId)&&{label:'Custom URL',icon:Globe2,run:()=>onOpen(lead,'browser')},
              {label:ui('Створити пов’язане завдання'),icon:ClipboardPlus,run:()=>openLink('/crm?view=plan&create=task&kind=lead&record='+encodeURIComponent(lead.id))},
            ]}/>
          </div></td>
        </RecordActionRow>
    })}</tbody>
  </table></div>
}
function CallbackCard({ lead, data, onOpen }: { lead: Lead; data: Snapshot; onOpen: (lead: Lead,tab?:ManagerDetailTab) => void;actions?:Map<string,ManagerAction> }) {
 useI18n()
 return <LeadLink lead={lead} onOpen={onOpen} className="ma-callback-card" title={tr('Открыть страницу лида')}><time dateTime={lead.callbackAt || undefined}><Clock3 size={16} aria-hidden="true" />{lead.callbackAt&&<CallbackTimes stamp={lead.callbackAt}/>}</time><strong>{nameOf(lead)}</strong><span>{lead.phone || lead.externalId}</span><small>{data.projects.find(project => project.id === lead.projectId)?.name || tr("Проект")}</small></LeadLink> }
