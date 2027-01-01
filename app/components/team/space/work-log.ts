// The mini view in Dot and the full-screen office must use exactly the
// same map, replay order, permission filters, and action types.
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {BookOpen,ChartNoAxesCombined,ClipboardCheck,Cloud,Inbox,MessagesSquare,Sparkles,Wallet} from 'lucide-react'
import type {words} from '../../../lib/journey'
import type {Shape} from './layout'
import type {WorkEvent} from '../../work-activity'
import type {Area} from './activity'
import type {Snapshot} from './cloud'
import type {Artifact,Interaction} from './artifacts'
import {useWorkPulse,placeOf,nextWindow,type Direction,type Minutes,type Place,type PulseData,type Position} from '../../../lib/work-pulse'

export function zones(role:Snapshot['user']['role'],w:ReturnType<typeof words>,enabled?:string[]){
  const traffic=role==='owner'||role==='buyer'
  const finance=role==='owner'||role==='finance'
  const desk=(id:Area,shape:Shape,name:string,Icon:typeof Cloud)=>({id,shape,name,Icon})
  const standards=desk('standards','notes',w('Стандарти','Стандарты','Standards','נהלים'),BookOpen)
  return [desk('dot','nucleus','Dot',Sparkles),
    desk('plan','tasks',w('Завдання','Задачи','Tasks','משימות'),ClipboardCheck),
    desk('team','team',w('Команда','Команда','Team','צוות'),MessagesSquare),
    ...(traffic?[desk('traffic','traffic',w('Трафік','Трафик','Traffic','תנועה'),ChartNoAxesCombined)]:[standards]),
    ...(role==='owner'?[desk('leads','sales',w('Заявки','Заявки','Leads','פניות'),Inbox)]:[]),
    finance?desk('finance','ledger',w('Фінанси','Финансы','Finance','כספים'),Wallet):
      desk('expenses','ledger',w('Витрати','Расходы','Expenses','הוצאות'),Wallet),
    ...(traffic?[standards]:[])].filter(r=>!enabled||r.id==='dot'||enabled.includes(r.id))
}

export const periods:Minutes[]=[15,60,480,1440]
export function station(place:Place,available:Area[]):Area{
  const area:Area=place==='workspace'?'team':place==='sales'?'leads':place==='finance'&&!available.includes('finance')?'expenses':place
  return available.includes(area)?area:available.includes('team')?'team':'dot'
}
// Keep the room page as the source of truth when it is open. At the
// overview scale prefer the performer and the most recent visible coworkers.
// Keep the original order when everyone fits to avoid moving click targets.
export function onStage<T>(list:T[],id:(item:T)=>string,pulse?:PulseData,replay?:WorkEvent){
  if(list.length<=6)return list
  const rank=(item:T)=>replay?.person===id(item)?Number.MAX_SAFE_INTEGER:pulse?.positions.get(id(item))?.at??0
  const draw=new Set([...list].sort((a,b)=>rank(b)-rank(a)).slice(0,6))
  return list.filter(item=>draw.has(item))
}
export function activitySlot(position:Position,available:Area[]){
  return position.standards&&available.includes('standards')?'standards':station(position.place,available)
}
export function workSignal(pulse:PulseData|undefined,user:string){
  const point=pulse?.positions.get(user)
  if(!pulse||!point||pulse.totals.at-point.at>6500)return
  return {seq:point.seq,kind:point.kind}
}
export function activityVisit(e:WorkEvent,available:Area[]){
  const area=e.event==='standards.open'&&available.includes('standards')?'standards':station(placeOf(e),available)
  const queued=e.event==='agent.received'||e.event==='agent.queued'
  const object:Artifact=area==='standards'?'book':area==='plan'?(e.event==='calendar.open'?'calendar':'task'):area==='leads'?'lead':
    area==='finance'||area==='expenses'?'cost':area==='traffic'?'chart':area==='dot'?(queued?'queue':'reply'):'message'
  const mode:Interaction=e.event==='agent.queued'?'queued':e.event==='agent.failed'?'error':
    e.event.startsWith('agent.observe.')||e.event==='agent.collect'||queued?'fetch':
    e.event==='agent.assignment.review'||e.event==='agent.delegated'||e.event==='erp.studio.submit'?'review':
    e.event==='agent.model'||e.event==='agent.synthesize'?'compose':
    e.event==='erp.run.stopped'||e.event==='erp.run.paused'||e.event==='erp.studio.test'?'inspect':
    e.event==='agent.check'?'verified':
    e.event.startsWith('agent.')?'arrived':e.source==='server'?'confirmed':'inspect'
  return {area,object,mode,pulse:'replay'}
}
type Player={data:PulseData;index:number;playing:boolean;scope:string}
type Peer={id:string;name:string;role:string;active:boolean}
export function useWorkLog(enabled:boolean,user:string|undefined,team:boolean,expanded=false,people:Peer[]=[],channel?:string,watchMap=false){
  const [period,move]=useState<Minutes>(60)
  const [fixed,pin]=useState<string>()
  const range=(minutes:Minutes)=>{pin(channel);move(minutes)}
  const [open,display]=useState(()=>expanded||new URL(location.href).searchParams.get('panel')==='activity')
  const [frozen,lock]=useState<Player>()
  const [picked,select]=useState<{value:string;by?:string}>({value:''})
  const options=team?people.filter(p=>p.active&&p.role!=='owner').map(p=>({value:p.id,label:p.name})):[]
  const current=picked.by===user?picked.value:''
  const selected=options.find(p=>p.value===current)
  const filter=current==='agent'||(team&&current==='@owner')||selected?current:''
  // Changing accounts, losing the owner role or retiring a member drops the selection.
  useLayoutEffect(()=>{if(picked.value!==filter)select({value:''})},[picked.value,filter])
  const live=useWorkPulse(enabled,user,team,period,filter)
  const scope=user+'/'+team+'/'+period+'/'+filter
  const [waiting,setWait]=useState(false),[error,fail]=useState<Direction>()
  const pending=useRef<AbortController|undefined>(undefined)
  // Freeze one page, never a copy of the complete journal. A revoked seat,
  // hidden panel or new time range discards it and any in-flight history.
  const playing=live.data&&open&&frozen?.scope===scope&&frozen.data.viewer===live.data.viewer?frozen:undefined
  const scene=playing?.data??live.data
  const replay=playing?.data.recent[playing.index]
  // These are private reads of this member's journal, not proof that a
  // specific chat received a reply. Only follow new reads on the linked
  // overview. Never retime a replay, a filtered view or a manual range.
  const baseline=useRef<{viewer:string;channel:string;at:number}|undefined>(undefined)
  const [notice,announce]=useState<number>()
  const data=live.data
  const report=data?.check
  useLayoutEffect(()=>{
    if(!channel||(!open&&!watchMap)||filter||playing||!enabled){
      baseline.current=undefined
      announce(undefined)
      return
    }
    if(!data)return
    const cursor=baseline.current
    if(!cursor||cursor.channel!==channel||cursor.viewer!==data.viewer){
      baseline.current={viewer:data.viewer,channel,at:data.totals.at}
      announce(undefined)
      return
    }
    if(!report||report.at<=cursor.at)return
    cursor.at=report.at
    if(data.totals.at-report.at>6000||fixed===channel||document.hidden)return
    announce(report.at)
    if(report.minutes!==period)move(report.minutes)
  },[channel,enabled,open,watchMap,filter,playing,fixed,period,data,report])
  useEffect(()=>{
    if(notice===undefined)return
    const id=window.setTimeout(()=>announce(undefined),4300)
    return ()=>window.clearTimeout(id)
  },[notice])
  const reading=report&&report.at===notice&&report.minutes===period?report:undefined
  function cancel(){
    pending.current?.abort()
    pending.current=undefined
    setWait(false)
    fail(undefined)
  }
  function resume(){cancel();lock(undefined)}
  useLayoutEffect(()=>{
    if(!live.data||!open||scope!==frozen?.scope||live.data.viewer!==frozen.data.viewer)resume()
  },[live.data?.viewer,open,scope,frozen?.scope,frozen?.data.viewer])
  useLayoutEffect(()=>()=>pending.current?.abort(),[])
  async function turn(direction:Direction,continuous=false){
    if(!open||!scene||pending.current)return
    if(direction==='earlier'?scene.offset+scene.recent.length>=scene.totals.total:!scene.offset)return
    const action=new AbortController()
    pending.current=action
    fail(undefined)
    setWait(true)
    lock({scope,data:scene,index:playing?.index??0,playing:false})
    try{
      const data=await nextWindow(scene,direction,AbortSignal.any([action.signal,AbortSignal.timeout(10000)]))
      if(action.signal.aborted)return
      const index=direction==='earlier'?0:data.recent.length-1
      lock({scope,data,index,playing:continuous&&index+data.offset>0})
    }catch{
      if(!action.signal.aborted){fail(direction);live.retry()}
    }finally{
      if(pending.current===action){pending.current=undefined;setWait(false)}
    }
  }
  useEffect(()=>{
    if(!playing?.playing)return
    const id=window.setTimeout(()=>{
      if(playing.index===0&&playing.data.offset){void turn('later',true);return}
      lock(current=>current!==playing?current:
        {...playing,index:Math.max(0,playing.index-1),playing:playing.index+playing.data.offset>1})
    },1950)
    return ()=>window.clearTimeout(id)
  },[playing])
  function jump(index:number,play=false){
    if(!scene?.recent[index])return
    cancel()
    lock({scope,data:scene,index,playing:play&&index+scene.offset>0})
  }
  function choose(value:string){resume();select({value,by:user})}
  return {open,display,period,range,live,scene,playing,replay,reading,jump,resume,turn,waiting,error,filter,options,team,selected,choose}
}
