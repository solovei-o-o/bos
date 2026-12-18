'use client'
import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, RefreshCw, Users } from 'lucide-react'
import { requestTab, tabHeader } from '../../lib/tab-session'
import { localeFormat, useI18n } from '../i18n'
import {recordResource} from '../../lib/record-source'
import { staffApi } from '../leadgen/api'
import { RecordingPlayer } from '../leadgen/recording-player'
import { Busy } from '../leadgen/ui'
import { shiftWords } from './copy'
import { controlWords } from './control-copy'
import { EditHours, Schedules, ShiftFlags } from './controls'
import {
  dispositions,
  duration,
  inboundResults,
  initialFilters,
  queryString,
  shiftBase,
  deskDate,
  type Coverage,
  type AttendanceHistory,
  type Filters,
  type History,
  type LiveRow,
  type Metrics,
  type Project,
  type Report,
  type ReportRow,
  type Wallboard
} from './model'
import { useShiftResource } from './resource'
import './shifts.css'

type Words = typeof shiftWords.en
const inboundKeys = ['offered', 'answered', 'rona', 'busyOverflow', 'booked'] as const
const outboundKeys = ['outboundCalls', 'outboundAnswered', 'outboundBooked'] as const
function OutboundHeading({ w }: { w: Words }) {
  return (
    <>
      {[w.activity, w.answered, w.booked].map((h) => (
        <th scope="col" key={h}>
          {h}
        </th>
      ))}
    </>
  )
}
function OutboundCells({ row }: { row: Metrics }) {
  return (
    <>
      {outboundKeys.map((k) => (
        <td key={k}>{row[k] ?? '—'}</td>
      ))}
    </>
  )
}
function InboundCells({ row, observed }: { row: Metrics; observed: boolean }) {
  return (
    <>
      {inboundKeys.map((k) => (
        <td key={k}>{observed ? row[k] : '—'}</td>
      ))}
    </>
  )
}
function HeadingRow({ headings }: { headings: string[] }) {
  return (
    <tr>
      {headings.map((h) => (
        <th scope="col" key={h}>
          {h}
        </th>
      ))}
    </tr>
  )
}
function DeskSelect({
  value,
  projects,
  onChange
}: {
  value: string
  projects: Project[]
  onChange: (id: string) => void
}) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  return (
    <label>
      {w.desk}
      <select aria-label={w.desk} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{w.desks}</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}
function ReadError({ retry, status }: { retry: () => void; status?: number }) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  return (
    <div className="sv-empty sv-retry" role="alert">
      {status === 403 ? w.denied : status === 422 ? w.rangeError : w.unavailable}
      <button type="button" onClick={() => retry()}>
        {w.refresh}
      </button>
    </div>
  )
}
function InboundCoverage({ coverage }: { coverage?: Coverage }) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  return (
    <p className="shift-coverage">
      {coverage?.state === 'observed' && coverage.lastEventAt ? (
        <>
          {w.latestInbound} <time dateTime={coverage.lastEventAt}>{deskDate(locale, coverage.lastEventAt)}</time>
        </>
      ) : (
        w.unverified
      )}
    </p>
  )
}
// Anchor elapsed durations to the API clock each time the wallboard refreshes.
function useElapsed(serverTime?: string) {
  const [tick, setTick] = useState<{ anchor: string; seconds: number } | null>(null)
  useEffect(() => {
    if (!serverTime) return
    const started = performance.now()
    const timer = window.setInterval(
      () => setTick({ anchor: serverTime, seconds: Math.floor((performance.now() - started) / 1000) }),
      1000
    )
    return () => window.clearInterval(timer)
  }, [serverTime])
  return (since: string) =>
    duration(
      (Date.parse(serverTime || '') - Date.parse(since)) / 1000 + (tick?.anchor === serverTime ? tick?.seconds || 0 : 0)
    )
}
const teamLiveCopy = registerLanguages({
  en: {heading:'Active shifts', empty:'No agents assigned to this desk.', updated:'Updated'},
  ru: {heading:'Активные смены', empty:'В этом деске пока нет операторов.', updated:'Обновлено'},
  he: {heading:'משמרות פעילות', empty:'עדיין אין נציגים בדסק הזה.', updated:'עודכן'},
})
function ShiftAlerts({ agent, words }: { agent: LiveRow; words: Words }) {
  return agent.alerts.length
    ? agent.alerts.map(alert => <span className="shift-warning" key={alert}>{words[alert]}</span>)
    : '—'
}
function TeamLiveRows({ data, elapsed, showDesk }: { data: Wallboard; elapsed: (since: string) => string; showDesk: boolean }) {
  const {locale} = useI18n(), w = shiftWords[locale]
  const activeUsers = new Set(data.agents.map(agent => agent.userId))
  const offline = (data.roster || []).filter(agent => !activeUsers.has(agent.userId))
  const deskColumn = showDesk ? [w.desk] : []
  if (!data.agents.length && !offline.length) {
    return <p className="sv-empty desk-team-empty"><Users size={18} aria-hidden="true"/>{teamLiveCopy[locale].empty}</p>
  }
  return <div className="sv-scroll"><table>
    <thead><HeadingRow headings={[w.agent,...deskColumn,w.state,w.inState,w.activity,w.answered,w.booked,w.alerts]}/></thead>
    <tbody>
      {data.agents.map(agent => <tr key={agent.shiftId}>
        <th scope="row"><bdi>{agent.name}</bdi></th>
        {showDesk && <td><bdi>{data.projects.find(project => project.id === agent.projectId)?.name || '—'}</bdi></td>}
        <td><span className="shift-state" data-state={agent.state}>{w[agent.state]}</span></td>
        <td><bdi dir="ltr">{elapsed(agent.stateSince)}</bdi></td>
        <OutboundCells row={agent}/>
        <td><ShiftAlerts agent={agent} words={w}/></td>
      </tr>)}
      {offline.map(agent => <tr key={agent.userId}>
        <th scope="row"><bdi>{agent.name}</bdi></th>
        {showDesk && <td>—</td>}
        <td><span className="shift-state" data-state="offline">{w.offline}</span></td>
        <td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>
      </tr>)}
    </tbody>
  </table></div>
}
export function LiveShifts({compact = false}: {compact?:boolean}) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  const [desk, setDesk] = useState('')
  const { result, lastData, refresh } = useShiftResource<Wallboard>(
    staffApi,
    shiftBase + 'wallboard' + (desk ? '?' + new URLSearchParams({ projectId: desk }) : ''),
    true
  )
  const data = result?.data,
    elapsed = useElapsed(data?.serverTime)
  const observed = data?.inboundCoverage?.state === 'observed'
  const projects = lastData?.projects || []
  if (compact) {
    const labels = teamLiveCopy[locale]
    return <>
      <div className="desk-team-live-header">
        <div>
          <h2>{labels.heading}{data && <span className="desk-team-count">{data.agents.length}</span>}</h2>
          <small>{w.today}</small>
        </div>
        <div className="sv-filters">
          {projects.length > 1 && <DeskSelect value={desk} projects={projects} onChange={setDesk}/>}
          {data && <small>{labels.updated} <time dateTime={data.serverTime}>{deskDate(locale,data.serverTime)}</time></small>}
          <button type="button" onClick={() => void refresh()}><RefreshCw size={15} aria-hidden="true"/>{w.refresh}</button>
        </div>
      </div>
      {observed && <InboundCoverage coverage={data?.inboundCoverage}/>}
      <section className="sv-records shift-records" aria-label={w.live}>
        {!result ? <Busy/> : !data ? <ReadError status={result.status} retry={refresh}/> :
          <TeamLiveRows data={data} elapsed={elapsed} showDesk={projects.length > 1}/>}
      </section>
    </>
  }
  return (
    <>
      <h1>{w.live}</h1>
      <div className="sv-filters sv-call-filters">
        <DeskSelect value={desk} projects={projects} onChange={setDesk} />
        <button type="button" onClick={() => void refresh()}>
          <RefreshCw size={16} />
          {w.refresh}
        </button>
        {data && (
          <small>
            {w.updated} <time dateTime={data.serverTime}>{deskDate(locale, data.serverTime)}</time>
          </small>
        )}
      </div>
      {!result ? (
        <Busy />
      ) : !data ? (
        <ReadError status={result.status} retry={refresh} />
      ) : (
        <>
          <InboundCoverage coverage={data.inboundCoverage} />
          <section className="sv-records shift-records" aria-label={w.live}>
            {data.agents.length === 0 ? (
              <p className="sv-empty">{w.noLive}</p>
            ) : (
              <div className="sv-scroll">
                <table>
                  <thead>
                    <tr>
                      {[w.agent, w.desk, w.state, w.inState, w.alerts].map((h) => (
                        <th rowSpan={2} key={h} scope="col">
                          {h}
                        </th>
                      ))}
                      <th colSpan={3} scope="colgroup">
                        {w.outboundTotals} · {w.today}
                      </th>
                      <th colSpan={5} scope="colgroup">
                        {w.inboundTotals} · {w.today}
                      </th>
                    </tr>
                    <tr>
                      <OutboundHeading w={w} />
                      {inboundKeys.map((k) => (
                        <th scope="col" key={k}>
                          {w[k]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.agents.map((a) => (
                      <tr key={a.shiftId}>
                        <th scope="row">
                          <bdi>{a.name}</bdi>
                        </th>
                        <td>
                          <bdi>{data.projects.find((p) => p.id === a.projectId)?.name || '—'}</bdi>
                        </td>
                        <td>
                          <span data-state={a.state} className="shift-state">
                            {w[a.state]}
                          </span>
                        </td>
                        <td>
                          <bdi dir="ltr">{elapsed(a.stateSince)}</bdi>
                        </td>
                        <td>
                          <ShiftAlerts agent={a} words={w} />
                        </td>
                        <OutboundCells row={a} />
                        <InboundCells row={a} observed={observed} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  )
}
function TeamReportSummary({data}:{data:Report}) {
  const {locale}=useI18n()
  const w=shiftWords[locale]
  const labels=registerLanguages({
    en:{heading:'Outbound activity by day',agents:'Agents in report',answered:'Outbound answered'},
    ru:{heading:'Исходящие звонки по дням',agents:'Сотрудники в отчёте',answered:'Ответили на исходящий'},
    he:{heading:'שיחות יוצאות לפי יום',agents:'נציגים בדוח',answered:'שיחות יוצאות שנענו'},
  })[locale]
  const totals=data.rows.reduce((total,row)=>({
    worked:total.worked+row.workedSeconds,calls:total.calls+row.outboundCalls,answered:total.answered+row.outboundAnswered,
  }),{worked:0,calls:0,answered:0})
  const high=Math.max(1,...(data.activity??[]).map(point=>point.outbound))
  const dayLabel=new Intl.DateTimeFormat(localeFormat(locale),{month:'short',day:'numeric',timeZone:'UTC'})
  return <div className="team-report-summary">
    <div className="admin-team-metrics">
      {[[labels.agents,data.rows.length],[w.worked,duration(totals.worked)],[w.activity,totals.calls],[labels.answered,totals.answered]].map(([label,value])=>
        <article key={label}><header>{label}</header><strong>{value}</strong></article>)}
    </div>
    {!!data.activity?.length && <section className="sv-records team-report-chart" aria-label={labels.heading}>
      <h2>{labels.heading}</h2>
      <ol>{data.activity.map(point=>{
        const day=dayLabel.format(new Date(point.day+'T12:00:00Z'))
        return <li key={point.day}>
          <div className="team-report-bars" aria-hidden="true"><i style={{height:point.outbound/high*100+'%'}}/>
            <b style={{height:point.answered/high*100+'%'}}/></div>
          <time dateTime={point.day}>{day}</time><small>{point.answered} / {point.outbound}</small>
        </li>
      })}</ol>
    </section>}
  </div>
}
function ReportTable({ data }: { data: Report }) {
  const { locale } = useI18n(), w = shiftWords[locale]
  const [view,setView] = useState<'totals'|'details'|'hoursTab'|'sourceBreakdown'>('totals')
  if(!data.rows.length) return <p className="sv-empty">{w.noReport}</p>
  const observed = data.inboundCoverage?.state === 'observed'
  const percent = new Intl.NumberFormat(localeFormat(locale), { style:'percent',maximumFractionDigits:1 })
  const rate = (n:number, d:number) => d ? percent.format(n/d) : '—'
  const group = (label:string, columns:[string,(r:ReportRow)=>ReactNode][])=>({label,columns})
  const hours = (n:number)=><bdi dir="ltr">{duration(n)}</bdi>
  const outside = data.rows.filter(r=>r.outsideOutbound+r.outsideInbound+r.outsideConfirmed>0)
  const outsideDials=outside.reduce((n,r)=>n+r.outsideInbound+r.outsideOutbound,0)
  const outsideConfirmed=outside.reduce((n,r)=>n+r.outsideConfirmed,0)
  const groups = {
    totals:[
      group(w.hoursTab,[[w.worked,r=>hours(r.workedSeconds)]]),
      group(w.outboundTotals,[[w.outCount,r=>r.outboundCalls],[w.answered,r=>r.outboundAnswered],[w.answerRate,r=>rate(r.outboundAnswered,r.outboundCalls)]]),
      group(w.inboundTotals,[[w.offered,r=>r.offered],[w.answered,r=>r.answered],[w.missed,r=>r.missed],['RONA',r=>r.rona],[w.also,r=>Math.max(0,r.offered-r.answered-r.missed)],[w.answerRate,r=>rate(r.answered,r.offered)]]),
      group('CRM',[[w.confirmedCrm,r=>r.crmConfirmed]])
    ],
    details:[
      group(w.outboundTotals,[[w.voicemail,r=>r.voicemail],[w.bookedFromCall,r=>r.outboundBooked],[w.bookingRate,r=>rate(r.outboundBooked,r.outboundAnswered)]]),
      group(w.inboundTotals,[[w.busyOverflow,r=>r.busyOverflow],[w.lineOffline,r=>r.unavailable],[w.transfers,r=>r.transfers],[w.bookedFromCall,r=>r.booked],[w.bookingRate,r=>rate(r.booked,r.answered)]])
    ],
    hoursTab:[group(w.hoursTab,[[w.clocked,r=>hours(r.clockedSeconds)],[w.breaks,r=>hours(r.breakSeconds)],[w.lunches,r=>hours(r.lunchSeconds)],[w.worked,r=>hours(r.workedSeconds)]])],
    sourceBreakdown:[
      group(w.sourceBreakdown,[['Telnyx',r=>r.telnyxLegs],['VoiceMOM',r=>r.voiceMomLegs],[w.sourceOther,r=>r.otherLegs]]),
      group(w.unconfirmedLabel,[[w.pending_cdr,r=>r.pendingCdr],[w.notOffered,r=>r.unrouted]])
    ]
  }[view]
  const captions = {totals:w.missedHelp,details:w.noteBookings,hoursTab:'',sourceBreakdown:w.providerNote}
  return <div className="shift-ledger">
    <div className="shift-tabs" role="group" aria-label={w.reports}>
      {(['totals','details','hoursTab','sourceBreakdown'] as const).map(key=>
        <button key={key} type="button" aria-pressed={view===key} onClick={()=>setView(key)}>{w[key]}</button>)}
    </div>
    <div className="sv-scroll" key={view} role="region" tabIndex={0} aria-label={w[view]}>
      <table aria-label={w[view]}>
        <thead>
          <tr><th scope="col" rowSpan={2}>{w.agent}</th>
            {groups.map(({label,columns})=><th key={label} scope="colgroup" colSpan={columns.length}>{label}</th>)}</tr>
          <tr>{groups.flatMap(({label,columns})=>columns.map(([key])=><th key={label+key} scope="col">{key}</th>))}</tr>
        </thead>
        <tbody>{data.rows.map(row=>
          <tr key={row.userId}>
            <th scope="row"><bdi>{row.name}</bdi></th>
            {groups.flatMap(({label,columns})=>columns.map(([k,cell],i)=>
              <td key={label+k} data-group={i===0||undefined}>
                <span className="shift-mobile-label" aria-hidden="true">{label} · {k}</span>
                {label===w.inboundTotals&&!observed?'—':cell(row)}
              </td>))}
          </tr>)}</tbody>
      </table>
    </div>
    <div className="shift-ledger-notes">
      <p><strong>{data.callScope==='all'?w.scopeAll:w.scopeShift}</strong>
        {outside.length>0 && <> · {w.outsideNote}</>}</p>
      {captions[view]&&<p>{captions[view]}</p>}
      {data.telnyxConfigured===false&&<p className="shift-warning">{w.missingCarrier}</p>}
      {data.rows.some(r=>r.pendingCdr>0)&&<p>{w.unconfirmed}</p>}
    </div>
    {outside.length>0&&<>
      <div className="shift-recheck">
        <strong>{w.outsideShift}</strong>
        <span>{w.outsideCalls} <b>{outsideDials}</b></span>
        <span>{w.confirmedCrm} <b>{outsideConfirmed}</b></span>
      </div>
      <div className="sv-scroll shift-outside" role="region" tabIndex={0} aria-label={w.outsideShift}>
      <table aria-label={w.outsideShift}>
        <thead><HeadingRow headings={[w.agent,w.outboundTotals,w.inboundTotals,w.bookedFromCall,w.confirmedCrm]}/></thead>
        <tbody>{outside.map(row=><tr key={row.userId}><th scope="row"><bdi>{row.name}</bdi></th>
          {[[w.outboundTotals,row.outsideOutbound],[w.inboundTotals,observed?row.outsideInbound:'—'],[w.bookedFromCall,row.outsideBooked],[w.confirmedCrm,row.outsideConfirmed]].map(([label,value])=>
            <td key={label}><span className="shift-mobile-label" aria-hidden="true">{label}</span>{value}</td>)}
        </tr>)}</tbody>
      </table>
    </div></>}
  </div>
}
function CallRows({ data, pageChange }: { data: History; pageChange: (page: number) => void }) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  return (
    <>
      {data.rows.length === 0 ? (
        <p className="sv-empty">{w.noCalls}</p>
      ) : (
        <div className="sv-scroll">
          <table>
            <thead>
              <HeadingRow
                headings={[
                  w.offeredAt,
                  w.agent,
                  w.desk,
                  w.direction,
                  w.provider,
                  w.callState,
                  w.ring,
                  w.answerAt,
                  w.endedAt,
                  w.disposition,
                  w.audio
                ]}
              />
            </thead>
            <tbody>
              {data.rows.map((c) => (
                <tr key={c.userId + ':' + c.id}>
                  <td>
                    <time dateTime={c.offeredAt}>{deskDate(locale, c.offeredAt)}</time>
                  </td>
                  <th scope="row">
                    <bdi>{c.name}</bdi>
                  </th>
                  <td>
                    <bdi>{data.projects.find((p) => p.id === c.projectId)?.name || '—'}</bdi>
                  </td>
                  <td>{w[c.direction]}
                    {c.forwarded&&<span className="sv-subline">{w[c.forwarded]}</span>}
                    {c.shiftId===null&&c.state!=='unrouted'&&<span className="sv-subline">{w.outsideShift}</span>}
                  </td>
                  <td>{c.provider==='telnyx'?'Telnyx':c.provider==='voicemom'?'VoiceMOM':'PBX'}
                    {c.line&&<bdi dir="ltr" className="sv-subline">{c.line}</bdi>}
                  </td>
                  <td>
                    {c.state==='unavailable'?w.lineOffline:w[c.state]}
                    {c.confirmed===0&&c.state!=='pending_cdr'&&<span className="sv-subline">{w.pending_cdr}</span>}
                    {c.direction === 'outbound' && c.state === 'ended' && c.verifiedAnswered != null && (
                      <span className="sv-subline">{c.verifiedAnswered ? w.verifiedAnswer : w.no_answer}</span>
                    )}
                  </td>
                  <td>
                    <bdi dir="ltr">{duration(c.ringSeconds)}</bdi>
                  </td>
                  <td>{deskDate(locale, c.answeredAt)}</td>
                  <td>{deskDate(locale, c.endedAt)}</td>
                  <td>{c.disposition ? w[c.disposition] : '—'}</td>
                  <td>
                    {c.audioUrl ? (
                      <RecordingPlayer audioPath={c.audioUrl} label={c.name + ' · ' + deskDate(locale, c.offeredAt)} />
                    ) : (
                      <span className="sv-muted">{w.noAudio}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(data.page > 1 || data.hasMore) && (
        <nav className="sv-pages" aria-label={w.pages}>
          <button type="button" disabled={data.page <= 1} onClick={() => pageChange(data.page - 1)}>
            {w.previous}
          </button>
          <span>
            {w.page} {data.page}
          </span>
          <button type="button" disabled={!data.hasMore} onClick={() => pageChange(data.page + 1)}>
            {w.next}
          </button>
        </nav>
      )}
    </>
  )
}
function ExportReport({ query, pendingFilters }: { query: string; pendingFilters: boolean }) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function download() {
    if (controller.current || pendingFilters) return
    const ctl = new AbortController()
    controller.current = ctl
    setBusy(true)
    setError(false)
    try {
      const headers = new Headers({ Accept: 'text/csv' }),
        tab = await requestTab()
      if (tab) headers.set(tabHeader, tab)
      const reply = await fetch(recordResource(shiftBase + 'export.csv?' + query), {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers,
        signal: ctl.signal
      })
      if (!reply.ok || !reply.headers.get('Content-Type')?.startsWith('text/csv')) throw Error('CSV unavailable')
      const blob = await reply.blob()
      if (ctl.signal.aborted) return
      const url = URL.createObjectURL(blob),
        link = document.createElement('a')
      link.href = url
      link.download = 'shift-report.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      if (!ctl.signal.aborted) setError(true)
    } finally {
      controller.current = null
      if (!ctl.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="shift-export">
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy || pendingFilters}
        title={pendingFilters ? w.apply : undefined}
      >
        <Download size={16} />
        {w.csv}
      </button>
      {error && <span role="alert">{w.exportError}</span>}
    </div>
  )
}
const attendanceWords = registerLanguages({
  en:{title:'Shift log', start:'Clock in (Los Angeles)', end:'Clock out (Los Angeles)', empty:'No shifts in this period.'},
  ru:{title:'Журнал смен', start:'Начало смены (Лос-Анджелес)', end:'Конец смены (Лос-Анджелес)', empty:'За этот период смен нет.'},
  he:{title:'יומן משמרות', start:'תחילת משמרת (לוס אנג׳לס)', end:'סיום משמרת (לוס אנג׳לס)', empty:'אין משמרות בתקופה הזו.'},
})
function AttendanceRows({data, pageChange,refresh}: {data: AttendanceHistory; pageChange: (page: number) => void;refresh:()=>void}) {
  const {locale} = useI18n(), w=shiftWords[locale], labels=attendanceWords[locale]
  if (!data.rows.length) return <p className="sv-empty">{labels.empty}</p>
  return <>
    <div className="sv-scroll"><table>
      <thead><HeadingRow headings={[w.agent,labels.start,labels.end,w.state,controlWords[locale].review]}/></thead>
      <tbody>{data.rows.map(row=><tr key={row.id}>
        <th scope="row"><bdi>{row.name}</bdi><span className="sv-subline"><bdi>{data.projects.find(d=>d.id===row.projectId)?.name}</bdi></span></th>
        <td><time dateTime={row.startedAt}>{deskDate(locale,row.startedAt)}</time></td>
        <td>{row.endedAt?<time dateTime={row.endedAt}>{deskDate(locale,row.endedAt)}</time>:'—'}</td>
        <td><span className="shift-state" data-state={row.state}>{w[row.state]}</span>
          <ShiftFlags row={row} now={data.serverTime}/></td>
        <td><EditHours row={row} now={data.serverTime} refresh={refresh}/></td>
      </tr>)}</tbody>
    </table></div>
    {(data.page>1||data.hasMore) && <nav className="sv-pages" aria-label={w.pages}>
      <button type="button" disabled={data.page===1} onClick={()=>pageChange(data.page-1)}>{w.previous}</button>
      <span>{data.page}</span>
      <button type="button" disabled={!data.hasMore} onClick={()=>pageChange(data.page+1)}>{w.next}</button>
    </nav>}
  </>
}

export function ShiftRecords({ tab, compact=false, dashboard=false }: { tab: 'reports' | 'history' | 'attendance'; compact?:boolean; dashboard?:boolean }) {
  const { locale } = useI18n(),
    w = shiftWords[locale]
  const [filters, setFilters] = useState(initialFilters),
    [draft, setDraft] = useState(filters),
    [page, setPage] = useState(1)
  const query = queryString(filters),
    history = tab === 'history', attendance=tab==='attendance'
  const { result, lastData, refresh } = useShiftResource<History | Report | AttendanceHistory>(
    staffApi,
    shiftBase + (history||attendance ? (history?'calls':'attendance')+'?'+query+'&page='+page : 'report?'+query)
  )
  const [invalid, setInvalid] = useState(false)
  const pendingFilters = (Object.keys(draft) as (keyof Filters)[]).some((key) => draft[key] !== filters[key])
  const title = attendance ? attendanceWords[locale].title : history ? w.history : w.reports
  function apply(e: React.FormEvent) {
    e.preventDefault()
    if (Date.parse(draft.to) - Date.parse(draft.from) >= 366 * 86400000) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setFilters(draft)
    setPage(1)
    if (queryString(draft) === query && page === 1) void refresh()
  }
  function changeDesk(projectId: string) {
    const next = { ...draft, projectId, userId: '' }
    setDraft(next)
    // Refresh the agent picker immediately against the chosen desk using the applied date range.
    setFilters({ ...filters, projectId, userId: '' })
    setPage(1)
  }
  const data = result?.data
  let body: ReactNode
  if (!result) body = <Busy />
  else if (!data) body = <ReadError status={result.status} retry={refresh} />
  else if (attendance) body = <AttendanceRows data={data as AttendanceHistory} pageChange={setPage} refresh={()=>void refresh()} />
  else if ('page' in data) body = <CallRows data={data as History} pageChange={setPage} />
  else body = <ReportTable data={data} />
  function select<K extends keyof Filters>(field: K, value: Filters[K]) {
    setDraft({ ...draft, [field]: value })
    setInvalid(false)
  }
  function chooseDirection(choice:string) {
    const result=inboundResults.find(key=>key===choice)
    setDraft({...draft,direction:result?'inbound':choice,inboundResult:result??'',
      disposition:result&&result!=='answered'?'':draft.disposition,
      attendance:result==='unrouted'?'':draft.attendance})
    setInvalid(false)
  }
  return (
    <>
      {!compact && <h1>{title}</h1>}
      <form className="sv-filters sv-call-filters" onSubmit={apply}>
        {(!compact || (lastData?.projects.length || 0) > 1) &&
          <DeskSelect value={draft.projectId} projects={lastData?.projects || []} onChange={changeDesk} />}
        <label>
          {w.agent}
          <select
            aria-label={w.agent}
            disabled={!data}
            value={draft.userId}
            onChange={(e) => select('userId', e.target.value)}
          >
            <option value="">{w.agents}</option>
            {data?.agents.map((a) => (
              <option key={a.userId} value={a.userId}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {w.from}
          <input
            type="date"
            required
            value={draft.from}
            max={draft.to}
            onChange={(e) => select('from', e.target.value)}
          />
        </label>
        <label>
          {w.to}
          <input
            type="date"
            required
            value={draft.to}
            min={draft.from}
            onChange={(e) => select('to', e.target.value)}
          />
        </label>
        {history && (
          <>
            <label>
              {w.direction}
              <select
                aria-label={w.direction}
                value={draft.inboundResult || draft.direction}
                onChange={(e) => chooseDirection(e.target.value)}
              >
                <option value="">{w.directions}</option>
                {(['inbound', 'outbound'] as const).map((k) => (
                  <option key={k} value={k}>
                    {w[k]}
                  </option>
                ))}
                {inboundResults.map(k=><option key={k} value={k}>{w.inbound} · {w[k]}</option>)}
              </select>
            </label>
            <label>
              {w.attendance}
              <select className="shift-attendance-filter" value={draft.attendance}
                disabled={draft.inboundResult==='unrouted'}
                onChange={(e)=>select('attendance',e.target.value)}>
                <option value="">{w.allShifts}</option>
                <option value="inside">{w.within}</option>
                <option value="outside">{w.outsideShift}</option>
              </select>
            </label>
            <label>
              {w.disposition}
              <select
                aria-label={w.disposition}
                disabled={!!draft.inboundResult&&draft.inboundResult!=='answered'}
                value={draft.disposition}
                onChange={(e) => select('disposition', e.target.value)}
              >
                <option value="">{w.allDispositions}</option>
                {dispositions.map((d) => (
                  <option value={d} key={d}>
                    {w[d]}
                  </option>
                ))}
                <option value="pending">{w.pendingResult}</option>
              </select>
            </label>
          </>
        )}
        <button type="submit">{w.apply}</button>
      </form>
      {invalid && (
        <p className="shift-warning" role="alert">
          {w.rangeError}
        </p>
      )}
      {attendance && data && <Schedules key={filters.projectId} projectId={filters.projectId} userId={filters.userId}/>}
      {data && !attendance && (
        <div className="shift-meta">
          <InboundCoverage coverage={data.inboundCoverage} />
          {!history && <ExportReport key={query} query={query} pendingFilters={pendingFilters} />}
        </div>
      )}
      {dashboard && data && !('page' in data) && <TeamReportSummary data={data}/>}
      <section className="sv-records shift-records" aria-label={title}>
        {body}
      </section>
    </>
  )
}
