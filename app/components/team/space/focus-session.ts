import {useEffect,useRef,useState} from 'react'
import {clockLocale,clockOptions,officeTime,officeZone} from '../../../lib/workspace-clock.mjs'
import {watchReads} from '../../../lib/refresh-loop'
import {dotLink,exactTotals,focusRead,type QueueRead,type Snapshot,type Totals} from './cloud'

const phases=['queued','reading','inbox','verified'] as const
type Phase=typeof phases[number]
type TraceStep={phase:Phase;at:number}
type Trace={channel:'cursor'|'progress'|'task'|'summary';steps:TraceStep[]}
type Ack=Partial<Trace>&{ok:boolean}
type Relay={run:string;trace?:Trace}
type Run={seat:string;from:'panel'|'chatgpt';start:number;plan?:number;end?:number;totals?:Totals;delivered?:boolean;trace?:Trace;relay?:string}
type Check={controller:AbortController;result:Promise<QueueRead|null>;seat:string;relay?:Relay;planned?:number;inbox?:Promise<boolean>}
// Only the authenticated issuer sets transition times. An older issuer
// may omit its trace, but a broken or out-of-order trace is never guessed.
const serverTrace=(data:Partial<Trace>,min:number,prior?:Trace):Trace|undefined=>{
  const {channel,steps}=data
  if(!channel||!['cursor','progress','task','summary'].includes(channel)||!Array.isArray(steps)||
     steps.length<min||steps.length>4||prior&&(prior.channel!==channel||prior.steps.length>steps.length))return
  for(const [i,s] of steps.entries()){
    if(s?.phase!==phases[i]||!Number.isSafeInteger(s.at)||s.at<=0||s.at>8640000000000000||
       i>0&&s.at<steps[i-1].at||prior?.steps[i]&&prior.steps[i].at!==s.at)return
  }
  return {channel,steps}
}
export const timelineClock=new Intl.DateTimeFormat(clockLocale,clockOptions)
export const timelineZone=timelineClock.resolvedOptions().timeZone
export const clockDetail=(at:number)=>timelineZone+' · '+new Date(at).toISOString()+' · '+officeTime.format(at)+' '+officeZone
export const route=['plan','expenses','queue','verified'] as const
type Stop=typeof route[number]
type Stage=Stop|'failed'
export type Destination=Exclude<Stop,'verified'>
// The server and result card never wait for the pilot. A quick response can
// otherwise turn it around mid-flight, before the first station is reached.
// Only visit stations confirmed by this run. Release the pilot afterwards so
// an open result card doesn't mask later work, messages or Codex activity.
function useFlight(run:Run|undefined,stage:Stage|undefined,replay:Stop|undefined){
  const [tick,advance]=useState(0)
  let step=stage,until:number|undefined
  if(run&&!replay&&stage){
    const now=Date.now()
    // Both tasks and requests come from the same authorized priority read.
    // Show each at its own desk. Never simulate a second financial operation.
    // A live thread follows actual state, with no minimum dwell time.
    // Summary and manual replay retain the guided tour.
    const live=run.trace&&run.trace.channel!=='summary'
    const leg=live||matchMedia('(prefers-reduced-motion: reduce)').matches?0:1650
    const ledger=live?0:Math.max(run.start+leg,run.plan??0)
    const inbox=ledger+leg,arrive=inbox+leg
    const release=Math.max(run.end??0,stage==='failed'?0:arrive)+2600
    if(stage!=='failed'&&run.plan&&now<ledger){step='plan';until=ledger}
    else if(stage!=='failed'&&run.plan&&now<inbox){step='expenses';until=inbox}
    else if(stage==='verified'&&now<arrive){step='queue';until=arrive}
    else if(run.end){
      if(now<release)until=release
      else step=undefined
    }
  }
  useEffect(()=>{
    if(until===undefined)return
    const timer=window.setTimeout(()=>advance(t=>t+1),Math.max(1,until-Date.now()+1))
    return ()=>window.clearTimeout(timer)
  },[until,tick])
  return step
}
export const valid=(s:string|null):s is string=>!!s&&/^[a-f0-9]{48}$/.test(s)
export const command=(name:string)=>new URL(location.href).searchParams.get(name)
export const consume=(key:string)=>{
  const u=new URL(location.href)
  u.searchParams.delete(key)
  history.replaceState(history.state,'',u.pathname+u.search+u.hash)
}
// Only an explicit read-only shortcut bypasses the text queue. Do not send
// the prompt or guess a command from a mention in an unrelated question.
export function isFocusQuery(value:string,company?:string){
  const brand=company||document.querySelector<HTMLMetaElement>('meta[name="bos-workspace"]')?.content
  const prefix=brand?'відкрий '+brand.toLowerCase().replace(/\s+/gu,' ')+' cloud 3d праворуч і ':''
  const ask=value.trim().toLowerCase().replace(/\s+/gu,' ').replace(/[?.!]+$/u,'')
  const q=(prefix&&ask.startsWith(prefix)?ask.slice(prefix.length):ask)
    .replace(/\. працюй лише в моїй ролі\. нічого не надсилай і не змінюй$/u,'')
  return /^(?:(?:покажи|перевір|звір) )?(?:мої )?пріоритети (?:й|та|і) чергу dot$/u.test(q)||
    /^(?:покажи |проверь )?(?:мои )?приоритеты и очередь dot$/u.test(q)||
    /^(?:(?:show|check) )?(?:my )?priorities and (?:the )?dot (?:inbox|queue)$/u.test(q)||
    q==='סדרי העדיפויות שלי ותור dot'||q==='/focus'
}
// Chat uses the same server handshake without requiring a second 3D tab.
// A chat member supplies only the authenticated identity and revision. Never
// substitute its truncated preview rows for the verified work or inbox index.
type Reader=Pick<Snapshot,'user'|'seq'>
export function useFocusRun(input:Snapshot|Reader|undefined,visible:boolean,adopt:(v:QueueRead)=>void){
  const user=input?.user,source=input&&'plan' in input?input:undefined
  const latest=useRef<Snapshot|undefined>(undefined),revision=useRef<number|undefined>(undefined)
  const accept=useRef(adopt)
  useEffect(()=>{latest.current=source;revision.current=input?.seq;accept.current=adopt},[source,input?.seq,adopt])
  const [value,set]=useState<Run>()
  const [following,follow]=useState('')
  const current=useRef<Check|undefined>(undefined)
  const [connection,link]=useState<'unavailable'|'idle'|'linked'|'paused'>('unavailable')
  const [replay,show]=useState<Stop>()
  const [held,hold]=useState(false)
  const seat=user?.id+'-'+user?.role
  const run=value?.seat===seat?value:undefined
  const ready=!!user&&visible
  // The host waits on a single read-only cursor. Only send a new
  // revision while the linked card is watching. No background write queue.
  const totals=source?exactTotals(source.plan,source.queue,source.briefs,source.trails):undefined
  const serial=JSON.stringify(totals)
  useEffect(()=>{
    if(!ready||!following||!source||!totals||document.hidden)return
    const ac=new AbortController()
    void dotLink<{ok:boolean}>('sync',{run:following,seq:source.seq,counts:totals},ac.signal).then(result=>{
      if(!ac.signal.aborted&&!result.ok)follow('')
    }).catch(()=>{if(!ac.signal.aborted)follow('')})
    return ()=>ac.abort()
  },[seat,ready,following,source?.seq,serial])
  const start=(from:Run['from'],relay?:Relay)=>{
    if(!user||!ready)return Promise.resolve(null)
    const active=current.current
    const relayState=(r:Relay)=>({from:'chatgpt' as const,relay:r.run,trace:r.trace,
      ...(r.trace?{start:r.trace.steps[0].at,plan:r.trace.steps[2]?.at}:{})})
    const inbox=(job:Check)=>{
      const r=job.relay
      if(!r||!job.planned||job.inbox)return
      const {signal}=job.controller
      // Send this alongside the inbox read. Apply its time to both cards
      // only when the server accepted the milestone.
      job.inbox=dotLink<Ack>('inbox',{run:r.run,...(r.trace?{trace:true}:{})},signal).then(ack=>{
        if(!ack.ok||signal.aborted)return false
        const trace=r.trace?serverTrace(ack,3,r.trace):undefined
        if(r.trace&&!trace)return false
        // A second tab may already have verified this run. Don't expose
        // that terminal step until its counts match this tab's receipt.
        if(trace)r.trace={...trace,steps:trace.steps.slice(0,3)}
        const state=relayState(r)
        set(v=>v?.relay===r.run?{...v,...state,plan:r.trace?.steps[2].at??job.planned}:v)
        return true
      },()=>false)
    }
    if(active?.seat===seat){
      if(!relay||active.relay?.run===relay.run)return active.result
      if(active.relay)return Promise.resolve(null)
      // A local and a host request can overlap. Join the one real read.
      active.relay=relay
      const state=relayState(relay)
      set(v=>v&&({...v,...state}))
      inbox(active)
      return active.result
    }
    const controller=new AbortController()
    const {signal}=controller
    const next:Run={start:Date.now(),seat,from,...(relay?relayState(relay):{})}
    show(undefined);hold(false)
    set(next)
    const job:Check={controller,seat,relay,result:Promise.resolve(null)}
    current.current=job
    job.result=focusRead(user,signal,()=>{
      if(signal.aborted)return
      job.planned=Date.now()
      if(!job.relay)set(v=>v&&({...v,plan:job.planned}))
      inbox(job)
    },latest.current).then(async read=>{
      if(job.inbox&&!await job.inbox)throw Error('inbox')
      if(signal.aborted)return null
      if(revision.current!==undefined&&revision.current>read.account.seq)throw Error('changed')
      accept.current(read)
      if(!job.relay)set(v=>v&&({...v,end:Date.now(),totals:read.counts}))
      return read
    }).catch(()=>{
      if(!signal.aborted&&!job.relay)set(v=>v&&({...v,end:Date.now()}))
      return null
    }).finally(()=>{if(!job.relay&&current.current===job)current.current=undefined})
    return job.result
  }
  useEffect(()=>{
    show(undefined);hold(false)
    follow('')
    if(!ready){set(undefined);link('unavailable');return}
    const ac=new AbortController()
    let last='',delay=40
    const loop=document.documentElement.dataset.bosDot==='1'?watchReads(async signal=>{
      try{
        const v=await dotLink<{linked:boolean;run?:string;follow?:boolean}&Partial<Trace>>('watch',{after:last},signal)
        if(signal.aborted)return
        delay=v.linked?50:18000
        link(v.linked?'linked':'idle')
        follow(v.linked&&v.follow?last:'')
        if(!v.linked||!valid(v.run??null)||v.run===last)return
        last=v.run!
        const run=last,trace=serverTrace(v,2)
        const relay={run,trace}
        if((v.steps||v.channel)&&!trace)throw Error('trace')
        const read=await start('chatgpt',relay)
        if(ac.signal.aborted)return
        const confirmed=await dotLink<Ack>('receipt',{run,counts:read?.counts??null,seq:read?.account.seq,
          ...(trace?{trace:true}:{})},ac.signal).catch(()=>null)
        if(ac.signal.aborted)return
        const final=confirmed&&trace?serverTrace(confirmed,4,relay.trace):undefined
        const delivered=!!read&&confirmed?.ok===true&&(!trace||!!final)
        if(delivered)follow(run)
        if(current.current?.relay?.run===run)current.current=undefined
        const end=delivered&&final?final.steps[3].at:Date.now()
        set(state=>state?.relay===run?{...state,delivered,end,
          ...(delivered&&read?{totals:read.counts,trace:final??state.trace}:{})}:state)
      }catch{if(!signal.aborted){link('paused');delay=2400}}
    },()=>delay,{focus:true,online:true,refreshEvent:'bos:dot-link'}):undefined
    const launch=()=>{
      if(document.hidden||command('run')!=='priorities'||command('connectDot'))return
      consume('run')
      void start('panel')
    }
    const timer=window.setTimeout(launch,0)
    document.addEventListener('visibilitychange',launch)
    return ()=>{
      loop?.stop();ac.abort();current.current?.controller.abort();current.current=undefined
      window.clearTimeout(timer);document.removeEventListener('visibilitychange',launch)
    }
  },[seat,ready])
  useEffect(()=>{
    if(!replay||held)return
    const timer=window.setTimeout(()=>show(route[route.indexOf(replay)+1]),2000)
    return ()=>window.clearTimeout(timer)
  },[replay,held])
  const stage:Stage|undefined=!run?undefined:replay??(run.end?run.totals?'verified':'failed':run.plan?'queue':'plan')
  const flight=useFlight(run,stage,replay)
  const seek=(stop:Stop)=>{
    if(!run?.totals)return
    hold(true);show(stop)
  }
  return {run,stage,flight,replay,connection,live:totals,following:!!following,held,hold,seek,start:()=>void start('panel'),play:()=>{hold(false);show('plan')},
    dismiss:()=>{if(run?.end){hold(false);show(undefined);set(undefined)}},
    unlink:async()=>{
      const reply=await dotLink<{linked:boolean}>('disconnect')
      if(reply.linked===false){link('idle');window.dispatchEvent(new Event('bos:dot-link'))}
    }}
}
