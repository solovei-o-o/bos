// A per-grant, in-memory read cursor. Only bounded counters, a finite state
// and actual transition times can cross from the private scene to the host.
// A replay cursor orders actual transitions. A wait key only subscribes to
// one future transition within this grant. Neither grants authority.
import {randomBytes} from 'node:crypto'
const amount=n=>Number.isSafeInteger(n)&&n>=0
export const exact=(d,...keys)=>!!d&&typeof d==='object'&&!Array.isArray(d)&&
  Object.keys(d).length===keys.length&&keys.every(k=>Object.hasOwn(d,k))
const base=['tasks','expenses','pending']
const all=[...base,'answered','review','applied']
const history=['pending','answered','review','applied']
const time=t=>amount(t)&&t>0&&t<=Date.now()+30000
function path(value,counts){
  if(value===null)return true
  const p=value?.phase
  if(!history.includes(p)||!counts[p]||!time(value.at))return false
  if(p==='pending')return exact(value,'phase','at')
  if(!time(value.answered)||value.answered<value.at)return false
  if(p!=='applied')return exact(value,'phase','at','answered')
  if(!time(value.applied)||value.applied<value.answered)return false
  if(exact(value,'phase','at','answered','applied'))return true
  const keys=['phase','at','answered','applied','task']
  if(!exact(value,...keys)&&!exact(value,...keys,'history'))return false
  const steps=value.history??[]
  if(!Array.isArray(steps)||steps.length>29)return false
  let at=0,state
  for(const entry of [...steps,value.task]){
    if(!exact(entry,'at','phase')||!time(entry.at)||entry.at<at||entry.phase===state||
      !['planned','active','blocked','done'].includes(entry.phase))return false
    at=entry.at;state=entry.phase
  }
  return true
}
export function validCounts(c,modern=false){
  if(c?.partial!==false||c.more!==false)return false
  if(!modern&&exact(c,...base,'more','partial'))return base.every(k=>amount(c[k]))
  const fields=[...all,'more','partial','latest']
  if(!all.every(k=>amount(c[k]))||!path(c.latest,c))return false
  if(exact(c,...fields))return true
  const w=c.work
  return exact(c,...fields,'work')&&exact(w,'planned','active','blocked')&&Object.values(w).every(amount)&&
    w.planned+w.active+w.blocked===c.tasks
}
export const equalCounts=(a,b)=>a&&b&&all.every(k=>a[k]===b[k])&&
  ['planned','active','blocked'].every(k=>a.work?.[k]===b.work?.[k])&&
  ['phase','at','answered','applied'].every(k=>a.latest?.[k]===b.latest?.[k])&&
  ['phase','at'].every(k=>a.latest?.task?.[k]===b.latest?.task?.[k])&&
  (a.latest?.history?.length??0)===(b.latest?.history?.length??0)&&
  (a.latest?.history??[]).every((s,i)=>s.phase===b.latest.history[i].phase&&s.at===b.latest.history[i].at)
export function threadFlow(){
  let frame,cursor=0,sceneAt=0,hostAt=0,source='',revision=0
  // A continuation reads the next published event. Keeping only the latest
  // snapshot collapses reading, inbox and verified into one tool response
  // whenever the host is busy painting a previous message. Each cursor is
  // scoped to this grant and can be retried by more than one reader.
  const readers=new Set(),issued=new Map(),waits=new Map()
  let pending=[]
  const wake=()=>{for(const resolve of [...readers])resolve()}
  // An MCP host can have a longer round trip than the gap between phases.
  // Give it two independent waits alongside the ordinary next cursor.
  // They never count as a transition, advance a cursor or start a read.
  function reserve(length){
    let key
    do{key=2**48+randomBytes(6).readUIntBE(0,6)}while(waits.has(key))
    waits.set(key,{length,origin:cursor})
    return key
  }
  const publish=data=>{
    const previous=issued.get(cursor)
    cursor=Math.max(cursor+1,Date.now())
    frame={...data,cursor}
    if(previous)previous.next=frame
    if(data.status==='checking'&&data.steps.length===1&&data.steps[0].phase==='queued'){
      pending=[reserve(3),reserve(4)]
      frame.watchAfter=[cursor,...pending]
    }else{
      for(const key of pending){
        const slot=waits.get(key)
        if(slot&&!slot.next&&(data.status!=='checking'||data.steps.length===slot.length))slot.next=frame
      }
      if(data.status!=='checking')pending=[]
    }
    issued.set(cursor,{keys:frame.watchAfter?.slice(1)})
    if(issued.size>128){
      const oldest=issued.keys().next().value
      for(const key of issued.get(oldest).keys??[])waits.delete(key)
      issued.delete(oldest)
    }
    wake()
  }
  const visible=()=>source&&Date.now()-sceneAt<19_000
  const eligible=after=>issued.has(after)&&frame&&(frame.status!=='verified'||visible())
  return {
    // The host can return as soon as the real read has entered the queue,
    // even when it cannot render MCP Apps or progress notifications.
    initial(){return frame?.status==='checking'?frame:undefined},
    step(steps){
      if(steps.at(-1)?.phase==='verified')return
      publish({status:'checking',steps:[...steps]})
    },
    complete(run,seq,value,steps){
      if(value.status!=='verified'){
        source=''
        publish({status:value.status,steps})
        return
      }
      if(!amount(seq)){
        source=run;sceneAt=Date.now();revision=0
        publish({...value,steps})
        return
      }
      source=run;revision=seq;sceneAt=Date.now()
      publish({...value,steps})
      return cursor
    },
    visible(run){
      if(!source||source!==run)return false
      sceneAt=Date.now()
      return sceneAt-hostAt<24_000
    },
    sync(run,seq,counts){
      if(!visible()||source!==run||!amount(seq)||seq<revision||frame?.status!=='verified')return false
      revision=seq
      if(!equalCounts(counts,frame))publish({status:'verified',...counts,at:new Date().toISOString(),steps:frame.steps})
      return true
    },
    async follow(after){
      const entry=waits.get(after)??issued.get(after)
      const valid=()=>entry&&eligible(entry.origin??after)
      if(!valid())return {status:'expired'}
      if(!entry.next&&readers.size>=6)return {status:'busy'}
      hostAt=Date.now()
      if(!entry.next)await new Promise(resolve=>{
        const finish=()=>{readers.delete(ready);clearTimeout(timer);resolve()}
        const ready=()=>{if(entry.next||!valid())finish()}
        const timer=setTimeout(finish,8500)
        readers.add(ready)
      })
      if(!valid())return {status:'expired'}
      return entry.next??{status:'same',cursor:after}
    },
    stop(){frame=undefined;source='';issued.clear();waits.clear();pending=[];sceneAt=hostAt=revision=0;wake()}
  }
}
