import type {words} from '../../../../lib/journey'
import {dayOffset,validDate} from '../../../../lib/utc-day.ts'

export type Credit={done:number;xp:number}
export type WeekOfWork={day:string;days:Credit[]}
type Progress={week?:WeekOfWork;done?:number;xp:number}
const natural=(x:unknown):x is number=>Number.isSafeInteger(x)&&(x as number)>=0
function valid(pair?:Partial<Credit>):pair is Credit{
  return !!pair&&natural(pair.done)&&natural(pair.xp)&&pair.done<=pair.xp&&(pair.done!==0||pair.xp===0)
}

// Fixed positions for search, WebMCP, the desk and both spatial lenses.
// A partial or old response must never appear as an empty week.
export function resultsOf(p:Progress){
  const week=p.week
  if(!week||typeof week.day!=='string'||!validDate(week.day)||!Array.isArray(week.days)||week.days.length!==7||
    !valid(p)||!week.days.every(valid))return
  const days=week.days.map(({done,xp},i)=>({day:dayOffset(week.day,i-6),done,xp}))
  const sum=days.reduce((a,b)=>({done:a.done+b.done,xp:a.xp+b.xp}),{done:0,xp:0})
  if(sum.done>p.done||sum.xp>p.xp)return
  return {days,periods:[days[6],days[5],sum,{done:p.done,xp:p.xp}]}
}

export function winLabels(w:ReturnType<typeof words>){
  return [w('Сьогодні','Сегодня','Today','היום'),w('Учора','Вчера','Yesterday','אתמול'),
    w('Останні 7 днів','Последние 7 дней','Last 7 days','7 ימים אחרונים'),
    w('Весь час','Всё время','All time','כל הזמן')]
}
