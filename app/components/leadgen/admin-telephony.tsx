'use client'
import {ukText} from '../i18n/uk.ts'
import {registerLanguages} from '../i18n/uk.ts'

import { lazy,Suspense,useCallback, useRef, useState } from 'react'
import { phoneAuditAgents,type PhoneAuditAgent } from '../../lib/lineReview-call-audit'
import { Archive, Hash, Phone, RefreshCw, Settings2 } from 'lucide-react'
import { useI18n } from '../i18n'
import { AdminCallHistory } from './admin-call-history'
import { LiveCallMonitor } from './live-call-monitor'
import { PhoneConsole, phoneConsolePath } from './phone-console'
import {LineReviewCallAudit} from './lineReview-call-audit'
import { useVisiblePolling } from './polling'
import type { Api } from './types'
import { Busy } from './ui'
import { CallTimes } from './call-times'
import '../supervisor/workspace.css'

const words = registerLanguages({
 en:{controls:'Telephony view',calls:'Calls',settings:'Settings',active:'Active calls',history:'Call history',refresh:'Refresh',
  desk:'Desk',line:'Line',agent:'Agent',state:'Status',started:'Started',ringing:'Ringing',connected:'In call',
  noCalls:'No active calls.',unknown:'Live line status is unavailable for some lines.',failed:'Could not refresh active calls.'},
 ru:{controls:'Телефония',calls:'Звонки',settings:'Настройки',active:'Активные звонки',history:'История звонков',refresh:'Обновить',
  desk:'Деск',line:'Линия',agent:'Сотрудник',state:'Статус',started:'Начало',ringing:'Идёт дозвон',connected:'Разговор',
  noCalls:'Активных звонков нет.',unknown:'Для части линий текущий статус недоступен.',failed:'Не удалось обновить активные звонки.'},
 he:{controls:'טלפוניה',calls:'שיחות',settings:'הגדרות',active:'שיחות פעילות',history:'היסטוריית שיחות',refresh:'רענון',
  desk:'דסק',line:'שלוחה',agent:'נציג',state:'מצב',started:'שעת התחלה',ringing:'מצלצל',connected:'בשיחה',
  noCalls:'אין שיחות פעילות.',unknown:'חסר מצב עדכני לחלק מהשלוחות.',failed:'לא ניתן לרענן שיחות פעילות.'},
})

type Line = { projectId: string; extension: string; userId: string | null; status: string }
type Call = { id: string; projectId: string; extension: string | null; operatorName: string | null; state: string; offeredAt: string | null }
type Phones = {
 groups: {id:string;name:string}[]
 lines: Line[]
 operators: { userId: string; projectId: string; name: string }[]
 activeCalls?: Call[]
}

function ActiveCalls({apiClient}:{apiClient:Api}) {
 const w = words[useI18n().locale]
 const [data,setData] = useState<Phones>()
 const [error,setError] = useState(false)
 const [revision,setRevision] = useState(0)
 const request = useRef(0)
 const refresh=useCallback(async(signal:AbortSignal)=>{
  const id=++request.current
  try {
   const next = await apiClient<Phones>(phoneConsolePath,{signal})
   if (!signal.aborted&&id===request.current) {setData(next);setError(false)}
  } catch {if (!signal.aborted&&id===request.current) setError(true)}
 },[apiClient])
 useVisiblePolling(refresh,true,revision)

 const tracked = data?.activeCalls ?? []
 const deskName = (id:string) => data?.groups.find(item=>item.id===id)?.name ?? id
 const lines = data?.lines ?? []
 const live = lines.filter(line=>line.status === 'ringing' || line.status === 'in_call')
 const known = new Map(lines.map(line=>[line.projectId+':'+line.extension,line.status]))
 const calls = tracked.filter(call=>!call.extension || !['online','offline','disabled'].includes(known.get(call.projectId+':'+call.extension) ?? ''))
 const visible = [...calls,...live.filter(line=>!calls.some(call=>call.projectId===line.projectId && call.extension===line.extension)).map(line=>({
  id:line.projectId+':'+line.extension,projectId:line.projectId,extension:line.extension,state:line.status,offeredAt:null,
  operatorName:data?.operators.find(operator=>operator.projectId===line.projectId && operator.userId===line.userId)?.name ?? null,
 }))]
 const hasUnknown = lines.some(line=>line.status==='unknown')
 return <section className="sv-records" aria-label={w.active}>
  <header className="admin-table-heading"><h2>{w.active}{data && !error && (!hasUnknown||visible.length>0) && ' · '+visible.length+(hasUnknown?'+':'')}</h2>
   <button type="button" onClick={()=>setRevision(value=>value+1)}><RefreshCw size={15} aria-hidden="true"/>{w.refresh}</button>
  </header>
  {error ? <p className="live-call-state" role="alert">{w.failed}</p> : !data ? <Busy/> : <>
   {visible.length>0 && <div className="sv-scroll"><table><thead><tr>
    {[w.desk,w.line,w.agent,w.state,w.started].map(label=><th key={label} scope="col">{label}</th>)}
   </tr></thead><tbody>{visible.map(call=><tr key={call.id}>
    <td>{deskName(call.projectId)}</td><td>{call.extension??'—'}</td><td>{call.operatorName??'—'}</td>
    <td>{['offered','ringing'].includes(call.state)?w.ringing:w.connected}</td><td>{call.offeredAt?<CallTimes at={call.offeredAt}/>: '—'}</td>
   </tr>)}</tbody></table></div>}
   {!visible.length && !hasUnknown && <p className="live-call-state">{w.noCalls}</p>}
   {hasUnknown && <p className="live-call-state">{w.unknown}</p>}
  </>}
 </section>
}

const AdminNumbers=lazy(()=>import('./admin-numbers').then(m=>({default:m.AdminNumbers})))

export function AdminTelephony({apiClient,onReview}:{apiClient:Api;onReview:()=>void}) {
 const {locale}=useI18n(),w=words[locale]
 const tr=(en:string,ru:string,he:string)=>({uk:ukText(ru),en,ru,he})[locale]
 const [initial]=useState(()=>typeof window==='undefined'?null:new URLSearchParams(window.location.search).get('phone'))
 const [view,selectView]=useState(initial==='numbers'?'numbers':initial==='settings'?'settings':initial==='lineReview'||initial==='garage'||initial==='archive'?'archive':'calls')
 const [agent,select]=useState<PhoneAuditAgent>(initial==='garage'?'earlyOperator':'lineReview')
 const [initialLine,focusLine]=useState('')
 const setView=(next:string,line='')=>{
  focusLine(line)
  const url=new URL(window.location.href)
  if(next==='calls')url.searchParams.delete('phone')
  else url.searchParams.set('phone',next)
  window.history.replaceState(window.history.state,'',url)
  selectView(next)
 }
 return <div className="admin-feature">
  <div className="admin-segments np-sections" role="group" aria-label={w.controls}>
   <button type="button" aria-pressed={view==='calls'} onClick={()=>setView('calls')}><Phone size={16} aria-hidden="true"/>{w.calls}</button>
   <button type="button" aria-pressed={view==='settings'} onClick={()=>setView('settings')}><Settings2 size={16} aria-hidden="true"/>{w.settings}</button>
   <button type="button" aria-pressed={view==='numbers'} onClick={()=>setView('numbers')}>
    <Hash size={16} aria-hidden="true"/>{tr('Numbers','Номера','מספרים')}
   </button>
   <button type="button" aria-pressed={view==='archive'} onClick={()=>setView('archive')}>
    <Archive size={16} aria-hidden="true"/>{tr('Archive · Dec 11','Архив · 11 дек.','ארכיון · 11 בדצמבר')}
   </button>
  </div>
  {view==='archive'?<div className="admin-supervision">
    <section className="sv-records">
      <div className="admin-table-heading">
        <label>{tr('Agent','Менеджер','נציג')}{' '}
          <select value={agent} onChange={e=>select(e.target.value as PhoneAuditAgent)}>
            {Object.entries(phoneAuditAgents).map(([id,data])=><option key={id} value={id}>{data.name}</option>)}
          </select>
        </label>
        <button type="button" className="lr-secondary" onClick={onReview}>{tr('Shift review','Контроль смены','בקרת משמרת')}</button>
      </div>
      <p className="live-call-state">{tr(
        'This archive covers December 11, 2026 in Los Angeles. Use Shift review for other dates.',
        'В архиве сохранена сверка за 11 декабря 2026 по Лос-Анджелесу. Другие дни доступны в разделе «Контроль смены».',
        'הארכיון מכסה את 11 בדצמבר 2026 לפי שעון לוס אנג׳לס. לתאריכים אחרים עברו לבקרת משמרת.'
      )}</p>
    </section>
    <LineReviewCallAudit key={agent} apiClient={apiClient} agent={agent}/>
  </div>:view==='numbers'?<Suspense fallback={<Busy/>}><AdminNumbers apiClient={apiClient} onReview={onReview} onCalls={line=>setView('calls',line)}/></Suspense>
  :view==='settings' ? <PhoneConsole apiClient={apiClient}/> : <div className="admin-supervision">
   <LiveCallMonitor apiClient={apiClient} fallback={<ActiveCalls apiClient={apiClient}/>}/>
   <AdminCallHistory settings={()=>setView('settings')} key={initialLine} title={w.history} apiClient={apiClient} initialLine={initialLine}/>
  </div>}
 </div>
}
