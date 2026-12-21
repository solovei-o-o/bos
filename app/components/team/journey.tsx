'use client'
import {useEffect,useEffectEvent,useRef,useState,type ReactNode} from 'react'
import {BookOpen,Clock3,Gift,MessageCircle,Orbit,Route,Sparkles} from 'lucide-react'
import {assistantPath,assistantChat} from '../../lib/assistant'
import type {Journey,JourneyAction} from '../../server/team/journey'
import {currentLocale} from '../i18n/core'
import {t} from './astra-text'
import {openMessenger} from './messenger-state'
import {useFeedback} from './feedback'
import {Pilot} from './pilot'
import {clockText,dateText,openLink,send,State,uid,useAction,useLoad} from './tools'
import {Dialogue} from './journey-chat'
import {BadgeIcon} from './pilot'
import {Badges,Discoveries,Tree} from './journey-skills'
import './journey.css'

export const panes={talk:MessageCircle,tree:Route,missions:Gift,badges:Orbit,events:Clock3}
type Pane=keyof typeof panes
export type PilotUI={
  s:Journey;busy:boolean;problem:string;
  run:(command:JourneyAction,revision?:number,nonce?:string)=>Promise<Journey|undefined>
  visit:(key:Pane)=>void
}
export function Portrait({s,joy=false}:{s:Journey;joy?:boolean}){
  return <div className="aj-pilot">
    <Pilot pilot={s.pet.pilot} alive joy={joy} level={s.pet.progress.level}/>
    {s.quest.badge!==null&&<BadgeIcon id={s.quest.badge}/>}
  </div>
}
function Events({s}:PilotUI){
  const labels={approved:'approvedPlan',paused:'paused',resumed:'resumed',finished:'finished',released:'released',
    booked:'booked',reward:'reward',enabled:'enabled',disabled:'disabled'} as const
  return <section className="ym-card ym-stack aj-log">
    <h2 className="ym-row"><BookOpen size={19}/>{t('events')}</h2>
    {!s.log.length&&<p>{t('emptyEvents')}</p>}
    {s.log.map((event,i)=>{
      const talent=s.skills.find(p=>p.id===event.kind)
      const label=event.kind in labels?t(labels[event.kind as keyof typeof labels]):talent?.title
      const info=event.kind==='reward'?s.quest.collection.find(b=>String(b.id)===event.value)?.title:
        event.kind==='booked'||event.kind==='pace'||event.kind==='focus'||event.kind==='adaptive'?event.value:s.skills.find(p=>p.id===event.value)?.title
      return <div key={event.time+i}>
        <span><Sparkles size={16}/><b>{label}</b>{info&&<small>{info}</small>}</span>
        <time dateTime={event.time}>{dateText(event.time)} · {clockText(event.time)}</time>
      </div>
    })}
  </section>
}
export function Workspace({snapshot,pane,home,profile}:{snapshot:Journey;pane:string|null;profile?:boolean;home?:(ctx:PilotUI)=>ReactNode}){
  const action=useAction()
  const [last,store]=useState<Journey>()
  const s=last&&last.revision>snapshot.revision?last:snapshot
  const {cue}=useFeedback()
  const [local,select]=useState<{url:string|null;selected:Pane}>()
  const active:Pane=local?.url===pane?local.selected:pane&&Object.hasOwn(panes,pane)?pane as Pane:'talk'
  const visit=(key:Pane)=>{
    if(profile){
      if(key==='talk')openMessenger({assistant:true})
      else openLink('/crm?view=profile&pane='+key)
      return
    }
    if(home){openLink(assistantChat+'&pane='+key);return}select({url:pane,selected:key});cue('tap')}
  const run:PilotUI['run']=async(command,revision=s.revision,nonce=uid())=>{
    let updated:Journey|undefined
    await action.run(async()=>{
      updated=await send<Journey>(assistantPath,{...command,lang:currentLocale(),revision,nonce})
      store(updated)
    },'',command.action==='sync'?undefined:command.action==='talk'?'sent':command.action==='claim'?'done':'saved')
    return updated
  }
  const previous=useRef<number|undefined>(undefined)
  const sync=useEffectEvent(()=>void run({action:'sync'}))
  useEffect(()=>{
    if(!s.needsSync||action.busy||previous.current===s.revision)return
    previous.current=s.revision
    sync()
  },[s.needsSync,s.revision,action.busy])
  const ctx={s,busy:action.busy,problem:action.error,run,visit}
  if(home)return <>{action.feedback}{home(ctx)}</>
  return <div className="aj" data-pane={active}>
    {active!=='talk'&&<nav className="aj-tabs" aria-label={t('journeyTitle')}>
      {(Object.keys(panes) as Pane[]).map(key=>{
        const Icon=panes[key]
        return <button key={key} type="button" data-aj-tab={key} aria-current={key===active?'page':undefined}
          onClick={()=>visit(key)}><Icon size={17}/>{t(key)}
          {key==='missions'&&!s.quest.claimed&&s.quest.choices.some(m=>m.value>=m.threshold)&&<i/>}
        </button>
      })}
    </nav>}
    {action.feedback}
    {s.needsSync&&!action.busy&&action.error&&<button className="ym-btn" onClick={()=>void run({action:'sync'})}>{t('retry')}</button>}
    {!profile&&<div hidden={active!=='talk'}><Dialogue {...ctx} visible={active==='talk'} key={pane==='autopilot'?'autopilot':'talk'} pilotOnly={pane==='autopilot'}/></div>}
    {active==='tree'&&<Tree {...ctx}/>}
    {active==='missions'&&<Discoveries {...ctx}/>}
    {active==='badges'&&<Badges {...ctx}/>}
    {active==='events'&&<Events {...ctx}/>}
  </div>
}
export function JourneyInProfile({pane}:{pane:string}){
  return <JourneyView pane={pane} profile/>
}
export default function JourneyView({pane,profile}:{pane:string|null;profile?:boolean}){
  const query=useLoad<Journey>({path:assistantPath,language:currentLocale()},15000)
  return <><State query={query}/>
    {query.data&&<Workspace snapshot={query.data} pane={pane} key={query.data.member} profile={profile}/>}</>
}
