import {localCues} from './agent-cues'
import {localSeat} from './server-seat'
import {deskFetch} from './desk-fetch'
import {watchReads} from './refresh-loop.ts'

// No account identifiers, questions, URLs or draft data are broadcast between
// frames. Changes always cause a fresh permission-checked read from the server.
export const privateNotice='bos:queue-change'
export const workNotice='bos:floor-change'
const url=localSeat?'/api/bos/desk/follow':'/api/bos/activity-sync'
const event=(name:string)=>window.dispatchEvent(new Event(name))
const lightweight=new WeakSet<Event>()
export const activityOnly=(event:Event)=>lightweight.has(event)
export function invalidate(privateChange:boolean,work:boolean,journalOnly=false){
  if(privateChange){event(privateNotice);event('bos:signal')}
  if(work){
    // A validated adjacent navigation still refreshes the activity journal.
    // Unknown server versions and all changes to actual work stay on the
    // conservative path. Nothing from the journal enters the browser event.
    const notice=new Event(workNotice)
    if(localSeat&&journalOnly)lightweight.add(notice)
    window.dispatchEvent(notice)
    event('bos:work-update')
  }
}
async function request(data:unknown,signal:AbortSignal){
  const r=await deskFetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','X-bOS':'7'},body:JSON.stringify(data),signal})
  if(!r.ok||!r.headers.get('Content-Type')?.startsWith('application/json'))throw Error('offline')
  return r.json() as Promise<{cursor:string;checkedAt:number;receipts?:unknown;journalOnly?:true}>
}
export function queueChanged(seq?:number,legacyAsk=false){
  // Local repaint is independent of the network request. A lost hint must not
  // retry the underlying operation. Slow fallback reads cover older gateways.
  invalidate(true,false)
  if(localSeat||!seq||!Number.isSafeInteger(seq)||seq<1)return
  void request({op:'changed',seq},AbortSignal.timeout(6000)).catch(()=>{})
  if(legacyAsk){
    // Compatibility with a signed, older gateway. A signal contains no
    // question or dispatch URL, and never replays an ask after a refresh.
    void fetch('/api/bos/dot-live',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','X-bOS':'7'},
      body:JSON.stringify({op:'dispatch',seq}),signal:AbortSignal.timeout(20000)})
      .then(r=>r.ok&&invalidate(true,false)).catch(()=>{})
  }
}
let shared:{stop:()=>void;count:number}|undefined
export function followWorkspace(){
  if(!shared){
    let since='',backoff=0,previous=0,burst=0
    const receive=localSeat?localCues():undefined
    const client=crypto.randomUUID().replaceAll('-','')
    const loop=watchReads(async signal=>{
      try{
        const data=await request({op:'follow',since,client},AbortSignal.any([signal,AbortSignal.timeout(15000)]))
        if(signal.aborted)return
        const next=data.cursor
        if(typeof next!=='string'||!/^[a-f0-9]{64}$/.test(next)||!Number.isSafeInteger(data.checkedAt))throw Error('invalid')
        receive?.(data.checkedAt,data.receipts,!backoff)
        const before=since
        since=next
        if(backoff)invalidate(true,true)
        else if(before&&before!==next)invalidate(next.slice(0,32)!==before.slice(0,32),next.slice(32)!==before.slice(32),data.journalOnly===true&&next.slice(0,32)===before.slice(0,32))
        if(localSeat){
          const now=performance.now()
          burst=now-previous<1600?burst+1:0
          previous=now
        }
        backoff=0
      }catch{if(!signal.aborted)backoff=Math.min(5,backoff+1)}
    },()=>backoff?Math.min(30000,800*2**backoff):burst>4?910:110,{online:true,focus:true})
    shared={stop:loop.stop,count:0}
  }
  const state=shared
  state.count++
  let disposed=false
  return ()=>{
    if(disposed)return
    disposed=true
    if(--state.count===0){state.stop();if(shared===state)shared=undefined}
  }
}
