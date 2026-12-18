'use client'
import type {GuidedTask} from '../../lib/guide'
import {t} from './astra-text'
import {assistantChat,standingsPath} from '../../lib/assistant'
import {openMessenger} from './messenger-state'
import {Reward} from './grade'
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {ArrowUpRight,CheckCircle2,Orbit,Sparkles,Timer,TimerOff,Trophy} from 'lucide-react'
import {ui} from '../i18n/interface'
import {useFeedback} from './feedback'
import type {CompanionState} from '../../server/team/astra'
import {dateText,Modal,openLink,readError,send,team,useLoad} from './tools'
import {WorkMenuButton} from '../work-menu/context'
import {Pilot} from './pilot'

type Query=ReturnType<typeof useLoad<CompanionState>>
type Task=CompanionState['next'][number]
type Shared={query:Query;member:string;busy:boolean;linked:boolean;focus:(id:string|null,minutes?:number)=>Promise<void>}
const Astra=createContext<Shared|null>(null)
export const useAstra=()=>useContext(Astra)!
export function AstraProvider({member,linked,children}:{member:string;linked:boolean;children:ReactNode}){
  const query=useLoad<CompanionState>(team+'companion',30000)
  const {data,at,retry}=query
  const {notify,reward}=useFeedback()
  const channel=useRef<BroadcastChannel|null>(null)
  useEffect(()=>{
    const bus=typeof BroadcastChannel==='function'?new BroadcastChannel('ym:companion:'+member):null
    channel.current=bus
    if(bus)bus.onmessage=event=>{if(event.data==='changed'&&!document.hidden)retry()}
    const sync=()=>bus?.postMessage('changed')
    window.addEventListener('bos-refresh',sync)
    return ()=>{window.removeEventListener('bos-refresh',sync);bus?.close();channel.current=null}
  },[member,retry])
  const previous=useRef<CompanionState['progress']|undefined>(undefined)
  const [busy,working]=useState(false)
  const lock=useRef(false)
  useEffect(()=>{
    const before=previous.current
    previous.current=data?.progress
    if(!data||!before||document.hidden||data.progress.xp<=before.xp||before.total!==data.progress.total)return
    const {pilot,progress}=data
    const title=pilot.name+'  +'+(progress.xp-before.xp)+' XP'
    reward(title+(progress.level>before.level?'  ·  '+ui('Новий рівень')+' '+progress.level:''))
  },[data,reward])
  const expiry=data?.focus&&at?at+(data.focus.until-data.serverTime):0
  useEffect(()=>{
    if(!expiry)return
    // The open focus window needs a shorter polling interval on unrelated
    // devices. Same-browser tabs simply invalidate on a signal without data.
    const sync=window.setInterval(()=>{if(!document.hidden)retry()},6500)
    const timer=window.setTimeout(()=>{
      if(!document.hidden)notify(ui('Час фокусу завершено'),'done')
      retry()
    },Math.max(0,expiry-Date.now())+100)
    return ()=>{window.clearTimeout(timer);window.clearInterval(sync)}
  },[expiry,notify,retry])
  async function focus(id:string|null,minutes=data?.minutes){
    if(!data||lock.current)return
    lock.current=true;working(true)
    try{
      await send(team+'companion',{action:'focus',task:id,minutes,revision:data.revision})
      channel.current?.postMessage('changed')
      notify(id?ui('Фокус увімкнено')+' · '+minutes+' '+ui('хв'):ui('Фокус зупинено'))
    }catch(e){notify(ui(readError(e)),'error')}
    finally{retry();lock.current=false;working(false)}
  }
  return <Astra.Provider value={{query,busy,member,linked,focus}}>{children}</Astra.Provider>
}

export const talkPath=assistantChat
export const profilePath='/crm?view=profile'
export const arenaPath=standingsPath
export const taskPath=(task:Pick<Task,'id'|'day'>)=>'/crm?view=plan&'+new URLSearchParams({entry:task.id,day:task.day})
export const asDue=(task:Pick<Task,'day'>,today:string)=>task.day===today?ui('Сьогодні'):(task.day<today?ui('Прострочено')+' · ':'')+dateText(task.day)
export function Countdown(){
  const {query:{data,at}}=useAstra()
  const [now,tick]=useState(()=>Date.now())
  useEffect(()=>{
    const timer=window.setInterval(()=>tick(Date.now()),1000)
    return ()=>window.clearInterval(timer)
  },[])
  if(!data?.focus||!at)return null
  const seconds=Math.max(0,Math.ceil((data.focus.until-data.serverTime-Math.max(0,now-at))/1000))
  return <bdi dir="ltr" className="ax-timer">{[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')}</bdi>
}
export function FocusChip(){
  const {query:{data},busy,focus}=useAstra()
  const [visible,show]=useState<number>()
  const {cue}=useFeedback()
  if(!data?.focus||!data.next[0])return null
  const open=visible===data.focus.until
  const task=data.next[0]
  return <>
    <button className="ax-running" title={ui('У фокусі')+' · '+task.title} aria-label={ui('У фокусі')+' · '+task.title}
      aria-haspopup="dialog" onClick={()=>{cue('menu');show(data.focus?.until)}}>
      <Pilot badge={data.badge} pilot={data.pilot} level={data.progress.level}/><Countdown/>
    </button>
    {open&&<Modal title={ui('У фокусі')} onClose={()=>show(undefined)} busy={busy}>
      <div className="ym-stack ax-current">
        <div className="ax-space"><OrbitField/><Pilot badge={data.badge} pilot={data.pilot} alive level={data.progress.level}/><Countdown/></div>
        <button className="ax-task-link" onClick={()=>{show(undefined);openLink(taskPath(task))}}><bdi>{task.title}</bdi><ArrowUpRight size={17}/></button>
        {task.step&&<small>{task.step}</small>}
        <button className="ym-btn" disabled={busy} onClick={()=>void focus(null).then(()=>show(undefined))}>
          <TimerOff size={16}/>{ui('Зупинити фокус')}</button>
      </div>
    </Modal>}
  </>
}
export function PilotBadge({name}:{name:string}){
  const {query:{data}}=useAstra()
  return <div className="ym-avatar ax-avatar">{data?<Pilot badge={data.badge} pilot={data.pilot} level={data.progress.level}/>:name.slice(0,1)}</div>
}
export function Level({progress}:{progress:CompanionState['progress']}){
  const {level,percent,xp,goal}=progress
  return <div className="ax-level">
    <div><b>{ui('Рівень')} {level}</b><bdi dir="ltr">{xp} / {goal} XP</bdi></div>
    <div className="ax-track"><i style={{width:percent+'%'}}/></div>
  </div>
}
export function OrbitField(){
  return <div className="ax-veil" aria-hidden="true"><div className="ax-orbits"><i/><i/><i/></div></div>
}
export function Copilot({joy=false,sad=false,planned,assistant}:{joy?:boolean;sad?:boolean;planned?:GuidedTask|null;assistant?:{label:string;open:()=>void}}={}){
  const {query:{data},busy,focus}=useAstra()
  if(!data)return null
  const task=data.focus||planned===undefined?data.next[0]:planned
  const {pilot,progress}=data
  const open=()=>!task&&assistant?assistant.open():openLink(task?taskPath(task):'/crm?view=plan')
  const profile=()=>openLink(profilePath)
  const arena=()=>openLink(arenaPath)
  const journey=()=>openMessenger({assistant:true})
  const timer=()=>void focus(data.focus?null:task?.id??null)
  return <section className="ax-space ax-ribbon" data-work-record data-work-record-label={pilot.name}>
    <OrbitField/>
    <button className="ax-ribbon-pilot" data-record-hold="" data-work-jump="profile" onClick={profile} aria-label={ui('Мій міньйон')+' · '+pilot.name}>
      <Pilot pilot={pilot} badge={data.badge} level={progress.level} alive joy={joy} sad={sad}/>
      <div className="ax-info"><span><bdi>{pilot.name}</bdi><span>{t('assistName')}</span></span>
        <Level progress={progress}/></div>
    </button>
    <button className="ax-ribbon-task" onClick={open} data-record-hold="">
      <small>{data.focus?<><Timer size={14}/>{ui('У фокусі')} <Countdown/></>:task?<>{ui('Наступне завдання')} · {asDue(task,data.today)} <Reward item={task}/></>:assistant?t('gdApproved'):ui('Планер')}</small>
      <strong><bdi>{task?task.title:assistant?.label??ui('Запланувати завдання')}</bdi><ArrowUpRight size={15}/></strong>
      {task?.step&&<span><CheckCircle2 size={13}/><bdi>{task.step}</bdi></span>}
    </button>
    <div className="ax-ribbon-actions">
      {task&&<button className="ax-button ax-bright" disabled={busy} onClick={timer}>
        {data.focus?<><TimerOff size={16}/>{ui('Зупинити фокус')}</>:<><Timer size={16}/>{ui('Фокус')} · {data.minutes} {ui('хв')}</>}</button>}
      <button className="ax-button ax-talk" onClick={journey} data-work-jump="chat"><Sparkles size={16}/>{t('assistName')}</button>
      <WorkMenuButton record name={pilot.name} items={[
        task&&{label:ui('Відкрити завдання'),icon:ArrowUpRight,run:open},
        task&&!busy&&{label:ui(data.focus?'Зупинити фокус':'Почати фокус'),icon:Timer,run:timer},
        assistant&&{label:assistant.label,icon:Orbit,run:assistant.open},
        {label:t('assistName'),icon:Sparkles,run:journey},
        {label:ui('Гілки розвитку'),icon:Sparkles,run:()=>openLink(talkPath+'&pane=tree')},
        {label:ui('Мій профіль'),icon:Orbit,run:profile},
        {label:t('sprintRank'),icon:Trophy,run:arena},
      ]}/>
    </div>
  </section>
}
