// Calendar operations on UTC date keys only. Local workdays and callback
// times are resolved by their own timezone-aware calendars before this step.
const dayMs=86_400_000
export const isoDate=(time:number)=>new Date(time).toISOString().slice(0,10)
export const utcDay=(offset=0)=>isoDate(Date.now()+offset*dayMs)
export const dayOffset=(day:string,days:number)=>isoDate(Date.parse(day+'T00:00:00Z')+days*dayMs)

export function validDate(day:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false
  const time=Date.parse(day+'T00:00:00Z')
  return Number.isFinite(time)&&isoDate(time)===day
}
