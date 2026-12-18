import {clientZone} from './callback-time.ts'
import {civilCalendar} from './civil-calendar.ts'

const length=30*60_000
const calendar=civilCalendar(clientZone)
const clock=(timeZone:string,seconds=false)=>new Intl.DateTimeFormat('en-GB',{
  timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
  second:seconds?'2-digit':undefined,hourCycle:'h23',timeZoneName:'shortOffset',
})
const la=clock(clientZone),laExact=clock(clientZone,true),kyiv=clock('Europe/Kyiv'),kyivExact=clock('Europe/Kyiv',true)

function timeParts(date:number,format:Intl.DateTimeFormat) {
  const p=Object.fromEntries(format.formatToParts(date).map(part=>[part.type,part.value]))
  return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute+(p.second?':'+p.second:''),offset:p.timeZoneName}
}

function timeRange(start:number,end:number,format:Intl.DateTimeFormat,showDay:boolean,disambiguate=false) {
  const a=timeParts(start,format),b=timeParts(end,format)
  // A report wholly inside either repeated 01:00 half-hour needs the offset
  // even though the offset does not change inside that particular range.
  const repeated=showDay && [start-3600000,start+3600000].some(at=>{
    const other=timeParts(at,format)
    return other.day===a.day && other.time===a.time
  })
  const suffix=disambiguate || repeated || a.offset!==b.offset
  return (showDay?a.day+' ':'') + a.time + (suffix?' '+a.offset:'') + '–' +
    (showDay&&a.day!==b.day?b.day+' ':'') + b.time + (suffix?' '+b.offset:'')
}

/** Use elapsed half hours starting at LA midnight. No invented spring hour,
 * and the fall-back 01:00 hour has two distinct IDs with explicit offsets. */
export function reviewSlots(day:string) {
  const midnight=Date.parse(calendar.boundary(day))
  const count=(Date.parse(calendar.boundary(day,1))-midnight)/length
  return Array.from({length:count},(_,index)=>{
    const start=midnight+index*length
    return {value:String(index),start,label:timeRange(start,start+length,la,false,count>48&&index<6)}
  })
}

export function reviewRange({from,until,period}:{from:string;until:string;period?:string}) {
  const start=Date.parse(from),end=Date.parse(until)
  const precise=period==='recent'
  return {
    la:timeRange(start,end,precise?laExact:la,true),
    kyiv:timeRange(start,end,precise?kyivExact:kyiv,true),
  }
}

/** Day limits are evaluated separately. Only activity and receipt counts are
 * narrowed. For pagination the list reuses the exact server time of the summary. */
export function reviewWindow(day:string,period:string|undefined,now:Date,asOf?:string) {
  const start=calendar.boundary(day),end=calendar.boundary(day,1)
  if(period==='recent') {
    const anchor=asOf?Date.parse(asOf):now.getTime()
    if(!Number.isFinite(anchor)||anchor>now.getTime()||day!==calendar.date(anchor))return null
    return {from:new Date(anchor-length).toISOString(),until:new Date(anchor).toISOString(),end}
  }
  if(asOf!==undefined)return null
  if(period===undefined)return {from:start,until:end,end}
  if(!/^(?:[0-9]|[1-4][0-9])$/.test(period))return null
  const time=Date.parse(start)+Number(period)*length
  if(time>=Date.parse(end)||time>now.getTime())return null
  return {from:new Date(time).toISOString(),until:new Date(time+length).toISOString(),end}
}
