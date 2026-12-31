// Launch only a previously verified native runtime. No inference port,
// proxy, remote URL, plugin, workspace path or provider token in the child.
import {spawn,execFileSync} from 'node:child_process'
import {request} from 'node:http'
import {mkdtemp,writeFile,rm,lstat} from 'node:fs/promises'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {totalmem,availableParallelism} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {verifyFiles} from './files.mjs'
import {machine,profile} from './catalog.mjs'

const MiB=1024**2
const GiB=1024*MiB
export function limits(model,device=machine()){
  const m=profile(model)
  if(device==='cuda'){
    if(machine()!=='linux-x64')throw Error('Use an x86-64 Linux instance with NVIDIA CUDA')
    const free=Number(execFileSync('nvidia-smi',['--id=0','--query-gpu=memory.free','--format=csv,noheader,nounits'],
      {timeout:8000,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim())
    if(!Number.isFinite(free)||free<Math.max(m.size/MiB+1870,(m.vram-1)*1024))throw Error('Not enough GPU memory')
  }else if(device!==machine()||Math.min(totalmem(),process.constrainedMemory()||Infinity)<(m.ram-0.5)*GiB){
    throw Error('Check machine type and available memory')
  }
}

function call(socketPath,key,path,data,signal){
  const payload=data&&Buffer.from(JSON.stringify(data))
  return new Promise((ok,fail)=>{
    const req=request({socketPath,method:payload?'POST':'GET',agent:false,path,signal,headers:{
      'Authorization':'Bearer '+key,...(payload?{'Content-Type':'application/json','Content-Length':payload.length}:{})}},
      async res=>{
        try{
          if(res.statusCode!==200||!/^application\/json\b/i.test(res.headers['content-type']||''))throw Error()
          const parts=[]
          let n=0
          for await(const part of res){
            if((n+=part.length)>131072)throw Error()
            parts.push(part)
          }
          ok(JSON.parse(Buffer.concat(parts).toString('utf8')))
        }catch{res.destroy();fail(Error('Invalid inference reply'))}
      })
    req.once('error',()=>fail(Error('Local inference unavailable')))
    req.end(payload)
  })
}
export const alias=model=>'bos-x-'+model
export function cleanPacket(data,model){
  if(data?.model!==alias(model)||data.stream!==false||!Number.isInteger(data.max_tokens)||data.max_tokens<1||data.max_tokens>980||
    !Array.isArray(data.messages)||![2,4].includes(data.messages.length))throw Error('Invalid request')
  const roles=data.messages.length===2?['system','user']:['system','user','assistant','user']
  const messages=data.messages.map(({role,content},i)=>{
    if(role!==roles[i]||typeof content!=='string'||content.length>12500)throw Error('Invalid message')
    return {role,content}
  })
  return {model:data.model,messages,stream:false,max_tokens:data.max_tokens}
}
export function question(model){
  return {model:alias(model),stream:false,max_tokens:16,messages:[{role:'system',content:'Follow the request exactly.'},
    {role:'user',content:'Return only the word OK.'}]}
}
export async function runModel({path,model,device=machine(),signal}){
  limits(model,device)
  const {archive,weights}=await verifyFiles(path,model,device,signal)
  signal?.throwIfAborted()
  const tmp=await mkdtemp('/tmp/bos-x-')
  const bin=join(tmp,'llama-b13368')
  const sock=join(tmp,'q.sock'),password=join(tmp,'key')
  const key=randomBytes(32).toString('hex')
  const gpu=device==='cuda',linux=process.platform==='linux'
  const env={PATH:'/usr/bin:/bin',HOME:tmp,TMPDIR:tmp,TMP:tmp,XDG_CACHE_HOME:tmp,
    ...(linux?{LD_LIBRARY_PATH:bin+(gpu?':/usr/local/cuda/lib64:/usr/local/nvidia/lib64:/usr/lib/x86_64-linux-gnu:/usr/local/cuda-12.8/compat':'')}:{})}
  let child,done,closing
  const stop=()=>closing??=(async()=>{
    signal?.removeEventListener('abort',cancel)
    if(child&&child.exitCode===null&&!child.signalCode){
      child.kill('SIGTERM')
      const timer=setTimeout(()=>child.kill('SIGKILL'),5000)
      try{await done}finally{clearTimeout(timer)}
    }
    await rm(tmp,{recursive:true,force:true})
  })()
  const cancel=()=>{void stop().catch(()=>{})}
  try{
    execFileSync('/usr/bin/tar',['-xzf',archive,'-C',tmp],{env,timeout:60000,stdio:'ignore'})
    await writeFile(password,key+'\n',{mode:0o600,flag:'wx'})
    const args=['--host',sock,'--model',weights,'--alias',alias(model),'--api-key-file',password,'--offline','--log-disable',
      '--no-webui','--no-slots','--no-ui-mcp-proxy','--cache-ram','0','--no-cache-prompt','--no-mmproj','--jinja',
      '--reasoning','off','--parallel','2','--ctx-size','16384','--batch-size','256','--ubatch-size','128',
      '--flash-attn','on','--cache-type-k','q8_0','--cache-type-v','q8_0','--threads',String(Math.min(8,availableParallelism())),
      '--temp','0.3','--seed','84','--top-p','0.85','--top-k','20','--min-p','0','--presence-penalty','0.5',
      '--no-context-shift','--no-perf',...(gpu?['--device','CUDA0','--n-gpu-layers','all','--fit','off']:
        linux?['--no-repack','--no-warmup']:[])]
    signal?.throwIfAborted()
    child=spawn(join(bin,'llama-server'),args,{cwd:tmp,env,stdio:'ignore'})
    done=new Promise(resolve=>{
      child.once('error',()=>resolve(1))
      child.once('exit',code=>resolve(code??1))
    })
    signal?.addEventListener('abort',cancel,{once:true})
    done.then(cancel)
    const deadline=Date.now()+150000
    while(Date.now()<deadline&&!closing){
      try{
        const s=await lstat(sock)
        if(s.isSocket()&&s.uid===process.getuid()){
          await call(sock,key,'/health',null,AbortSignal.timeout(2200))
          const exchange=(packet,abort)=>call(sock,key,'/v1/chat/completions',cleanPacket(packet,model),abort)
          return {exchange,done,stop}
        }
      }catch{}
      await delay(240,undefined,{signal})
    }
    throw Error('Model startup failed')
  }catch(e){
    await stop()
    throw e
  }
}
