'use client'
import {usePrepared} from '../team/messenger-state'
import {LinkedTasks} from '../team/task-links'
import {usePanel} from '../team/panel'
import {DeskRelease} from '../display/desk-release'

import type {SharedComment} from '../../lib/lead-comments'
import {SharedComments} from '../leadgen/shared-comments'
import {hasContactBasis} from '../leadgen/contact'
import {useFieldText} from './field-copy'
import {WorkerOrderStatus,WorkerVisit} from './worker-visit'
import {WorkMenuButton} from '../work-menu/context'
import {RecordActionRow} from '../ios-kit/row'
import {BuyerLandingLinks} from '../corporate/paid-links'
import {CallbackField} from '../manager/callback-clock'
import {clientWall} from '../../lib/callback-time'
import { VisitTicket } from '../field-order/ticket'
import { appointmentText,ticketText,type WorkerTicket } from '../../lib/field-order'
import { aduAppointmentKey, aduPartnerDesk } from '../../lib/adu-partner'
import { garageDesk } from '../../lib/garage-visit'
import { AduAppointmentField, aduAppointmentInput } from '../leadgen/adu-appointment'
import { WorkOrderDesk } from '../field-order/office'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BriefcaseBusiness, ClipboardList, HardHat, Search, SlidersHorizontal, ShieldCheck, Users } from 'lucide-react'
import { useI18n } from '../i18n'
import { api,jsonBody } from '../api'
import { adminBase, errorText } from '../leadgen/api'
import { Alert, Busy, date, Field, text } from '../leadgen/ui'
import type { Api, Session } from '../leadgen/types'
import type { FieldJob, OpsData, OpsLead, OpsPerson, OpsProject } from './types'
import '../roles/roles.css'
import './operations.css'
import './partner-workspace.css'

type Tab = 'buying' | 'leads' | 'jobs' | 'partners' | 'intake'
type Body = Record<string, unknown>
type Save = (path: string, body: Body) => Promise<boolean>
type Dirty = (id: string, value: boolean) => void
const leadName = (lead: OpsLead) => [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.externalId || lead.id
const isExecutive = (session: Session) => session.appRole === 'owner' || session.appRole === 'admin' || session.appRole === 'buying_head'
function operationsError(cause: unknown) {
  if (cause instanceof Error && 'code' in cause && typeof cause.code === 'string' && /^ops_/.test(cause.code) && cause.message.length > 0 && cause.message.length <= 1000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cause.message)) return cause.message
  return errorText(cause)
}

function useReceipt() {
  const receipt = useRef({ fingerprint: '', id: '' })
  return (body: Body) => {
    const fingerprint = JSON.stringify(body)
    if (receipt.current.fingerprint !== fingerprint) receipt.current = { fingerprint, id: crypto.randomUUID() }
    return { ...body, requestId: receipt.current.id }
  }
}

export function OperationsWorkspace({ session, apiClient }: { session: Session; apiClient: Api }) {
  const t=useFieldText(), executive = isExecutive(session), head = session.appRole === 'sales_head', affiliate = session.appRole === 'affiliate', buyingHead = session.appRole === 'buying_head'
  const worker = session.appRole === 'worker'
  const [selectedJobId,setSelectedJobId]=useState<string|null>(null)
  const [jobView,setJobView]=useState<'open'|'closed'>('open')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const partnerDesk = affiliate || session.appRole === 'affiliate_manager'
  const canSales = executive || head, canPartner = executive || session.appRole === 'affiliate_manager'
  const available = useMemo(() => [
    ...(buyingHead ? [{ id: 'buying' as const, label: 'Кабинет баинга', icon: BriefcaseBusiness }] : []),
    ...(!['worker'].includes(session.appRole || '') ? [{ id: 'leads' as const, label: affiliate ? 'Статусы моих лидов' : 'Лиды проекта', icon: Users }] : []),
    ...(!['affiliate','affiliate_manager'].includes(session.appRole || '') ? [{ id: 'jobs' as const, label: 'Выездные задачи', icon: HardHat }] : []),
    ...(canPartner || affiliate ? [{ id: 'partners' as const, label: 'Афилейты и источники', icon: BriefcaseBusiness }] : []),
    ...(affiliate ? [{ id: 'intake' as const, label: 'Передать лид', icon: ClipboardList }] : []),
  ], [session.appRole, affiliate, canPartner, buyingHead])
  const [initial] = useState(() => new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search))
  const [inboxJob, setInboxJob] = useState(initial.get('job')), [inboxLead, setInboxLead] = useState(initial.get('lead')), [sourceFilter,setSourceFilter]=useState(initial.get('source'))
  const [tab, setTab] = useState<Tab>(() => {
    const target = inboxJob ? 'jobs' : inboxLead ? 'leads' : initial.get('tab')
    return available.find(item => item.id === target)?.id || (buyingHead ? 'buying' : session.appRole === 'worker' ? 'jobs' : affiliate ? 'intake' : 'leads')
  })
  const [page, setPage] = useState(1), [sourcePage, setSourcePage] = useState(1)
  const [applied, setApplied] = useState(''), [term, setTerm] = useState('')
  const [data, setData] = useState<OpsData | null>(null)
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [search, setSearch] = useState(''), [projectId, setProjectId] = useState(''), [selected, setSelected] = useState<string | null>(inboxLead)
  const [projectCatalog, setProjectCatalog] = useState<OpsProject[]>([])
  const [dirty, setDirty] = useState<string[]>([])
  const sequence = useRef(0), pendingMutation = useRef(false), mainRef = useRef<HTMLElement>(null)
  const markDirty = useCallback<Dirty>((key, value) => setDirty(old => value ? old.includes(key) ? old : [...old, key] : old.filter(item => item !== key)), [])
  const query = new URLSearchParams({view:tab,page:String(page),...(tab === 'buying' ? {sourcePage:String(sourcePage)} : {}),
    ...(projectId ? {projectId} : {}), ...(term ? {search:term} : {}),
    ...(worker&&tab==='jobs'&&!inboxJob?{jobView}:{}), ...(tab==='leads'&&sourceFilter?{sourceId:sourceFilter}:{}), ...(tab === 'jobs' && inboxJob ? {jobId:inboxJob} : {}), ...(tab === 'leads' && inboxLead ? {leadId:inboxLead} : {})}).toString()
  useEffect(() => {
    const timer = window.setTimeout(() => { setTerm(search.trim()) }, 220)
    return () => window.clearTimeout(timer)
  }, [search])
  const load = useCallback(async (signal?: AbortSignal) => {
    const epoch = ++sequence.current; setLoading(true); setError('')
    try {
      const operations = await apiClient<OpsData>(adminBase + '/ops?' + query, { signal })
      if (!signal?.aborted && epoch === sequence.current) { setApplied(query); setData(operations); setProjectCatalog(old => projectId ? [...new Map([...old,...operations.projects].map(project => [project.id,project])).values()] : operations.projects) }
    } catch (cause) {
      if (!signal?.aborted && epoch === sequence.current) {
        setError(operationsError(cause))
        if (cause && typeof cause === 'object' && 'status' in cause && [401,403].includes(Number(cause.status))) { setData(null); setProjectCatalog([]); setSelected(null); setDirty([]) }
      }
    } finally { if (!signal?.aborted && epoch === sequence.current) setLoading(false) }
  }, [apiClient, projectId,query])
  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal) })
    return () => controller.abort()
  }, [load])
  useEffect(() => { if (!dirty.length) return; const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }; window.addEventListener('beforeunload', protect); return () => window.removeEventListener('beforeunload', protect) }, [dirty.length])
  async function save(path: string, body: Body) {
    if (pendingMutation.current) return false
    pendingMutation.current = true; setBusy(true); setError(''); setNotice('')
    try {
      await apiClient(adminBase + path, { method: 'POST', ...jsonBody(body) })
      await load(); setNotice('Изменения сохранены в CRM.'); return true
    } catch (cause) { setError(operationsError(cause)); if (cause && typeof cause === 'object' && 'status' in cause && [401,403].includes(Number(cause.status))) { setData(null); setProjectCatalog([]); setSelected(null); setDirty([]) }; return false }
    finally { pendingMutation.current = false; setBusy(false) }
  }
  function changeTab(next: Tab) {
    if (tab === next) return true
    if (dirty.length && !window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?'))) return false
    setDirty([]); setTab(next); resetLists(); setSearch(''); setTerm(''); setNotice(''); mainRef.current?.focus({ preventScroll: true }); return true
  }
  function resetLists() {
    setPage(1); setSourcePage(1); setSelected(null); setInboxJob(null); setInboxLead(null);setSourceFilter(null)
    if (inboxJob || inboxLead || sourceFilter) {
      const address = new URL(window.location.href)
      address.searchParams.delete('lead'); address.searchParams.delete('job');address.searchParams.delete('source')
      window.history.replaceState(window.history.state, '', address)
    }
  }
  const filteredLeads = data?.leads || [], jobs = data?.jobs || [], partners = data?.partners || []
  const selectedJob = jobs.find(job=>job.id===selectedJobId) ?? jobs[0]
  function selectWorkerJob(id:string) {
    if (busy) return false
    if (id!==selectedJob?.id && dirty.length && !window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?'))) return false
    if(id!==selectedJob?.id)setDirty([])
    setSelectedJobId(id)
    requestAnimationFrame(()=>{
      if(window.matchMedia('(max-width: 850px)').matches)document.getElementById('partner-order-detail')?.scrollIntoView({block:'start'})
    })
    return true
  }
  function openWorkerList(next:'open'|'closed'){
    if(busy)return
    if(dirty.length&&!window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?')))return
    setDirty([]);setSelectedJobId(null);setNotice('')
    if(tab!=='jobs')setTab('jobs')
    setJobView(next);setSearch('');setTerm('');resetLists()
  }
  const workerHeading=t(jobView==='open'?'Мои заявки':'Завершённые')
  const ownLeads = filteredLeads
  const listBusy = Boolean(busy || dirty.length || search.trim() !== term || applied !== query)
  function pager(sources = false) {
    const current = sources ? sourcePage : page, more = sources ? data?.paging?.moreSources : data?.paging?.more
    if (current === 1 && !more) return null
    const move = (next: number) => { setSelected(null); (sources ? setSourcePage : setPage)(next) }
    return <nav className="ops-pager" aria-label={t(sources ? 'Страницы источников' : 'Страницы списка')}>
      <button type="button" className="lux-secondary" disabled={listBusy || current <= 1} onClick={() => move(current - 1)}>{t('Предыдущая страница')}</button>
      <span aria-live="polite">{t('Страница')} {current}</span>
      <button type="button" className="lux-secondary" disabled={listBusy || !more} onClick={() => move(current + 1)}>{t('Следующая страница')}</button>
    </nav>
  }
  const selectedLead = data?.leads.find(lead => lead.id === selected)
  const managerDispatch = (lead: OpsLead) => session.appRole === 'manager' && lead.operatorId === session.userId && lead.qualityStatus === 'valid' && lead.confirmationStatus === 'confirmed' && !lead.isTest && !lead.isDuplicate && hasContactBasis(lead)
  const projectName = (id: string) => data?.projects.find(project => project.id === id)?.name || id
  const personName = (id: string) => data?.people.find(person => person.id === id || person.userId === id)?.name || t('Назначен сотрудник')
  const filterCount = [search.trim(), projectId, inboxJob, inboxLead, sourceFilter].filter(Boolean).length

  usePanel(tab,()=>load(),busy||dirty.length>0)
  return <div className={worker?'lux-workspace ops-workspace ops-field-desk partner-workspace':'lux-workspace ops-workspace'} data-dot-context={'/operations?tab='+tab}><a className="lux-skip" href="#operations-main">{t('К основной работе')}</a>
    <main className={worker?'lux-main partner-main':'lux-main'} id="operations-main" ref={mainRef} tabIndex={-1}>
      {worker&&tab==='jobs'&&!inboxJob&&<div className="ya-filter-row">
        <button type="button" className="partner-button" aria-pressed={jobView==='open'} onClick={()=>openWorkerList('open')}>{t('Текущие')}</button>
        <button type="button" className="partner-button" aria-pressed={jobView==='closed'} onClick={()=>openWorkerList('closed')}>{t('Завершённые')}</button>
      </div>}
      <div className={worker?'partner-heading':'lux-heading'}><div>
        {worker&&projectCatalog.length===1&&<p>{projectCatalog[0].name}</p>}
        <h1>{worker&&tab==='jobs'?(inboxJob?t('Заявка'):workerHeading):t(available.find(item => item.id === tab)?.label || 'Операционный кабинет')}</h1>
      </div>
        {worker&&inboxJob&&<button type="button" className="partner-button" onClick={()=>openWorkerList('open')}>{t('К списку заявок')}</button>}
      </div>
      {error ? <Alert error>{t(error)}{!dirty.length ? <button className="lux-inline" onClick={() => void load()}>{t('Повторить')}</button> : null}</Alert> : null}{notice ? <Alert>{t(notice)}</Alert> : null}{dirty.length ? <p className="lux-draft-status" role="status">{t('Есть несохранённые изменения. Перед сменой проекта сохраните или отмените черновик.')}</p> : null}
      {loading && !data ? <Busy/> : data ? <>
        <div className="lux-stat-grid">{!worker && <article className="lux-stat"><span>{t('Доступные лиды')}</span><strong>{data.totals.leads}</strong></article>}{!partnerDesk && <article className="lux-stat"><span>{t('Незавершённые выезды')}</span><strong>{data.totals.openJobs}</strong></article>}{!worker && !head && <article className="lux-stat"><span>{t('Активные источники афилейтов')}</span><strong>{data.totals.activePartners}</strong></article>}</div>
        {worker&&tab==='jobs'&&!inboxJob&&<div className="partner-toolbar">
          <label className="partner-search"><Search size={17} aria-hidden="true"/>
            <input type="search" aria-label={t('Поиск по заявкам')} value={search} maxLength={120} disabled={busy||!!dirty.length}
              onChange={event=>{setSearch(event.target.value);resetLists()}} placeholder={t('Имя клиента или адрес')}/>
          </label>
          {projectCatalog.length>1&&<select className="partner-select" aria-label={t('Проект')} value={projectId} disabled={busy||!!dirty.length}
            onChange={event=>{resetLists();setProjectId(event.target.value)}}>
            <option value="">{t('Все проекты')}</option>{projectCatalog.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}
          </select>}
        </div>}
        {!worker ? <><button type="button" className="ops-filter-toggle" aria-expanded={filtersOpen} aria-controls="ops-filters" onClick={()=>setFiltersOpen(open=>!open)}>
          <SlidersHorizontal size={17} aria-hidden="true"/>{t('Поиск и фильтры')}{filterCount>0 && <b>{filterCount}</b>}</button>
        <section id="ops-filters" className="lux-filters" data-expanded={filtersOpen} aria-label={t('Поиск и фильтры')}><Field label={t('Найти запись')}><div className="lux-search-field"><Search size={18} aria-hidden="true"/><input type="search" value={search} maxLength={120} disabled={busy || !!dirty.length} onChange={event => { setSearch(event.target.value); resetLists() }} placeholder={t('Имя, название или описание')}/></div></Field><Field label={t('Проект')}><select value={projectId} disabled={busy || !!dirty.length} onChange={event => { resetLists(); setProjectId(event.target.value) }}><option value="">{t('Все проекты')}</option>{projectCatalog.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></Field>{search || projectId || inboxJob || inboxLead || sourceFilter ? <button className="lux-inline" disabled={busy || !!dirty.length} onClick={() => { resetLists(); setSearch(''); setTerm(''); setProjectId('') }}>{t('Сбросить фильтры')}</button> : null}</section></> : null}
        {applied !== query || term !== search.trim() ? (loading || term !== search.trim() ? <Busy/> : null) : <>
        {tab === 'leads' ? <><section className="lux-panel"><h2>{t('Реестр лидов')}</h2>{filteredLeads.length ? filteredLeads.map(lead => <article data-work-record className="lux-row" key={lead.id}><div><strong>{leadName(lead)}</strong>{lead.phone ? <small><bdi>{lead.phone}</bdi>{lead.email ? <> · <bdi>{lead.email}</bdi></> : null}</small> : null}<small>{projectName(lead.projectId)} · {date(lead.createdAt)}</small><SharedComments items={lead.sharedComments}/>{lead.operatorId ? <small>{t('Ответственный')}: {personName(lead.operatorId)}</small> : null}</div><span>{text(lead.qualityStatus)}{lead.isDuplicate && lead.qualityStatus!=='duplicate' && <> · {text('duplicate')}</>}{lead.isTest && <> · {text('test')}</>}</span><span>{text(lead.confirmationStatus)}</span>{canSales || managerDispatch(lead) ? <><WorkMenuButton record/><button data-record-action className="lux-secondary" disabled={busy} onClick={() => { if (dirty.length && !window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?'))) return; setDirty([]); setSelected(lead.id) }}>{t(canSales ? 'Работа с лидом' : lead.projectId===garageDesk ? 'Черновик выезда' : 'Назначить выезд')}</button></> : session.appRole === 'manager' ? <a className="lux-secondary" href={'/manager?view=leads&lead=' + encodeURIComponent(lead.id)}>{t('Открыть лиды')}</a> : null}</article>) : <p className="lux-empty">{t('Нет лидов по выбранным фильтрам.')}</p>}{pager()}</section>{selectedLead&&<LinkedTasks kind="lead" record={selectedLead.id}/>}{selectedLead && (canSales || managerDispatch(selectedLead)) ? <SalesForms dispatchOnly={!canSales} key={selectedLead.id + ':' + selectedLead.revision} lead={selectedLead} project={data.projects.find(project => project.id === selectedLead.projectId)} people={data.people} busy={busy} save={save} dirty={markDirty}/> : null}{canSales || session.appRole === 'affiliate_manager' ? <section className="lux-panel"><h2>{t('Работа менеджеров')}</h2>{data.managerActivity.length ? <div className="ops-table-wrap"><table className="ops-table"><thead><tr>{['Менеджер','Получено','Подтверждено','Отказ','Дозвонились'].map(label => <th key={label}>{t(label)}</th>)}</tr></thead><tbody>{data.managerActivity.map((manager,index) => <tr key={manager.id || String(index)}><td>{manager.name || t('Менеджер не назначен')}</td><td>{manager.received}</td><td>{manager.confirmed}</td><td>{manager.rejected}</td><td>{manager.contacted}</td></tr>)}</tbody></table></div> : <p className="lux-empty">{t('Активность менеджеров появится после работы с лидами.')}</p>}</section> : null}</> : null}
        {worker&&tab==='jobs'&&(selectedJob?<div className="partner-orders" data-single={!!inboxJob}>
          {!inboxJob&&<section className="partner-queue" aria-label={t('Список заявок')}>
            <ul>{jobs.map(job=><li key={job.id}>
              <button type="button" aria-current={job.id===selectedJob.id?true:undefined} aria-controls="partner-order-detail" disabled={busy}
                onClick={()=>selectWorkerJob(job.id)}>
                <span className="partner-row-heading"><strong dir="auto">{job.customerName||job.title}</strong><WorkerOrderStatus status={job.status}/></span>
                {job.location&&<span className="partner-row-address" dir="auto">{job.location}</span>}
              </button>
            </li>)}</ul>
            {pager()}
          </section>}
          <WorkerVisit key={selectedJob.id} apiClient={apiClient}
            job={selectedJob} project={projectName(selectedJob.projectId)} busy={busy} save={save} dirty={markDirty}/>
        </div>:<section className="partner-empty">
          <ClipboardList size={24} aria-hidden="true"/>
          <h2>{t(inboxJob?'Заявка недоступна':search.trim()?'Заявки не найдены':jobView==='closed'?'Завершённых заявок пока нет':'Открытых заявок пока нет')}</h2>
          {!inboxJob&&!search.trim()&&jobView==='open'&&<p>{t('Здесь появятся заявки, которые вам отправит менеджер.')}</p>}
          {pager()}
        </section>)}
        {!worker&&tab==='jobs'&&<section className="lux-panel ops-job-list" aria-label={t('Выездные задачи')}>{jobs.length ? jobs.map(job=><FieldJobCard key={job.id + ':' + job.revision} job={job} projectName={projectName(job.projectId)} workerName={job.externalWorkerName||personName(job.workerId||'')} canReport={false} busy={busy} save={save} dirty={markDirty}/>) : <p className="lux-empty">{t('Выездных задач пока нет. Назначение создаётся из карточки лида руководителем продаж.')}</p>}{pager()}</section>}
        {tab === 'partners' ? <><section className="lux-panel"><h2>{t('Афилейты и источники')}</h2>{partners.length ? partners.map(partner => <article data-work-record className="lux-row" key={partner.id}><div><strong>{partner.name}</strong><small>{projectName(partner.projectId)} · {partner.sourceName}</small></div><span>{t(partner.active ? 'Активен' : 'На паузе')}</span>{canPartner ? <small>{personName(partner.affiliateMemberId)}</small> : null}<a data-record-action className="lux-secondary" href={'/operations?'+new URLSearchParams({tab:'leads',source:partner.sourceId})}>{t('Лиды источника')}</a><WorkMenuButton record/></article>) : <p className="lux-empty">{t('Связанных афилейтов и источников пока нет.')}</p>}{pager()}</section>{canPartner ? <PartnerForm projects={data.projects} people={data.people} executive={executive} busy={busy} save={save} dirty={markDirty}/> : null}</> : null}
        {((tab==='buying'&&buyingHead)||(tab==='intake'&&affiliate)||(tab==='partners'&&session.appRole==='affiliate_manager'))&&<BuyerLandingLinks key={projectId} projectId={projectId}/>}
        {tab === 'buying' && buyingHead ? <><section className="lux-panel"><h2>{t('Мои источники')}</h2>{partners.filter(partner => partner.ownedByViewer).map(partner => <article className="lux-row" key={partner.id}><div><strong>{partner.sourceName}</strong><small>{projectName(partner.projectId)}</small></div><span>{t(partner.active ? 'Активен' : 'На паузе')}</span></article>)}{!partners.some(partner => partner.ownedByViewer) ? <p className="lux-empty">{t('Связанных афилейтов и источников пока нет.')}</p> : null}{pager(true)}</section><section className="lux-panel"><h2>{t('Статусы моих лидов')}</h2><p className="lux-muted">{t('Здесь только лиды ваших источников.')}</p>{ownLeads.length ? ownLeads.map(lead => <article data-work-record className="lux-row" key={lead.id}><div><strong>{leadName(lead)}</strong><small>{projectName(lead.projectId)} · {date(lead.createdAt)}</small><SharedComments items={lead.sharedComments}/></div><span>{text(lead.qualityStatus)}{lead.isDuplicate && lead.qualityStatus!=='duplicate' && <> · {text('duplicate')}</>}{lead.isTest && <> · {text('test')}</>}</span><span>{text(lead.confirmationStatus)}</span><button className="lux-secondary" disabled={busy} onClick={() => { if (changeTab('leads')) { setSelected(lead.id); setInboxLead(lead.id) } }}>{t('Работа с лидом')}</button></article>) : <p className="lux-empty">{t('Нет лидов по выбранным фильтрам.')}</p>}{pager()}</section><AffiliateIntake data={{...data, partners: data.partners.filter(partner => partner.ownedByViewer)}} busy={busy} save={save} dirty={markDirty}/></> : null}
        {tab === 'intake' && affiliate ? <><AffiliateIntake data={data} busy={busy} save={save} dirty={markDirty}/>{pager()}</> : null}
        </>}
      </> : null}<footer className="lux-footer"><ShieldCheck size={15} aria-hidden="true"/>{t('Доступ проверяется сервером. Данные сохраняются в CRM.')}{!worker&&!partnerDesk && <span>{t('Геолокация сотрудников недоступна.')}</span>}{worker&&<DeskRelease astra={!!session.replica} role="worker"/>}</footer>
    </main>
  </div>
}

function SalesForms({ lead, project, people, busy, save, dirty, dispatchOnly = false }: { lead: OpsLead; dispatchOnly?: boolean; project?: OpsProject; people: OpsPerson[]; busy: boolean; save: Save; dirty: Dirty }) {
  const { t } = useI18n(), assignReceipt = useReceipt(), qualifyReceipt = useReceipt(), formRef = useRef<HTMLFormElement>(null), [status, setStatus] = useState(lead.confirmationStatus==='callback'?'callback':'contacting'),[wall,setWall]=useState(()=>lead.callbackAt?clientWall(lead.callbackAt):'')
  const [action, setAction] = useState<'assign' | 'qualify' | 'dispatch'>(dispatchOnly ? 'dispatch' : 'assign'), [draft, setDraft] = useState(false)
  function choose(next: 'assign' | 'qualify' | 'dispatch') { if (next === action) return; if (draft && !window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?'))) return; for (const prefix of ['sales-','qualify-','dispatch-']) dirty(prefix + lead.id, false); setDraft(false); setAction(next) }
  const managers = people.filter(person => person.appRole === 'manager' && person.projectIds.includes(lead.projectId))
  const hasAppointment = lead.projectId === aduPartnerDesk
  async function assign(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget, f = new FormData(form); if (await save('/ops/assign', assignReceipt({ leadId: lead.id, managerId: String(f.get('managerId')), revision: lead.revision }))) dirty('sales-' + lead.id, false) }
  async function qualify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget), answers: Body = {}
    for (const field of project?.qualificationFields || []) { const value = String(f.get('answer-' + field.key) || ''); answers[field.key] = value === '' ? null : field.type === 'boolean' ? value === 'true' : field.type === 'number' ? Number(value) : value }
    const appointment = f.get(aduAppointmentInput)
    if (hasAppointment && (appointment || Object.hasOwn(lead.answers ?? {}, aduAppointmentKey))) answers[aduAppointmentKey] = appointment || null
    const body: Body = { leadId: lead.id, revision: lead.revision, status, answers, ...(f.get('reason') ? { reason: String(f.get('reason')) } : {}), ...(status === 'callback' && f.get('callbackAt') ? { callbackAt: String(f.get('callbackAt')) } : {}) }
    if (await save('/ops/qualify', qualifyReceipt(body))) dirty('qualify-' + lead.id, false)
  }
  return <><div className="lux-panel lux-template-actions" role="group" aria-label={t('Действия с лидом')}>{(dispatchOnly ? ['dispatch'] as const : ['assign','qualify','dispatch'] as const).map(value => <button className={action === value ? 'lux-primary' : 'lux-secondary'} type="button" key={value} aria-pressed={action === value} disabled={busy} onClick={() => choose(value)}>{t(value === 'assign' ? 'Назначить менеджера' : value === 'qualify' ? 'Квалификация' : lead.projectId===garageDesk ? 'Черновик выезда' : 'Назначить выезд')}</button>)}</div><div onChangeCapture={() => setDraft(true)}>{action === 'assign' ? <form className="lux-panel lux-form" onSubmit={assign} onChangeCapture={() => dirty('sales-' + lead.id, true)}><fieldset className="lux-form-lock" disabled={busy}><h2>{t('Назначить менеджера')}: {leadName(lead)}</h2><Field label={t('Менеджер')}><select name="managerId" required defaultValue=""><option value="">{t('Выберите сотрудника')}</option>{managers.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></Field>{!managers.length ? <p className="lux-muted">{t('Нет активных менеджеров с доступом к проекту.')}</p> : null}<button className="lux-primary" disabled={busy || !managers.length}>{t('Назначить менеджера')}</button></fieldset></form> : null}
    {action === 'qualify' ? <form ref={formRef} className="lux-panel lux-form" onSubmit={qualify} onChangeCapture={() => dirty('qualify-' + lead.id, true)}><fieldset className="lux-form-lock" disabled={busy}><h2>{t('Квалификация')}: {leadName(lead)}</h2><div className="lux-form-grid">{project?.qualificationFields.map(field => <Field key={field.key} label={field.label + (field.required ? ' *' : '')}>{field.type === 'boolean' ? <select name={'answer-' + field.key} defaultValue={lead.answers?.[field.key] == null ? '' : String(lead.answers[field.key])} required={status === 'confirmed' && field.required}><option value="">{t('Не выяснено')}</option><option value="true">{t('Да')}</option><option value="false">{t('Нет')}</option></select> : field.type === 'select' ? <select name={'answer-' + field.key} defaultValue={String(lead.answers?.[field.key] || '')} required={status === 'confirmed' && field.required}><option value="">{t('Выберите')}</option>{field.options?.map(option => <option key={option}>{option}</option>)}</select> : <input name={'answer-' + field.key} type={field.type === 'number' ? 'number' : 'text'} defaultValue={String(lead.answers?.[field.key] ?? '')} required={status === 'confirmed' && field.required}/>}</Field>)}{hasAppointment && <AduAppointmentField required={status==='confirmed'}
      defaultValue={String(lead.answers?.[aduAppointmentKey] ?? '')}/>}</div><Field label={t('Статус Confirmation')}><select value={status} onChange={event => setStatus(event.target.value)}>{['contacting','no_answer','confirmed','callback','rejected'].map(value => <option value={value} key={value}>{text(value)}</option>)}</select></Field>{status === 'callback' ? <CallbackField wall={wall} onWall={setWall} previous={lead.callbackAt??undefined} busy={busy}/> : null}<Field label={t(status === 'rejected' ? 'Причина отказа' : 'Комментарий')}><textarea name="reason" rows={3} maxLength={250} required={status === 'rejected'}/></Field><button className="lux-primary" disabled={busy}>{t('Сохранить квалификацию')}</button></fieldset></form> : null}
    {action === 'dispatch' ? <WorkOrderDesk key={lead.id} lead={lead} project={project?.name||''} onDirty={value=>dirty('dispatch-'+lead.id,value)}/> : null}</div></>
}

function FieldJobCard({ job, projectName, workerName, canReport, busy, save, dirty }: { job: FieldJob; projectName: string; workerName: string; canReport: boolean; busy: boolean; save: Save; dirty: Dirty }) {
  const { t } = useI18n(), receipt = useReceipt()
  const [visit,setVisit]=useState<{ticket:WorkerTicket;sharedComments:SharedComment[]}|null>(null),[fetching,setFetching]=useState(false),[readError,setReadError]=useState('')
  const reportField=useRef<HTMLTextAreaElement>(null),savedReport=useRef<HTMLParagraphElement>(null)
  const ticket=visit?.ticket
  const [copyStatus,setCopyStatus]=useState('')
  async function viewTicket(copy=false){
    if(fetching)return
    setFetching(true);setReadError('');setCopyStatus('')
    const pending=api<{ticket:WorkerTicket;sharedComments:SharedComment[]}>('/api/core/worker-assignment?'+new URLSearchParams({jobId:job.id}),{cache:'no-store'})
    try {
      // Initiate the clipboard write during the click, including on mobile Safari.
      let clip:Promise<boolean>|undefined
      if(copy&&typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){
        try {
          const text=pending.then(({ticket,sharedComments})=>new Blob([ticketText(ticket,sharedComments)],{type:'text/plain'}))
          clip=navigator.clipboard.write([new ClipboardItem({'text/plain':text})]).then(()=>true,()=>false)
        }catch{ /* The ticket still opens with a selectable copy. */ }
      }
      const result=await pending
      if(copy){
        let copied=await clip
        if(!copied){
          try {await navigator.clipboard.writeText(ticketText(result.ticket,result.sharedComments));copied=true} catch {}
        }
        setCopyStatus(copied?'Скопировано.':'Выделите текст и скопируйте вручную.')
      }
      setVisit(result)
    }catch(e){setVisit(null);setReadError(operationsError(e))}finally{setFetching(false)}
  }
  async function start() { await save('/ops/field-report', receipt({ jobId: job.id, revision: job.revision, status: 'in_progress' })) }
  async function complete(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const f = new FormData(event.currentTarget); if (await save('/ops/field-report', receipt({ jobId: job.id, revision: job.revision, status: 'completed', report: String(f.get('report')) }))) dirty('job-' + job.id, false) }
  return <RecordActionRow className="ops-job"><div className="lux-section-head"><div><h2>{job.title}</h2><p className="lux-muted">{projectName} · {workerName}</p></div><span className="ops-status">{t(job.status === 'assigned' ? 'Назначена' : job.status === 'in_progress' ? 'В работе' : 'Завершена')}</span></div><p className="ops-location">{job.location}</p>{job.order&&<div className="ops-location" dir="auto"><p>{job.order.company} · {job.order.workType}</p><p>{appointmentText(job.order)}</p>{job.order.notes&&<p>{job.order.notes}</p>}</div>}<SharedComments items={visit?.sharedComments||job.sharedComments}/><small className="lux-muted">{date(job.updatedAt)}</small><div className="ops-job-actions"><a data-record-action className="lux-secondary" href={'/operations?job='+encodeURIComponent(job.id)}>{t('Открыть назначение')}</a>
    {canReport&&job.status!=='completed'&&!ticket&&<><button data-record-action type="button" className="lux-secondary" disabled={fetching} onClick={()=>void viewTicket()}>{t('Показать заявку')}</button>
      <button data-record-action type="button" className="lux-secondary" disabled={fetching} onClick={()=>void viewTicket(true)}>{t('Скопировать заявку')}</button></>}
    {((canReport&&job.status==='in_progress')||!!job.report)&&<button type="button" data-record-action className="lux-secondary" onClick={()=>{(reportField.current||savedReport.current)?.focus()}}>{t('Открыть отчёт')}</button>}
    <WorkMenuButton record/></div>{readError&&<p role="alert">{t(readError)}</p>}{copyStatus==='Скопировано.'&&<p role="status">{t(copyStatus)}</p>}{ticket&&<VisitTicket ticket={ticket} comments={visit?.sharedComments} initialManualCopy={copyStatus==='Выделите текст и скопируйте вручную.'} canCall={canReport&&!job.leadId.startsWith('sales-practice/')}/>}
    {job.report ? <p tabIndex={-1} ref={savedReport} className="ops-report">{job.report}</p> : null}{canReport && job.status === 'assigned' ? <button className="lux-primary" disabled={busy} onClick={() => void start()}>{t('Начать выполнение')}</button> : null}{canReport && job.status === 'in_progress' ? <form className="lux-form" onSubmit={complete} onChangeCapture={() => dirty('job-' + job.id, true)}><fieldset className="lux-form-lock" disabled={busy}><Field label={t('Отчёт о выполнении')}><textarea ref={reportField} name="report" required maxLength={2000} rows={4}/></Field><button className="lux-primary" disabled={busy}>{t('Завершить и сохранить отчёт')}</button></fieldset></form> : null}</RecordActionRow>
}

function PartnerForm({ projects, people, executive, busy, save, dirty }: { projects: OpsProject[]; people: OpsPerson[]; executive: boolean; busy: boolean; save: Save; dirty: Dirty }) {
  const { t } = useI18n(), receipt = useReceipt(), [projectId, setProjectId] = useState(projects[0]?.id || '')
  const affiliates = people.filter(person => person.appRole === 'affiliate' && person.projectIds.includes(projectId)), managers = people.filter(person => person.appRole === 'affiliate_manager' && person.projectIds.includes(projectId))
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget, f = new FormData(form); if (await save('/ops/partner', receipt({ projectId, affiliateMemberId: String(f.get('affiliateMemberId')), ...(executive ? { managerMemberId: String(f.get('managerMemberId')) } : {}), name: String(f.get('name')), sourceName: String(f.get('sourceName')), zipCodes: String(f.get('zipCodes') || '').split(/[\s,;]+/).filter(Boolean) }))) { dirty('partner', false); form.reset() } }
  return <form className="lux-panel lux-form" onSubmit={submit} onChangeCapture={() => dirty('partner', true)}><fieldset className="lux-form-lock" disabled={busy}><h2>{t('Подключить афилейта к проекту')}</h2><Field label={t('Проект')}><select value={projectId} onChange={event => setProjectId(event.target.value)} required><option value="">{t('Выберите проект')}</option>{projects.filter(project => project.active).map(project => <option value={project.id} key={project.id}>{project.name}</option>)}</select></Field><Field label={t('Афилейт')}><select key={'affiliate-' + projectId} name="affiliateMemberId" defaultValue="" required><option value="">{t('Выберите сотрудника')}</option>{affiliates.map(person => <option value={person.id} key={person.id}>{person.name}</option>)}</select></Field>{executive ? <Field label={t('Афилейт-менеджер')}><select key={'affiliate-manager-' + projectId} name="managerMemberId" defaultValue="" required><option value="">{t('Выберите сотрудника')}</option>{managers.map(person => <option value={person.id} key={person.id}>{person.name}</option>)}</select></Field> : null}<Field label={t('Название партнёра')}><input name="name" required maxLength={120}/></Field><Field label={t('Название источника')}><input name="sourceName" required maxLength={120}/></Field><Field label={t('ZIP-коды зоны')}><textarea name="zipCodes" rows={2} placeholder="90001, 90002"/></Field><p className="lux-muted">{t('Создаются внутренние команда и источник CRM. Внешний рекламный кабинет не подключается.')}</p>{!affiliates.length || executive && !managers.length ? <p className="lux-muted">{t('Нужны активные афилейт и афилейт-менеджер с доступом к проекту.')}</p> : null}<button className="lux-primary" disabled={busy || !projectId || !affiliates.length || executive && !managers.length}>{t('Подключить афилейта')}</button></fieldset></form>
}

function AffiliateIntake({ data, busy, save, dirty }: { data: OpsData; busy: boolean; save: Save; dirty: Dirty }) {
  const brief = usePrepared('leads')
  const [sent, clear] = useState(false)
  const { t } = useI18n(), receipt = useRef({ fingerprint: '', externalId: '', capturedAt: '' })
  const partners = data.partners.filter(partner => partner.active && data.projects.some(project => project.id === partner.projectId && project.active))
  // Search and pagination may show just one row even when several sources are eligible.
  const onlySource = data.totals.activePartners === 1 && partners.length === 1 ? partners[0].sourceId : ''
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget, f = new FormData(form), value = (key: string) => String(f.get(key) || '')
    if (value('consent') !== 'on') { form.reportValidity(); return }
    const body: Body = { sourceId: value('sourceId'), firstName: value('firstName'), phone: value('phone'), zip: value('zip'), ...Object.fromEntries(['lastName','email','address','campaign','creative','subid'].filter(key => value(key)).map(key => [key, value(key)])) }
    const fingerprint = JSON.stringify(body)
    if (receipt.current.fingerprint !== fingerprint) receipt.current = { fingerprint, externalId: crypto.randomUUID(), capturedAt: new Date().toISOString() }
    if (await save('/ops/affiliate-intake', { ...body, externalId: receipt.current.externalId, consent: { allowed: true, capturedAt: receipt.current.capturedAt, textVersion: 'affiliate-crm-v1' } })) { dirty('intake', false); clear(true); form.reset(); receipt.current = { fingerprint: '', externalId: '', capturedAt: '' } }
  }
  return <form key={sent?'new':'initial'} className="lux-panel lux-form" onSubmit={submit} onChangeCapture={() => dirty('intake', true)}><fieldset className="lux-form-lock" disabled={busy}><h2>{t('Передать лид')}</h2><Field label={t('Источник')}><select key={onlySource || 'choose-source'} name="sourceId" required defaultValue={onlySource}><option value="">{t('Выберите источник')}</option>{partners.map(partner => <option key={partner.id} value={partner.sourceId}>{partner.sourceName} · {data.projects.find(project => project.id === partner.projectId)?.name}</option>)}</select></Field><div className="lux-form-grid"><Field label={t('Имя')}><input name="firstName" defaultValue={sent?'':brief?.firstName} required maxLength={100}/></Field><Field label={t('Фамилия')}><input name="lastName" defaultValue={sent?'':brief?.lastName} maxLength={100}/></Field><Field label={t('Телефон в США')}><input name="phone" defaultValue={sent?'':brief?.phone} type="tel" dir="ltr" required maxLength={40}/></Field><Field label="Email"><input name="email" defaultValue={sent?'':brief?.email} type="email" dir="ltr" maxLength={254}/></Field></div><Field label={t('ZIP-код объекта')}><input name="zip" defaultValue={sent?'':brief?.zip} inputMode="numeric" required pattern="[0-9]{5}" maxLength={5}/></Field><Field label={t('Адрес объекта')}><input name="address" maxLength={500}/></Field><div className="lux-form-grid">{['campaign','creative','subid'].map((name,index) => <Field key={name} label={t(['Кампания','Креатив','SubID'][index])}><input name={name} maxLength={255}/></Field>)}</div><label className="lux-check"><input name="consent" type="checkbox" required/>{t('Подтверждаю согласие человека на контакт по заявке и обработку данных исполнителем.')}</label>{!partners.length ? <p className="lux-empty">{t('Сначала афилейт-менеджер должен подключить ваш источник к проекту.')}</p> : null}<button className="lux-primary" disabled={busy || !partners.length}>{t('Сохранить и передать в CRM')}</button></fieldset></form>
}
