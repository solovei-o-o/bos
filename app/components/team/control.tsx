'use client'
import {useState} from 'react'
import {ArrowUpRight,CalendarClock,CheckCheck,MessageCircle,OctagonPause,UsersRound} from 'lucide-react'
import type {Progress} from '../../server/team/control'
import {taskControl} from '../../lib/assistant'
import {planStatus} from '../../lib/team'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {dateText,openLink,Pagination,State,team,useLoad,type Desk} from './tools'
import {useDiscussTask} from './messenger-state'

function metrics({totals:n}:Progress){
  return [
    {key:'all',label:ui('Усі'),n:n.total,icon:UsersRound},
    {key:'blocked',label:ui('Заблоковано'),n:n.blocked,icon:OctagonPause},
    {key:'late',label:ui('Прострочено'),n:n.late,icon:CalendarClock},
    {key:'today',label:ui('Сьогодні'),n:n.today,icon:CalendarClock},
    {key:'done',label:ui('Виконано'),n:n.done,icon:CheckCheck},
  ] as const
}
export function Control({desk,compact=false}:{desk:Desk;compact?:boolean}){
  const discuss=useDiscussTask()
  const params=new URLSearchParams(location.search)
  const filter=compact?'all':['late','blocked','open','today','done'].find(p=>p===params.get('filter'))??'all'
  const [offset,page]=useState(0)
  const query=useLoad<Progress>(team+'control?filter='+filter+'&offset='+offset,20000)
  const data=query.data
  if(!data)return <State query={query}/>
  return <section className="ym-card ym-watch" data-work-record data-compact={compact}>
    <div className="ym-between">
      <h2>{t(data.scope==='buying'?'watchBuying':'watchAll')}</h2>
      {compact&&<button className="ym-btn" onClick={()=>openLink(taskControl)}>{t('progressWatch')}<ArrowUpRight size={15}/></button>}
    </div>
    {!compact&&<small>{t('watchInfo')}</small>}
    <div className="ym-watch-stats">
      {metrics(data).map(({key,label,n,icon:Icon})=>
        <button key={key} type="button" data-filter={key} aria-pressed={!compact&&key===filter}
          onClick={()=>openLink(taskControl+(key==='all'?'':'&filter='+key))}>
          <span><Icon size={15}/>{label}</span><b>{n}</b></button>)}
    </div>
    <State query={query}/>
    {!compact&&<>
      {!data.rows.length&&<p className="ym-empty">{t('watchEmpty')}</p>}
      {data.rows.map(row=><article key={row.id} className="ym-watch-row" data-work-record data-work-record-label={row.title}>
        <div><small><bdi>{row.person}</bdi>{row.sprint&&<> · <bdi>{row.sprint}</bdi></>}</small>
          <b dir="auto">{row.title}</b></div>
        <div className="ym-row">
          <time dateTime={row.due} data-late={row.due<data.day&&row.status!=='done'}>{dateText(row.due,true)}</time>
          <span className="ym-tag" data-state={row.status}>{ui(planStatus[row.status])}</span>
          {row.assignee!==desk.key?<button type="button" className="ym-icon" aria-label={t('watchContact')+' · '+row.person}
            title={t('watchContact')} onClick={()=>discuss(row,row.person)}><MessageCircle size={17}/></button>:<span/>}
        </div>
      </article>)}
      <Pagination page={Math.floor(offset/data.pageSize)+1} more={data.more} onPage={n=>page((n-1)*data.pageSize)}/>
    </>}
  </section>
}
