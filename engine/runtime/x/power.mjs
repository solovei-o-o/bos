// A single company owns one contract. All transitions for that contract are
// serialized. Polling, presence, drafts and local arithmetic are not demand.
import {setTimeout as delay} from 'node:timers/promises'
import {instanceAPI,validToken} from './vast.mjs'
import {validIdle} from './power-store.mjs'

const failure=issue=>Object.assign(Error('GPU unavailable'),{issue})
const denied=e=>['identity','key','format','declined'].includes(e?.issue)
const noop=()=>{}
function follow(shared,signal){
  if(signal.aborted)return Promise.reject(signal.reason)
  return new Promise((ok,fail)=>{
    const cancel=()=>fail(signal.reason)
    signal.addEventListener('abort',cancel,{once:true})
    shared.then(ok,fail).finally(()=>signal.removeEventListener('abort',cancel))
  })
}
export const startupLimit=30*60_000
export function powerControl(store,relay,{call=fetch,now=Date.now,minute=60_000,checkEvery=10_000,
  tick=400,retryBase=10_000,bootLimit=startupLimit,capacityLimit=90_000,stallLimit=8*60_000,settle=25_000}={}){
  let settings,mode='',closed=false,saving=false,asks=0,free=()=>true
  let timer,wake,chain=Promise.resolve(),backoff=0,warning='',alert=false,checkStartUntil=0
  try{settings=store.load()}catch{mode='gpuKey'}
  const api=(s=settings)=>instanceAPI({...store.contract,machine:s.machine},s.key,call)
  const schedule=(ms,fn)=>{
    clearTimeout(timer)
    if(!closed&&settings&&!asks){
      timer=setTimeout(()=>{if(!closed&&!asks&&settings)void serial(fn)},ms)
      timer.unref?.()
    }
  }
  function serial(fn){
    const next=chain.then(fn)
    chain=next.catch(noop)
    return next
  }
  function state(){
    if(closed)return 'offline'
    if(!settings)return mode||relay.availability()
    if(mode==='waking'){
      const device=relay.availability()
      if(typeof device==='number'||device==='starting')return device
    }
    if(mode==='online'){
      const device=relay.availability()
      return device==='offline'?'reconnecting':device
    }
    return mode||'waking'
  }
  function arm(){
    if(settings&&!closed&&!asks&&mode==='online')schedule(settings.minutes*minute,pause)
  }
  function asleep(){
    relay.pause()
    checkStartUntil=0
    mode=warning||'sleeping'
    backoff=0
    alert=false
  }
  function problem(e,reason,again){
    mode=denied(e)?'gpuKey':reason
    if(!alert){
      alert=true
      console.error('bOS X: check GPU state and permission in Vast.ai. Automatic pause is not confirmed.')
    }
    // A provider outage must not silently disable the next stop attempt.
    schedule(Math.min(300_000,retryBase*2**Math.min(6,backoff++)),again)
  }
  async function stoppedAfter(client){
    const until=now()+settle
    for(;;){
      const current=await client.read()
      if(current.stopped)return
      if(now()>=until)throw failure('timeout')
      await delay(Math.min(2000,checkEvery))
    }
  }
  async function pause(){
    if(closed||!settings||asks)return
    if(!free()){schedule(1000,pause);return}
    const client=api()
    try{
      const current=await client.read()
      // A new job can arrive while a provider read is in flight.
      if(closed||asks)return
      if(!free()){schedule(1000,pause);return}
      if(current.stopped){
        // A start may have reached the provider even if the request was
        // cancelled immediately. Confirm again after propagation settles.
        const remaining=checkStartUntil-now()
        if(remaining>0){mode='pausing';schedule(remaining,pause);return}
        asleep();return
      }
      mode='pausing'
      relay.pause()
      if(!current.stopping){
        try{await client.set('stopped')}
        catch(e){if(denied(e))throw e} // An accepted PUT may lose its reply.
      }
      await stoppedAfter(client)
      asleep()
    }catch(e){if(!closed)problem(e,'stopFailed',pause)}
  }
  async function recover(){
    if(closed||!settings||asks)return
    try{
      const current=await api().read()
      if(closed||asks)return
      if(current.stopped){asleep();return}
      if(current.stopping||current.pending||current.failed)return pause()
      // An office restart must never start the GPU. Recover its idle timer
      // if the previous office process exited while the GPU was in use.
      relay.resume()
      mode='online'
      backoff=0
      arm()
    }catch(e){if(!closed)problem(e,'gpuError',recover)}
  }
  async function start(scope){
    const client=api()
    const signal=AbortSignal.any([scope,AbortSignal.timeout(bootLimit)])
    const check=()=>{
      signal.throwIfAborted()
      if(closed||!asks)throw failure('cancel')
    }
    check()
    if(mode==='online'&&relay.availability()==='ready')return
    mode='waking'
    warning=''
    let current=await client.read(signal)
    check()
    if(current.stopping){
      await stoppedAfter(client)
      check()
      current=await client.read(signal)
    }
    check()
    if(current.failed||current.stopping)throw failure('provider')
    if(current.stopped&&now()>=checkStartUntil){
      relay.pause()
      relay.resume()
      // Do not retry PUT on transport failure. Reconcile this same contract.
      // Finish the bounded provider operation even if the last user cancels.
      // No prompt leaves this server until both the lease and session are live.
      try{await client.set('running')}
      catch(e){if(denied(e))throw e}
      checkStartUntil=now()+settle
    }else relay.resume()
    let last=now(),waiting=last,progressAt=last,marker
    for(;;){
      check()
      const activity=relay.availability()
      if(activity==='ready'){
        checkStartUntil=0
        mode='online'
        backoff=0
        alert=false
        return
      }
      if((typeof activity==='number'||activity==='starting')&&activity!==marker){
        marker=activity
        progressAt=now()
      }
      if(now()-progressAt>=stallLimit)throw failure('timeout')
      if(now()-last>=checkEvery){
        current=await client.read(signal)
        check()
        last=now()
        if(current.failed||current.stopping)throw failure('provider')
        if(current.pending||current.stopped){
          if(last-waiting>=capacityLimit)throw failure('capacity')
        }else {waiting=last;checkStartUntil=0}
      }
      await delay(tick,undefined,{signal})
    }
  }
  function release(){
    if(--asks>0||closed)return
    if(wake)wake.abort()
    if(mode==='online')arm()
    else if(mode!=='sleeping')schedule(0,pause)
  }
  async function acquire(signal){
    signal.throwIfAborted()
    if(closed||saving||mode==='gpuKey')throw failure('key')
    if(!settings)return noop
    asks++
    clearTimeout(timer)
    if(!wake||wake.signal.aborted){
      const ac=wake=new AbortController()
      ac.work=serial(()=>start(ac.signal)).catch(e=>{
        if(!closed&&!ac.signal.aborted){
          warning=denied(e)?'gpuKey':e?.issue==='capacity'?'gpuBusy':'gpuError'
          mode=warning
        }
        throw failure('provider')
      }).finally(()=>{if(wake===ac)wake=undefined})
    }
    try{
      await follow(wake.work,signal)
      signal.throwIfAborted()
      if(closed)throw failure('stopped')
      return release
    }catch(e){release();throw e}
  }
  // Existing owners can enable this with a scoped control key, change the
  // timeout, pause now or return to manual operation. Never read a target
  // from the browser. Re-check the session after the provider round trip.
  async function configure(input,validate){
    if(closed||saving||asks||!free())return 'busy'
    saving=true
    try{
      return await serial(async()=>{
        if(closed||asks||!free())return 'busy'
        await validate()
        if(input.action==='pause'){
          if(!settings)return 'key'
          clearTimeout(timer)
          warning=''
          await pause()
          return mode==='sleeping'?'ok':'provider'
        }
        const {minutes,key}=input
        if(!validIdle(minutes)||input.action!=='configure'||input.approve!==true)return 'invalid'
        if(!minutes){
          if(key!==undefined)return 'invalid'
          store.remove()
          clearTimeout(timer)
          settings=null
          mode=warning=''
          relay.resume()
          return 'ok'
        }
        const token=key===undefined?settings?.key:key
        if(!validToken(token))return 'key'
        const client=instanceAPI({...store.contract,machine:settings?.machine??store.contract.machine},token,call)
        let current
        try{current=await client.read()}catch(e){return denied(e)?'key':'provider'}
        await validate()
        if(closed||asks||!free())return 'busy'
        settings=store.save({key:token,minutes,machine:current.machine})
        clearTimeout(timer)
        backoff=0
        alert=false
        warning=''
        if(current.stopped)asleep()
        else if(current.stopping||current.pending){mode='pausing';schedule(0,pause)}
        else{relay.resume();mode='online';arm()}
        return 'ok'
      })
    }finally{saving=false}
  }
  if(settings){mode='checking';void serial(recover)}
  return {
    get minutes(){return settings?.minutes??0},
    get editing(){return saving},
    busyWhile(check){free=()=>!check()},
    state,acquire,configure,
    async close({pauseOnExit=false}={}){
      if(closed)return
      closed=true
      clearTimeout(timer)
      wake?.abort()
      await chain
      // Best effort on graceful office shutdown. A restart also reconciles
      // the same contract. Manual installations must never be affected.
      if(pauseOnExit&&settings&&mode!=='sleeping'){
        try{
          const client=api()
          const current=await client.read()
          if(!current.stopping&&(!current.stopped||checkStartUntil>now()))await client.set('stopped')
        }catch{console.error('bOS X: verify GPU shutdown in Vast.ai.')}
      }
      settings=null
    }
  }
}
