// One stdio lifecycle for setup, Work and private prompts. Policy, account
// binding and the allowed methods stay with the caller. No calls are replayed.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

export function openChannel(binary,cwd,{flags=[],env,notify,clientInfo,methods,onClose,signal,
  disconnected='ChatGPT Work service disconnected',failure=(method,error)=>
    Object.assign(Error('ChatGPT Work rejected '+method),{code:error.code})}){
  signal?.throwIfAborted()
  const child=spawn(binary,[...flags,'app-server','--listen','stdio://'],{
    cwd,env,windowsHide:true,shell:false,stdio:['pipe','pipe','ignore']
  })
  const stream=createInterface({input:child.stdout})
  const pending=new Map()
  let next=0,ended=false,finish,terminate,force,initialized
  const stopped=new Promise(resolve=>{finish=resolve})
  function close(){
    if(ended)return stopped
    ended=true
    signal?.removeEventListener('abort',close)
    stream.close()
    for(const p of pending.values())p.reject(Error(disconnected))
    pending.clear()
    child.stdin.end()
    if(child.pid&&child.exitCode===null&&child.signalCode===null){
      // Graceful EOF first. Bound cleanup only for the child we started.
      terminate=setTimeout(()=>child.kill('SIGTERM'),signal?650:2200)
      force=setTimeout(()=>child.kill('SIGKILL'),signal?1850:3500)
    }
    onClose?.()
    return stopped
  }
  signal?.addEventListener('abort',close,{once:true})
  child.once('close',()=>{close();clearTimeout(terminate);clearTimeout(force);finish()})
  child.once('error',close)
  child.stdin.on('error',close)
  stream.on('close',close)
  stream.on('error',close)
  const send=packet=>{
    if(!ended&&!child.stdin.destroyed)child.stdin.write(JSON.stringify(packet)+'\n')
    else close()
  }
  stream.on('line',raw=>{
    if(ended)return
    let packet
    try{packet=JSON.parse(raw)}catch{return}
    if(!packet||typeof packet!=='object')return
    if(packet.method){
      if(packet.id!==undefined)send({id:packet.id,error:{code:-32601,message:'Interactive calls are disabled.'}})
      else notify?.(packet.method,packet.params||{})
      return
    }
    const p=pending.get(packet.id)
    if(!p)return
    pending.delete(packet.id)
    if(packet.error)p.reject(failure(p.method,packet.error))
    else p.resolve(packet.result)
  })
  function call(method,params){
    return new Promise((resolve,reject)=>{
      if(ended||methods&&!methods.has(method))return reject(Error(disconnected))
      const id=++next
      const timeout=setTimeout(()=>{
        pending.delete(id)
        reject(Error(methods?'timeout':'Timed out waiting for '+method))
      },25000)
      pending.set(id,{method,resolve:r=>{clearTimeout(timeout);resolve(r)},reject:e=>{clearTimeout(timeout);reject(e)}})
      try{send({id,method,params})}catch{close()}
    })
  }
  function ready(){
    return initialized??=call('initialize',{clientInfo,capabilities:{experimentalApi:true}})
      .then(()=>send({method:'initialized'}))
  }
  return {call,ready,close}
}

// Setup alone can manage its plugin catalog and empty installation threads.
export async function openServer(binary,cwd,{flags=[],notify}={}){
  const channel=openChannel(binary,cwd,{flags,notify,clientInfo:{name:'bos_installer',title:'bOS Setup',version:'8.0.0'}})
  try{
    await channel.ready()
    return {call:channel.call,close:channel.close}
  }catch(e){await channel.close();throw e}
}
