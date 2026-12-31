import {deskFetch} from './desk-fetch'
import {useEffect,useRef,useState} from 'react'
import {activityPath,activityArea} from './activity-tool.mjs'
import {watchReads} from './refresh-loop'
import {workNotice} from './workspace-sync'
import type {WorkEvent} from '../components/work-activity'
export type Minutes=15|60|480|1440
export type Place='plan'|'sales'|'finance'|'traffic'|'workspace'|'dot'
type Numbers<T extends string>=Record<T,number>
export type WorkTotals={scope:'team'|'mine';minutes:Minutes;status:'verified';at:number;total:number;participants:number;
  places:Numbers<Place>;kinds:Numbers<'agent'|'committed'|'navigation'|'declared'>}
export type Position={place:Place;at:number;seq:number;kind:keyof WorkTotals['kinds'];standards?:boolean}
type Marker={person:string;area:Place;at:number;seq:number;kind:Position['kind'];standards?:boolean}
export type Check={source:'chatgpt'|'codex';at:number;minutes:Minutes;total:number;participants:number}
export type PulseData={filter?:string;check?:Check;viewer:string;ceiling:number;offset:number;totals:WorkTotals;recent:WorkEvent[];positions:Map<string,Position>}
const seats=['plan','sales','finance','traffic','workspace','dot']
const types=['agent','committed','navigation','declared']
const valid=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const add=(counts:Numbers<string>,keys:string[])=>!!counts&&keys.every(name=>valid(counts[name]))?
  keys.reduce((sum,key)=>sum+counts[key],0):-1
export const placeOf=(entry:WorkEvent)=>activityArea(entry.event) as Place
export function totalsMatch(v:WorkTotals,minutes:number,team:boolean){
  return v?.status==='verified'&&v.scope===(team?'team':'mine')&&valid(v.at)&&valid(v.total)&&valid(v.participants)&&
    v.participants<=v.total&&v.minutes===minutes&&add(v.places,seats)===v.total&&add(v.kinds,types)===v.total
}
// Never transmit replay identities to the plugin. Only the authenticated
// screen can obtain this bounded window through the office replay permission.
type WindowBody={check?:Check;viewer:string;frame:WorkEvent[];totals:WorkTotals;positions?:Marker[];team?:boolean;ceiling:number}
async function requestWindow(body:object,signal:AbortSignal):Promise<WindowBody>{
  const res=await deskFetch(activityPath,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    referrerPolicy:'no-referrer',signal,headers:{'Content-Type':'application/json','X-bOS':'7'},body:JSON.stringify(body)})
  if(!res.ok||!res.headers.get('Content-Type')?.startsWith('application/json'))throw Error('offline')
  return res.json()
}
export type Direction='earlier'|'later'
const before=(a:WorkEvent,b:WorkEvent)=>a.at<b.at||a.at===b.at&&a.seq<b.seq
function validate(frame:WorkEvent[],totals:WorkTotals,ceiling:number,offset:number){
  const from=totals.at-totals.minutes*60000,end=totals.at+1
  if(!Array.isArray(frame)||frame.length!==Math.min(totals.total-offset,12)||!frame.every((e,i)=>
    valid(e.at)&&e.at>=from&&e.at<end&&valid(e.seq)&&e.seq>0&&e.seq<=ceiling&&(!i||before(frame[i-1],e))&&
    typeof e.person==='string'&&typeof e.event==='string'&&(totals.scope==='team'||e.mine===true)&&
    ['app','server','declared'].includes(e.source)))throw Error('scope')
}
export async function nextWindow(page:PulseData,direction:Direction,signal:AbortSignal){
  const {recent,viewer,ceiling,totals}=page
  const older=direction==='earlier'
  const offset=page.offset+(older?12:-12)
  if(offset<0||offset>=totals.total)throw Error('range')
  const edge=recent[older?recent.length-1:0]
  const reply=await requestWindow({view:'page',filter:page.filter||undefined,direction,minutes:totals.minutes,at:totals.at,
    viewer,ceiling,time:edge.at,seq:edge.seq},signal)
  if(reply.viewer!==viewer||reply.team!==(totals.scope==='team'))throw Error('scope')
  validate(reply.frame,totals,ceiling,offset)
  if(!reply.frame.every(e=>older?before(e,edge):before(edge,e)))throw Error('order')
  return {...page,offset,recent:reply.frame.reverse()}
}
export async function readPulse(team:boolean,minutes:Minutes,signal:AbortSignal,filter?:string){
  const {totals,frame,positions:markers,viewer,ceiling,check}=await requestWindow({minutes,view:'scene',filter:filter||undefined},signal)
  if(!totalsMatch(totals,minutes,team)||typeof viewer!=='string'||!viewer||!valid(ceiling))throw Error('scope')
  validate(frame,totals,ceiling,0)
  const positions=new Map<string,Position>()
  // A sparse 24h period can span many people. Use only actual camera events
  // observed recently, never infer online presence from a directory entry.
  if(markers!==undefined){
    if(!team||!Array.isArray(markers)||markers.length>Math.min(96,totals.participants))throw Error('scope')
    for(const entry of markers){
      if(!entry||typeof entry.person!=='string'||positions.has(entry.person)||entry.person.startsWith('inactive-')||
        !valid(entry.at)||entry.at<totals.at-120000||entry.at>totals.at||!valid(entry.seq)||!types.includes(entry.kind)||
        !seats.includes(entry.area)||entry.standards!==undefined&&(entry.standards!==true||entry.area!=='workspace'))throw Error('scope')
      positions.set(entry.person,{place:entry.area,seq:entry.seq,at:entry.at,kind:entry.kind,standards:entry.standards})
    }
  }else for(const item of frame)if(item.at>=totals.at-120000&&!item.person.startsWith('inactive-')){
    const kind=item.event.startsWith('agent.')?'agent':item.source==='declared'?'declared':item.source==='server'?'committed':'navigation'
    positions.set(item.person,{place:placeOf(item),at:item.at,seq:item.seq,kind,standards:item.event==='standards.open'})
  }
  // A report covers its own time window, not the current replay or person.
  // Never infer that a particular chat has already displayed a notification.
  if(check!==undefined&&(filter||!check||Object.keys(check).length!==5||!['codex','chatgpt'].includes(check.source)||
    !valid(check.at)||check.at>totals.at||check.at<totals.at-90000||![15,60,480,1440].includes(check.minutes)||
    !valid(check.total)||!valid(check.participants)||check.participants>check.total||!team&&check.participants>1))throw Error('scope')
  return {filter,viewer,ceiling,offset:0,totals,recent:frame.reverse(),positions,check}
}
type Source={key:string;data?:PulseData;error?:boolean}
export function useWorkPulse(active:boolean,identity:string|undefined,team:boolean,minutes:Minutes=60,filter?:string){
  const [value,set]=useState<Source>()
  const latest=useRef(()=>{})
  const scope=identity+'/'+team+'/'+minutes+'/'+(filter||'')
  useEffect(()=>{
    if(!active||!identity)return
    let failures=0,previous=0,burst=0
    const handle=watchReads(async outer=>{
      const signal=AbortSignal.any([outer,AbortSignal.timeout(12000)])
      try{
        const time=performance.now()
        // Render the first changes immediately. Coalesce only sustained
        // bursts, including multiple open tabs for the same membership.
        burst=time-previous<1600?burst+1:0
        const wait=previous?Math.max(0,(burst<5?140:1250)-time+previous):0
        if(wait)await new Promise<void>(resolve=>{
          const timer=setTimeout(resolve,wait)
          signal.addEventListener('abort',()=>{clearTimeout(timer);resolve()},{once:true})
        })
        signal.throwIfAborted()
        previous=performance.now()
        const data=await readPulse(team,minutes,signal,filter)
        if(!signal.aborted){failures=0;set({key:scope,data})}
      }catch{if(!outer.aborted){failures++;set({key:scope,error:true})}}
    },()=>failures?Math.min(60000,3000*2**Math.min(4,failures)):30000,
    {online:true,focus:true,refreshEvent:workNotice,trailingDelay:45,paused:()=>set(undefined)})
    latest.current=handle.refresh
    return ()=>{latest.current=()=>{};handle.stop()}
  },[active,identity,minutes,team,scope,filter])
  const result=active&&identity&&value?.key===scope?value:undefined
  return {data:result?.data,unavailable:!!result?.error,retry:()=>latest.current()}
}
export type WorkPulse=ReturnType<typeof useWorkPulse>
