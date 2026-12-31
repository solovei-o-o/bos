'use client'
import {useState} from 'react'
import {ArrowRight,ArrowUpRight,CalendarDays,Check,CheckCircle2,Flag,MessageSquare,Orbit,Target,Trophy} from 'lucide-react'
import type {Guide} from '../../lib/guide'
import {roomLabel,type Room} from '../../lib/team'
import {ui} from '../i18n/interface'
import {taskPath} from './companion'
import {t} from './astra-text'
import {dateText,openLink,stamp,State,team,useLoad} from './tools'
import {useGuide} from './guide-context'
import {Buddy,Together,greet} from './guide-pilot'

export function Recap({close}:{close:()=>void}){
  const snapshot=useLoad<Guide>(team+'guide?recap=1')
  const [impact,focus]=useState(false)
  return <><State query={snapshot}/>
    {snapshot.data&&<>
      <div className="ag-options ag-switch">
        <button aria-pressed={!impact} onClick={()=>focus(false)}>{t('gdNews')}</button>
        <button aria-pressed={impact} onClick={()=>focus(true)}>{t('gdImpact')}</button>
      </div>
      {impact?<Impact g={snapshot.data} close={close} readOnly/>:<News g={snapshot.data} close={close} readOnly/>}
    </>}
  </>
}
export function News({g,close,readOnly=false}:{g:Guide;close:()=>void;readOnly?:boolean}){
  const {busy,submit}=useGuide()
  const overview=g.state.stage==='updates'&&!readOnly
  const {items,since,through,first,messages,jobs,meetings}=g.summary
  const read=()=>void submit(g,'seen',{through}).then(r=>{if(!overview&&r)close()})
  const warm=g.preferences.voice==='kind'
  return <div className="ag-form ag-news">
    <Buddy g={g}>{greet(g,!items.length?t('gdNoNews'):warm?t(first?'gdFirst':'gdBack'):t('gdNews'))}</Buddy>
    <Together g={g}/>
    <div className="ag-split"><strong>{first?t('gdWeek'):t('gdSince')}</strong><small>{stamp(since)}</small></div>
    <div className="ag-numbers">
      <span>{t('gdChats')}<b>{messages}</b></span><span>{t('gdTasks')}<b>{jobs}</b></span><span>{t('gdInvites')}<b>{meetings}</b></span>
    </div>
    {items.length>0&&<div className="ag-list">
      {items.map((e,i)=>{
        const Icon={chat:MessageSquare,meeting:CalendarDays,direction:Flag,task:CheckCircle2}[e.kind]
        const tag=e.room?ui(roomLabel(e.room as Room)):t(e.kind==='meeting'?'meeting':e.kind==='task'?'task':'gdDirection')
        const href=e.room?'/crm?view=chat&room='+encodeURIComponent(e.room):e.id&&e.day?taskPath({id:e.id,day:e.day}):
          e.kind==='meeting'?'/crm?view=calendar&day='+e.day:null
        const row=<><Icon size={17}/><div>
          <small>{tag}{e.source&&<> · <bdi>{e.source}</bdi></>} · {stamp(e.at)}</small>
          <bdi>{e.label}</bdi>
        </div>{href&&<ArrowUpRight size={15}/>}</>
        return href?<button key={i} onClick={()=>{close();openLink(href)}} className="ag-line">{row}</button>:<div key={i} className="ag-line">{row}</div>
      })}
    </div>}
    {!!items.length&&<small>{t('gdReadNote')}</small>}
    <button className="ym-btn ym-primary" onClick={read} disabled={busy}>
      {overview?<>{t('gdImpact')}<ArrowRight size={17}/></>:<><Check size={17}/>{t('gdSeen')}</>}
    </button>
  </div>
}
export function Direction({g,compact=false}:{g:Guide;compact?:boolean}){
  const {goal,linked,target}=g.impact
  return <div className="ag-goal">
    <strong><Target size={17}/>{t('gdDirection')}</strong>
    {goal?<><bdi>{goal.title}</bdi>{!compact&&<>
      {goal.outcome&&<small dir="auto">{goal.outcome}</small>}
      {target>0?<><div className="ag-split"><span>{t('gdLinked')}</span><bdi dir="ltr">{linked} / {target}</bdi></div>
        <progress value={linked} max={target} aria-label={t('gdLinked')}/></>:<small>{t('gdNoLink')}</small>}
    </>}</>:<small>{t('gdNoGoal')}</small>}
  </div>
}
export function Impact({g,close,readOnly=false}:{g:Guide;close:()=>void;readOnly?:boolean}){
  const {busy,submit}=useGuide()
  const {completed,onTime,xp,results,sprint,weeklyLinked,target,nextId}=g.impact
  const first=!readOnly&&g.choices.find(j=>j.id===nextId)
  const report=weeklyLinked?t('gdWeeklyLink').replace('{n}',String(weeklyLinked)).replace('{total}',String(target)):
    t(completed?'gdWork':'gdZero')
  return <div className="ag-form">
    <Buddy g={g} joy={completed>0}>{g.preferences.voice==='kind'?report:t('gdWeek')}</Buddy>
    <div className="ag-numbers">
      <span>{t('done')}<b>{completed}</b></span><span>{t('weekTiming')}<b>{onTime}</b></span><span>{t('gdWeek')}<bdi dir="ltr">+{xp} XP</bdi></span>
    </div>
    <Direction g={g}/>
    {sprint&&<div className="ag-goal ag-sprint">
      <strong><Trophy size={17}/>{t('gdSprint')} · <bdi>{sprint.title}</bdi></strong>
      <div className="ag-split"><span><bdi dir="ltr">{sprint.done} / {sprint.total}</bdi> · {t('gdMine')} {sprint.mine}</span></div>
      {sprint.total>0&&<progress value={sprint.done} max={sprint.total} aria-label={t('gdSprint')}/>}
      {sprint.done>0&&<span>{t('gdShare')} · <bdi dir="ltr">{sprint.share}%</bdi></span>}
      <small>{t('gdSprintNote')}</small>
    </div>}
    {!!results.length&&<div className="ag-list">
      {results.map(job=><button key={job.id} className="ag-line" onClick={()=>{close();openLink(taskPath(job))}}>
        {job.linked?<Target size={17}/>:<CheckCircle2 size={17}/>}
        <div><small>{dateText(job.at)}{!!job.linked&&' · '+t('gdByGoal')}</small><bdi>{job.title}</bdi>{job.evidence&&<small dir="auto">{job.evidence}</small>}</div>
        <bdi className="ag-xp" dir="ltr">+{job.points} XP</bdi>
      </button>)}
    </div>}
    {first&&<button type="button" className="ag-line ag-nextgoal" disabled={busy}
      onClick={()=>void submit(g,'continue',{first:first.id,proof:g.proof})}>
      <Target size={17}/><div><small>{t('gdGoalFirst')}</small><bdi>{first.title}</bdi></div><ArrowRight size={16}/>
    </button>}
    {readOnly?<button className="ym-btn ym-primary" onClick={close}>{t('close')}</button>:
      <button className="ym-btn ym-primary" disabled={busy} onClick={()=>void submit(g,'continue')}><Orbit size={17}/>{t('gdGo')}<ArrowRight size={16}/></button>}
  </div>
}
