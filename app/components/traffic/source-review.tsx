'use client'

import {useState} from 'react'
import {ExternalLink} from 'lucide-react'
import {ownerOverviewPath} from '../../lib/traffic-reports'
import {financeTimeZone} from '../../lib/traffic-report-view'
import {ui} from '../i18n/interface'
import {openLink, State, useLoad} from '../team/tools'
import {EventTime, formatMoney} from './report-format'

type Row={id:string;name:string;received:number;qualified:number;appointments:number;visits:number;finished:number;sent:number;spendMinor:number|null;cplMinor:number|null}
type Source={id:string;name:string;project:string;lastReceivedAt:string|null;lastEventAt:string|null;lastSuccessAt:string|null;lastErrorAt:string|null;lastErrorCode:string|null}
type Result={observedAt:string;desks:Row[];sources:Source[]}

export function SourceReview({from,to}:{from:string;to:string}){
  const [open,setOpen]=useState(false)
  const path=ownerOverviewPath+'?'+new URLSearchParams({from,to,timeZone:financeTimeZone})
  const query=useLoad<Result>(open?path:null,60000)
  const data=query.data
  const headings=['Група','Заявки','Кваліфіковано','Зустрічі','Заплановані виїзди','Завершені виїзди','Передано партнерам','Витрати','CPL']
  const bad=(source:Source)=>!!source.lastErrorAt&&(!source.lastSuccessAt||source.lastErrorAt>=source.lastSuccessAt)
  return <details className="atr-panel" data-atr="sources" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{ui('Результати за проєктами та приймання заявок')}</summary>
    {open&&<><State query={query}/>{data&&!query.error&&<>
      <p>{ui('Заявки та бронювання згруповано за датою надходження. Завершені виїзди рахуються за датою закриття роботи зі звітом.')} {ui('Кількість заявок і CPL враховують повторні звернення. Тестові заявки виключено. Для завершених виїздів враховано лише валідні заявки без дублів.')}</p>
      <div className="atr-table"><table><thead><tr>{headings.map(key=><th key={key}>{ui(key)}</th>)}</tr></thead>
        <tbody>{data.desks.map(r=><tr key={r.id}><th><button type="button" className="ym-link" onClick={()=>openLink('/admin?'+new URLSearchParams({tab:'leads',projectId:r.id,from,to}))}>
          <bdi>{r.name}</bdi> <ExternalLink size={14}/></button></th>
          {[r.received,r.qualified,r.appointments,r.visits,r.finished,r.sent,
            r.spendMinor===null?'—':formatMoney(r.spendMinor),r.cplMinor===null?'—':formatMoney(r.cplMinor)].map((s,i)=>
              <td key={i} data-label={ui(headings[i+1])}>{s}</td>)}
        </tr>)}</tbody>
      </table></div>
      <header><h3>{ui('Стан джерел')} · {data.sources.filter(bad).length} {ui('потребують уваги')}</h3><EventTime value={data.observedAt}/></header>
      <div className="atr-table"><table>
        <thead><tr>{['Джерело','Група','Остання заявка','Webhook','Остання помилка'].map(label=><th key={label}>{ui(label)}</th>)}</tr></thead>
        <tbody>{[...data.sources].sort((a,b)=>Number(bad(b))-Number(bad(a))).map(s=><tr key={s.id}>
          <th><bdi>{s.name}</bdi></th><td data-label={ui('Група')}><bdi>{s.project}</bdi></td>
          <td data-label={ui('Остання заявка')}>{s.lastReceivedAt?<EventTime value={s.lastReceivedAt}/>:'—'}</td>
          <td data-label="Webhook">{s.lastEventAt?<EventTime value={s.lastEventAt}/>:'—'}</td>
          <td data-label={ui('Остання помилка')} className={bad(s)?'atr-flag':''}>{s.lastErrorAt?<><EventTime value={s.lastErrorAt}/> · <bdi>{s.lastErrorCode}</bdi>
            {!bad(s)&&' · '+ui('Відновлено')}</>:'—'}</td>
        </tr>)}</tbody>
      </table></div>
      <button type="button" onClick={()=>openLink('/admin?tab=integrations')}>{ui('Події інтеграцій')}</button>
    </>}</>}
  </details>
}
