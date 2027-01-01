import {createHash,timingSafeEqual,randomBytes,randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {read,save} from '../secure.mjs'
import {profile} from './catalog.mjs'
import {cleanPacket} from './runner.mjs'
import {hex,displayReply} from './wire.mjs'

const file=path=>join(path,'device.json')
const digest=value=>createHash('sha256').update(value).digest('hex')
const matches=(token,hash)=>hex(token)&&hex(hash)&&timingSafeEqual(Buffer.from(digest(token)),Buffer.from(hash))
export function authorizeDevice(path,model,now=Date.now(),replace=false,deferred=false){
  profile(model)
  const ticket=randomBytes(32).toString('hex')
  save(file(path),JSON.stringify({model,ticket:digest(ticket),until:deferred?0:now+2*3600000,...(deferred?{deferred:true}:{})}),replace)
  return ticket
}
export function device(path,model){
  const info=JSON.parse(read(file(path),1024))
  if(info.model!==model||(!hex(info.key)&&!(hex(info.ticket)&&Number.isSafeInteger(info.until))))throw Error('Missing device')
  return info
}
function answer(data,status=200){
  return Response.json(data,{status,headers:{'cache-control':'private, no-store'}})
}
const unavailable=()=>Error('Inference unavailable')
export function broker(path,model){
  let info=device(path,model),stopped=false,paused=false,seen=0,warming=0,stage='starting'
  function availability(){
    if(stopped||paused)return 'offline'
    if(!info.key)return Date.now()>info.until?'expired':'pairing'
    if(warming>seen&&Date.now()-warming<45000)return stage
    return Date.now()-seen<=30000?'ready':'offline'
  }
  const jobs=new Map(),polls=new Set()
  const finish=(job,result)=>{
    if(!jobs.delete(job.id))return
    clearTimeout(job.timeout)
    job.signal.removeEventListener('abort',job.cancel)
    if(result)job.resolve(result)
    else job.reject(unavailable())
  }
  function dispatch(){
    for(const job of jobs.values()){
      if(!polls.size)return
      if(job.issued)continue
      if(job.signal.aborted){finish(job);continue}
      const take=polls.values().next().value
      job.issued=true
      take({id:job.id,packet:job.packet})
      // A broken delivery is never reissued automatically.
      delete job.packet
    }
  }
  function poll(signal){
    if(signal.aborted||polls.size>=2)return answer({},429)
    return new Promise(resolve=>{
      const take=code=>{
        if(!polls.delete(take))return
        clearTimeout(timer)
        signal.removeEventListener('abort',end)
        resolve(answer(code))
      }
      const end=()=>take({}),timer=setTimeout(end,15000)
      signal.addEventListener('abort',end,{once:true})
      polls.add(take)
      dispatch()
    })
  }
  async function handle(request){
    if(stopped||request.method!=='POST')return answer({},404)
    if(paused)return answer({},503)
    const raw=request.headers.get('authorization')||''
    const token=raw.startsWith('Bearer ')?raw.slice(7):''
    if(!matches(token,info.key)&&!matches(token,info.ticket))return answer({},401)
    const input=await request.json().catch(()=>null)
    if(!input||input.model!==model)return answer({},400)
    if(stopped||paused)return answer({},503)
    if(input.op==='pair'){
      if(!matches(token,info.ticket)||Date.now()>info.until||!hex(input.key)||input.key===token)return answer({},401)
      const next={model,key:digest(input.key)}
      save(file(path),JSON.stringify(next),true)
      info=next
      return answer({paired:true})
    }
    if(!matches(token,info.key))return answer({},401)
    if(input.op==='hello')return answer({paired:true})
    if(input.op==='warmup'){
      if(input.progress!==undefined&&(!Number.isInteger(input.progress)||input.progress<0||input.progress>100))
        return answer({},400)
      stage=input.progress??'starting'
      warming=Date.now()
      return answer({received:true})
    }
    if(input.op==='poll'){
      seen=Date.now()
      return poll(request.signal)
    }
    const job=jobs.get(input.id)
    if(!job?.issued||job.signal.aborted)return answer({},410)
    seen=Date.now()
    if(input.op==='heartbeat')return answer({active:true})
    if(input.op!=='complete')return answer({},400)
    let result
    try{result=displayReply(input.reply)}catch{}
    finish(job,result)
    return answer({received:!!result})
  }
  function exchange(packet,signal){
    if(availability()!=='ready'||jobs.size>=2)throw unavailable()
    signal.throwIfAborted()
    const clean=cleanPacket(packet,model)
    return new Promise((resolve,reject)=>{
      const job={id:randomUUID(),resolve,reject,packet:clean,signal}
      job.cancel=()=>finish(job)
      job.timeout=setTimeout(job.cancel,90000)
      signal.addEventListener('abort',job.cancel,{once:true})
      jobs.set(job.id,job)
      dispatch()
    })
  }
  // A stopped container keeps its original bootstrap ticket. The pairing
  // window opens only for an owner-approved wake. A paired device never
  // regains permission to use a ticket. Invalidate polls across a power cycle.
  function pause(){
    if(jobs.size)throw unavailable()
    paused=true
    for(const take of polls)take({})
    seen=warming=0
    stage='starting'
  }
  function resume(){
    if(info.ticket&&info.deferred&&info.until<Date.now()){
      const next={...info,until:Date.now()+2*3600000}
      save(file(path),JSON.stringify(next),true)
      info=next
    }
    paused=false
  }
  function stop(){
    stopped=true
    for(const take of polls)take({})
    for(const job of jobs.values())finish(job)
  }
  return {handle,exchange,stop,availability,pause,resume}
}
