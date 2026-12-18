import './admin-review.css'
import './admin-features.css'
import {ui} from '../i18n/interface'
import {usePanel} from '../team/panel'
import {ukText,ukCopy} from '../i18n/uk.ts'
import {LeadCallSummaryLine} from './lead-telnyx-history'
import {LeadMarkers} from './desk-outcomes'
import { AdminLeadFilters, emptyLeadFilters, type LeadFilters } from './admin-lead-filters'
import { AdminLeadRecordings } from './admin-lead-recordings'
import { aduPartnerDesk } from '../../lib/adu-partner'
import { AdminAccounts } from './admin-accounts'
import { AdminTelephony } from './admin-telephony'
import { AdminTeam } from './admin-team'
import { formatDeskTime } from './call-times'
import { callbackInstants } from '../../lib/callback-time'
import { useDeskDay } from './use-desk-day'
import { tr, localeFormat } from '../i18n/core'
import { useI18n } from '../i18n'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Activity, Building2, ChartNoAxesCombined, CheckCircle2, ChevronRight, ClipboardList, Clock3, Headphones, Layers3, LayoutDashboard, Phone, Plus, Radio, Settings2, ShieldCheck, UserRoundCog, Users, Webhook } from 'lucide-react'
import { adminBase, errorText } from './api'
import { ConfigDialog } from './config'
import { PrimaryTools } from '../integrations/primary-tools'
import { IntegrationsWorkspace } from '../integrations/workspace'
import { LeadDetail } from './detail'
import { ManualLeadDialog } from './manual'
import { useVisiblePolling } from './polling'
import { SpendDialog } from './operations'
import type { Api, ConfigItem, ConfigKind, Lead, MetricRow, Project, Session, Snapshot } from './types'
import { Alert, Badge, Busy, Empty, Field, text } from './ui'

const AdminTerritories=lazy(()=>import('./admin-territories').then(m=>({default:m.AdminTerritories})))
const AdminShiftReview=lazy(()=>import('./admin-shift-review').then(m=>({default:m.AdminShiftReview})))
type Tab = 'review' | 'dashboard' | 'leads' | 'sources' | 'integrations' | 'desks' | 'telephony' | 'accounts' | 'team'
const nav = [
 { id: 'dashboard' as const, label: 'Обзор', icon: LayoutDashboard },
 { id:'review' as const,label:'Контроль смены',icon:Activity },
 { id: 'leads' as const, label: 'Лиды и Confirmation', icon: ClipboardList },
 { id: 'desks' as const, label: 'Дески', icon: Building2 },
 { id: 'sources' as const, label: 'Команды и источники', icon: Radio },
 { id:'team' as const,label:'Команда',icon:Users },
 { id:'accounts' as const,label:'Аккаунты',icon:UserRoundCog },
 { id:'telephony' as const,label:'Телефония',icon:Phone },
 { id: 'integrations' as const, label: 'События и интеграции', icon: Webhook },
]
const copy: Record<Tab, string> = { review:'', accounts:'', team:'', telephony:'', dashboard: 'Качество трафика, работа офиса и результаты клиентов в одной воронке.', leads: 'Каждый лид, его ответственный, квалификация и результат передачи.', sources: 'Трафик-команды, атрибуция и режим обработки источников.', integrations: 'История CRM и фактическая доступность внешних подключений.', desks: '' }
const number = (value: unknown) => typeof value === 'number' ? new Intl.NumberFormat(localeFormat(), { maximumFractionDigits: 1 }).format(value) : '—'
const money = (value: unknown, currency: unknown = 'USD') => typeof value === 'number' && Number.isFinite(value) && typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? new Intl.NumberFormat(localeFormat(), { style: 'currency', currency, maximumFractionDigits: 1 }).format(value) : tr("Нет данных")
const stat = (row: Record<string, unknown>, ...keys: string[]) => keys.map(k => row[k]).find(v => typeof v === 'number')

const dateOffset = (day: string, offset: number) => new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10)
const periods = [
  {id:'today', offset:0, name:{uk:ukText('Сегодня'), en:'Today',ru:'Сегодня',he:'היום'}},
  {id:'week', offset:-6, name:{uk:ukText('7 дней'), en:'Last 7 days',ru:'7 дней',he:'7 ימים'}},
  {id:'month', offset:-29, name:{uk:ukText('30 дней'), en:'Last 30 days',ru:'30 дней',he:'30 ימים'}},
] as const

type AdminDesk=Snapshot & {salesByManager?:{projectId:string;managerId:string;managerName:string;sales:number;awaitingPrice:number;totalMinor:number|null}[];testCount:number;telnyxIndex:boolean;projectCatalog:Pick<Project,'id'|'name'>[];total:number|null;page:number;more:boolean;waitingCount:number;waitingLead:Lead|null}

function adminLocation(): { tab: Tab; lead: string | null } {
 const query = new URLSearchParams(window.location.search)
 const requested = query.get('tab')
 const tab = requested === 'projects' ? 'desks' : nav.find(item => item.id === requested)?.id
 const rawLead = query.get('lead')
 const lead = rawLead && rawLead.length <= 160 ? rawLead : null
 return {tab: lead && tab !== 'dashboard' && tab !== 'review' ? 'leads' : tab ?? 'dashboard', lead}
}

function adminUrl(tab: Tab, lead: string | null = null) {
 const url = new URL(window.location.href)
 if (tab === 'dashboard' && !lead) url.searchParams.delete('tab')
 else url.searchParams.set('tab', tab)
 if (lead) url.searchParams.set('lead', lead)
 else url.searchParams.delete('lead')
 if (tab !== 'telephony') url.searchParams.delete('phone')
 if (tab !== 'leads') url.searchParams.delete('filter')
 return url
}

export function LeadgenWorkspace({ session, apiClient }: { session: Session; apiClient: Api }) {
 const {locale}=useI18n()

 const base = adminBase, portal = false
 const isAdmin = session.role === 'admin', canOperate = isAdmin || session.role === 'operator'
 const [manualOpen, setManualOpen] = useState(()=>canOperate&&new URLSearchParams(location.search).get('create')==='lead')
 const [period, setPeriod] = useState({ from: '', to: '' })
 const [zonesOpen,setZonesOpen]=useState(false)
 const [spendOpen, setSpendOpen] = useState(false)
 const [projectCatalog, setProjectCatalog] = useState<Pick<Project,'id'|'name'>[]>([])
 const [page,setPage]=useState(1)
 const [data, setData] = useState<AdminDesk | null>(null), [tab, setTab] = useState<Tab>(()=>adminLocation().tab), [projectId, setProjectId] = useState(''), [search, setSearch] = useState(''), [filter, setFilter] = useState('all'), [selected, setSelected] = useState<string | null>(()=>adminLocation().lead)
 const [leadFilters, setLeadFilters] = useState<LeadFilters>(emptyLeadFilters)
 const [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [updatedAt, setUpdatedAt] = useState<string | null>(null)
 const [editor, setEditor] = useState<{ kind: ConfigKind; item?: ConfigItem } | null>(null)
 const requestSequence = useRef(0), foregroundPending = useRef(false)
 const staffAdmin=session.appRole==='owner'||session.appRole==='admin'
 const featureTab=(tab==='review'&&!selected)||tab==='accounts'||tab==='telephony'||tab==='team'
 const leadDirty = useRef(false)
 const leadUrlRef = useRef<URL | null>(null)
 const [leadOrder,setLeadOrder] = useState<string[] | null>(null)
 const listPosition = useRef<{scroll: number; trigger: HTMLElement | null} | null>(null)
 const noteDirty = useCallback((dirty: boolean) => { leadDirty.current = dirty }, [])
 const visibleNav = isAdmin ? nav.filter(n=>!['review','telephony','accounts','team'].includes(n.id)||staffAdmin) : nav.filter(n => n.id === 'dashboard' || n.id === 'leads')
 useEffect(() => {
  function changeLocation() {
   const next = adminLocation()
   const nextTab = (!isAdmin && next.tab !== 'leads') || (!staffAdmin && ['review','accounts','telephony','team'].includes(next.tab)) ? 'dashboard' : next.tab
   setTab(nextTab)
   if(!next.lead)setLeadOrder(null)
   setSelected(next.lead)
   const query = new URLSearchParams(window.location.search)
   const desk = query.get('projectId')
   if (desk && desk.length <= 160) setProjectId(desk)
   if(nextTab==='leads'){
    const queue=query.get('filter')
    setFilter(queue&&['real','first_call','unassigned','awaiting','confirmed','callback','duplicate','rejected','test'].includes(queue)?queue:'all')
   }
   const from = query.get('from'), to = query.get('to')
   if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to) {
    setPeriod({from,to})
   }
  }
  changeLocation()
  function popstate() {
   if (leadDirty.current && !window.confirm(tr('Есть несохранённые изменения. Перейти и удалить черновик?'))) {
    const current = leadUrlRef.current
    if (current) window.history.pushState({...window.history.state, adminLeadPage:true}, '', current)
    return
   }
   leadDirty.current = false
   changeLocation()
  }
  window.addEventListener('popstate', popstate)
  return () => window.removeEventListener('popstate', popstate)
 }, [isAdmin, staffAdmin])
 // Only store non-sensitive navigation filters. Never put the lead search or
 // any form input in the URL. Keep the report drill-down across Back/Reload.
 useEffect(()=>{
  if(tab!=='leads'||selected)return
  const url=adminUrl(tab)
  for(const [key,value] of Object.entries({filter:filter==='all'?'':filter,projectId,from:period.from,to:period.to})){
   if(value)url.searchParams.set(key,value)
   else url.searchParams.delete(key)
  }
  if(url.href!==window.location.href)window.history.replaceState(window.history.state,'',url)
 },[tab,selected,filter,projectId,period.from,period.to])
 useEffect(() => { leadUrlRef.current = selected ? adminUrl(tab, selected) : null }, [tab, selected])
 useEffect(() => {
  if (selected) return
  if (!listPosition.current) return
  const position = listPosition.current
  listPosition.current = null
  const frame = requestAnimationFrame(() => {
   window.scrollTo(0, position.scroll)
   position.trigger?.focus({preventScroll: true})
  })
  return () => cancelAnimationFrame(frame)
 }, [selected])
 function navLabel(label: string) {
  if(label==='Контроль смены')return ui('Контроль зміни')
  if(label==='Аккаунты')return {uk:ukText(label), en:'Accounts',ru:label,he:'חשבונות'}[locale]
  if(label==='Дески')return {uk:ukText(label), en:'Desks',ru:label,he:'צוותים'}[locale]
  if(label==='Команда')return {uk:ukText(label), en:'Team',ru:label,he:'צוות'}[locale]
  return tr(label)
 }
 const load = useCallback(async (signal?: AbortSignal, background = false) => {
  if (featureTab || (background && foregroundPending.current)) return
  const sequence = ++requestSequence.current
  if (!background) foregroundPending.current = true
  if (!background) { setLoading(true); setError('') }
  try {
   const query = new URLSearchParams(); if (projectId && tab!=='desks') query.set('projectId', projectId); if (period.from) query.set('from', callbackInstants(period.from+'T00:00')[0]); if (period.to) query.set('to', new Date(Date.parse(callbackInstants(dateOffset(period.to,1)+'T00:00')[0])-1).toISOString())
   if(tab==='review'){query.delete('projectId');query.delete('from');query.delete('to')}
   query.set('view',tab==='dashboard'||tab==='leads'?tab:'catalog')
   if(tab==='leads'){
    query.set('page',String(page));query.set('filter',filter)
    if(search.trim())query.set('search',search.trim())
    for(const [key,value] of Object.entries(leadFilters))if(value)query.set(key,value)
   }
   const next=await apiClient<AdminDesk>(base+'/admin-desk?'+query,{signal})
   if (signal?.aborted || sequence !== requestSequence.current) return
   setData(next); setProjectCatalog(next.projectCatalog); setUpdatedAt(new Date().toISOString())
  } catch (e) {
   if (!signal?.aborted && sequence===requestSequence.current) {
    const status=e && typeof e==='object' && 'status' in e ? e.status : undefined
    if(status===401 || status===403){
     setData(null);setProjectCatalog([]);setSelected(null);setEditor(null);setManualOpen(false);setSpendOpen(false);setZonesOpen(false);setUpdatedAt(null);setNotice('');setError(errorText(e))
    }else if(!background) setError(errorText(e))
   }
  } finally { if (sequence === requestSequence.current && !background) { foregroundPending.current = false; if (!signal?.aborted) setLoading(false) } }
 }, [apiClient, base, featureTab, projectId, period.from, period.to, tab, page, search, filter, leadFilters])
 useEffect(()=>{
  const c=new AbortController()
  // Coalesce remounts and URL initialisation before requesting the selected section.
  const timer=window.setTimeout(()=>void load(c.signal),0)
  return ()=>{window.clearTimeout(timer);c.abort()}
 },[load])
 useVisiblePolling(signal => load(signal, true), !selected)
 useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(timer) }, [notice])
 const filteredLeads=data?.leads??[]
 const today=useDeskDay()

 async function saved() { setEditor(null); await load(); setNotice("Настройки сохранены") }
 const configButton = (kind: ConfigKind, item?: ConfigItem) => <button className="lr-secondary" onClick={() => setEditor({ kind, item })}>{tr("Настроить")}</button>
 const currentTab = visibleNav.find(item => item.id === tab)
 usePanel(tab,()=>load(),!!editor||manualOpen||spendOpen||zonesOpen)
 function mayLeaveLead() {
  return !leadDirty.current || window.confirm(tr('Есть несохранённые изменения. Перейти и удалить черновик?'))
 }
 function openLead(id: string) {
  if (!mayLeaveLead() || selected === id) return
  const url = adminUrl(tab, id)
  if (selected) {
   window.history.replaceState(window.history.state, '', url)
  } else {
   setLeadOrder(filteredLeads.map(lead => lead.id))
   listPosition.current = {scroll: window.scrollY, trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null}
   window.history.pushState({...window.history.state, adminLeadPage: true}, '', url)
  }
  leadDirty.current = false
  setSelected(id)
  window.scrollTo(0, 0)
 }
 function closeLead() {
  leadDirty.current = false
  if (window.history.state?.adminLeadPage) { window.history.back(); return }
  window.history.replaceState(window.history.state, '', adminUrl(tab))
  setSelected(null)
 }
 function navigate(next: Tab) {
  if (selected && next === tab) {
   if (mayLeaveLead()) closeLead()
   return
  }
  if (!mayLeaveLead()) return
  leadDirty.current = false
  listPosition.current = null
  if (tab !== next) setData(null)
  setSelected(null); setTab(next); setPage(1); setSearch(''); setFilter('all'); setLeadFilters(emptyLeadFilters); setError('')
  window.history.replaceState({...window.history.state, adminLeadPage: false}, '', adminUrl(next))
  window.scrollTo(0, 0)
 }
 function showLeads(nextFilter: string, deskId?: string) {
  if (deskId) setProjectId(deskId)
  navigate('leads')
  if(nextFilter==='sold')setLeadFilters({...emptyLeadFilters,status:'sold'})
  else setFilter(nextFilter)
 }
 const newDeskLabel = {uk:ukText('Новый деск'), en:'New desk', ru:'Новый деск', he:'צוות חדש'}[locale]
 const allDesksLabel = {uk:ukText('Все дески'), en:'All desks', ru:'Все дески', he:'כל הצוותים'}[locale]
 const deskFilterLabel = {uk:ukText('Фильтр по деску'), en:'Filter by desk', ru:'Фильтр по деску', he:'סינון לפי צוות'}[locale]
 const deskEntityLabel = {uk:ukText('деск'), en:'desk', ru:'деск', he:'צוות'}[locale]
 const orderedIds = selected&&leadOrder ? leadOrder : filteredLeads.map(lead=>lead.id)
 const selectedIndex = selected ? orderedIds.indexOf(selected) : -1
 const nextLead = selectedIndex >= 0 ? orderedIds[selectedIndex+1] : undefined
 return <div className="lr-workspace lg-workspace crm-admin-review">
 <a className="lg-skip" href="#lg-main">{tr("К содержимому")}</a>
 <div className="lg-layout">
  <main className="lg-main" id="lg-main">
   <header className="lg-topbar">
    {!featureTab && !selected && tab!=='desks' && tab!=='leads' && <label className="lg-project-picker">
     <span className="lg-sr-only">{deskFilterLabel}</span>
     <select value={projectId} onChange={e => { setProjectId(e.target.value); setPage(1); setSelected(null) }}>
      <option value="">{allDesksLabel}</option>{projectCatalog.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}
     </select>
    </label>}
   </header>
   {tab==='review'&&staffAdmin&&<Suspense fallback={<Busy/>}>
     <AdminShiftReview apiClient={apiClient} openLead={openLead} active={!selected} initialProject={projectId}/>
   </Suspense>}
   {selected ? data ? <LeadDetail key={selected} presentation="page" id={selected} base={base} apiClient={apiClient}
     session={session} snapshot={data} onClose={closeLead} onChanged={load} onDirtyChange={noteDirty}
     onOpenLead={openLead} leadHref={id => '/admin?'+new URLSearchParams({tab:'leads',lead:id})}
     onNext={nextLead ? () => { leadDirty.current=false; openLead(nextLead) } : undefined}
     position={selectedIndex >= 0 ? {index:selectedIndex+1,total:orderedIds.length} : undefined}/>
    : <div className="admin-lead-loading"><button type="button" className="lr-secondary" onClick={closeLead}>{tr('Назад к списку')}</button>
     {error ? <Alert error>{tr(error)}<button type="button" className="lg-inline-button" onClick={()=>void load()}>{tr('Повторить загрузку')}</button></Alert> : <Busy/>}
    </div> : tab==='review'?null:<>
   <div className="lg-page-heading">
    <div><h1>{navLabel(currentTab?.label || '')}</h1>{tab !== 'dashboard' && copy[tab] && <p>{tr(copy[tab])}</p>}</div>
    <div className="admin-page-actions">
     {staffAdmin&&tab==='dashboard'&&<button type="button" className="lr-secondary" onClick={()=>navigate('review')}><Activity size={16} aria-hidden="true"/>{navLabel('Контроль смены')}</button>}
     {isAdmin && tab === 'dashboard' && <button type="button" className="lr-secondary" disabled={!data?.projects.length} onClick={() => setSpendOpen(true)}>{tr("Добавить расходы")}</button>}
     {canOperate && (tab === 'dashboard' || tab === 'leads') && <button type="button" className="lr-primary" disabled={!data?.sources.some(source => source.active)} onClick={() => setManualOpen(true)}><Plus size={17} aria-hidden="true"/>{tr("Добавить лид")}</button>}
     {isAdmin && (tab==='desks'||tab==='sources') && <button type="button" className="lr-primary" onClick={() => setEditor({kind:tab==='desks'?'projects':tab})}><Plus size={17} aria-hidden="true"/>{tab === 'desks' ? newDeskLabel : tr("Новый источник")}</button>}
    </div>
   </div>
 {tab==='dashboard' && <div className="admin-overview-period" role="group" aria-label={ui('Період звіту')}>
   {[{id:'all',name:{uk:ukText('Всё время'), en:'All time',ru:'Всё время',he:'כל התקופה'}},...periods].map(item=>{
    const from='offset' in item ? dateOffset(today,item.offset) : ''
    const to='offset' in item ? today : ''
    return <button className="lr-secondary" type="button" aria-pressed={period.from===from&&period.to===to} key={item.id} onClick={()=>{setPage(1);setPeriod({from,to})}}>{item.name[locale]}</button>
   })}
   <span>Los Angeles · PT</span>
 </div>}
 {tab === 'dashboard' ? <DateRange key={`${period.from}-${period.to}`} value={period} onChange={value=>{setPage(1);setPeriod(value)}} loading={loading} presets /> : null}
 {error ? <Alert error>{tr(error)}<button className="lg-inline-button" onClick={() => void load()}>{tr("Повторить загрузку")}</button></Alert> : null}{notice ? <Alert>{tr(notice)}</Alert> : null}
 {staffAdmin && tab==='telephony' && session.replica && <PrimaryTools origin={session.primaryDesk} mode="numbers"/>}
 {staffAdmin && tab==='telephony' && <AdminTelephony apiClient={apiClient} onReview={()=>navigate('review')}/>}
 {staffAdmin && tab==='accounts' && <AdminAccounts apiClient={apiClient}/>}
 {staffAdmin && tab==='team' && <AdminTeam/>}
 {!featureTab && (loading && !data ? <Busy label={tr("Загружаем рабочее пространство…")} /> : data ? <>
 {tab === 'dashboard' ? <Dashboard data={data} onOpenLead={openLead} onShowLeads={showLeads} canOperate={canOperate} /> : null}
 {tab === 'leads' && <>
  <AdminLeadFilters data={data} projects={projectCatalog.length ? projectCatalog : data.projects} projectId={projectId}
    search={search} queue={filter} details={leadFilters} total={data.total??0} loading={loading} hasDateFilter={Boolean(period.from||period.to)}
    onSearch={value=>{setPage(1);setSearch(value)}} onQueue={value=>{setPage(1);setFilter(value)}}
    onDesk={value=>{setPage(1);setProjectId(value);setLeadFilters(current=>({...current,sourceId:'',area:'',zipSort:''}))}}
    onChange={(key,value)=>{setPage(1);setLeadFilters(current=>({...current,[key]:value}))}}
    onReset={()=>{setPage(1);setSearch('');setFilter('all');setProjectId('');setLeadFilters(emptyLeadFilters);setPeriod({from:'',to:''})}}>
    <DateRange sales={leadFilters.status==='sold'} key={`${period.from}-${period.to}`} value={period} onChange={value=>{setPage(1);setPeriod(value)}} loading={loading}/>
  </AdminLeadFilters>
  <LeadTable leads={filteredLeads} data={data} onSelect={openLead} portal={portal} apiClient={staffAdmin?apiClient:undefined}/>
  {(page>1||data.more)&&<nav className="lg-toolbar" aria-label={tr("Лиды и Confirmation")}>
    <button className="lr-secondary" type="button" disabled={loading||page===1} onClick={()=>setPage(p=>p-1)}>{ui('Previous')}</button>
    <span>{page}</span><button className="lr-secondary" type="button" disabled={loading||!data.more} onClick={()=>setPage(p=>p+1)}>{ui('Next')}</button>
  </nav>}
 </>}

 {tab==='desks'&&zonesOpen&&staffAdmin&&<Suspense fallback={<Busy/>}><AdminTerritories apiClient={apiClient} onClose={()=>setZonesOpen(false)}/></Suspense>}
 {tab === 'desks' && <Desks data={data} onZones={staffAdmin?()=>setZonesOpen(true):undefined} onShowLeads={id=>showLeads('all',id)} onEdit={project=>setEditor({kind:'projects',item:project})}/>}
 {tab === 'sources' ? <><div className="lg-section-title"><h2>{tr("Трафик-команды")}</h2><button className="lr-secondary" onClick={() => setEditor({ kind: 'teams' })}><Plus size={16} aria-hidden="true" />{tr("Добавить команду")}</button></div><div className="lg-team-list">{data.teams.map(t => <article key={t.id}><Users size={21} aria-hidden="true" /><div><strong>{t.name}</strong><small>{data.sources.filter(s => s.teamId === t.id).length} {tr(" источников")}</small></div><Badge value={t.active}>{t.active ? tr("Активна") : tr("На паузе")}</Badge>{configButton('teams', t)}</article>)}</div><div className="lg-section-title lg-spaced"><h2>{tr("Источники заявок")}</h2></div><div className="lg-config-list">{data.sources.length ? data.sources.filter(s => !projectId || s.projectId === projectId).map(s => <article className="lg-config-row" key={s.id}><div className="lg-config-icon"><Radio size={22} aria-hidden="true" /></div><div><h3>{s.name}</h3><p>{data.teams.find(t => t.id === s.teamId)?.name} · {data.projects.find(p => p.id === s.projectId)?.name}</p><div className="lg-inline"><Badge value={s.mode} /><span className="lg-help">{s.zipCodes.length ? tr("{0} ZIP-кодов", s.zipCodes.length) : tr("Без ограничения ZIP источника")}</span></div></div><Badge value={s.active}>{s.active ? tr("Активен") : tr("На паузе")}</Badge>{configButton('sources', s)}</article>) : <Empty title={tr("Подключите источник")}>{tr("Создайте источник для каждой трафик-команды и проекта. Заявки добавляются внутри CRM.")}</Empty>}</div></> : null}
 {tab === 'integrations' ? <IntegrationsWorkspace key={[session.tenantId,session.appRole,session.scopeId,session.userId].join(':')} data={data} session={session} apiClient={apiClient} /> : null}
 </> : null)}</>}<footer className="lg-footer"><span><ShieldCheck size={14} aria-hidden="true" />{portal ? tr("Показаны только разрешённые вам данные") : "Workspace bOS"}</span><span>{featureTab ? null : updatedAt ? tr("Обновлено {0}", formatDeskTime(updatedAt,locale)) : tr("Ожидание данных")}</span></footer></main></div>
 {spendOpen && data ? <SpendDialog data={data} desk={projectId} apiClient={apiClient} onClose={() => setSpendOpen(false)} onSaved={load} /> : null}{editor && data ? <ConfigDialog entityLabel={tab==='desks' ? deskEntityLabel : undefined} kind={editor.kind} item={editor.item} data={data} apiClient={apiClient} onClose={() => setEditor(null)} onSaved={saved} /> : null}{manualOpen && data ? <ManualLeadDialog data={data} apiClient={apiClient} projectId={projectId} onClose={() => setManualOpen(false)} onSaved={async id => { setManualOpen(false); await load(); openLead(id); setNotice("Заявка сохранена") }} /> : null}</div>
}
function Desks({data,onShowLeads,onEdit,onZones}: {data:Snapshot;onZones?:()=>void;onShowLeads:(id:string)=>void;onEdit:(project:Project)=>void}) {
 const {locale}=useI18n()
 const l=(en:string,ru:string,he:string)=>({uk:ukCopy(ru), en,ru,he})[locale]
 return data.projects.length ? <div className="admin-desks-grid">{data.projects.map(project => {
  const managers=data.operators?.filter(operator=>operator.projectIds?.includes(project.id)) ?? []
  const sources=data.sources.filter(source=>source.projectId===project.id && source.active).length
  return <article key={project.id} className="admin-desk-card">
   <header><span className="admin-avatar"><Building2 size={17} aria-hidden="true"/></span>
    <div><h2>{project.name}</h2>{project.niche && <p>{project.niche}</p>}</div>
    <span className="admin-pill" data-tone={project.active?'good':'warn'}>{project.active?l('Active','Активен','פעיל'):l('Paused','На паузе','מושהה')}</span>
   </header>
   <dl>
    <div><dt>{l('Managers','Менеджеры','מנהלים')}</dt><dd>{number(managers.length)}</dd></div>
    <div><dt>{l('Active sources','Активные источники','מקורות פעילים')}</dt><dd>{number(sources)}</dd></div>
    <div><dt>{l('Qualification questions','Вопросы квалификации','שאלות סינון')}</dt><dd>{number(project.qualificationFields.length)}</dd></div>
   </dl>
   {managers.length>0 && <p className="admin-desk-managers">{managers.map(manager=>manager.name).join(', ')}</p>}
   <footer>
    <button className="lr-secondary" type="button" onClick={()=>onShowLeads(project.id)}><ClipboardList size={16} aria-hidden="true"/>{l('View leads','Открыть лиды','פתיחת לידים')}</button>
    {project.id===aduPartnerDesk&&onZones&&<button className="lr-secondary" type="button" onClick={onZones} aria-haspopup="dialog"><Layers3 size={16} aria-hidden="true"/>{l('Partner ZIPs','Зоны партнёров','מיקודי שותפים')}</button>}
    <button className="lr-secondary" type="button" onClick={()=>onEdit(project)}><Settings2 size={16} aria-hidden="true"/>{l('Desk settings','Настройки деска','הגדרות צוות')}</button>
   </footer>
  </article>
 })}</div> : <Empty title={l('No desks yet','Пока нет десков','עדיין אין צוותים')}/>
}

function DeskTimestamp({value}:{value:string}) {
 const {locale}=useI18n()
 return <time dateTime={value} title="Los Angeles"><bdi>{formatDeskTime(value,locale)}</bdi></time>
}

function Dashboard({ data, onOpenLead, onShowLeads, canOperate }: { data: AdminDesk; onOpenLead: (id: string) => void; onShowLeads: (filter: string, deskId?: string) => void; canOperate: boolean }) {
 const {locale}=useI18n()
 const l=(en:string,ru:string,he:string)=>({uk:ukCopy(ru), en,ru,he})[locale]
 const totals = data.report?.totals || {}
 const all=Number(totals.leads ?? 0)
 const valid=Number(totals.valid ?? 0)
 const confirmed=Number(totals.confirmed ?? 0)
 const percent=(value:number,total:number)=>total ? value/total : 0
 const pct=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:1})
 const metrics = [
  { label: tr("Всего заявок"), value: all, help: l('Includes invalid and duplicate leads · Tests excluded','Включая некорректные и дубли · Без тестовых','כולל לידים שגויים וכפולים · ללא בדיקות'), icon: ClipboardList, filter: 'real' },
  { label: tr("Подтверждено"), value: confirmed, help: all ? pct.format(percent(confirmed,all))+' '+l('of leads','от всех заявок','מכלל הלידים') : l('Conversion after qualification','Конверсия после квалификации','המרה לאחר סינון'), icon: CheckCircle2, filter: 'confirmed' },
  { label: tr("Назначено встреч"), value: Number(totals.appointments ?? 0), help: l('Booked for leads from this period','По лидам за период','פגישות ללידים מהתקופה'), icon: Clock3 },
  { label: l("Sold","Продажи","מכירות"), value: Number(totals.sales ?? 0), help: l('Sold leads received in this period','По лидам за период','לידים שנסגרו מתקופה זו'), icon: Building2 },
 ]
 const stages=[
  { label:l('Received','Получено','התקבלו'), value:all },
  { label:l('Valid','Валидные','תקינים'), value:valid },
  { label:l('Confirmed','Подтверждено','אושרו'), value:confirmed },
 ]
 const awaiting=data.waitingLead
 const byDesk=new Map(data.report?.byProject.map(row=>[row.id,row]))
 const deskRows=data.projects.map(project=>({project,row:byDesk.get(project.id)}))
 const sources=data.sources.map(source=>({id:source.id,name:source.name,desk:data.projects.find(p=>p.id===source.projectId)?.name}))
 return <div className="admin-feature admin-overview">
  <div className="admin-team-metrics">{metrics.map(({label,value,help,icon:Icon,filter})=>{
    const body=<><header><span>{label}</span><Icon size={17} aria-hidden="true"/></header><strong>{number(value)}</strong><small>{help}</small></>
    return filter ? <button type="button" key={label} onClick={()=>onShowLeads(filter)}>{body}</button> : <article key={label}>{body}</article>
  })}</div>
  <div className="admin-overview-split">
    <section className="admin-data-shell">
      <div className="admin-table-heading"><div><h2>{l('Lead funnel','Воронка лидов','משפך לידים')}</h2>
        <p>{l('Share of leads received','Доля от полученных заявок','שיעור מתוך הלידים שהתקבלו')}</p></div></div>
      <ol className="admin-funnel">{stages.map(stage=><li key={stage.label}><div><span>{stage.label}</span><strong>{number(stage.value)}</strong><small>{all?pct.format(percent(stage.value,all)):'—'}</small></div>
        <div className="admin-funnel-track" aria-hidden="true"><span style={{width:percent(stage.value,all)*100+'%'}}/></div></li>)}</ol>
    </section>
    <section className="admin-data-shell admin-queue-panel">
      <div className="admin-table-heading"><h2>{l('Needs attention','Требуют внимания','דורשים טיפול')}</h2><Clock3 size={17} aria-hidden="true"/></div>
      <div className="admin-queue-list">
        <button className="admin-queue-item" type="button" onClick={()=>onShowLeads('first_call')}><span>{l('Awaiting first call','Без первого звонка','ממתינים לשיחה ראשונה')}</span><strong>{number(data.waitingCount)}</strong><ChevronRight size={16} aria-hidden="true"/></button>
        <button className="admin-queue-item" type="button" onClick={()=>onShowLeads('callback')}><span>{l('Scheduled callbacks','Запланированные перезвоны','שיחות חוזרות מתוכננות')}</span><strong>{number(stat(totals,'callbacks')??0)}</strong><ChevronRight size={16} aria-hidden="true"/></button>
        <button className="admin-queue-item" type="button" onClick={()=>onShowLeads('unassigned')}><span>{l('Unassigned leads','Без ответственного','לידים ללא אחראי')}</span><strong>{number(stat(totals,'unassigned')??0)}</strong><ChevronRight size={16} aria-hidden="true"/></button>
      </div>
      {canOperate && awaiting && <div className="admin-queue-oldest"><span>{l('Longest waiting','Дольше всех ждёт','ממתין הכי הרבה זמן')}</span>
        <button className="lg-inline-button" type="button" onClick={()=>onOpenLead(awaiting.id)}>{awaiting.firstName || awaiting.externalId} {awaiting.lastName || ''}</button>
        <DeskTimestamp value={awaiting.createdAt}/></div>}
    </section>
  </div>
  <section className="admin-data-shell">
    <div className="admin-table-heading"><h2>{l('Desk performance','Показатели по дескам','ביצועים לפי צוות')}</h2></div>
    <div className="admin-table-scroll"><table className="admin-data-table">
      <thead><tr><th scope="col">{l('Desk','Деск','צוות')}</th><th scope="col">{tr('Лиды')}</th><th scope="col">{tr('Подтверждено')}</th>
        <th scope="col">{l('Lead to confirmed','Конверсия в подтверждение','המרה לאישור')}</th><th scope="col">{l('First call pending','Ждут первого звонка','ממתינים לשיחה ראשונה')}</th>
        <th scope="col">{tr('Встречи')}</th><th scope="col">Sold</th><th scope="col">{tr("Лиды")} → Sold</th></tr></thead>
      <tbody>{deskRows.map(({project,row})=><tr key={project.id}>
        <th scope="row"><button className="lg-inline-button" type="button" onClick={()=>onShowLeads('real',project.id)}>{project.name}</button></th>
        <td>{number(stat(row??{},'leads')??0)}</td><td>{number(stat(row??{},'confirmed')??0)}</td>
        <td>{Number(row?.leads)>0 ? pct.format(percent(Number(row?.confirmed),Number(row?.leads))) : '—'}</td>
        <td>{number(stat(row??{},'waiting')??0)}</td><td>{number(stat(row??{},'appointments')??0)}</td><td>{number(stat(row??{},'sales')??0)}</td>
        <td>{Number(row?.leads)>0 ? pct.format(percent(Number(row?.sales??0),Number(row?.leads))) : '—'}</td>
      </tr>)}</tbody>
    </table></div>
    {!deskRows.length && <p className="admin-empty">{l('No desks are configured.','Дески ещё не настроены.','טרם הוגדרו צוותים.')}</p>}
  </section>
  {!!data.salesByManager?.length&&<section className="lg-section admin-data-shell">
    <div className="admin-table-heading"><h2>{l('Sold by booking manager','Продажи по авторам встреч','מכירות לפי מתאמי הפגישות')}</h2>
      <button className="lg-inline-button" onClick={()=>onShowLeads('sold')}>{l('View sold leads','Открыть продажи','לצפייה במכירות')}</button></div>
    <p className="lg-help">{l('By sale date. Revenue includes only confirmed amounts.','По дате продажи. В выручке учтены только подтверждённые суммы.','לפי תאריך המכירה. הסכומים שאושרו בלבד נכללים בהכנסות.')}</p>
    <div className="admin-table-scroll"><table className="admin-data-table">
      <thead><tr><th scope="col">{l('Booked by','Встречу назначил','תיאום')}</th><th scope="col">{l('Desk','Деск','צוות')}</th>
        <th scope="col">Sold</th><th scope="col">{l('Total','Выручка','הכנסות')}</th>
        <th scope="col">{l('Missing totals','Без суммы','סכום חסר')}</th></tr></thead>
      <tbody>{data.salesByManager.map(row=><tr key={row.projectId+':'+row.managerId}>
        <th scope="row">{row.managerName}</th><td>{data.projects.find(item=>item.id===row.projectId)?.name}</td>
        <td>{row.sales}</td><td>{row.totalMinor==null?'—':new Intl.NumberFormat(locale,{style:'currency',currency:'USD'}).format(row.totalMinor/100)}</td>
        <td>{row.awaitingPrice}</td>
      </tr>)}</tbody>
    </table></div></section>}
  <section className="lg-section admin-recent-leads"><div className="lg-section-title"><h2>{tr("Последние заявки")}</h2><button className="lg-inline-button" onClick={() => onShowLeads('all')}>{tr("Все лиды ")}</button></div><LeadTable leads={data.leads.slice(0, 5)} data={data} onSelect={onOpenLead} compact /></section>
  <div className="admin-quality"><div className="lg-quality-strip"><span><Activity size={17} aria-hidden="true" />{tr("Дубли ")}<strong>{number(stat(totals, 'duplicates'))}</strong></span><span>{tr("Некорректные ")}<strong>{number(stat(totals, 'junk'))}</strong></span><span>{tr("Цена лида ")}<strong>{money(stat(totals, 'costPerLead'), totals.currency)}</strong></span><span>{tr("Цена встречи ")}<strong>{money(stat(totals, 'costPerAppointment'), totals.currency)}</strong></span><span><Clock3 size={17} aria-hidden="true" />{tr("Первый звонок ")}<strong>{typeof totals.averageFirstCallSeconds === 'number' ? tr("{0} сек.", number(totals.averageFirstCallSeconds)) : '—'}</strong></span></div>
    <p className="lg-help lg-spaced">{tr("Тестовые заявки: ")}{number(stat(totals, 'tests'))}{tr(". Они исключены из подтверждений, затрат и оценки скорости звонка.")}</p></div>
  <div className="lg-report-grid"><Breakdown title={tr("Качество источников")} rows={data.report?.bySource || []} fallback={sources} /><Breakdown title={tr("Результаты клиентов")} rows={data.report?.byClient || []} fallback={data.clients.map(c => ({ id: c.id, name: c.name }))} /></div>
  {data.report?.rejectionReasons?.length ? <section className="lg-section lg-spaced"><h2>{tr("Причины отказов")}</h2><div className="lg-reasons">{data.report.rejectionReasons.map((r, i) => <span key={String(r.reason || r.name || i)}>{text(String(r.reason || r.name || tr("Не указана")))}<strong>{number(stat(r, 'count', 'leads', 'total'))}</strong></span>)}</div></section> : null}
 </div>
}
function Breakdown({ title, rows, fallback }: { title: string; rows: MetricRow[]; fallback: MetricRow[] }) {
 const {locale}=useI18n()
 const pct=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:1})
 const names = new Map(fallback.map(r => [r.id, r])); return <section className="lg-section"><div className="lg-section-title"><h2>{title}</h2><ChartNoAxesCombined size={20} aria-hidden="true" /></div>{rows.length ? <div className="lg-table-wrap" tabIndex={0} role="region" aria-label={title}><table className="lg-table lg-report-table"><thead><tr><th>{tr("Название")}</th><th>{tr("Лиды")}</th><th>{tr("Подтв.")}</th><th>{tr("Встречи")}</th><th>Sold</th><th>{tr("Лиды")} → Sold</th></tr></thead><tbody>{rows.map((row, i) => <tr key={String(row.id || i)}><td>{String(names.get(String(row.sourceId || row.clientId || row.id))?.name || row.name || tr("Без названия"))}{Boolean(names.get(row.id)?.desk) && <small>{String(names.get(row.id)?.desk)}</small>}</td><td>{number(stat(row, 'leads', 'totalLeads', 'total'))}</td><td>{number(stat(row, 'confirmed', 'qualified'))}</td><td>{number(stat(row, 'appointments', 'appointment_scheduled', 'appointmentScheduled'))}</td><td>{number(stat(row, 'sales', 'sale'))}</td><td>{Number(row.leads)>0?pct.format(Number(stat(row,'sales','sale')??0)/Number(row.leads)):'—'}</td></tr>)}</tbody></table></div> : <p className="lg-help lg-spaced">{tr("Данные появятся после приёма заявок и обратных статусов.")}</p>}</section> }
function LeadTable({ leads, data, onSelect, compact = false, portal = false, apiClient }: { leads: Lead[]; data: Snapshot; onSelect: (id: string) => void; compact?: boolean; portal?: boolean; apiClient?: Api }) {
 const {locale}=useI18n()
 const [recordingLead,setRecordingLead]=useState<{id:string;name:string}|null>(null)
 const recordingLabel={uk:'Записи',en:'Recordings',ru:'Записи',he:'הקלטות'}[locale]
 const noRecording={uk:'Немає запису',en:'No recording',ru:'Записи нет',he:'אין הקלטה'}[locale]
 return leads.length ? <><div className="lg-table-wrap admin-register-wrap" tabIndex={0} role="region" aria-label={tr("Лиды и Confirmation")}><table className={compact ? "lg-table lg-lead-table" : "lg-table lg-lead-table admin-lead-register"}>
  <thead><tr><th>{tr("Лид")}</th><th>{tr("Проект / источник")}</th><th>{tr("Качество")}</th><th>{ui('Підтвердження')}</th>
    {!compact && <th>{tr("Атрибуция")}</th>}<th>{tr("Получен")}</th>{apiClient && <th>{recordingLabel}</th>}
    <th><span className="lg-sr-only">{tr("Действие")}</span></th></tr></thead>
  <tbody>{leads.map(lead=>{
    const name=[lead.firstName || lead.externalId,lead.lastName].filter(Boolean).join(' ')
    const contact=lead.phone || (lead.firstName&&!compact ? lead.externalId : '')
    return <tr key={lead.id}>
     <td data-label={tr("Лид")}><button className="lg-lead-name" onClick={()=>onSelect(lead.id)}>{name}</button>
      <LeadMarkers lead={lead}/>
      {contact&&<small><bdi dir={lead.phone?'ltr':'auto'}>{contact}</bdi></small>}
      {lead.isTest && <Badge value="test"/>}
     </td>
     <td data-label={tr("Проект / источник")}>{data.projects.find(p=>p.id===lead.projectId)?.name || '—'}
      <small>{data.sources.find(s=>s.id===lead.sourceId)?.name || (portal ? tr("Ваш источник") : '—')}</small></td>
     <td data-label={tr("Качество")}><Badge value={lead.qualityStatus}/>{lead.isDuplicate&&lead.qualityStatus!=='duplicate'&&<Badge value="duplicate"/>}</td>
     <td data-label="Confirmation">{lead.soldAt?<Badge value="confirmed">Sold</Badge>:<Badge value={lead.confirmationStatus}/>}
      <small>{data.operators?.find(operator=>operator.id===lead.operatorId)?.name || (lead.operatorId ? tr("Ответственный назначен") : tr("Без ответственного"))}</small><LeadCallSummaryLine summary={lead.callSummary}/></td>
     {!compact && <td data-label={tr("Атрибуция")} className="ya-attribution" title={[lead.creative,lead.subid].filter(Boolean).join(' / ')}>{lead.campaign || '—'}<small>{[lead.creative,lead.subid].filter(Boolean).join(' / ')}</small></td>}
     <td data-label={tr("Получен")}><DeskTimestamp value={lead.createdAt}/></td>
     {apiClient && <td data-label={recordingLabel}>{lead.phone && !lead.isTest ?
      <button className="lr-secondary admin-lead-recording" type="button" aria-haspopup="dialog" aria-label={recordingLabel+' · '+name}
       onClick={()=>setRecordingLead({id:lead.id,name})}>
       <Headphones size={15} aria-hidden="true"/>{recordingLabel}
      </button> : <span className="admin-no-recording" title={noRecording}>—<span className="lg-sr-only">{noRecording}</span></span>}</td>}
     <td><button className="lr-icon" aria-label={tr("Открыть {0}",lead.firstName||lead.externalId)} onClick={()=>onSelect(lead.id)}>
      <ChevronRight size={20} aria-hidden="true"/></button></td>
    </tr>
  })}</tbody>
 </table></div>
 {recordingLead && apiClient && <AdminLeadRecordings key={recordingLead.id} inspectAccess name={recordingLead.name} leadId={recordingLead.id}
  apiClient={apiClient} onClose={()=>setRecordingLead(null)}/>}</> : <Empty title={tr("Заявки не найдены")}>{tr("Измените фильтр или подключите источник.")}</Empty>
}

function DateRange({ value, onChange, loading, presets=false, sales=false }: { sales?:boolean; presets?: boolean; value: { from: string; to: string }; onChange: (value: { from: string; to: string }) => void; loading: boolean }) {
 const {locale}=useI18n()

 const [from, setFrom] = useState(value.from), [to, setTo] = useState(value.to)
 return <form className="lg-date-range" onSubmit={event => { event.preventDefault(); onChange({ from, to }) }}><span>{sales?({uk:"Період за датою продажу",ru:"Период по дате продажи",en:"Sale date range",he:"טווח תאריכי מכירה"}[locale]):tr("Период по дате заявки")} (LA)</span><Field label={tr("С")}><input type="date" value={from} onChange={event => setFrom(event.target.value)} max={to || undefined} /></Field><Field label={tr("По")}><input type="date" value={to} onChange={event => setTo(event.target.value)} min={from || undefined} /></Field><button className="lr-secondary" type="submit" disabled={loading}>{tr("Применить")}</button>{!presets && (value.from || value.to) ? <button className="lg-inline-button" type="button" disabled={loading} onClick={() => onChange({ from: '', to: '' })}>{tr("За всё время")}</button> : null}</form>
}
