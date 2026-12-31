'use client'
import {registerLanguages} from '../i18n/uk.ts'
import { Fragment, useEffect, useState } from 'react'
import { Settings2, CalendarClock, House, ArrowUpRight, Eye, Activity, ChartColumn, ClipboardList, ChevronLeft, ChevronRight, List, LogOut, MessageSquare, Phone, RefreshCw, Search } from 'lucide-react'
import { SignOut } from '../auth/sign-out'
import { useI18n } from '../i18n'
import { adminBase, staffApi } from '../leadgen/api'
import type { LeadComment, Session } from '../leadgen/types'
import { Alert, Badge, Busy, date, text } from '../leadgen/ui'
import { salesText } from '../leadgen/sales-text'
import { LiveCallMonitor } from '../leadgen/live-call-monitor'
import { CallTimes, formatCallTimes } from "../leadgen/call-times"
import { RecordingPlayer } from '../leadgen/recording-player'
import { callWords, initialCallFilters, callDisposition, talkDuration, type RecordingPage } from '../leadgen/recording-copy'
import { LiveShifts, ShiftRecords } from '../shifts/supervision'
import { shiftWords } from '../shifts/copy'
import { controlWords } from '../shifts/control-copy'
import './workspace.css'
import '../team/workspace.css'
import '../team/unified.css'
import '../team/feedback.css'
import '../team/astra.css'
import {LinkedAccounts} from '../team/linked-accounts'
import {surfaceVersion} from '../../lib/surface-release'
import {UserRound} from 'lucide-react'
import {WorkMenu} from '../work-menu/menu'
import {DeviceFeedback,useFeedback} from '../team/feedback'
import {AlertDialog} from '../team/alerts'
import {FeedbackSettings} from '../team/alert-preferences'
import {Brand,Language} from '../team/identity'
import {t as astraText} from '../team/astra-text'
import {ui,localizedNumber} from '../i18n/interface'
import {useLoad,State} from '../team/tools'

type Project = { id: string; name: string }
type Lead = {
  id: string; firstName: string; lastName?: string; projectId: string; projectName: string
  confirmationStatus: string; displayStatus?: string; salesStatus?: string | null; operatorName?: string | null
  commentCount: number; createdAt: string
}
type LeadPage = { projects: Project[]; leads: Lead[]; page: number; hasMore: boolean }
type CommentPage = { comments: LeadComment[]; page: number; hasMore: boolean }

const panelPath = adminBase + '/supervisor/leads'
const words = registerLanguages({
  en: { leads:'Leads', lead:'Lead', project:'Project', status:'Lead status', result:'Sales outcome', received:'Received', manager:'Manager', comments:'Comments', projects:'All projects', search:'Search by name', empty:'No leads match these filters.', noComments:'No comments yet.', unnamed:'Unnamed lead', unassigned:'Unassigned', failed:'Could not load these records.', refresh:'Refresh', previous:'Previous', next:'Next', page:'Page', pages:'Lead pages', commentPages:'Comment pages', bypassed:'Direct to client' },
  ru: { leads:'Лиды', lead:'Лид', project:'Проект', status:'Статус лида', result:'Результат продажи', received:'Получен', manager:'Менеджер', comments:'Комментарии', projects:'Все проекты', search:'Поиск по имени', empty:'По этим фильтрам лидов нет.', noComments:'Комментариев пока нет.', unnamed:'Лид без имени', unassigned:'Не назначен', failed:'Не удалось загрузить записи.', refresh:'Обновить', previous:'Назад', next:'Далее', page:'Страница', pages:'Страницы лидов', commentPages:'Страницы комментариев', bypassed:'Сразу клиенту' },
  he: { leads:'לידים', lead:'ליד', project:'פרויקט', status:'סטטוס הליד', result:'תוצאת המכירה', received:'התקבל', manager:'מנהל', comments:'תגובות', projects:'כל הפרויקטים', search:'חיפוש לפי שם', empty:'אין לידים התואמים למסננים.', noComments:'אין עדיין תגובות.', unnamed:'ליד ללא שם', unassigned:'טרם שויך', failed:'לא ניתן לטעון את הרשומות.', refresh:'רענון', previous:'הקודם', next:'הבא', page:'עמוד', pages:'עמודי לידים', commentPages:'עמודי תגובות', bypassed:'ישירות ללקוח' },
})
function usePage<T>(path: string, revision: number) {
  const [state, setState] = useState<{ path: string; revision: number; data?: T } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    staffApi<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ path, revision, data })
    }).catch(() => {
      if (!controller.signal.aborted) setState({ path, revision })
    })
    return () => controller.abort()
  }, [path, revision])
  return { current: state?.path === path && state.revision === revision ? state : null, lastData: state?.data }
}

function Pages({ label, page, hasMore, change }: { label: string; page: number; hasMore: boolean; change: (next: number) => void }) {
  const { locale, dir } = useI18n()
  const w = words[locale]
  const Previous = dir === 'rtl' ? ChevronRight : ChevronLeft
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight
  if (page === 1 && !hasMore) return null
  return <nav className="sv-pages" aria-label={label}>
    <button type="button" disabled={page <= 1} onClick={() => change(page - 1)}><Previous size={16}/>{w.previous}</button>
    <span>{w.page} {page}</span>
    <button type="button" disabled={!hasMore} onClick={() => change(page + 1)}>{w.next}<Next size={16}/></button>
  </nav>
}

function Comments({ leadId, revision }: { leadId: string; revision: number }) {
  const { locale } = useI18n()
  const w = words[locale]
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const { current: result } = usePage<CommentPage>(panelPath + '/' + encodeURIComponent(leadId) + '/comments?page=' + page, revision + retry)
  if (!result) return <Busy/>
  if (!result.data) return <div className="sv-retry" role="alert">{w.failed} <button type="button" onClick={() => setRetry(value => value + 1)}>{w.refresh}</button></div>
  return <div className="sv-comments">
    {result.data.comments.length === 0 ? <p>{w.noComments}</p> : <ol>{result.data.comments.map(comment =>
      <li key={comment.id}>
        <div><strong><bdi>{comment.authorName || '—'}</bdi></strong> <time dateTime={comment.createdAt}>{date(comment.createdAt)}</time></div>
        <p dir="auto">{comment.body}</p>
      </li>
    )}</ol>}
    <Pages label={w.commentPages} page={result.data.page} hasMore={result.data.hasMore} change={setPage}/>
  </div>
}

function Leads({initialProject}:{initialProject:string}) {
  const { locale, t } = useI18n()
  const w = words[locale]
  const sales = salesText[locale]
  const [project, setProject] = useState(initialProject)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [expanded, setExpanded] = useState<string | null>(null)
  useEffect(() => {
    // A fast click on an already loaded row should survive initial mount.
    // Ignore edits that leave the effective query unchanged.
    const next = search.trim()
    if (next === query) return
    const timer = window.setTimeout(() => {
      setPage(1)
      setExpanded(null)
      setQuery(next)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search, query])
  const params = new URLSearchParams({ page: String(page) })
  if (project) params.set('projectId', project)
  if (query) params.set('search', query)
  const { current: result, lastData } = usePage<LeadPage>(panelPath + '?' + params, revision)
  const projects = lastData?.projects ?? []
  function selectPage(next: number) {
    setPage(next)
    setExpanded(null)
  }
  function qualificationStatus(value: string) {
    if (value === 'bypassed') return w.bypassed
    if (value === 'review_required') return t('На проверке') + ' · ' + t('Согласие на связь не подтверждено')
    if (value === 'consent_withdrawn') return t('Согласие отозвано')
    if (value === 'no_consent') return t('Нет согласия')
    return text(value)
  }
  function salesStatus(value?: string | null) {
    if (value === 'scheduled' || value === 'held' || value === 'no_show' || value === 'cancelled') return sales[value]
    return text(value)
  }
  return <>
      <h1>{w.leads}</h1>
      <div className="sv-filters">
        <label className="sv-search"><Search size={17} aria-hidden="true"/>
          <input aria-label={w.search} placeholder={w.search} type="search" value={search} maxLength={120} onChange={event => setSearch(event.target.value)}/>
        </label>
        <select aria-label={w.project} value={project} onChange={event => { setProject(event.target.value); selectPage(1) }}>
          <option value="">{w.projects}</option>
          {projects.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
        </select>
        <button type="button" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16}/>{w.refresh}</button>
      </div>
      <section className="sv-records sv-directory" aria-label={w.leads}>
        {!result ? <Busy/> : !result.data ? <Alert error>{w.failed}</Alert> : <>
          {result.data.leads.length === 0 ? <p className="sv-empty">{w.empty}</p> :
            <div className="sv-scroll"><table><thead><tr>
              {[w.lead, w.project, w.status, w.result, w.manager, w.received, w.comments].map(label => <th key={label} scope="col">{label}</th>)}
            </tr></thead><tbody>{result.data.leads.map(lead => {
              const name = [lead.firstName, lead.lastName].filter(Boolean).join(' ') || w.unnamed
              const status = lead.displayStatus || lead.confirmationStatus
              const open = expanded === lead.id
              return <Fragment key={lead.id}>
                <tr className="sv-lead-row">
                  <th className="sv-name" scope="row"><bdi>{name}</bdi></th><td className="sv-desk"><bdi>{lead.projectName}</bdi></td>
                  <td className="sv-status"><Badge value={status}>{qualificationStatus(status)}</Badge></td>
                  <td className="sv-detail"><span aria-hidden="true">{w.result}</span><bdi>{salesStatus(lead.salesStatus)}</bdi></td>
                  <td className="sv-detail"><span aria-hidden="true">{w.manager}</span><bdi>{lead.operatorName || w.unassigned}</bdi></td>
                  <td className="sv-detail"><span aria-hidden="true">{w.received}</span><time dateTime={lead.createdAt}>{date(lead.createdAt)}</time></td>
                  <td className="sv-comment-cell"><button type="button" className="sv-comment-toggle" aria-expanded={open} aria-controls={open ? 'sv-lead-comments' : undefined} aria-label={w.comments + ' ' + lead.commentCount + ' · ' + name} onClick={() => setExpanded(open ? null : lead.id)}><MessageSquare size={16} aria-hidden="true"/><span>{w.comments}</span>{' '}{lead.commentCount}</button></td>
                </tr>
                {open && <tr className="sv-comments-row"><td colSpan={7} id="sv-lead-comments"><Comments leadId={lead.id} revision={revision}/></td></tr>}
              </Fragment>
            })}</tbody></table></div>}
          <Pages label={w.pages} page={result.data.page} hasMore={result.data.hasMore} change={selectPage}/>
        </>}
      </section>
  </>
}


type CallPage = RecordingPage & { projects: Project[]; lines: {extension: string; projectId: string; operatorName: string | null}[] }

export function SupervisorRecordings({ heading, compact=false, openCallLog }: { heading?: string; compact?:boolean; openCallLog?:()=>void }) {
  const { locale } = useI18n()
  const w = words[locale]
  const c = callWords[locale]
  const [filters, setFilters] = useState(initialCallFilters)
  const [draft, setDraft] = useState(filters)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const params = new URLSearchParams({ page: String(page), from: filters.from, to: filters.to })
  if (filters.projectId) params.set('projectId', filters.projectId)
  if (filters.extension) params.set('extension', filters.extension)
  const { current: result, lastData } = usePage<CallPage>(adminBase + '/supervisor/calls?' + params, revision)
  return <>
    {!compact && <h1>{heading || c.calls}</h1>}
    <div className="sv-provider-route">
      <strong dir="auto">VoiceMOM · {shiftWords[locale].recordings}</strong>
      {openCallLog && <button type="button" onClick={openCallLog}>
        <ClipboardList size={16} aria-hidden="true"/>
        <bdi>Telnyx · {shiftWords[locale].history}</bdi>
      </button>}
    </div>
    <form className="sv-filters sv-call-filters" onSubmit={event => {
      event.preventDefault()
      setFilters(draft)
      setPage(1)
      setRevision(value => value + 1)
    }}>
      {(!compact || (lastData?.projects.length ?? 0)>1) && <label>{c.desk}<select aria-label={c.desk} value={draft.projectId} onChange={event => setDraft({...draft, projectId:event.target.value, extension:''})}>
        <option value="">{c.allDesks}</option>
        {lastData?.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>}
      <label>{c.line}<select aria-label={c.line} value={draft.extension} onChange={event => setDraft({...draft, extension:event.target.value})}>
        <option value="">{c.allLines}</option>
        {lastData?.lines?.filter(line => !draft.projectId || line.projectId === draft.projectId).map(line =>
          <option key={line.projectId + ':' + line.extension} value={line.extension}>{[line.extension,line.operatorName].filter(Boolean).join(' · ')}</option>)}
      </select></label>
      <label>{c.from}<input type="date" required value={draft.from} max={draft.to} onChange={event => setDraft({...draft, from:event.target.value})}/></label>
      <label>{c.to}<input type="date" required value={draft.to} min={draft.from} onChange={event => setDraft({...draft, to:event.target.value})}/></label>
      <button type="submit">{c.apply}</button>
    </form>
    <section className="sv-records" aria-label={c.calls}>
      {!result ? <Busy/> : !result.data ? <div className="sv-empty sv-retry" role="alert">{c.failed}
        <button type="button" onClick={() => setRevision(value => value + 1)}>{w.refresh}</button></div> : <>
        {result.data.calls.length === 0 ? <p className="sv-empty">{result.data.hasMore || page > 1 ? c.emptyPage : c.empty}</p> :
          <div className="sv-scroll"><table><thead><tr>
            {[c.started,c.contact,c.desk,c.line,c.outcome,c.talk,c.recording].map(label => <th key={label} scope="col">{label}</th>)}
          </tr></thead><tbody>{result.data.calls.map(call => {
            const started = call.audioUrl ? formatCallTimes(call.startedAt, locale, true)[0] : undefined
            const recordingLabel = [call.leadName || call.phone, started && started.label + ' ' + started.value].filter(Boolean).join(' · ')
            return <tr key={call.id}>
              <td><CallTimes at={call.startedAt} includeYear/></td>
              <th scope="row">{call.leadName && <bdi>{call.leadName}</bdi>}<bdi dir="ltr" className={call.leadName ? 'sv-subline' : undefined}>{call.phone}</bdi></th>
              <td><bdi>{call.projectName}</bdi></td>
              <td>{call.operatorName && <bdi>{call.operatorName}</bdi>}<bdi dir="ltr" className={call.operatorName ? 'sv-subline' : undefined}>{call.extension}</bdi></td>
              <td>{callDisposition(call.disposition, locale)}</td>
              <td><bdi dir="ltr">{talkDuration(call.talkSeconds)}</bdi></td>
              <td>{call.audioUrl ? <RecordingPlayer audioPath={call.audioUrl} label={recordingLabel}/> : <span className="sv-muted">{c.unavailable}</span>}</td>
            </tr>
          })}</tbody></table></div>}
        <Pages label={c.pages} page={result.data.page} hasMore={result.data.hasMore} change={setPage}/>
      </>}
    </section>
  </>
}

type SummaryRow=Project & {received:number;confirmed:number;callbacks:number}
const fmt=localizedNumber()
function Summary(){
  const query=useLoad<{projects:SummaryRow[]}>(panelPath+'?summary=1',30000)
  const projects=query.data?.projects
  const priority=projects?.filter(p=>p.received).sort((a,b)=>b.callbacks-a.callbacks||b.received-a.received)[0]
  const sum=(key:keyof Pick<SummaryRow,'received'|'confirmed'|'callbacks'>)=>projects?.reduce((n,p)=>n+p[key],0)
  const numbers=[
    ['Проєкти',projects?.length],['Отримано',sum('received')],['Підтверджені',sum('confirmed')],['Передзвони',sum('callbacks')],
  ] as const
  return <div className="ym-stack">
    <State query={query}/>
    <div className="ym-stats">
      {numbers.map(([key,total])=><button key={key} onClick={()=>location.hash='leads'}>
        <div className="ym-between"><span>{ui(key)}</span><ArrowUpRight size={16}/></div>
        <strong>{total!==undefined?fmt.format(total):'—'}</strong>
        <small>{ui(key==='Проєкти'?'Доступно':'Останні 7 днів')}</small>
      </button>)}
    </div>
    <section className="ym-card ym-stack">
      <h2>{ui('Заявки проєктів')}</h2>
      {!projects?.length&&query.data&&<p className="ym-empty">{ui('Немає призначених проєктів.')}</p>}
      {projects?.map(project=><a className="ya-project-insight" href={'#leads?project='+encodeURIComponent(project.id)} key={project.id}>
        <bdi>{project.name}</bdi>
        <span><small>{ui('Received')}</small>{fmt.format(project.received)}</span>
        <span><small>{ui('Confirmed')}</small>{fmt.format(project.confirmed)}</span>
        <ArrowUpRight size={17}/>
      </a>)}
    </section>
    {query.data&&<section className="ym-card ym-stack">
      <h2>{astraText('dayWatch')}</h2>
      {priority?<><a className="ym-link" href={'#leads?project='+encodeURIComponent(priority.id)}>
        <bdi>{priority.name}</bdi><ArrowUpRight size={16}/></a>
        <small>{astraText('weekStats')} · {ui('Передзвони')} {fmt.format(priority.callbacks)} · {ui('Отримано')} {fmt.format(priority.received)}</small>
        <p>{astraText(priority.callbacks?'checkReturn':'checkResults')}</p></>:<p>{astraText('noReview')}</p>}
    </section>}
  </div>
}

type Tab='overview'|'calls'|'leads'|'live'|'reports'|'history'|'attendance'
function route(elevated:boolean){
  const [key,params]=location.hash.slice(1).split('?')
  const tab:Tab=key==='calls'||key==='leads'||(elevated&&(key==='live'||key==='reports'||key==='history'||key==='attendance'))?key:'overview'
  return {tab,project:new URLSearchParams(params).get('project')||''}
}

// These two roles are GET-only. Keep the same identity and navigation without
// mounting write-capable providers or requesting employee-only endpoints.
export default function SupervisorWorkspace({session}:{session:Session}){
  const scope=session.tenantId+'/'+session.userId
  return <DeviceFeedback key={scope}><ObserverDesk session={session}/></DeviceFeedback>
}

function jumpToSection(id:string){window.location.hash=id}
function ObserverDesk({session}:{session:Session}){
  const {device,cue}=useFeedback()
  const [options,configure]=useState(false)
  const [account,setAccount]=useState(()=>new URL(location.href).searchParams.get('account')==='1')
  const {locale,t,dir,setLocale}=useI18n()
  const elevated=session.capabilities?.includes('shift.read')===true
  const sw=shiftWords[locale]
  const roleLabel=elevated?sw.shiftLead:t('Супервизор')
  const [{tab,project},setRoute]=useState(()=>route(elevated))
  const [revision,reload]=useState(0)
  const common=[
    {id:'overview',name:ui('Мій день'),Icon:House},
    {id:'leads',name:ui('Заявки'),Icon:List},
    {id:'calls',name:elevated?sw.recordings:ui('Дзвінки'),Icon:Phone},
  ] as const
  const shifts=elevated?[
    {id:'live',name:sw.live,Icon:Activity},
    {id:'reports',name:sw.reports,Icon:ChartColumn},
    {id:'history',name:sw.history,Icon:ClipboardList},
    {id:'attendance',name:controlWords[locale].log,Icon:CalendarClock},
  ] as const:[]
  const sections=[...common,...shifts]
  const selected=sections.find(item=>item.id===tab)??sections[0]
  const inShifts=shifts.some(row=>row.id===tab)
  useEffect(()=>{
    function change(){setRoute(route(elevated));window.scrollTo(0,0)}
    window.addEventListener('hashchange',change)
    return ()=>window.removeEventListener('hashchange',change)
  },[elevated])
  useEffect(()=>{document.title=selected.name+' · Workspace bOS '+surfaceVersion},[selected.name])

  function go(id:string){cue('tap');jumpToSection(id)}
  function update(){cue('tap');reload(v=>v+1)}
  function settings(){cue('menu');configure(true)}
  function quick(id:string){
    const entry=sections.find(item=>item.id===id)
    return entry?[
      {label:ui('Відкрити'),icon:entry.Icon,run:()=>go(id)},
      tab===id&&{label:ui('Оновити дані'),icon:RefreshCw,run:update},
      {label:ui('Звук і відгук'),icon:Settings2,run:settings},
    ]:[]
  }
  function item({id,name,Icon}:typeof sections[number],mobile=false){
    const active=tab===id||mobile&&id==='live'&&inShifts
    return <button type="button" key={id} data-destination={id} data-work-jump={id} onClick={()=>go(id)} aria-current={active?'page':undefined}>
      <Icon size={mobile?20:17}/><span>{mobile&&id==='live'?ui('Зміна'):name}</span></button>
  }
  return <WorkMenu quick={quick}><div className="ym ya ya-read" data-motion={device.motion} dir={dir} lang={locale} data-page={tab}>
    <aside className="ym-sidebar" aria-label={ui('Головне меню')}>
      <Brand home={()=>location.hash='overview'}/>
      <nav aria-label={roleLabel}>
        <div className="ym-nav-title">{ui('Моя робота')}</div>
        {sections.map(s=>item(s))}
      </nav>
      <div className="ym-account">
        <bdi>{session.label}</bdi><small>{roleLabel}</small>
        <SignOut><LogOut size={16}/>{ui('Вийти')}</SignOut>
      </div>
    </aside>
    <div className="ym-main">
      <header className="ym-top">
        <span><bdi className="ya-date">{roleLabel}</bdi><bdi className="ya-phone-logo">bOS<em>AI</em></bdi></span>
        <button type="button" className="ym-icon" aria-label={ui('Звук і відгук')} title={ui('Звук і відгук')} onClick={settings}><Settings2 size={17}/></button>
        <button type="button" className="ym-icon ax-read-account" aria-label={ui('Мій профіль')} title={ui('Мій профіль')} onClick={()=>setAccount(true)}><UserRound size={17}/></button>
        <button type="button" className="ym-icon" aria-label={ui('Оновити дані')} onClick={update}><RefreshCw size={16}/></button>
        <Language locale={locale} onChange={setLocale}/>
        <div className="ya-read-exit"><SignOut><LogOut size={17}/></SignOut></div>
      </header>
      <div className="ym-inner">
        <div className="ym-page-heading">
          <h1>{selected.name}</h1><div className="ym-kicker"><Eye size={14}/>{elevated&&tab==='attendance'?controlWords[locale].manage:ui('Лише перегляд')}</div>
        </div>
        {inShifts&&<div className="ym-row ym-wrap ya-shift-tabs">{shifts.map(({id,name})=>
          <button className="ym-btn" key={id} aria-pressed={id===tab} data-work-jump={id} onClick={()=>go(id)}>{name}</button>)}</div>}
        {tab==='overview'?<main key={revision}><Summary/></main>:<div className="ya-panel" data-panel="supervisor">
          <div className="sv-workspace lr-workspace" key={tab+'-'+revision}>
            <main>
              {tab==='calls'?<><LiveCallMonitor readOnly/><SupervisorRecordings heading={elevated?sw.recordings:undefined}/></>
                :elevated&&tab==='live'?<LiveShifts/>
                :elevated&&(tab==='history'||tab==='reports'||tab==='attendance')?<ShiftRecords tab={tab}/>
                :<Leads key={project} initialProject={project}/>}
            </main>
          </div>
        </div>}
      </div>
    </div>
    <nav className="ym-bottom" aria-label={ui('Швидкий доступ')} style={{gridTemplateColumns:'repeat('+(elevated?4:3)+',minmax(0,1fr))'}}>
      {common.map(s=>item(s,true))}{elevated&&shifts.slice(0,1).map(s=>item(s,true))}
    </nav>
    {account&&<AlertDialog title={ui('Зовнішні акаунти')} close={()=>{
      setAccount(false)
      if(location.search.includes('account=1'))history.replaceState({},'',location.pathname+location.hash)
    }}><LinkedAccounts supervisor/></AlertDialog>}
    {options&&<AlertDialog title={ui('Звук і відгук')} close={()=>configure(false)}><FeedbackSettings/></AlertDialog>}
  </div></WorkMenu>
}
