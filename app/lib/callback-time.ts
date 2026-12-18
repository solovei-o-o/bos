// A callback is entered in the client's wall time and stored as one UTC instant.
export const clientZone='America/Los_Angeles'
const wallFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:clientZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
export function clientWall(value:string|number|Date):string{
 const at=new Date(value);if(!Number.isFinite(at.getTime()))return ''
 const parts=Object.fromEntries(wallFormat.formatToParts(at).map(p=>[p.type,p.value]))
 return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute+':'+parts.second
}
export function callbackInstants(raw:string):string[]{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw))return []
 const wall=raw.length===16?raw+':00':raw,utc=Date.parse(wall+'Z')
 if(!Number.isFinite(utc))return []
 const possible=new Set<number>()
 for(const near of [utc-86400000,utc+86400000]){
  const offset=Date.parse(clientWall(near)+'Z')-near
  const target=utc-offset
  if(clientWall(target)===wall)possible.add(target)
 }
 return [...possible].sort((a,b)=>a-b).map(t=>new Date(t).toISOString())
}
export function nextWallDay(wall:string){return new Date(Date.parse(wall+'Z')+86400000).toISOString().slice(0,19)}
export function clientDayBounds(now:Date|number){
 const today=clientWall(now).slice(0,10)+'T00:00:00'
 return {dayStart:callbackInstants(today)[0],dayEnd:callbackInstants(nextWallDay(today))[0]}
}
