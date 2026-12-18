import type {TelnyxCall,TelnyxLine,TelnyxStats} from '../../lib/telnyx.ts'

export type CallPage={calls:TelnyxCall[];nextBefore?:string|null}
export type PhoneSnapshot=CallPage & {
  releasePaused?:boolean;available:boolean;lines:TelnyxLine[];unseen:number;stats?:TelnyxStats[];statsDay?:string
}

const text=(v:unknown)=>typeof v==='string'&&v.length>0
const optional=(v:unknown)=>v==null||typeof v==='string'
const count=(v:number)=>Number.isSafeInteger(v)&&v>=0

// These fields are read immediately by the receiver and its history. A
// partial poll must not replace the live set of browser connections.
export function usableCallPage(page:CallPage|null|undefined):boolean {
  return !!page&&optional(page.nextBefore)&&Array.isArray(page.calls)&&page.calls.every(c=>
    c&&text(c.id)&&text(c.offeredAt)&&Number.isFinite(Date.parse(c.offeredAt))&&
    text(c.projectId)&&text(c.lineNumber)&&optional(c.manager)&&optional(c.remoteNumber)&&
    (c.direction==='inbound'||c.direction==='outbound')&&text(c.outcome))
}

function validAssignments(data:PhoneSnapshot) {
  if(typeof data.available!=='boolean')return false
  if(!Array.isArray(data.lines)||!data.available&&data.lines.length>0)return false
  const extensions=new Set<string>()
  for(const line of data.lines){
    if(!line||!text(line.extension)||extensions.has(line.extension)||!text(line.number)||
      !text(line.projectId)||!text(line.project)||!count(line.remaining)||!count(line.limit))return false
    extensions.add(line.extension)
  }
  return true
}

export function usablePhoneStatus(data:PhoneSnapshot|null|undefined):boolean {
  if(!data||!validAssignments(data)||!count(data.unseen)||!usableCallPage(data))return false
  return data.stats===undefined||Array.isArray(data.stats)&&data.stats.every(s=>
    s&&text(s.number)&&text(s.projectId)&&optional(s.manager)&&text(s.project)&&
    [s.inbound,s.outbound,s.answered,s.missed,s.talkSeconds].every(Number.isFinite))
}

// On initial login, a damaged history row must not prevent reception. The
// server still authorizes each registration and every outbound call.
export function receiverOnly(data:PhoneSnapshot|null|undefined):PhoneSnapshot|null {
  if(!data?.available||!validAssignments(data)||!data.lines.length)return null
  return {available:true,releasePaused:!!data.releasePaused,lines:data.lines,calls:[],unseen:0}
}

export function appendCallPage(current:CallPage,more:CallPage):CallPage {
  const known=new Set(current.calls.map(c=>c.id))
  return {calls:[...current.calls,...more.calls.filter(c=>!known.has(c.id))],nextBefore:more.nextBefore}
}

// Each poll returns only the most recent 50 calls. A new arrival pushes the
// previous 50th row down to 51. Anchor the older slice at the last ID in the
// new first page. If the pages no longer overlap, do not show a discontinuous
// or stale list. Use the fresh cursor to load the next page again.
export function currentCalls(first:CallPage,loaded?:CallPage|null):CallPage {
  if(!loaded||!first.nextBefore||!first.calls.length)return first
  const last=first.calls.at(-1)!
  const anchor=loaded.calls.findIndex(c=>c.id===last.id&&c.offeredAt===last.offeredAt)
  if(anchor===-1)return first
  return appendCallPage(first,{calls:loaded.calls.slice(anchor+1),nextBefore:loaded.nextBefore})
}
