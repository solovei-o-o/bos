import {callbackInstants,clientWall} from './callback-time.ts'

// 0 = Sunday, in America/Los_Angeles. A shift belongs to the day it starts.
export type ShiftDay = {day:number; start:string; end:string}
export type ShiftPlan = {days:ShiftDay[]; graceMinutes:number; revision:number}
export type PlannedWindow = {plannedStart:string; plannedEnd:string; dueAt:string}
export const dayOrder=[1,2,3,4,5,6,0] as const
const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))

export function validSchedule(days:ShiftDay[]){
  const taken=new Set<number>()
  const ranges=days.map(({day,start,end})=>{
    const from=day*1440+minute(start)
    return {from,to:day*1440+minute(end)+(end<start?1440:0),day}
  }).sort((a,b)=>a.from-b.from)
  return ranges.every(({from,to,day},i)=>{
    if(taken.has(day))return false
    taken.add(day)
    return to>from && to<=(ranges[i+1]?.from??ranges[0].from+7*1440)
  })
}

const shiftDay=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)
function resolve(date:string,hhmm:string,last:boolean){
  let choices=callbackInstants(date+'T'+hhmm)
  // The spring-forward gap in Los Angeles has no 02:xx. Use its first valid
  // instant. During fall-back choose the earliest start and latest end.
  if(!choices.length&&hhmm.startsWith('02:'))choices=callbackInstants(date+'T03:00')
  return choices[last?choices.length-1:0]
}
export function shiftWindow(plan:ShiftPlan,at:string):PlannedWindow|null{
  const day=clientWall(at).slice(0,10)
  const now=Date.parse(at)
  if(!day||!Number.isFinite(now))return null
  for(const offset of [-1,0]){
    const date=shiftDay(day,offset)
    const def=plan.days.find(d=>d.day===new Date(date+'T12:00:00Z').getUTCDay())
    if(!def)continue
    const {start,end}=def
    const plannedStart=resolve(date,start,false)
    const plannedEnd=resolve(end<start?shiftDay(date,1):date,end,true)
    if(!plannedStart||!plannedEnd||plannedEnd<=plannedStart||now>=Date.parse(plannedEnd))continue
    return {plannedStart,plannedEnd,dueAt:new Date(Date.parse(plannedEnd)+plan.graceMinutes*60000).toISOString()}
  }
  return null
}
