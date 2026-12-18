// Working hours are Kyiv wall-clock minutes, Sunday first. Null is a day off.
// When end < start, the interval ends on the following calendar day.
export type WindowHours=[number,number]
export type Week=(WindowHours|null)[]
export const grades=['routine','standard','complex'] as const
export type Grade=typeof grades[number]
export type Weight={tier:Grade;urgent:boolean}
export const bases:Record<Grade,number>={routine:5,standard:10,complex:20}
export const urgentBonus=5,afterHoursBonus=10
export type Score={tier:Grade;urgent:number;outside:number;locked:number;points:number}
export const quoted=(g:Weight)=>bases[g.tier]+(g.urgent?urgentBonus:0)
export function defaultWeek(owner=false):Week{
  if(!owner)return [null,[600,1140],[600,1140],[600,1140],[600,1140],[600,1140],null]
  return [[840,1200],[600,1080],[600,1080],[600,1080],[600,1080],[720,960],null]
}
export const minuteText=(n:number)=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':')
export const hoursText=(w:WindowHours)=>minuteText(w[0])+'–'+minuteText(w[1])
const wall=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
export function kyivMinutes(at:Date){
  const [h,m]=wall.format(at).split(':').map(Number)
  return h*60+m
}
export function intervals(week:Week,i:number){
  const today=week[i],prior=week[(i+6)%7],out:WindowHours[]=[]
  if(prior&&prior[0]>prior[1]&&prior[1]>0)out.push([0,prior[1]])
  if(today)out.push([today[0],today[1]<today[0]?1440:today[1]])
  return out
}
export function validWeek(week:Week){
  if(week.length!==7||!week.some(Boolean))return false
  return week.every((w,i)=>{
    if(!w)return true
    const [a,b]=w,windows=intervals(week,i)
    return a!==b&&a>=0&&a<1440&&b>=0&&b<1440&&(windows.length===1||windows[0][1]<=a)
  })
}
export const weekdayIndex=(day:string)=>new Date(day+'T12:00:00Z').getUTCDay()
