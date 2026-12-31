import {randomUUID} from 'node:crypto'
import {startupLimit} from './x/power.mjs'
import {calculate} from './x/exact.mjs'
import {modelAddress} from '../agents/model-address.mjs'
import {request} from 'node:http'
import {read} from './secure.mjs'
import {requireThat} from './rooms/base.mjs'

export function modelSettings(env,hostPort){
  if(!env.BOS_LOCAL_MODEL&&!env.BOS_LOCAL_PORT&&!env.BOS_LOCAL_KEY_FILE)return
  const port=Number(env.BOS_LOCAL_PORT),model=env.BOS_LOCAL_MODEL
  const {allowedModel,allowedPort}=modelAddress(model,env.BOS_LOCAL_PORT,hostPort)
  // Older service files can name a directory or a longer model alias directly.
  // Never offer those environment-only values in copyable shell instructions.
  const legacy=typeof model==='string'&&/^[a-zA-Z0-9._:/-]{1,125}$/.test(model)
  if((!allowedModel&&!legacy)||!allowedPort)
    throw Error('Invalid local inference settings')
  let key
  if(env.BOS_LOCAL_KEY_FILE){
    const secret=read(env.BOS_LOCAL_KEY_FILE,512)
    try{
      key=secret.toString('utf8').trim()
      if(!/^[A-Za-z0-9_./:+-]{8,500}$/.test(key))throw Error('Invalid local key file')
    }finally{secret.fill(0)}
  }
  return {port,model,key}
}
function languageHint(text){
  if(/[іїєґ]/i.test(text)&&!/[ыэёъ]/i.test(text))return 'Відповідай стисло, природною українською. Не змішуй мови. Зберігай числа, дати та імена з питання. Якщо фактів немає, скажи, що немає даних. Не приписуй собі виконаних дій.'
  if(/[א-ת]/.test(text))return 'Answer only in Hebrew. Keep the date, names and facts exactly as provided.'
  if(/[ыэёъ]/i.test(text)&&!/[іїєґ]/i.test(text))return 'Ответь кратко по-русски. Не добавляй вымышленных фактов.'
  return ''
}

function textOf(payload){
  const choice=payload?.choices?.[0]
  const msg=choice?.message
  if(payload?.error||payload?.choices?.length!==1||!msg||msg.role!=='assistant'||
    msg.tool_calls||msg.function_call||msg.refusal||
    choice.finish_reason!==undefined&&choice.finish_reason!=='stop')throw Error('Incomplete')
  const result=msg.content
  if(typeof result!=='string'||!result.trim()||result.length>5400)throw Error('Invalid result')
  return result.trim()
}
// Direct loopback HTTP. No proxy lookup, browser-provided endpoints, forwards,
// external tools, remote files or shell. Replies are display-only strings.
async function complete(config,prompt,counts,signal,turn=[],limit=980,observe,coreInstruction){
  const readResult=packet=>{
    const text=textOf(packet)
    observe?.(packet.usage)
    return text
  }
  // Only the internal Core adapter can supply instructions. Values from
  // a web form, a prior chat or the provider stay in user messages.
  const instruction=coreInstruction??'Answer in the language of the question. You are a private drafting assistant. You have no tools. Never say you executed an action. Do not invent workspace data.'
  const body=JSON.stringify({model:config.model,stream:false,max_tokens:limit,messages:[
    {role:'system',content:instruction+(counts?' Current visible counts: '+JSON.stringify(counts):'')},
    ...turn,{role:'user',content:prompt}]})
  if(config.exchange){
    const packet=JSON.parse(body)
    const hint=languageHint(prompt)
    if(hint)packet.messages[0].content+='\n'+hint+'\nHonor requests for another language.'
    for(const message of packet.messages)message.content=message.content.replaceAll('<|','< |').replaceAll('|>','| >')
    return readResult(await config.exchange(packet,signal))
  }
  const reply=await new Promise((ok,fail)=>{
    const call=request({hostname:'127.0.0.1',port:config.port,path:'/v1/chat/completions',
      method:'POST',agent:false,signal,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),
        ...(config.key?{Authorization:'Bearer '+config.key}:{})}},ok)
    call.on('error',fail)
    call.end(body)
  })
  if(reply.statusCode!==200||!/^application\/json\b/i.test(reply.headers['content-type']||'')){
    reply.destroy()
    throw Error('No local response')
  }
  const bytes=[]
  let size=0
  for await(const packet of reply){
    if((size+=packet.length)>131072)throw Error('Long local response')
    bytes.push(packet)
  }
  return readResult(JSON.parse(Buffer.concat(bytes).toString('utf8')))
}
export function localWorker(config){
  const jobs=new Map(),queue=[]
  const processor=config?.processor
  if(processor&&(!['server','vast'].includes(processor.type)||!['4b','9b','35b'].includes(processor.model)||
    typeof config.exchange!=='function'))throw Error('Invalid compute profile')
  // An old browser session cannot silently direct a private draft to a new host.
  const route=processor?randomUUID():undefined
  let running=0,stopped=false,probe
  const power=config?.power
  power?.busyWhile(()=>running>0||jobs.size>0||!!probe)
  const pump=()=>{
    while(!stopped&&running<2&&queue.length){
      const job=queue.shift()
      if(jobs.get(job.key)!==job)continue
      running++
      void job.run().finally(()=>{
        if(jobs.get(job.key)===job)jobs.delete(job.key)
        running--
        pump()
      })
    }
  }
  return {
    available:!!config,route,processor,
    get idleMinutes(){return power?.minutes},
    async gpu(input,validate){
      requireThat(!!power&&!stopped,409,'model_unavailable')
      return power.configure(input,validate)
    },
    get state(){return processor?(stopped?'offline':config.availability?.()??'ready'):undefined},
    async check(){
      if(!config||stopped)return 'unconfigured'
      if(probe||running||jobs.size||power?.editing)return 'busy'
      // The settings health check is never a paid wake-up.
      if(power?.minutes&&power.state()!=='ready')return power.state()==='sleeping'?'sleeping':'unavailable'
      const controller=probe=new AbortController()
      try{
        // A deployment check never takes text, credentials, an endpoint or
        // tools from the browser and does not create a workplace message.
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
        const reply=await complete(config,'Return only the word OK.',undefined,signal,[],16)
        if(processor&&!/^ok[.!]?$/i.test(reply))return 'unavailable'
        return 'ready'
      }catch{return controller.signal.aborted?'busy':'unavailable'}
      finally{if(probe===controller)probe=undefined}
    },
    busy:(seat,id)=>jobs.has(seat+'/'+id),
    mine(seat){
      return Array.from(jobs.values()).filter(job=>job.seat===seat&&job.phase)
        .map(({id,phase})=>({id,phase}))
    },
    ready(seat){
      if(config)requireThat(!stopped&&!power?.editing&&jobs.size<32&&[...jobs.keys()].filter(k=>k.startsWith(seat+'/')).length<4,429,'model_busy')
    },
    // Core, personal and module agents share the server's real queue and
    // Vast wake/sleep lease. No parallel runtime or path to a browser URL.
    analyse(seat,id,input,guard,outer){
      requireThat(!!config&&!stopped,409,'model_unavailable')
      this.ready(seat)
      outer.throwIfAborted()
      probe?.abort()
      const key=seat+'/'+id,controller=new AbortController()
      requireThat(!jobs.has(key),409,'model_busy')
      return new Promise((ok,fail)=>{
        const abort=()=>{controller.abort();fail(Error('cancelled'))}
        outer.addEventListener('abort',abort,{once:true})
        const job={key,controller,seat,id,phase:'queued',reject:fail,async run(){
          const signal=AbortSignal.any([controller.signal,AbortSignal.timeout((power?.minutes?startupLimit+60_000:0)+90_000)])
          let release,usage
          try{
            signal.throwIfAborted()
            await guard()
            signal.throwIfAborted()
            if(power)release=await power.acquire(signal)
            await guard()
            signal.throwIfAborted()
            job.phase='processing'
            const message=await complete(config,input.prompt,undefined,signal,[],980,u=>{usage=u},input.instruction)
            signal.throwIfAborted()
            ok({message,usage})
          }catch{fail(Error('model_unavailable'))}
          finally{release?.();outer.removeEventListener('abort',abort)}
        }}
        jobs.set(key,job)
        queue.push(job)
        pump()
      })
    },
    cancel(seat,id){
      const key=seat+'/'+id
      const job=jobs.get(key)
      if(!job)return
      job.controller.abort()
      job.reject?.(Error('cancelled'))
      jobs.delete(key)
      // Do not keep a forgotten prompt or a session closure behind a slow job.
      const place=queue.indexOf(job)
      if(place>=0)queue.splice(place,1)
    },
    stop(){
      stopped=true
      probe?.abort()
      for(const row of jobs.values()){row.controller.abort();row.reject?.(Error('stopped'))}
      jobs.clear()
      queue.length=0
    },
    start(ctx,q,done,prepare,recheck){
      probe?.abort()
      const key=ctx.k+'/'+q.id,controller=new AbortController()
      const job={key,controller,seat:ctx.k,id:q.id,phase:'queued',async run(){
        // Reserve time for boot separately from the inference deadline.
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout((power?.minutes?startupLimit+60_000:0)+90_000)])
        let answer,by=processor,release
        try{
          let counts=q.context?await ctx.counts():undefined
          await ctx.t.validate()
          signal.throwIfAborted()
          let selected=prepare()
          job.phase='processing'
          const prompt=q.text.replace(/^#bOS\/[a-z]+\n(?:#thread\/[0-9a-f-]{36}\n)?/,'')
          if(processor)answer=calculate(prompt,selected)
          if(answer!==undefined)by={type:'exact'}
          else{
            if(power){
              release=await power.acquire(signal)
              // Never send a cancelled, revoked or edited turn after a cold start.
              if(q.context)counts=await ctx.counts()
              await ctx.t.validate()
              signal.throwIfAborted()
              if(recheck)selected=recheck()
            }
            answer=await complete(config,prompt,counts,signal,selected)
          }
          signal.throwIfAborted()
        }catch{/* The browser offers a deliberate retry. No provider error text. */}
        finally{release?.()}
        job.phase=undefined
        if(!controller.signal.aborted)await done(signal.aborted?undefined:answer,by).catch(()=>{})
      }}
      jobs.set(key,job)
      queue.push(job)
      pump()
    }
  }
}
