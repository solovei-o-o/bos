import {listen} from './browser-events.ts'

type Options={
  delay?:number
  // Some native previews prepare their first frame before they are on screen.
  // This permits just that initial read, never a hidden timer or wakeup.
  initialWhileHidden?:boolean
  background?:boolean
  focus?:boolean
  online?:boolean
  refreshEvent?:string
  trailingDelay?:number
  paused?:()=>void
}
type Read=(signal:AbortSignal)=>Promise<unknown>

// Each background tick waits for the prior read to finish. Focus and visibility
// are passive hints. Only an explicit invalidation can queue a trailing read.
export function watchReads(read:Read,interval:number|(()=>number),options:Options={}){
  let stopped=false,suspended=false,signingOut=false,queued=false,timer:number|undefined,active:AbortController|undefined
  const paused=()=>suspended||signingOut||(!options.background&&document.hidden)
  function schedule(ms:number){
    window.clearTimeout(timer)
    if(!stopped&&!paused())timer=window.setTimeout(run,ms)
  }
  async function run(initial=false){
    if(stopped||active||(!initial&&paused()))return
    window.clearTimeout(timer)
    const request=new AbortController()
    active=request
    try{await read(request.signal)}
    catch(error){if(!request.signal.aborted)throw error}
    finally{
      if(active===request){
        active=undefined
        if(queued){
          queued=false
          if(options.trailingDelay)schedule(options.trailingDelay)
          else void run()
        }
        else{
          const ms=typeof interval==='function'?interval():interval
          if(ms>0)schedule(ms)
        }
      }
    }
  }
  function refresh(){
    if(active)queued=true
    else void run()
  }
  function pause(){
    window.clearTimeout(timer)
    queued=false
    active?.abort()
    active=undefined
  }
  function wake(){
    if(stopped)return
    if(paused()){
      pause()
      options.paused?.()
    }else if(!active)schedule(32)
  }
  // Page-cache restoration does not always produce visibilitychange.
  // Ignore the initial pageshow: the mount already started its read.
  const off=[
    // The final write can wake a long-poll just as logout revokes the
    // session. Stop all synthetic reads first. A failed logout reopens them.
    listen('ym:logout',()=>{signingOut=true;pause()}),
    listen('ym:logout-cancelled',()=>{signingOut=false;wake()}),
    listen('visibilitychange',wake),
    listen('pagehide',()=>{suspended=true;wake()}),
    listen('pageshow',()=>{if(suspended){suspended=false;wake()}}),
  ]
  if(options.focus)off.push(listen('focus',wake))
  if(options.online)off.push(listen('online',wake))
  if(options.refreshEvent)off.push(listen(options.refreshEvent,refresh))
  if(options.delay!==undefined)schedule(options.delay)
  else void run(options.initialWhileHidden)
  return {refresh,stop(){
    if(stopped)return
    stopped=true
    for(const remove of off)remove()
    pause()
  }}
}
