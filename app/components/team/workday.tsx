'use client'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,ChartNoAxesColumn,Check,ChevronRight,Clock3,Loader2,MessageCircleMore,Orbit,Sparkles,Zap} from 'lucide-react'
import type {Daily,WorkLog} from '../../lib/daily'
import {hoursText} from '../../lib/workday'
import {currentLocale} from '../i18n/core'
import {localeFormat} from '../i18n'
import {t} from './astra-text'
import {useGuide} from './guide-context'
import {talkPath,taskPath} from './companion'
import {AwardDetails,Reward,WorkHours} from './grade'
import type {Plan} from './planner'
import {Modal,State,clockText,dateText,openLink,send,team,useAction,useLoad} from './tools'

const chartName=(date:string)=>new Intl.DateTimeFormat(localeFormat(),{weekday:'short',timeZone:'UTC'}).format(new Date(date))
const link=(item:{id:string;day:string})=>openLink(taskPath(item))
function WeekChart({history,choose,value}:{history:WorkLog[];choose:(date:string)=>void;value:string}){
  const max=Math.max(10,...history.map(d=>d.points))
  return <div className="ax-week-bars">{history.map(d=>
    <button type="button" key={d.date} aria-pressed={value===d.date} onClick={()=>choose(d.date)}
      aria-label={dateText(d.date)+' · '+d.points+' XP'} title={dateText(d.date)+' · '+d.points+' XP'}>
      <b>{d.points||'·'}</b><span><i style={{height:Math.max(5,Math.round(100*d.points/max))+'%'}}/></span>
      <small>{currentLocale()==='he'?chartName(d.date).replace(/^יום\s*/,''):chartName(d.date)}</small>
    </button>)}</div>
}
function ActivityLog({data,day,choose,close}:{data:Daily;day:string;choose:(date:string)=>void;close:()=>void}){
  const selected=data.history.find(d=>d.date===day)??data.history[6]
  return <Modal title={t('weekHistory')} onClose={close}>
    <div className="ax-receipts">
      <div className="ym-between"><b>{t('weekStats')}</b><strong dir="ltr">{data.history.reduce((n,d)=>n+d.points,0)} XP</strong></div>
      <WeekChart history={data.history} choose={choose} value={selected.date}/>
      <div className="ym-between"><b>{dateText(selected.date,true)}</b>
        <small>{t('weekTiming')} <bdi dir="ltr">{selected.onTime} / {selected.completed}</bdi></small></div>
      {!selected.completed&&<p className="ym-empty">{t('dayEmpty')}</p>}
      {selected.items.map(item=><button key={item.id} onClick={()=>link(item)}>
        <span className="ym-between"><bdi>{item.title}</bdi><small>{clockText(item.closed)}</small></span>
        <AwardDetails item={item}/>
      </button>)}
      {selected.items.length<selected.completed&&<small>{t('weekMore')}</small>}
      {selected.advice&&<section className="ax-past">
        <strong><Sparkles size={15} aria-hidden/>{t('pastAdvice')}</strong>
        <b>{selected.advice.summary}</b><p>{selected.advice.plan}</p><p>{selected.advice.tip}</p>
      </section>}
      <small>{t('experience')}</small>
    </div>
  </Modal>
}

function Brief({data,plan,reload}:{data:Daily;plan?:Plan;reload:()=>void}){
  const [history,choose]=useState(''),[hours,showHours]=useState(false),[reviewing,showReview]=useState(false)
  const {date,review,counts,blocker}=data
  const {guide}=useGuide()
  const live=guide?.day===date&&guide.state.stage==='live'?guide:null
  const focus=live?live.route.filter(j=>j.status!=='done'):data.focus
  const slot=live?live.slot:data.slot
  const rest=live?.signal==='rest'
  const language=currentLocale(),today=data.history[6]
  const action=useAction(),waiting=action.busy||review.state==='busy',automatic=review.language===language
  const note=review.note??data.recommendation
  const run=(automatic=false)=>send(team+'day',{action:'analyze',language,digest:review.digest,automatic})
  const tried=useRef('')
  useEffect(()=>{
    if(!review.auto||tried.current===review.digest)return
    tried.current=review.digest
    void action.run(()=>run(true))
  })
  useEffect(()=>{
    if(!review.available||review.retry<=0||review.state==='ready')return
    const timer=setTimeout(reload,review.state==='busy'?2500:review.retry*1000+200)
    return ()=>clearTimeout(timer)
  },[review.available,review.retry,review.state,reload])
  const stateNote=waiting?t('dayLoading'):review.state==='failed'?t('dayLater'):review.state==='changed'?t('dayNew'):null
  const toggle=()=>void action.run(()=>send(team+'day',{action:'enable',language,revision:review.revision,enabled:!automatic}))
  return <section className="ym-card ax-day" aria-label={t('dayPlan')}>
    <div className="ax-day-head">
      <h2>{t('dayPlan')}</h2>
      <time dateTime={date}>{dateText(date)}</time>
      <button onClick={()=>showHours(true)} aria-label={t('workHours')} title={t('workHours')+' · '+t('kyivTime')} disabled={!plan}>
        <Clock3 size={14}/><bdi dir="ltr">{data.hours.length?data.hours.map(hoursText).join(' · '):t('shiftOff')}</bdi>
      </button>
    </div>
    <div className="ax-day-grid">
      <div className="ax-day-brief">
        <div className="ym-between">
          <div className="ax-day-source"><Sparkles size={15}/>{guide?.pilotName??'Astra'}
            {!rest&&review.note&&review.at&&<time>{clockText(review.at)}</time>}</div>
          <button className="ax-advisor-btn" onClick={()=>showReview(true)} aria-label={t('dayAdvisor')}>
            {waiting?<Loader2 className="ax-rotating" size={15}/>:<MessageCircleMore size={15}/>}
            {t('dayAdvisor')}{automatic&&<Check size={14}/>}
          </button>
        </div>
        {rest?<><strong>{t('gdRest')}</strong><p>{t('gdTakeTime')}</p></>:<>
          <strong>{note.summary}</strong>
          <p>{note.plan}</p>
          <div className="ax-day-tip"><Orbit size={16}/><span>{note.tip}</span></div>
        </>}
        {stateNote&&<small role="status">{stateNote}</small>}
        {!reviewing&&action.feedback}
        {!!blocker&&<button className="ax-day-block" onClick={()=>link(blocker)}>{t('dayStuck')} · <bdi>{blocker.title}</bdi> <ArrowUpRight size={14}/></button>}
      </div>
      <div className="ax-day-agenda">
        <div className="ym-between">
          <span>{t(live?'gdApproved':'dayNext')}</span>
          <small>{t('dayNeed')} · {counts.needed}</small>
        </div>
        {focus.map((job,i)=><button type="button" key={job.id} onClick={()=>link(job)}>
          <span data-hot={!!job.urgent}>{job.urgent?<Zap size={14}/>:i+1}</span>
          <span><bdi>{job.title}</bdi><small data-late={job.day<date}>{job.day===date?t('today'):dateText(job.day)} · {t(job.tier)}</small></span>
          <Reward item={job}/><ChevronRight size={14}/>
        </button>)}
        {slot&&<small className="ax-day-slot" title={t('dayFree')}><Clock3 size={13}/>{t('daySlot')}
          <bdi dir="ltr">{hoursText(slot)}</bdi> · {t('kyivTime')}</small>}
        {live&&live.total>0&&live.done===live.total&&<small>{t('gdMineDone')}</small>}
        {!focus.length&&<button className="ym-link" onClick={()=>openLink('/crm?view=plan')}>{t('plan')}<ArrowUpRight size={15}/></button>}
      </div>
      <div className="ax-day-stats">
        <button className="ax-history" onClick={()=>choose(date)}>
          <span>{t('dayReady')} · {today.completed}</span><span><bdi dir="ltr">+{today.points} XP</bdi><ChartNoAxesColumn size={17}/></span>
        </button>
        <WeekChart history={data.history} choose={choose} value={date}/>
        <button type="button" className="ym-between" onClick={()=>choose(date)}>{t('weekHistory')}<ArrowUpRight size={14}/></button>
      </div>
    </div>
    {hours&&plan&&<WorkHours plan={plan} close={()=>showHours(false)}/>}
    {history&&<ActivityLog data={data} day={history} choose={choose} close={()=>choose('')}/>}
    {reviewing&&<Modal title={t('dayAdvisor')} onClose={()=>showReview(false)}>
      <div className="ym-stack ax-advisor">
        <div><strong>{note.summary}</strong><p>{note.plan}</p><p>{note.tip}</p></div>
        <button disabled={waiting} className="ym-btn" onClick={()=>openLink(talkPath+'&focus=review')}>
          <MessageCircleMore size={16}/>{t('orDiscuss')}</button>
        <p>{review.available?t('dayPrivacy'):t('dayUnavailable')}</p>
        {stateNote&&<small role="status">{stateNote}</small>}
        {review.language&&<small>{t('dayOn')} · {new Intl.DisplayNames([language],{type:'language'}).of(review.language)}</small>}
        {review.available&&review.state!=='ready'&&(review.retry===-1?<small>{t('dayLimit')}</small>:
          <button className="ym-btn ym-primary" disabled={waiting||review.retry>0} onClick={()=>void action.run(()=>run())}>
            <Sparkles size={16}/>{review.state==='none'?t('dayAnalyze'):t('dayRefresh')}{!waiting&&review.retry>0&&' · '+review.retry+'s'}
          </button>)}
        {(review.available||automatic)&&<button className="ym-btn" disabled={waiting} onClick={toggle} aria-pressed={automatic}>
          <Clock3 size={16}/>{automatic?t('dayAutoOff'):t('dayOptIn')}
        </button>}
        {action.feedback}
      </div>
    </Modal>}
  </section>
}

export function Workday({plan}:{plan?:Plan}){
  const lang=currentLocale()
  const query=useLoad<Daily>(team+'day?lang='+lang,30000)
  return <><State query={query}/>{query.data&&<Brief key={lang} data={query.data} plan={plan} reload={query.retry}/>}</>
}
