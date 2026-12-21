// One in-flight read per mounted workspace. Concurrent consumers can share it.
// A write needs a response that started after it, even when an older read failed.
export function serialRead(read:(full:boolean,signal?:AbortSignal)=>Promise<void>){
  type Flight={full:boolean;result:Promise<void>;signal?:AbortSignal}
  let current:Flight|undefined,next:Flight|undefined
  function run(full=false,afterChange=false,signal?:AbortSignal):Promise<void>{
    if(!current){
      const result=Promise.resolve().then(()=>{
        signal?.throwIfAborted()
        return read(full,signal)
      }).finally(()=>{current=undefined})
      current={full,result,signal}
      return result
    }
    if(!afterChange&&!current.signal?.aborted&&(!full||current.full))return current.result
    if(!next){
      const flush=()=>{
        const queued=next!
        next=undefined
        return run(queued.full,false,queued.signal)
      }
      next={full,result:current.result.then(flush,flush),signal}
    }else{
      next.full||=full
      if(next.signal?.aborted||!signal)next.signal=signal
    }
    return next.result
  }
  return run
}
