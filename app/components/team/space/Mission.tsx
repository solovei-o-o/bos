import {useEffect,useId,useRef,useState,type RefObject} from 'react'
import {ArrowUpRight,Bell,ChevronLeft,ChevronRight,Orbit,Route,X} from 'lucide-react'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'
import {words} from '../../../lib/journey'
import type {Page} from '../../../lib/team-navigation'
import type {AlertSignal} from '../alerts'
import {useAstra} from '../companion'
import {quiet,useFeedback} from '../feedback'
import {seatFor} from './Directory'
import type {Place} from './catalogue'
import type {Stage} from './stage'
import type {Shape} from './layout'
import type {Artifact,Interaction} from './artifacts'
import './mission.css'

type Cue=AlertSignal&{seat:number;area:string}
const deskTools:Partial<Record<Shape,Artifact>>={tasks:'task',ledger:'cost',agenda:'calendar',team:'message',sales:'lead',traffic:'chart',notes:'book',links:'queue'}
type Props={alerts:AlertSignal[];pages:Page[];stops:Place[];read:(id?:string)=>void;levelUp:()=>void;
  api:RefObject<Stage|undefined>;ready:string;busy:boolean;pulse:string;selected:number;route:(index:number)=>void;collapse:()=>void}
export function destinations(alerts:AlertSignal[],pages:Page[],stops:Place[]){
  const seats=stops.map(()=>0)
  const queue:Cue[]=[]
  for(const a of alerts){
    const page=pages.find(p=>p.id===a.page)
    if(!page)continue
    const seat=seatFor(page,stops)
    if(seats[seat]===undefined)continue
    seats[seat]=Math.max(seats[seat],a.urgent?2:1)
    queue.push({...a,seat,area:ui(page.name)})
  }
  return {seats,queue}
}
// No second inbox or notification transport. These cues cannot invoke a
// command, change the reader's selection, or mark anything read on arrival.
export function Mission({alerts,pages,stops,read,levelUp,api,ready,busy,pulse,selected,route,collapse}:Props){
  const {query}=useAstra(),{device,cue}=useFeedback()
  const data=query.error?undefined:query.data
  const p=data?.progress
  const {seats,queue}=destinations(alerts,pages,stops)
  const {dir,locale}=useI18n(),w=words(locale)
  const [unfold,show]=useState(false),[cursor,choose]=useState<string>()
  const index=Math.max(0,queue.findIndex(e=>e.id===cursor)),item=queue[index]
  const [arrival,setArrival]=useState<string>()
  const seen=useRef<Set<string>|null>(null)
  const button=useRef<HTMLButtonElement>(null),pane=useRef<HTMLDivElement>(null),id=useId()
  const silent=quiet(device)||busy||!!data?.focus
  const alertKey=JSON.stringify(alerts.map(a=>a.id))
  useEffect(()=>{
    const fresh=alerts.find(a=>!seen.current?.has(a.id))
    if(seen.current&&fresh&&!silent&&!unfold&&!document.hidden)setArrival(fresh.id)
    seen.current=new Set(alerts.map(a=>a.id))
  },[alertKey])
  useEffect(()=>{
    if(!arrival)return
    const timer=setTimeout(()=>setArrival(undefined),5100)
    return ()=>clearTimeout(timer)
  },[arrival])
  useEffect(()=>{setArrival(undefined)},[selected,silent])
  const destination=unfold?item:silent?undefined:queue.find(c=>c.id===arrival)
  const mood=destination?.seat
  const mark=seats.join('')
  const shape=stops[mood??selected]?.shape
  const thread=busy||['checking','waiting','finished','stopped'].includes(pulse)
  const artifact:Artifact|undefined=destination?'message':thread?undefined:pulse==='queued'?'queue':pulse==='answered'?'reply':deskTools[shape]
  const interaction:Interaction|undefined=destination?'arrived':thread?'thread':pulse==='queued'?'queued':pulse==='answered'?'arrived':artifact?'inspect':undefined
  useEffect(()=>{
    api.current?.mission({skin:data?.pilot.skin,color:data?.pilot.color,level:p?.level,xp:p?.xp,
      signals:seats,destination:mood,focus:!!data?.focus,artifact,interaction})
  },[api,ready,mark,mood,p?.level,p?.xp,data?.pilot.skin,data?.pilot.color,!!data?.focus,artifact,interaction])
  function hide(){
    show(false)
    button.current?.focus({preventScroll:true})
  }
  useEffect(()=>{
    if(!unfold)return
    const dismiss=(e:PointerEvent|FocusEvent)=>{
      if(e.target instanceof Node&&!pane.current?.contains(e.target)&&!button.current?.contains(e.target))show(false)
    }
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();hide()}
    }
    document.addEventListener('pointerdown',dismiss,true)
    document.addEventListener('focusin',dismiss,true)
    document.addEventListener('keydown',key,true)
    return ()=>{
      document.removeEventListener('pointerdown',dismiss,true)
      document.removeEventListener('focusin',dismiss,true)
      document.removeEventListener('keydown',key,true)
    }
  },[unfold])
  const toggle=()=>{
    if(unfold){hide();return}
    const initial=queue.find(a=>a.seat===selected)??queue[0]
    choose(initial?.id);setArrival(undefined);show(true);cue('menu')
    requestAnimationFrame(()=>pane.current?.focus({preventScroll:true}))
  }
  const jump=(n:number)=>{
    const target=queue[(index+n+queue.length)%queue.length]
    if(target){choose(target.id);cue('tap')}
  }
  const Back=dir==='rtl'?ChevronRight:ChevronLeft,Forward=dir==='rtl'?ChevronLeft:ChevronRight
  const title=w('Мій помічник і сповіщення','Мой помощник и уведомления','My companion and alerts','העוזר שלי והתראות')
  const skill=w('Гілки розвитку','Ветки развития','Skill tree','עץ היכולות')
  const more=w('Усі сповіщення','Все уведомления','All alerts','כל ההתראות')
  const count=queue.length
  return <>
    <button ref={button} type="button" className="bm-rank" data-present={!!arrival&&!silent||undefined}
      aria-label={title+' · '+count+(p?' · '+ui('Рівень')+' '+p.level:'')} title={title}
      aria-expanded={unfold} aria-controls={unfold?id:undefined} onClick={toggle}>
      <i style={{'--progress':(p?.percent??0)+'%'} as React.CSSProperties}><Orbit/></i>
      {p&&<bdi dir="ltr">{p.level}</bdi>}{count>0&&<em>{count}</em>}
    </button>
    {unfold&&<div id={id} role="region" aria-label={title} className="bm-route" ref={pane} tabIndex={-1}
      onKeyDown={e=>{if(count>1&&['ArrowRight','ArrowLeft'].includes(e.key)){jump((e.key==='ArrowRight')===(dir!=='rtl')?1:-1);e.preventDefault();e.stopPropagation()}}}>
      <header><b>{data?.pilot.name??'Dot'}</b>
        {p&&<small>{ui('Рівень')} {p.level} · <bdi dir="ltr">{p.xp}/{p.goal} XP</bdi></small>}
        <button type="button" aria-label={ui('Закрити')} onClick={hide}><X/></button>
      </header>
      {p&&<progress value={p.xp} max={p.goal}/>}
      {item?<div className="bm-alert">
        {count>1&&<button type="button" aria-label={w('Попереднє сповіщення','Предыдущее уведомление','Previous alert','התראה קודמת')} onClick={()=>jump(-1)}><Back/></button>}
        <button type="button" data-alert-open onClick={()=>{hide();collapse();read(item.id)}}>
          <span aria-live="polite"><small>{item.area} · <bdi dir="ltr">{index+1}/{count}</bdi></small><b>{item.label}</b></span><ArrowUpRight/>
        </button>
        {count>1&&<button type="button" aria-label={w('Наступне сповіщення','Следующее уведомление','Next alert','התראה הבאה')} onClick={()=>jump(1)}><Forward/></button>}
      </div>:<p>{w('Непрочитаних сповіщень немає','Нет непрочитанных уведомлений','All caught up','אין התראות שלא נקראו')}</p>}
      <footer>
        <button type="button" title={more} aria-label={more} onClick={()=>{hide();collapse();read()}}><Bell/></button>
        {item&&<button type="button" data-alert-locate onClick={()=>{hide();route(item.seat)}}>{w('Показати в 3D','Показать в 3D','Locate in 3D','איתור בתלת ממד')}</button>}
        {pages.some(p=>p.id==='profile')&&<button type="button" data-mastery onClick={()=>{hide();collapse();levelUp()}}><Route/>{skill}</button>}
      </footer>
    </div>}
  </>
}
