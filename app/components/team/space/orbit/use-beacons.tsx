import {useLayoutEffect,useRef,useState} from 'react'
import {CheckCheck,MousePointer2,NotebookPen,Sparkles} from 'lucide-react'
import type {PulseData} from '../../../../lib/work-pulse'
import {placeOf} from '../../../../lib/work-pulse'
import type {WorkEvent} from '../../../work-activity'
import type {Area} from '../activity'

const icons={agent:Sparkles,declared:NotebookPen,update:CheckCheck,visit:MousePointer2}
type Light=keyof typeof icons
type Cue={light:Light;event:WorkEvent;until:number}
type Board=Partial<Record<Area,Cue>>
const freshness=6500
// Resolve by the event itself, not the actor's current seat. Never attribute a
// hidden room to the Team desk or report a hand-written note as a commit.
function roomOf(e:WorkEvent):Area|undefined{
  if(e.event==='agent.observe.people'||e.event==='agent.delegated'||e.event.startsWith('agent.assignment.'))return 'team'
  if(e.event==='team.open')return 'team'
  if(e.event==='standards.open')return 'standards'
  const room=placeOf(e)
  if(room==='workspace'||room==='finance')return
  return room==='sales'?'leads':room
}
function lightFor(e:WorkEvent):Light{
  if(e.source==='declared')return 'declared'
  if(e.event.startsWith('agent.'))return 'agent'
  return e.source==='server'?'update':'visit'
}
export function useBeacons(data:PulseData|undefined,enabled:boolean,context?:string){
  const [board,show]=useState<Board>({})
  const cursor=useRef<{viewer:string;seq:number;period:number;context?:string}|undefined>(undefined)
  useLayoutEffect(()=>{
    const reset=()=>{
      cursor.current=undefined
      show(previous=>Object.keys(previous).length?{}:previous)
    }
    if(!enabled)return
    document.addEventListener('visibilitychange',reset)
    return ()=>document.removeEventListener('visibilitychange',reset)
  },[enabled])
  useLayoutEffect(()=>{
    const previous=cursor.current
    const next=enabled&&data&&!data.offset&&!data.filter&&!document.hidden?
      {viewer:data.viewer,seq:data.ceiling,period:data.totals.minutes,context}:undefined
    cursor.current=next
    if(!next||!previous||!data||next.viewer!==previous.viewer||next.period!==previous.period||
      next.context!==previous.context||next.seq<previous.seq){
      show(old=>Object.keys(old).length?{}:old)
      return
    }
    if(next.seq===previous.seq)return
    const now=performance.now(),fresh:Board={}
    for(const entry of data.recent){
      const age=data.totals.at-entry.at
      if(entry.seq<=previous.seq||age<0||age>=freshness)continue
      const area=roomOf(entry)
      if(!area||fresh[area])continue
      fresh[area]={event:entry,light:lightFor(entry),until:now+freshness-age}
    }
    if(Object.keys(fresh).length)show(old=>({...old,...fresh}))
  },[enabled,context,data])
  useLayoutEffect(()=>{
    const active=Object.values(board)
    if(!active.length)return
    const first=Math.min(...active.map(c=>c.until))
    const id=window.setTimeout(()=>{
      const now=performance.now()
      show(old=>Object.fromEntries(Object.entries(old).filter(([,v])=>v.until>now)))
    },Math.max(1,first-performance.now()))
    return ()=>clearTimeout(id)
  },[board])
  return board
}
export function Beacon({cue}:{cue:Cue}){
  const Icon=icons[cue.light]
  return <i className="orbit-beacon" data-flash={cue.light} aria-hidden><Icon/></i>
}
