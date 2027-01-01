// Private bOS-to-ChatGPT exchange. One explicitly selected question per
// offer. No account data, conversation list or answer is stored in this tab.
import {invalidate,queueChanged} from './workspace-sync.ts'
import {useSyncExternalStore} from 'react'
const path='/api/bos/dot-assist'
type Seat={id:string;role:string}
type Brief={id:string;seq:number;repeated?:boolean}
type ResponseBody={status?:string;ok?:boolean;until?:number;nonce?:string;answer?:string}
type Account={me?:Seat;status?:string;seq?:number}
type Offer={user:string;abort:AbortController}
const flights=new Map<string,Offer>()
type Outcome='starting'|'selected'|'expired'|'lost'|'stopped'|'full'
const progress=new Map<string,{user:string;phase:Outcome}>()
const listeners=new Set<()=>void>()
function watch(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}}
function track(id:string,user:string,phase?:Outcome){
  progress.delete(id)
  if(phase)progress.set(id,{user,phase})
  if(progress.size>100){
    const first=[...progress.keys()].find(id=>!flights.has(id))
    if(first)progress.delete(first)
  }
  for(const notify of listeners)notify()
}
export function hasOpenOffer(user:string){
  return Array.from(flights.values()).some(entry=>entry.user===user&&!entry.abort.signal.aborted)
}
export function useOpenOffer(user:string){
  return useSyncExternalStore(watch,()=>hasOpenOffer(user))
}
export function useOffer(user:string,id:string){
  return useSyncExternalStore(watch,()=>{
    const result=progress.get(id)
    return result?.user===user?result.phase:undefined
  })
}
const valid=(s:string)=>/^[a-f0-9]{48}$/.test(s)
const issue=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('')
async function request<T>(url:string,body:object,signal:AbortSignal){
  const res=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(15500)]),
    headers:{'X-bOS':'7','Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!res.ok||!res.headers.get('Content-Type')?.startsWith('application/json'))throw Error('offline')
  return res.json() as Promise<T>
}
export function stopOffer(id:string){
  const row=flights.get(id)
  if(row){row.abort.abort();track(id,row.user,'stopped')}
}
export function closeOffers(){
  for(const entry of flights.values())entry.abort.abort()
  progress.clear()
  for(const notify of listeners)notify()
}
export function offerDot(seat:Seat,q:Brief){
  if(!q||!seat?.id||q.repeated||!q.id||!Number.isSafeInteger(q.seq)||q.seq<1||flights.has(q.id))return false
  if(flights.size>=6){track(q.id,seat.id,'full');return false}
  const {id,seq}=q
  const client=issue(),abort=new AbortController(),signal=abort.signal
  const owner=seat.id,role=seat.role
  const payload=(op:string,fields={})=>({op,seq,client,...fields})
  const relay=(op:string,fields={})=>request<ResponseBody>(path,payload(op,fields),signal)
  // Offers are idempotent for a single volatile client and waiting is a
  // read. Never retry a delivery, a text transfer or a workspace mutation.
  const poll=async(op:'offer'|'wait')=>{
    try{return await relay(op)}
    catch(e){
      if(signal.aborted||!(e instanceof TypeError||e instanceof DOMException&&e.name==='TimeoutError'))throw e
      await new Promise(resolve=>setTimeout(resolve,300))
      signal.throwIfAborted()
      return relay(op)
    }
  }
  const verify=async()=>{
    const s=await request<Account>('/api/me',{seq,user:owner},signal)
    if(s.status==='same'&&s.seq===seq)return s
    if(s.status!=='ready'||s.me?.id!==owner||s.me?.role!==role||!s.seq||s.seq<seq)throw Error('session')
    return s
  }
  async function run(){
    let saved=false,offered=false,delivered=false
    let failure:Outcome='lost'
    const leave=()=>abort.abort()
    window.addEventListener('pagehide',leave,{once:true})
    try{
      const start=await poll('offer')
      if(!start.ok||!start.until)return
      offered=true
      track(id,owner,'selected')
      invalidate(true,false)
      const stopAt=performance.now()+605000
      while(!signal.aborted&&performance.now()<stopAt){
        const row=await poll('wait')
        if(row.status==='expired'){failure='expired';return}
        if(row.status==='saved'){saved=true;return}
        if(row.status==='received'||row.status==='offered')continue
        if(!row.nonce||!valid(row.nonce))throw Error('protocol')
        const nonce=row.nonce
        invalidate(true,false)
        await verify()
        if(row.status==='read'){
          const one=await request<{questions:{id:string;question:string}[]}>('/api/tool',
            {name:'bos_dot_inbox',input:{id}},signal)
          const item=one.questions?.[0]
          if(one.questions?.length!==1||item.id!==id||typeof item.question!=='string')throw Error('stale')
          // The approved scope is the selected text only, even when the
          // Sites tool itself is authorized to show more local context.
          if(!(await relay('supply',{nonce,question:item.question})).ok)throw Error('expired')
          invalidate(true,true)
        }else if(row.status==='draft'&&row.answer&&row.answer.length<=5400){
          // A draft is private. No action dispatcher, links, Markdown HTML,
          // proposals, task creation or message routing in this exchange.
          const reply=await request<{id:string;delivered:boolean}>('/api/tool',
            {name:'bos_dot_reply',input:{id,answer:row.answer}},signal)
          if(!reply.delivered||reply.id!==id)throw Error('rejected')
          delivered=true
          const finish=await relay('ack',{nonce}).catch(()=>null)
          saved=finish?.ok===true
          const next=await verify().catch(()=>null)
          queueChanged(next?.seq)
          return
        }else throw Error('protocol')
      }
      failure='expired'
    }finally{
      window.removeEventListener('pagehide',leave)
      flights.delete(id)
      if(!signal.aborted)track(id,owner,saved||delivered?undefined:failure)
      if(!saved&&(offered||signal.aborted))void fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',keepalive:true,
        referrerPolicy:'no-referrer',headers:{'X-bOS':'7','Content-Type':'application/json'},body:JSON.stringify(payload('stop'))}).catch(()=>{})
      if(!signal.aborted)invalidate(true,true)
    }
  }
  flights.set(id,{user:owner,abort})
  track(id,owner,'starting')
  void run().catch(()=>{})
  return true
}
