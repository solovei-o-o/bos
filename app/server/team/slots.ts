import {planningHours} from './rhythm.ts'
import {dayOffset,kyivDay} from '../../lib/team.ts'
import {focusLength,type Job,type Slot} from '../../lib/journey.ts'
import {defaultWeek,intervals,kyivMinutes,weekdayIndex,type Week,type WindowHours} from '../../lib/workday.ts'
import {workingParts,companyBreak} from '../../lib/rhythm.ts'
import {sha,type Team} from './access.ts'

const minute=60_000

const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
const iso=(ms:number)=>new Date(ms).toISOString()
const round=(ms:number)=>Math.ceil(ms/(5*minute))*5*minute
type Busy={starts:string;ends:string}
export const describeSlot=(slot:Slot)=>kyivDay(new Date(slot.starts))+' · '+time.format(Date.parse(slot.starts))+'–'+time.format(Date.parse(slot.ends))

// Deterministic, workspace-specific opaque meeting id. A completed booking
// cannot be duplicated by a second device, even outside the search period.
export function meetingId(t:Team,id:string){
  const v=sha(JSON.stringify(['astra:focus',t.workspace,t.key,id]))
  return v.slice(0,8)+'-'+v.slice(8,12)+'-8'+v.slice(13,16)+'-a'+v.slice(17,20)+'-'+v.slice(20,32)
}
const offset=(ms:number)=>(kyivMinutes(new Date(ms))-Math.floor(ms/minute)%1440+1440)%1440
// Intersect local hours with each UTC offset actually in effect on that
// date. This skips spring gaps and accepts both copies of a repeated hour.
export function workWindows(day:string,week:Week,pause?:number):WindowHours[]{
  const base=Date.parse(day+'T00:00:00Z')
  const i=weekdayIndex(day),windows=pause===undefined?intervals(week,i):workingParts(week,i,pause)
  if(!windows.length)return []
  const a=offset(base-6*60*minute),b=offset(base+18*60*minute)
  const begin=base-a*minute,end=base+(1440-b)*minute
  let lo=begin,hi=end
  if(a!==b){
    while(hi-lo>minute){
      const mid=lo+Math.floor((hi-lo)/(2*minute))*minute
      if(offset(mid)===a)lo=mid
      else hi=mid
    }
  }
  const ranges:WindowHours[]=[]
  for(const [first,last,zone] of [[begin,hi,a],[hi,end,b]]){
    for(const [s,e] of windows){
      const start=Math.max(first,base+(s-zone)*minute),stop=Math.min(last,base+(e-zone)*minute)
      if(start>=stop)continue
      const prior=ranges.at(-1)
      if(prior&&start===prior[1])prior[1]=stop
      else ranges.push([start,stop])
    }
  }
  return ranges
}
function openAt(begin:number,end:number,earliest:number,duration:number,unavailable:number[][]){
  let start=Math.max(earliest,begin)
  for(const [a,b] of unavailable){
    if(a>=start+duration)break
    if(b>start)start=round(b)
  }
  return start+duration<=end?start:null
}
export function focusToday(day:string,week:Week,busy:Busy[],minutes:number,from:number,pause=companyBreak):WindowHours|null{
  if(busy.length>1000)return null
  const conflicts=busy.map(b=>[Date.parse(b.starts),Date.parse(b.ends)]).sort((a,b)=>a[0]-b[0])
  for(const [begin,end] of workWindows(day,week,pause)){
    const start=openAt(begin,end,round(from+5*minute),minutes*minute,conflicts)
    if(start===null)continue
    const a=kyivMinutes(new Date(start)),b=kyivMinutes(new Date(start+minutes*minute))
    // A repeated DST hour is ambiguous without a date and offset. Never show
    // reversed times or an apparent duration that differs from the real one.
    if((b||1440)-a===minutes)return [a,b||1440]
  }
  return null
}
export function fitTasks(jobs:Job[],busy:Busy[],day:string,from:number,minutes:number,adaptive:boolean,owner:boolean,week=defaultWeek(owner),pause=companyBreak){
  const slots:Slot[]=[]
  const unavailable=busy.map(b=>[Date.parse(b.starts),Date.parse(b.ends)]).sort((a,b)=>a[0]-b[0])
  // Leave time for reviewing the proposed blocks and a short break between tasks.
  let earliest=round(from+10*minute)
  for(const job of jobs){
    const duration=minute*(adaptive?focusLength(job,day):minutes)
    let found=false
    dates:for(let i=0;i<14;i++){
      const date=dayOffset(day,i)
      if(date>job.day)break
      if(date<job.start)continue
      for(const [begin,end] of workWindows(date,week,pause)){
        const start=openAt(begin,end,earliest,duration,unavailable)
        if(start===null)continue
        slots.push({job:job.id,starts:iso(start),ends:iso(start+duration)})
        earliest=start+duration+5*minute
        found=true
        break dates
      }
    }
    if(!found)return []
  }
  return slots
}
export async function proposeSlots(t:Team,jobs:Job[],day:string,minutes:number,adaptive:boolean,week:Week,pause=companyBreak){
  const {workspace,key,db}=t
  const ids=JSON.stringify(jobs.map(j=>meetingId(t,j.id)))
  const [booked,busy]=await db.batch([
    db.prepare('SELECT 1 FROM lg_team_meetings WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?)) LIMIT 1')
      .bind(workspace,ids),
    db.prepare(`SELECT starts,ends FROM lg_team_meetings WHERE workspace_id=? AND ends>? AND starts<?
      AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?)) ORDER BY starts LIMIT 1001`)
      .bind(workspace,dayOffset(day,-1),dayOffset(day,14),key,key),
  ])
  if(booked.results.length)return null
  if(busy.results.length>1000)return []
  return fitTasks(jobs,busy.results as Busy[],day,Date.now(),minutes,adaptive,key==='@owner',week,pause)
}

// The same test runs as a condition of the notebook write. No calendar row is
// added if an intervening invite takes even one minute of any proposed slot.
export const freeAtCommit=`NOT EXISTS(
  SELECT 1 FROM json_each(?) slot JOIN lg_team_meetings m
  ON m.workspace_id=? AND (
    m.id=json_extract(slot.value,'$.id') OR
    (m.starts<json_extract(slot.value,'$.ends') AND m.ends>json_extract(slot.value,'$.starts')
      AND (m.member_id=? OR EXISTS(SELECT 1 FROM json_each(m.guests) WHERE value=?)))
  )
)`

// Private preparation. Read a bounded horizon against the active person's
// own schedule and existing calendar only. The guest never invokes this.
export async function customerSlots(t:Team,minutes:number){
  const {workspace,db,key}=t,now=Date.now(),day=kyivDay(new Date(now))
  const [{week,pause},busy]=await Promise.all([planningHours(t),db.prepare(
    `SELECT starts,ends FROM lg_team_meetings WHERE workspace_id=? AND ends>? AND starts<?
     AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?)) ORDER BY starts LIMIT 1001`)
    .bind(workspace,iso(now),dayOffset(day,15),key,key).all<Busy>()])
  await t.validate()
  if(busy.results.length>1000)return []
  const conflicts=busy.results.map(m=>[Date.parse(m.starts),Date.parse(m.ends)])
  const slots:string[]=[]
  for(let i=0;i<14&&slots.length<2;i++){
    for(const [first,last] of workWindows(dayOffset(day,i),week,pause)){
      const start=openAt(first,last,round(now+60*minute),minutes*minute,conflicts)
      if(start===null)continue
      const end=start+minutes*minute
      if((kyivMinutes(new Date(end))||1440)-kyivMinutes(new Date(start))!==minutes)continue
      slots.push(iso(start))
      break
    }
  }
  return slots
}
