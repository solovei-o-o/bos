// Convert civil time with the requested IANA zone, independent of the device.
// Reject non-existent local times during a spring-forward transition.
export function zonedTime(value:string,zone='Europe/Kyiv'){
  const target=Date.parse(value+'Z')
  if(!Number.isFinite(target))throw new Error('Перевірте дату та час.')
  const format=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  let guess=target
  for(let i=0;i<4;i++){
    const local=Date.parse(format.format(new Date(guess)).replace(' ','T')+'Z')
    if(local===target)return new Date(guess).toISOString()
    guess+=target-local
  }
  throw new Error('Цей час не існує через зміну годинника. Виберіть інший час.')
}
export type Imported={id:string;title:string;starts:string;ends:string}
export async function readIcs(file:File,member:string){
  if(!file.size||file.size>1000000)throw new Error('Оберіть файл календаря до 1 МБ.')
  const {default:ICAL}=await import('ical.js')
  const calendar=new ICAL.Component(ICAL.parse(await file.text()))
  const parts=calendar.getAllSubcomponents('vevent')
  const items:Imported[]=[]
  let skipped=0
  if(parts.length>100)throw new Error('За один раз можна імпортувати до 100 зустрічей.')
  for(const part of parts){
    const event=new ICAL.Event(part)
    if(event.isRecurring()||event.isRecurrenceException()||!event.uid||!event.startDate||event.startDate.isDate||
      event.startDate.year<1970||event.startDate.year>2100||part.getFirstPropertyValue('status')==='CANCELLED'){skipped++;continue}
    try{
      const zone=String(part.getFirstProperty('dtstart')?.getParameter('tzid')||'Europe/Kyiv')
      const convert=(t:typeof event.startDate)=>t.zone.tzid==='floating'?zonedTime(t.toString(),zone):t.toJSDate().toISOString()
      const starts=convert(event.startDate),ends=convert(event.endDate)
      if(starts>=ends)throw new Error('duration')
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(member+'\0'+event.uid))
      const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
      const id=[hex.slice(0,8),hex.slice(8,12),'4'+hex.slice(13,16),'8'+hex.slice(17,20),hex.slice(20,32)].join('-')
      items.push({id,title:(event.summary||'Подія Apple Calendar').replace(/\s+/g,' ').slice(0,180),starts,ends})
    }catch{skipped++}
  }
  return {items,skipped}
}
