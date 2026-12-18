'use client'
import {useEffect,useRef,useState,type MouseEvent} from 'react'
import {ArrowRight,ArrowUpRight,ChevronRight,Crosshair,HandHeart,Newspaper,Orbit,Pause,Settings2,Sparkles} from 'lucide-react'
import type {Guide} from '../../lib/guide'
import {FocusWork} from './pilot-work'
import {showMe} from './orbit-actions'
import {t} from './astra-text'
import {Modal,openLink} from './tools'
import {Copilot,taskPath} from './companion'
import {useFeedback} from './feedback'
import {GuideSettings} from './guide-settings'
import {Buddy,Path,greet,stageLabel} from './guide-pilot'
import {News,Impact,Recap} from './guide-brief'
import {Tune,Today,liveHint} from './guide-plan'
import {useGuide} from './guide-context'
import {ReturnBrief,useArrival} from './arrival'

type Page='main'|'preferences'|'news'
export function Panel({g,page,close}:{g:Guide;page:Page;close:()=>void}){
  const {busy}=useGuide()
  const stage=g.state.stage
  const settings=stage==='welcome'||page==='preferences'
  const title=settings?t('gdMyProfile'):page==='news'?t('gdRecap'):stageLabel(g)
  return <Modal title={title} busy={busy} onClose={close} key={g.day+stage+g.settings+page}>
    <div className="ag-inside">
      {page==='main'&&!settings&&stage!=='live'&&<Path g={g}/>}
      {settings?<GuideSettings g={g} done={()=>{if(page==='preferences')close()}}/>:
        page==='news'?<Recap close={close}/>:stage==='updates'?<News g={g} close={close}/>:
        stage==='impact'?<Impact g={g} close={close}/>:stage==='plan'?<Tune g={g}/>:<Today g={g} close={close}/>}
    </div>
  </Modal>
}
export function MyDay(){
  const session=useArrival()
  const {guide:g,celebrate,busy,submit,error,retry}=useGuide()
  const [page,show]=useState<Page>()
  const {cue}=useFeedback()
  if(!g)return <><Copilot/>{error&&<button className="ym-btn" onClick={retry}>{t('gdAgain')}</button>}</>
  const {state,signal,summary}=g
  const live=state.stage==='live'
  const auto=live&&state.mode==='on'&&g.remaining>0
  const quiet=g.preferences.voice==='silent'
  const headline=!g.setup?<>{t('gdHi')} <bdi>{g.pilotName}</bdi></>:celebrate?t('gdDance'):
    live?signal==='complete'?t('gdFinish'):signal==='rest'?t('gdRest'):auto?t('gdAutoOn'):stageLabel(g):greet(g,stageLabel(g))
  const n=summary.messages+summary.jobs+summary.meetings+Number(summary.direction)
  const hint=live?liveHint(g):t(({welcome:'gdWelcome',updates:summary.first?'gdFirst':'gdBack',impact:g.impact.completed?'gdWork':'gdZero',
    plan:'gdHow',preview:'gdProposed',live:'gdLive'} as const)[state.stage])
  function visit(p:Page){cue('menu');show(p)}
  return <div className="ag-hero">
    <Copilot joy={celebrate||session?.pace==='ready'||session?.pace==='rested'} sad={session?.pace==='slow'} planned={live?(signal==='stale'||signal==='blocked'?null:g.next):undefined}
      assistant={{label:live?t(signal==='complete'?'gdFinish':signal==='rest'?'gdRest':'editPlan'):stageLabel(g),open:()=>visit('main')}}/>
    <ReturnBrief/>
    {(g.setup||!!g.revision)&&<div className="ag-start">
      <button className="ag-intro" onClick={()=>visit('main')} aria-haspopup="dialog">
        <span>{!g.setup?<HandHeart size={20}/>:live?<Orbit size={18}/>:<Sparkles size={18}/>}</span>
        <div><b>{headline}</b>{!quiet&&<span>{hint}</span>}</div>
      </button>
      <div className="ag-controls">
        {g.setup&&state.stage!=='updates'&&<button className="ym-icon" onClick={()=>visit('news')} title={t('gdRecap')} aria-label={t('gdRecap')}>
          <Newspaper size={16}/>{n>0&&<small>{n}</small>}</button>}
        {g.setup&&<button className="ym-icon" onClick={()=>visit('preferences')} aria-label={t('gdMyProfile')} title={t('gdMyProfile')}><Settings2 size={16}/></button>}
        {auto&&<button className="ym-icon" onClick={()=>void submit(g,'pause')} disabled={busy} aria-label={t('gdPause')} title={t('gdPause')}><Pause size={16}/></button>}
        <button className="ym-btn" aria-haspopup="dialog" onClick={()=>visit('main')}>
          {live?t('editPlan'):state.stage==='welcome'?t('orResume'):state.stage==='updates'?t('gdRead'):t('resume')}<ArrowRight size={15}/>
        </button>
      </div>
    </div>}
    {page&&<Panel g={g} page={page} close={()=>show(undefined)}/>}
  </div>
}

export function TaskGuide({id}:{id:string}){
  const {guide:g,busy,submit}=useGuide()
  const {cue,device,notify}=useFeedback()
  const card=useRef<HTMLDivElement>(null)
  const lead=g?.state.stage==='live'&&g.state.mode==='on'&&g.signal==='focus'&&g.next?.id===id&&
    !g.next.protected&&g.preferences.voice!=='silent'
  useEffect(()=>{
    if(!lead)return
    const frame=requestAnimationFrame(()=>{
      const el=card.current
      if(el?.closest('dialog[open]')&&!document.hidden)showMe('next',{target:el})
    })
    return ()=>cancelAnimationFrame(frame)
  },[id,lead])
  if(!g||g.state.stage!=='live'||g.next?.id!==id||(g.state.mode==='manual'&&g.preferences.voice==='silent'))return null
  const job=g.next
  function locate(e:MouseEvent<HTMLButtonElement>){
    const dialog=e.currentTarget.closest('dialog')
    if(!dialog)return
    const status=dialog.querySelector('select[name=status]') as HTMLSelectElement|null
    const result=dialog.querySelector<HTMLTextAreaElement>('textarea[name=progress]')
    const pending=job.step?dialog.querySelector<HTMLInputElement>('.ya-checklist input[type=checkbox]:not(:checked)'):null
    const target=pending??(job.report&&!result?.value.trim()?result:status?.value==='done'?dialog.querySelector<HTMLButtonElement>('.ym-form button.ym-primary'):status)
    if(!target||target.disabled||job.step&&!pending){notify(t('gdChanged'),'error');return}
    const details=target.closest('details')
    if(details)details.open=true
    const control=target.closest('label')??target
    const motion=device.motion&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
    cue('tap')
    target.focus({preventScroll:true})
    control.scrollIntoView({block:'center',behavior:motion?'smooth':'instant'})
    showMe('next',{target:control as HTMLElement})
  }
  return <div className="ag-task" ref={card}>
    <Buddy g={g}><strong>{t('gdYourTurn')} · </strong>{liveHint(g)}</Buddy>
    {g.signal==='focus'&&g.state.mode==='on'&&!job.protected&&<FocusWork key={id} guide={g}/>}
    <div className="ym-row ym-wrap">
      {!job.protected&&!['stale','blocked','busy'].includes(g.signal)&&<button type="button" className="ym-link" onClick={locate}><Crosshair size={15}/>{t('gdHere')}</button>}
      {g.state.mode==='on'&&<button className="ym-link" type="button" disabled={busy} onClick={()=>void submit(g,'pause')}><Pause size={14}/>{t('gdPause')}</button>}
    </div>
  </div>
}
export function GuideBar(){
  const {guide:g,busy,celebrate,submit}=useGuide()
  const [open,show]=useState(false)
  if(!g||(!open&&(g.state.stage!=='live'||g.state.mode==='manual'&&!celebrate)))return null
  const on=g.state.mode==='on'&&g.remaining>0
  return <div className="ag-bar">
    <button onClick={()=>show(true)}><Orbit size={17}/><bdi>{g.pilotName}</bdi>
      <span role="status">{celebrate?t('gdDance'):g.signal==='focus'?t('gdYourTurn')+' · '+liveHint(g):liveHint(g)}</span><ChevronRight size={15}/></button>
    {on&&<button className="ym-icon" onClick={()=>void submit(g,'pause')} disabled={busy} aria-label={t('gdPause')} title={t('gdPause')}><Pause size={16}/></button>}
    {g.next&&<button className="ym-btn" onClick={()=>openLink(taskPath(g.next!))}><span>{t('openTask')}</span><ArrowUpRight aria-label={t('openTask')} size={16}/></button>}
    {open&&<Panel g={g} page="main" close={()=>show(false)}/>}
  </div>
}
