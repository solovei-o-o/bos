'use client'
import {registerLanguages} from '../i18n/uk.ts'

import { useEffect, useMemo, useState } from 'react'
import { ChartColumn, ChevronDown, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing, RefreshCw, Search } from 'lucide-react'
import { telnyxPhonePath, type TelnyxStats } from '../../lib/telnyx'
import { useI18n } from '../i18n'
import { useTelnyxHistory, useTelnyxPhone } from './telnyx-phone'
import { historyPage, initialHistoryPeriod, matchesSearch, mergeHistory, updateLiveHistory, type HistoryRow, type Period, type Provider } from './call-history-data'
import { callDisposition, callWords, recordingCopy, talkDuration } from './recording-copy'
import { CallTimes } from './call-times'
import { RecordingPlayer } from './recording-player'
import type { Api } from './types'
import './admin-call-history.css'

const words = registerLanguages({
  en: {all:'All calls', missed:'Missed', new:'New', seen:'Seen', recordings:'With recording', providers:'All providers', search:'Phone, name or agent', incoming:'Incoming', outgoing:'Outgoing', private:'Private number', stats:'Telnyx statistics', more:'Load more calls', partial:'Showing a partial history', agent:'Agent', range:'Date range', reset:'Reset',
    issues:'Line unavailable', beforeTransfer:'Unavailable before transfer', causes:{no_contact:'No browser phone registered',unreachable:'Browser phone unreachable',unknown:'Cause unknown'},
    outcomes:{ringing:'Ringing', answered:'In call', completed:'Completed', missed:'Missed', declined:'Declined', busy:'Busy', unavailable:'Unavailable', failed:'Failed', canceled:'Canceled', voicemail:'Voicemail'}},
  ru: {all:'Все звонки', missed:'Пропущенные', new:'Новый', seen:'Просмотрен', recordings:'С записью', providers:'Все операторы', search:'Телефон, имя или менеджер', incoming:'Входящий', outgoing:'Исходящий', private:'Скрытый номер', stats:'Статистика Telnyx', more:'Загрузить ещё', partial:'Показана часть истории', agent:'Менеджер', range:'Период', reset:'Сбросить',
    issues:'Линия недоступна', beforeTransfer:'Недоступен до перевода', causes:{no_contact:'Телефон в браузере не зарегистрирован',unreachable:'Нет связи с телефоном в браузере',unknown:'Причина неизвестна'},
    outcomes:{ringing:'Идёт дозвон', answered:'Разговор', completed:'Завершён', missed:'Пропущен', declined:'Отклонён', busy:'Занято', unavailable:'Недоступен', failed:'Сбой', canceled:'Отменён', voicemail:'Автоответчик'}},
  he: {all:'כל השיחות', missed:'שיחות שלא נענו', new:'חדש', seen:'נצפה', recordings:'עם הקלטה', providers:'כל הספקים', search:'טלפון, שם או נציג', incoming:'נכנסת', outgoing:'יוצאת', private:'מספר חסוי', stats:'סטטיסטיקת Telnyx', more:'טעינת שיחות נוספות', partial:'מוצגת היסטוריה חלקית', agent:'נציג', range:'טווח תאריכים', reset:'איפוס',
    issues:'קו לא זמין', beforeTransfer:'לא זמין לפני ההעברה', causes:{no_contact:'הטלפון בדפדפן אינו רשום',unreachable:'אין חיבור לטלפון בדפדפן',unknown:'הסיבה אינה ידועה'},
    outcomes:{ringing:'מצלצל', answered:'בשיחה', completed:'הסתיימה', missed:'לא נענתה', declined:'נדחתה', busy:'תפוס', unavailable:'לא זמין', failed:'נכשלה', canceled:'בוטלה', voicemail:'תא קולי'}},
})

function useFeed(api: Api, provider: Provider, period: Period, enabled=true, line?:string) {
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [request, setRequest] = useState<{cursor?:string}>({})
  const [state, setState] = useState<{busy?:boolean; error?:boolean; unavailable?:boolean; next?:string}>({busy:true})
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    async function load() {
      let cursor = request.cursor
      setState({busy:true})
      try {
        // Cap automatic requests on long ranges. Keep each provider's continuation independent.
        for (let i=0; i<6; i++) {
          const page = await historyPage(api,provider,period,controller.signal,cursor,line)
          if (controller.signal.aborted) return
          if('unavailable' in page&&page.unavailable){
            setState({unavailable:true})
            return
          }
          setRows(old => mergeHistory(period,old,page.rows))
          cursor = page.next ?? undefined
          if (!cursor) break
        }
        setState({next:cursor})
      } catch {
        if (!controller.signal.aborted) setState({error:true,next:cursor})
      }
    }
    void load()
    return () => controller.abort()
  },[api,provider,period,request,enabled,line])
  return {provider,rows,...state,resume:()=>setRequest({cursor:state.next})}
}

function DailyStats({api}:{api:Api}) {
  const {locale} = useI18n()
  const w = words[locale], c = callWords[locale], r = recordingCopy[locale]
  const {snapshot} = useTelnyxPhone()
  const [day,setDay] = useState('')
  type Stats={statsDay:string;stats:TelnyxStats[]}
  const [response,setResponse]=useState<{query:string;value?:Stats}>()
  const [revision,retry]=useState(0)
  const today = snapshot?.statsDay
  const useSnapshot=!!today&&(!day||day===today)
  const query=day+'#'+revision
  useEffect(()=>{
    if(useSnapshot)return
    const controller=new AbortController()
    void api<Stats>(telnyxPhonePath+(day?'?day='+day:''),{signal:controller.signal})
      .then(value=>{
        if(!controller.signal.aborted)setResponse({query,value:Array.isArray(value.stats)&&(!day||day===value.statsDay)?value:undefined})
      })
      .catch(()=>{if(!controller.signal.aborted)setResponse({query})})
    return ()=>controller.abort()
  },[day,useSnapshot,api,query])
  const result=useSnapshot?snapshot:response?.query===query?response.value:null
  const error=!useSnapshot&&response?.query===query&&!result
  return <div className="ch-stats">
    <label>Los Angeles <input aria-label="Los Angeles" type="date" max={today} value={day||result?.statsDay||''} onChange={e=>setDay(e.target.value)}/></label>
    {error ? <button onClick={()=>retry(v=>v+1)}>{r.retry}</button> : !result ? r.loading : !result.stats?.length ? c.empty :
      <div className="ch-scroll"><table><thead><tr>{[c.line,w.incoming,w.outgoing,r.answered,w.missed,c.talk].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{result.stats.map((s,i)=><tr key={i}><th><bdi>{s.number}</bdi> · {s.manager||s.project}</th><td>{s.inbound}</td><td>{s.outbound}</td><td>{s.answered}</td><td>{s.missed}</td><td>{talkDuration(s.talkSeconds)}</td></tr>)}</tbody></table></div>}
  </div>
}

function CallRow({row}:{row:HistoryRow}) {
  const {locale} = useI18n()
  const w=words[locale], c=callWords[locale], r=recordingCopy[locale]
  const Direction = row.missed ? PhoneMissed : row.inbound ? PhoneIncoming : PhoneOutgoing
  const status = row.provider==='VoiceMOM' ? callDisposition(row.outcome,locale)
    : row.outcome==='missed' && !row.inbound ? r.missed : w.outcomes[row.outcome as keyof typeof w.outcomes] || row.outcome
  const tone = row.missed || row.outcome==='failed' || status===r.failedCall ? 'error' : ['answered','completed','ANSWERED'].includes(row.outcome) ? 'success' : 'neutral'
  return <tr data-new={row.unseen||row.incident?.fresh||undefined}>
    <th scope="row"><div className="ch-contact">
      <Direction size={17} aria-hidden="true"/>
      <div><bdi>{row.name||row.phone||w.private}</bdi><small>{row.inbound?w.incoming:w.outgoing}{row.name && <> · <bdi>{row.phone}</bdi></>}</small></div>
    </div></th>
    <td><CallTimes at={row.at} includeYear={row.at.slice(0,4)!==new Date().toISOString().slice(0,4) || /-(01-01|12-31)T/.test(row.at)}/></td>
    <td><bdi>{row.agent||'—'}</bdi><small>{row.desk}</small>
      {row.incident?.first&&<small className="ch-incident">
        {w.beforeTransfer}{row.incident.first.agent&&<> · <bdi>{row.incident.first.agent}</bdi></>}
        <br/>{w.causes[row.incident.first.cause]}
      </small>}
    </td>
    <td><bdi>{row.line}</bdi><small>{row.provider}</small></td>
    <td><span className="ch-outcome" data-tone={tone}>{status}</span>
      {row.incident?.final&&<small className="ch-incident">{w.causes[row.incident.final]}</small>}
      {row.missed&&<small>{row.unseen?w.new:w.seen}</small>}</td>
    <td data-label={c.talk}><bdi dir="ltr">{row.seconds===null?'—':talkDuration(row.seconds)}</bdi></td>
    <td>{row.audio ? <RecordingPlayer audioPath={row.audio} download={row.provider==='Telnyx'||!!row.canDownload} label={[row.name||row.phone||w.private,row.at].join(' · ')}/> : <span title={c.unavailable} aria-label={c.unavailable}>—</span>}</td>
  </tr>
}

type Props = {apiClient:Api;settings:()=>void;title:string;initialLine?:string}
const pageSize = 25
const defaults = {query:'',desk:'',line:'',provider:'',view:'all'}

export function AdminCallHistory({apiClient,title,settings,initialLine=''}:Props) {
  const {locale}=useI18n()
  const c=callWords[locale], r=recordingCopy[locale], w=words[locale]
  const {snapshot,refresh,syncDelayed}=useTelnyxHistory()
  const [period,setPeriod]=useState<Period>(()=>initialHistoryPeriod())
  const [draft,setDraft]=useState(period)
  const zone=draft.zone??'LA'
  const zoneLabel=({uk:'Часовий пояс',ru:'Часовой пояс',en:'Time zone',he:'אזור זמן'})[locale]
  const zoneName=zone==='Kyiv'?({uk:'Київ',ru:'Киев',en:'Kyiv',he:'קייב'})[locale]:zone
  const fromLabel=c.from.replace('UTC',zoneName),toLabel=c.to.replace('UTC',zoneName)
  const applyPeriod=(next:Period)=>{
    if(period.from!==next.from||period.to!==next.to||period.zone!==next.zone)setPeriod(next)
    setDraft(next)
    setPage(1)
  }
  const [revision,reload]=useState(0)
  const [stats,showStats]=useState(false)
  const [filter,setFilter]=useState(()=>initialLine ? {...defaults,provider:'Telnyx',line:initialLine} : defaults)
  const [page,setPage]=useState(1)
  const historyLine=filter.provider==='Telnyx'&&filter.line===initialLine?initialLine:''
  function update(change:Partial<typeof filter>) {
    setFilter(old=>({...old,...change,...(change.provider==='VoiceMOM'&&['issues','missed'].includes(old.view)?{view:'all'}:{})}))
    setPage(1)
  }
  function reset() {
    const range=initialHistoryPeriod()
    if (range.from!==period.from || range.to!==period.to || range.zone!==period.zone) setPeriod(range)
    setDraft(range);update(defaults)
  }
  return <section className="admin-history" aria-label={title}>
    <header><h2>{title}</h2>
      <button type="button" aria-expanded={stats} onClick={()=>showStats(!stats)}><ChartColumn size={16}/>{w.stats} · LA</button>
      <button type="button" aria-label={r.refresh} title={r.refresh} onClick={()=>{refresh();reload(n=>n+1);setPage(1)}}><RefreshCw size={16}/></button>
    </header>
    {syncDelayed&&<p role="status">{locale==='ru'?'История Telnyx может быть неполной. Повторяем проверку.':
      locale==='he'?'ייתכן שחסרות שיחות Telnyx. הבדיקה תתבצע שוב.':'Recent Telnyx calls may be missing. Retrying.'}</p>}
    {stats&&<DailyStats api={apiClient}/>}
    <HistoryList key={period.from+period.to+period.zone+revision+':'+historyLine} {...{apiClient,period,filter,update,page,setPage,snapshot,reset,historyLine,settings}}
      dates={<form aria-label={w.range} onSubmit={e=>{e.preventDefault();applyPeriod(draft)}}>
        <input type="date" required min="2000-01-01" aria-label={fromLabel} title={fromLabel} value={draft.from} max={draft.to} onChange={e=>setDraft({...draft,from:e.target.value})}/>
        <span>–</span>
        <input type="date" required max="2099-12-31" aria-label={toLabel} title={toLabel} value={draft.to} min={draft.from} onChange={e=>setDraft({...draft,to:e.target.value})}/>
        <select className="ch-zone" aria-label={zoneLabel} value={zone}
          onChange={e=>setDraft({...draft,zone:e.target.value as Period['zone']})}>
          <option value="LA">LA</option>
          <option value="Kyiv">{{uk:'Київ',ru:'Киев',en:'Kyiv',he:'קייב'}[locale]}</option>
          <option value="UTC">UTC</option>
        </select>
        {(period.from!==draft.from||period.to!==draft.to||period.zone!==zone)&&<button type="submit">{c.apply}</button>}
      </form>}/>
  </section>
}

type ListProps = {
  historyLine:string; settings:()=>void
  apiClient:Api; period:Period; filter:typeof defaults; update:(change:Partial<typeof defaults>)=>void
  page:number; setPage:(page:number)=>void; dates:React.ReactNode; reset:()=>void
  snapshot:ReturnType<typeof useTelnyxPhone>['snapshot']
}

function HistoryList({apiClient,period,filter,update,page,setPage,dates,reset,snapshot,historyLine,settings}:ListProps) {
  const {locale}=useI18n()
  const c=callWords[locale], r=recordingCopy[locale], w=words[locale]
  const tel=useFeed(apiClient,'Telnyx',period,true,historyLine)
  // A number drill-down is Telnyx-only. Start the other feed on demand,
  // and reuse that result when changing filters within this date range.
  const [includeMom,loadMom]=useState(filter.provider!=='Telnyx')
  if(!includeMom && filter.provider!=='Telnyx')loadMom(true)
  const mom=useFeed(apiClient,'VoiceMOM',period,includeMom)
  // Retain completed calls as they roll off the live 50-call snapshot.
  const [history,remember]=useState(()=>({
    snapshot,rows:snapshot?.available?updateLiveHistory(period,null,snapshot.calls):null,
  }))
  // A date change remounts HistoryList. Within the range, only advance on a
  // new snapshot, and never render the previous identity's live rows.
  if(history.snapshot!==snapshot)remember({
    snapshot,rows:snapshot?.available?updateLiveHistory(period,history.rows,snapshot.calls):null,
  })
  const live=history.rows
  const rows=useMemo(()=>mergeHistory(period,tel.rows,mom.rows,live??[]),[period,tel.rows,mom.rows,live])
  const desks=new Map(rows.map(row=>[row.projectId,row.desk]))
  const scope=rows.filter(row=>(!filter.desk||filter.desk===row.projectId)&&(!filter.provider||filter.provider===row.provider))
  const lines=new Map(scope.map(row=>[row.line,[row.line,row.agent].filter(Boolean).join(' · ')]))
  const matching=scope.filter(row=>(!filter.line||row.line===filter.line)&&matchesSearch(row,filter.query))
  const missed=matching.filter(row=>row.missed)
  const unseen=missed.filter(row=>row.unseen).length
  const issues=matching.filter(row=>row.incident)
  const incompleteIssues=Boolean(tel.busy||tel.error||tel.next||tel.unavailable)
  const selected=filter.view==='issues'?issues:filter.view==='missed'?missed:filter.view==='audio'?matching.filter(row=>row.audio):matching
  const current=Math.min(page,Math.max(1,Math.ceil(selected.length/pageSize)))
  const start=(current-1)*pageSize
  const feeds=filter.view==='issues'||filter.view==='missed'?[tel]:[tel,mom].filter(feed=>!filter.provider||filter.provider===feed.provider)
  const busy=feeds.some(feed=>feed.busy)
  const missing=feeds.filter(f=>f.unavailable).map(f=>f.provider)
  const partial=missing.length>0||feeds.some(feed=>feed.busy||feed.error||feed.next)
  return <>
    <div className="ch-toolbar">
      <div className="ch-tabs" role="group" aria-label={c.calls}>
        {([['all',w.all],['missed',w.missed],['issues',w.issues],['audio',w.recordings]] as const).map(([view,label])=>
          <button type="button" key={view} aria-pressed={filter.view===view} onClick={()=>update({view})}
            disabled={(view==='issues'||view==='missed')&&filter.provider==='VoiceMOM'} data-fresh={(view==='issues'&&issues.some(row=>row.incident?.fresh))||undefined}
            aria-live={view==='issues'?'polite':undefined} aria-atomic={view==='issues'||undefined}>
            {view==='missed'&&<PhoneMissed size={16}/>}{view==='issues'&&<PhoneOff size={16} aria-hidden="true"/>}{label}
            {view==='missed'&&filter.provider!=='VoiceMOM'&&<b data-empty={!unseen||undefined} title={incompleteIssues?w.partial:undefined}>
              {incompleteIssues&&<span className="ch-sr">{w.partial} · </span>}
              {incompleteIssues&&!missed.length?'…':missed.length+(incompleteIssues?'+':'')}
              {unseen>0&&<> · {w.new} {unseen}</>}
            </b>}
            {view==='issues'&&filter.provider!=='VoiceMOM'&&<b data-empty={!issues.length||undefined}
              title={incompleteIssues?w.partial:undefined}>
              {incompleteIssues&&<span className="ch-sr">{w.partial} · </span>}
              {incompleteIssues&&!issues.length?'…':issues.length+(incompleteIssues?'+':'')}
            </b>}
          </button>)}
      </div>
      {dates}
    </div>
    <div className="ch-filters">
      <label className="ch-search"><Search size={17}/><input type="search" aria-label={w.search} placeholder={w.search} value={filter.query} onChange={e=>update({query:e.target.value})}/></label>
      {([['provider',w.providers,new Map([['Telnyx','Telnyx'],['VoiceMOM','VoiceMOM']])],['desk',c.allDesks,desks],['line',c.allLines,lines]] as const).map(([key,label,options])=>
        <label key={key}><select aria-label={label} value={filter[key]} onChange={e=>update({line:'',[key]:e.target.value})}>
          <option value="">{label}</option>
          {filter[key]&&!options.has(filter[key])&&<option value={filter[key]}>{filter[key]}</option>}
          {[...options].map(([value,text])=><option key={value} value={value}>{text}</option>)}
        </select><ChevronDown size={16}/></label>)}
      <button type="button" onClick={reset}>{w.reset}</button>
    </div>
    {missing.length>0&&<div role="status" className="ch-note" data-bos="phone-setup">
      <bdi>{missing.join(' · ')}</bdi>{' '}
      {{uk:'Історія недоступна для цього підключення.',en:'Call history is unavailable for this connection.',ru:'Нет доступа к истории этого подключения.',he:'היסטוריית השיחות אינה זמינה לחיבור הזה.'}[locale]}
      <button type="button" onClick={settings}>{{uk:'Налаштування',en:'Settings',ru:'Настройки',he:'הגדרות'}[locale]}</button>
    </div>}
    {feeds.map(feed=>!feed.busy&&(feed.error||feed.next)&&<div key={feed.provider} role={feed.error?'alert':'status'} className="ch-note">
      {feed.provider} · {feed.error?r.listFailed:w.partial}
      <button type="button" onClick={feed.resume}>{feed.error?r.retry:w.more}</button>
    </div>)}
    {busy&&<div role="status" className="ch-note">{r.loading}</div>}
    {selected.length>0 ? <>
      <div className="ch-scroll"><table aria-label={c.calls}><thead><tr>
        {[c.contact,c.started,w.agent+' / '+c.desk,c.line,c.outcome,c.talk,c.recording].map(h=><th key={h} scope="col">{h}</th>)}
      </tr></thead><tbody>{selected.slice(start,start+pageSize).map(row=><CallRow key={row.key} row={row}/>)}</tbody></table></div>
      <footer aria-label={r.pages}><span>{start+1}–{Math.min(start+pageSize,selected.length)} / {selected.length}{partial?'+':''}</span>
        <button type="button" disabled={current<=1} onClick={()=>setPage(current-1)}>{r.previous}</button>
        <button type="button" disabled={start+pageSize>=selected.length} onClick={()=>setPage(current+1)}>{r.next}</button>
      </footer>
    </> : !busy&&!feeds.some(feed=>feed.error||feed.next||feed.unavailable)&&<p className="ch-note">{c.empty}</p>}
  </>
}
