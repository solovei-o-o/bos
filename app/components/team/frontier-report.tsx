'use client'
import {useState} from 'react'
import {ArrowUpRight,Download,RefreshCw} from 'lucide-react'
import {entry,type Control} from '../../lib/frontier'
import type {Report,ReportArea} from '../../server/team/product-summary'
import {words} from '../../lib/journey'
import {currentLocale} from '../i18n/core'
import {State,useAction,useLoad,type Desk} from './tools'
import {notation,snapshot} from './frontier-snapshot'

type Props={focus?:ReportArea;data:Control;desk:Desk;visit:(href:string)=>boolean}

export function BusinessReport({focus,data,desk,visit}:Props){
  const [project,pick]=useState(focus)
  const visible=data.areas.filter(a=>a!=='work')
  const active=project?(visible.includes(project)?project:undefined):visible[0]
  const query=useLoad<Report>(active?entry+'?part=report&area='+active:null,45000)
  const report=query.data
  const w=words(currentLocale())
  return <div className="bf-report">
    <div className="bf-actions">
      {visible.map(area=><button type="button" key={area} className="ym-btn" data-report={area} aria-pressed={area===active}
        onClick={()=>pick(area)}>{area==='sales'?'bOS CRM':'bOS Tracker'}</button>)}
      <button className="ym-btn" onClick={query.retry}><RefreshCw size={16}/>{w('Оновити','Обновить','Refresh','רענון')}</button>
    </div>
    {!active&&<p role="status">{w('Для цього звіту потрібен доступ.','Для этого отчёта нужен доступ.','You need permission to see this report.','נדרשת הרשאה לצפייה בדוח הזה.')}</p>}
    {active&&<State query={query}/>}
    {report&&report.area===active&&<Summary key={active} report={report} desk={desk} visit={visit}/>}
  </div>
}

function Summary({report:r,desk,visit}:{report:Report;desk:Desk;visit:Props['visit']}){
  const {points,max,title,metrics,sync,delta}=notation(r)
  const w=words(currentLocale()),action=useAction(()=>{})
  const link=r.area==='sales'?desk.toolLinks.leads:desk.toolLinks.traffic??desk.toolLinks.insights
  const value=points.at(-1)!.value
  return <>
    <div className="bf-intro" data-bos-report={r.area}>
      <div className="bf-roll">
        <div><small>{title}</small><div className="bf-num">{value}<span data-up={r.delta>=0}>{delta}</span></div>
          <small>{w('до вчора','ко вчерашнему дню','vs yesterday','מול אתמול')}</small></div>
        <div className="bf-chart" dir="ltr">
          {points.map(({day,value:n})=><div key={day} title={day+' · '+n}><b>{n}</b><i style={{height:Math.max(2,58*n/max)}}/><small>{day.slice(8)}</small></div>)}
        </div>
      </div>
      <div className="bf-signals">{metrics.map(([key,n])=><div key={key}><small>{key}</small><b>{n}</b></div>)}</div>
    </div>
    <p>{sync} · {w('Середнє за попередні 7 днів до цього часу','Среднее за 7 предыдущих дней к этому часу',
      'Mean for the preceding 7 days at the same elapsed time','ממוצע לשעה זו בשבעת הימים הקודמים')} · {r.priorSevenMean}</p>
    <p>{r.area==='sales'?w('Лише валідні заявки. Дублікати й тести виключено. Статуси показано на час звіту.',
      'Только валидные заявки. Дубли и тесты исключены.','Valid leads at their current status, excluding tests and duplicates.',
      'פניות תקינות לפי מצב נוכחי, ללא כפילויות ובדיקות.'):
      w('Візити, заявки й перші підтвердження за часом кожної події.','Визиты, заявки и первые подтверждения по времени события.',
        'Counts use the time of each visit, submission and first confirmation.','לפי מועד כל ביקור, פנייה ואישור ראשון.')}</p>
    <div className="bf-actions">
      {link&&<button className="ym-btn ym-primary" onClick={()=>visit(link)}>{r.area==='sales'?'bOS CRM':'bOS Tracker'}<ArrowUpRight size={15}/></button>}
      <button type="button" className="ym-btn" data-export="counts" disabled={action.busy} onClick={()=>void action.run(()=>snapshot(r))}><Download size={15}/>PNG</button>
    </div>
    {action.feedback}
  </>
}
