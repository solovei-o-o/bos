'use client'
import {useState} from 'react'
import {ArrowRight,ArrowUpRight,Check,CheckCircle2,Circle,CloudRain,Heart,LockKeyhole,MoonStar,Orbit,Pause,Play,RotateCcw,Smile,Sun,Timer,Wind,Zap} from 'lucide-react'
import {jobFor} from '../../lib/pilot-work'
import {approaches,moods,type Guide,type PromptData} from '../../lib/guide'
import {hoursText} from '../../lib/workday'
import {t} from './astra-text'
import {dateText,openLink} from './tools'
import {taskPath,useAstra} from './companion'
import {nextHint,useGuide} from './guide-context'
import {Buddy,Together,greet} from './guide-pilot'
import {Options} from './guide-settings'
import {Direction} from './guide-brief'

const choices={keyFirst:'gdKey',easyStart:'gdEasy',deepWork:'gdDeep',nothing:'gdNothing'} as const
const moodTitle={upbeat:'gdUpbeat',balanced:'gdBalanced',weary:'gdWeary',blue:'gdBlue',skipMood:'gdSkip'} as const
const emotes={upbeat:Sun,balanced:Smile,weary:MoonStar,blue:CloudRain,skipMood:Wind}
const Risks=({g}:{g:Guide})=>g.risk>0?<small className="ag-alert"><Zap size={14}/>{t('gdRisk')} · {g.risk}</small>:null
export function Tune({g}:{g:Guide}){
  const {busy,submit}=useGuide()
  const [fields,setFields]=useState<PromptData>(g.state)
  const {mood,approach,wish,first}=fields
  const rest=approach==='nothing',soft=mood==='blue'||mood==='weary'
  function set(part:Partial<PromptData>){setFields({...fields,...part})}
  function draft(){
    void submit(g,'draft',{mood,approach,wish:rest?'':wish,first:rest?null:first})
  }
  return <form className="ag-form" onSubmit={e=>{e.preventDefault();draft()}}>
    <Buddy g={g} sad={rest||soft} joy={!rest&&mood==='upbeat'}>
      {rest?t('gdHug'):soft?t('gdSoft'):greet(g,t(g.preferences.voice==='kind'?'gdHow':'gdWant'))}
    </Buddy>
    <fieldset><legend>{t('gdMood')}</legend>
      <div className="ag-mood">{moods.map(m=>{
        const Icon=emotes[m]
        return <button type="button" key={m} aria-pressed={mood===m} data-mood={m} onClick={()=>set({mood:m})}>
          <Icon size={21}/>{t(moodTitle[m])}</button>
      })}</div>
    </fieldset>
    <fieldset><legend>{t('gdWant')}</legend>
      <Options options={approaches} labels={choices} value={approach} onPick={a=>set({approach:a})}/>
    </fieldset>
    {!rest&&<>
      <label>{t('gdWish')}<input dir="auto" name="wish" autoComplete="off" value={wish} placeholder={t('gdWishHint')} maxLength={160} onChange={e=>set({wish:e.target.value})}/></label>
      <Direction g={g} compact/>
      {g.preferences.context&&<small>{t('gdYourFocus')} · <bdi>{g.preferences.context}</bdi></small>}
      {g.choices.length?<label>{t('gdPick')}
        <select name="first" value={first??''} onChange={e=>set({first:e.target.value||null})}>
          <option value="">{t('gdPickAuto')}</option>
          {g.choices.map(job=><option key={job.id} value={job.id}>{job.urgent?'⚡ ':''}{job.title} · {dateText(job.day)}</option>)}
        </select>
      </label>:<small>{t('gdNone')}</small>}
    </>}
    <Risks g={g}/>
    <small className="ag-note"><LockKeyhole size={14}/>{t('gdOnlyMe')}</small>
    <div className="ag-actions">
      {rest&&!!g.choices.length&&<button type="button" className="ym-btn" onClick={()=>set({approach:'easyStart'})}><Heart size={15}/>{t('gdTiny')}</button>}
      <button className="ym-btn ym-primary" type="submit" disabled={busy}>{t(rest?'gdRest':'makePlan')}<ArrowRight size={16}/></button>
    </div>
  </form>
}

export function liveHint(g:Guide){
  switch(g.signal){
    case 'stale':return t('gdChanged')
    case 'busy':return t('gdBusy')
    case 'rest':return t('gdHug')
    case 'blocked':return t('gdBlocked')
    case 'paused':return t('gdPaused')
    case 'personal':return t('gdPersonalLeft')
    case 'complete':return t(g.preferences.voice==='kind'?'gdYay':'gdFinish')
    case 'idle':return t('gdNone')
    case 'break':return t('gdTimer')
    case 'follow':case 'ready':return t('gdMove')
    case 'review':return t('gdProposed')
    default:return g.next?nextHint(g.next):t('gdPlan')
  }
}
export function Today({g,close}:{g:Guide;close:()=>void}){
  const {busy,submit,arm}=useGuide()
  const {query:{data}}=useAstra()
  const [clear,ask]=useState(false)
  const {state,signal,next,minutes,slot,route}=g
  const preview=state.stage==='preview'
  const driving=state.mode==='on'
  const changed=['stale','blocked'].includes(signal)
  const rest=signal==='rest'
  const busyTimer=!!data?.focus&&(!driving||data.focus.task!==next?.id)
  const allow=next&&!next.protected&&!busyTimer&&['review','paused','press','break'].includes(signal)
  const adjustment=()=>void submit(g,'adjust')
  function take(auto:boolean){
    void submit(g,preview?'accept':'resume',preview?{auto}:{}).then(updated=>{
      if(!updated)return
      if(auto&&updated.next){
        arm(true)
        close()
        openLink(taskPath(updated.next))
      }else if(!rest)close()
    })
  }
  if(clear)return <div className="ag-form">
    <Buddy g={g}>{t('gdResetNote')}</Buddy>
    <div className="ag-actions">
      <button className="ym-btn" onClick={()=>ask(false)}>{t('cancel')}</button>
      <button className="ym-btn" disabled={busy} onClick={()=>void submit(g,'clear')}>{t('gdReset')}</button>
    </div>
  </div>
  return <div className="ag-form">
    <Buddy g={g} sad={rest} joy={signal==='complete'}>{liveHint(g)}</Buddy>
    {!rest&&<Together g={g}/>}
    {!rest&&!!route.length&&<>
      <div className="ag-split">
        <strong>{t(driving&&g.remaining?'gdAutoOn':'gdLaterTask')}</strong>
        <bdi dir="ltr">{g.done} / {g.total}</bdi>
      </div>
      <div className="ag-list">{route.map((job,i)=>{
        const current=next?.id===job.id,done=job.status==='done'
        const item=<><span className="ag-order">{done?<CheckCircle2 size={17}/>:i+1}</span>
          <div><bdi>{job.title}</bdi><small>{job.urgent?t('urgent')+' · ':''}{dateText(job.day)}
            {!!job.company&&' · '+t('gdByGoal')}{!!job.protected&&' · '+t('gdYourTurn')}</small></div>
          <bdi className="ag-xp" dir="ltr">{job.points} XP</bdi></>
        return preview?<div key={job.id} className="ag-line" data-current={current}>{item}</div>:
          <button key={job.id} className="ag-line" data-current={current} onClick={()=>{close();openLink(taskPath(job))}}>{item}</button>
      })}</div>
      {preview&&<small>{t('gdExplain')}</small>}
    </>}
    {state.wish&&<button className="ag-line ag-private" disabled={preview||busy} aria-pressed={state.wishDone}
      onClick={()=>void submit(g,'wish',{done:!state.wishDone})}>
      {state.wishDone?<CheckCircle2 size={19}/>:preview?<LockKeyhole size={19}/>:<Circle size={19}/>}
      <div><bdi>{state.wish}</bdi><small>{t('gdPersonalNote')}</small></div>
    </button>}
    <Risks g={g}/>
    {next&&!changed&&(preview||!driving)&&<p className="pw-note">{t(route.some(job=>jobFor(job).kind==='studio')?'pwScopeDraft':'pwScope')}</p>}
    {preview&&next&&!changed&&<div className="ag-focus">
      <strong><Timer size={16}/>{t('daySlot')} · {minutes} {t('gdMin')} {slot&&<bdi dir="ltr">{hoursText(slot)}</bdi>}</strong>
      <small>{next.protected?t('gdRequires'):busyTimer?t('gdBusy'):t(slot?'dayFree':'gdNoTime')}</small>
    </div>}
    {!preview&&next&&!changed&&<button className="ym-btn ym-primary" onClick={()=>{close();openLink(taskPath(next))}}>
      {t('openTask')}<ArrowUpRight size={16}/></button>}
    {allow&&<small className="ag-note"><Orbit size={16}/>{t(preview?'gdAutoNote':'gdAutoRest')}</small>}
    {preview&&!changed&&<div className="ag-actions">
      <button disabled={busy} className={'ym-btn'+(!allow?' ym-primary':'')} onClick={()=>take(false)}>
        <Check size={16}/>{t(rest?'gdRest':allow?'gdManual':'save')}</button>
      {allow&&<button disabled={busy} className="ym-btn ym-primary" onClick={()=>take(true)}><Play size={15}/>{t('gdAuto')}</button>}
    </div>}
    {!preview&&allow&&<button className="ym-btn" onClick={()=>take(true)} disabled={busy}>
      <Play size={15}/>{t(state.mode==='manual'?'gdAuto':'gdResume')}</button>}
    {!preview&&driving&&!!g.remaining&&<button className="ym-btn" disabled={busy} onClick={()=>void submit(g,'pause')}>
      <Pause size={16}/>{t('gdPause')}</button>}
    <div className="ag-actions">
      <button className="ym-btn" disabled={busy} onClick={adjustment}><RotateCcw size={15}/>{t('gdReplan')}</button>
      <button className="ym-link" disabled={busy} onClick={()=>ask(true)}>{t('gdReset')}</button>
    </div>
  </div>
}
