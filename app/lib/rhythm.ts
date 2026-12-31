import {defaultWeek,kyivMinutes,weekdayIndex,type Week,type WindowHours} from './workday.ts'

export type Rhythm={custom:boolean;days:boolean[];start:number;end:number;pause:number}
export const initialRhythm=():Rhythm=>({custom:false,days:[false,true,true,true,true,true,false],start:600,end:1140,pause:840})
export const companyBreak=840 // 14:00 in Kyiv
export const span=(a:number,b:number)=>(b-a+1440)%1440
export const totalMinutes=(segments:WindowHours[])=>segments.reduce((sum,[a,b])=>sum+b-a,0)
export function validRhythm(r:Rhythm){
  const minutes=span(r.start,r.end)
  return !r.custom||(r.days.length===7&&r.days.some(Boolean)&&minutes>=60&&
    (minutes<360||(span(r.start,r.pause)>0&&span(r.start,r.pause)+60<minutes)))
}
export function preferenceWeek(r:Rhythm,roster:Week):Week{
  return r.custom?r.days.map(included=>included?[r.start,r.end]:null):roster
}
// Use the chosen lunch for a regular shift. For a non-standard roster the
// company break may be outside that shift. Fall back to its middle hour.
function slices(range:WindowHours|null,pause:number){
  if(!range)return []
  const [start,end]=range,duration=span(start,end),finish=start+duration
  if(duration<360)return [[start,finish]]
  const desired=span(start,pause)
  const cut=start+(desired>0&&desired+60<duration?desired:Math.floor((duration-60)/30)*15)
  return [[start,cut],[cut+60,finish]]
}
// Split on the local day boundary *after* subtracting the hour. A Friday
// overnight shift (or a break that straddles midnight) can run into Saturday.
export function workingParts(week:Week,day:number,pause=companyBreak):WindowHours[]{
  const yesterday=slices(week[(day+6)%7],pause).map(([a,b])=>[a-1440,b-1440])
  const segments:WindowHours[]=[]
  for(const [a,b] of [...yesterday,...slices(week[day],pause)]){
    const left=Math.max(0,a),right=Math.min(1440,b)
    if(right>left)segments.push([left,right])
  }
  return segments
}
export function commonParts(personal:WindowHours[],company:WindowHours[]){
  const out:WindowHours[]=[]
  for(const [a,b] of personal)for(const [c,d] of company){
    const lo=Math.max(a,c),hi=Math.min(b,d)
    if(hi>lo)out.push([lo,hi])
  }
  return out
}
export function rhythmStats(r:Rhythm,roster:Week,day:string,minute:number){
  const week=preferenceWeek(r,roster),companyWeek=defaultWeek(false)
  const weekdays=week.map((_,i)=>{
    const personal=workingParts(week,i,r.custom?r.pause:companyBreak),company=workingParts(companyWeek,i)
    const common=commonParts(personal,company)
    return {personal,common,company}
  })
  const today=weekdays[weekdayIndex(day)]
  const contains=([a,b]:WindowHours)=>a<=minute&&minute<b
  return {week,weekdays,personal:weekdays.reduce((sum,d)=>sum+totalMinutes(d.personal),0),
    shared:weekdays.reduce((sum,d)=>sum+totalMinutes(d.common),0),
    within:today.personal.some(contains),together:today.common.some(contains),companyOpen:today.company.some(contains),
    today:today.personal,common:today.common}
}
export function currentRhythm(r:Rhythm,roster:Week,day:string,now:Date){
  const minute=kyivMinutes(now),{weekdays,...stats}=rhythmStats(r,roster,day,minute)
  const today=weekdayIndex(day)
  const next=Array.from({length:8},(_,i)=>i).flatMap(offset=>weekdays[(today+offset)%7].common
    .filter(([,b])=>offset>0||b>minute).map(range=>({offset,range})))[0]??null
  return {...stats,minute,next}
}
