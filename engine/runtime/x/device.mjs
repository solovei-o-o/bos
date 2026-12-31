// Outbound-only worker. This file runs on the compute machine. No browser,
// bOS database, server private key, account APIs or office credentials.
import {request} from 'node:https'
import {randomBytes} from 'node:crypto'
import {readFile,writeFile,rename,unlink} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {workerPath,hex,displayReply} from './wire.mjs'
import {publicIPv4} from './address.mjs'
import {prepareFiles,directory} from './files.mjs'
import {profile,modelProgress} from './catalog.mjs'
import {cleanPacket,runModel,question} from './runner.mjs'

export function officeOrigin(value){
  const u=new URL(value)
  if(value!==u.origin||u.protocol!=='https:'||u.port||
    !(publicIPv4(u.hostname)||/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/.test(u.hostname)&&!u.hostname.endsWith('.localhost')))
    throw Error('Use an exact company HTTPS origin')
  return value
}
export function channel(origin,model,key){
  const url=officeOrigin(origin)+workerPath
  profile(model)
  if(!hex(key))throw Error('Missing device key')
  return async(message,abort)=>{
    const data=Buffer.from(JSON.stringify({...message,model}))
    const limit=AbortSignal.timeout(24000)
    const signal=abort?AbortSignal.any([limit,abort]):limit
    return new Promise((ok,fail)=>{
      const req=request(url,{method:'POST',agent:false,signal,minVersion:'TLSv1.3',ecdhCurve:'X25519MLKEM768',
        rejectUnauthorized:true,headers:{'content-type':'application/json','content-length':data.length,authorization:'Bearer '+key}},async res=>{
        try{
          if(res.statusCode!==200){
            res.destroy()
            return ok({code:res.statusCode})
          }
          if(!/^application\/json\b/i.test(res.headers['content-type']||''))throw Error()
          let size=0
          const bytes=[]
          for await(const part of res){
            if((size+=part.length)>196608)throw Error()
            bytes.push(part)
          }
          ok({code:200,body:JSON.parse(Buffer.concat(bytes).toString('utf8'))})
        }catch{res.destroy();fail(Error('Invalid office message'))}
      })
      req.once('error',()=>fail(Error('Office connection unavailable')))
      req.end(data)
    })
  }
}

// Missing acknowledgements never trigger another inference or reuse a credential.
export async function connect(post,initial,key,signal){
  const hello=await post({op:'hello'},signal)
  if(hello.code===200&&hello.body?.paired===true)return
  if(hello.code!==401||!initial||!hex(key))throw Error('Pairing pending')
  const result=await initial({op:'pair',key},signal)
  if(result.code!==200||result.body?.paired!==true)throw Error('Device not paired')
}
async function processOne({post,model,exchange,signal},job){
  const {id}=job
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid ticket')
  const ac=new AbortController()
  const timeout=AbortSignal.any([ac.signal,signal,AbortSignal.timeout(86000)])
  const check=async()=>{
    while(!timeout.aborted){
      try{
        await delay(3500,undefined,{signal:timeout})
        const r=await post({op:'heartbeat',id},timeout)
        if(r.code!==200||r.body?.active!==true)break
      }catch{break}
    }
    ac.abort()
  }
  void check()
  let reply
  try{reply=displayReply(await exchange(cleanPacket(job.packet,model),timeout))}catch{}
  finally{ac.abort()}
  if(!signal.aborted)await post({op:'complete',id,reply},signal)
}
export async function work(config){
  const {post,signal}=config
  const loop=async()=>{
    let ms=500
    while(!signal.aborted){
      try{
        const result=await post({op:'poll'},signal)
        if(result.code!==200)throw Error('Unavailable')
        if(result.body?.id)await processOne(config,result.body)
        ms=500
      }catch{
        if(signal.aborted)return
        await delay(ms,undefined,{signal}).catch(()=>{})
        ms=Math.min(ms*2,20000)
      }
    }
  }
  await Promise.all([loop(),loop()])
}
async function store(file,data){
  const next=file+'.'+randomBytes(8).toString('hex')
  await writeFile(next,JSON.stringify(data),{mode:0o600,flag:'wx'})
  await rename(next,file)
}
export async function startDevice(path,device,signal,initial){
  const root=await directory(resolve(path),true)
  const file=join(root,'link.json')
  let config
  try{config=JSON.parse(await readFile(file,'utf8'))}
  catch(e){
    if(e.code!=='ENOENT'||!initial)throw e
    const {origin,model,ticket}=JSON.parse(await readFile(initial,'utf8'))
    officeOrigin(origin)
    profile(model)
    if(!hex(ticket))throw Error('Missing pairing ticket')
    config={origin,model,ticket,key:randomBytes(32).toString('hex')}
    await store(file,config)
  }
  if(initial)await unlink(initial).catch(e=>{if(e.code!=='ENOENT')throw e})
  const {origin,model,ticket,key}=config
  const post=channel(origin,model,key)
  for(let n=0;;n++){
    try{
      await connect(post,ticket?channel(origin,model,ticket):null,key,signal)
      if(ticket)await store(file,{origin,model,key})
      break
    }catch{
      if(n>=240)throw Error('Check device registration')
      await delay(5000,undefined,{signal})
    }
  }
  // Keep the office usable while the model is preparing. Only a paired
  // worker reports progress, and no prompt can be leased during this step.
  let progress,runner
  const warmup=new AbortController()
  const scope=AbortSignal.any([signal,warmup.signal])
  const report=async()=>{
    while(!scope.aborted){
      try{await post({op:'warmup',progress},scope)}catch{}
      await delay(8000,undefined,{signal:scope}).catch(()=>{})
    }
  }
  const reporting=report()
  try{
    await prepareFiles(root,model,device,{signal,progress:modelProgress(model,n=>{progress=n})})
    progress=undefined
    runner=await runModel({path:root,model,device,signal})
    const reply=displayReply(await runner.exchange(question(model),AbortSignal.any([signal,AbortSignal.timeout(90000)])))
    if(!/^ok[.!]?$/i.test(reply.choices[0].message.content))throw Error('Model check failed')
    warmup.abort()
    await reporting
    process.stdout.write('bOS X compute ready\n')
    const ac=new AbortController()
    try{
      await Promise.race([runner.done,work({model,post,exchange:runner.exchange,signal:AbortSignal.any([ac.signal,signal])})])
      if(!signal.aborted)throw Error('Inference stopped')
    }finally{ac.abort()}
  }finally{
    warmup.abort()
    await reporting
    await runner?.stop()
  }
}
if(import.meta.main){
  process.umask(0o077)
  const ac=new AbortController()
  process.once('SIGINT',()=>ac.abort())
  process.once('SIGTERM',()=>ac.abort())
  try{await startDevice(process.argv[2]||'./device','cuda',ac.signal,process.argv[3])}
  catch{
    if(!ac.signal.aborted){
      process.stderr.write('Check the bOS X device, network, GPU and installation files.\n')
      process.exitCode=1
    }
  }
}
