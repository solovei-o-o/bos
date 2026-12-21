// Disposable native previews share lifecycle only. Each invocation owns its
// own encrypted store, loopback listener, access policy and role cookies.
import {randomBytes,randomInt,randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'

const root=new URL(import.meta.dirname.endsWith('/mac')?'../runtime/':'../dist/runtime/',import.meta.url)
export const load=name=>import(new URL(name+'.mjs',root))
const {init,open,check}=await load('instance')
const {listen}=await load('http')
const {trimCalls}=await load('rooms/handler')
const offline=()=>{throw Error('Offline demo')}

export async function openPreview({prefix,folder,company,email,ports},configure){
  const master=randomBytes(32)
  const account={company,email,password:randomUUID(),origin:'https://localhost:'+randomInt(...ports)}
  if(process.env.BOS_LOOPBACK_HYBRID==='required')account.strictHybrid=true
  let base,run,store,timer,beacon,closing
  async function dispose(){
    clearInterval(timer)
    clearTimeout(beacon)
    try{await run?.stop()}finally{
      try{store?.close()}finally{if(base)rmSync(base,{recursive:true,force:true})}
    }
  }
  const close=()=>closing??=dispose()
  try{
    base=mkdtempSync(join(tmpdir(),prefix))
    const dir=join(base,folder)
    await init(dir,master,account,randomUUID())
    store=open(dir,master)
    master.fill(0)
    store.infrastructureFetch=offline
    const {identity,route,presence,...controls}=await configure(store,account)
    account.password=''
    run=await listen(store,{bind:'127.0.0.1',disableJobs:true,route})
    timer=setInterval(()=>trimCalls(store.env),5000).unref()
    if(presence){
      const schedule=()=>{
        if(!closing)beacon=setTimeout(async()=>{
          try{await presence();schedule()}catch{/* End the simulated heartbeat. */}
        },30000).unref()
      }
      schedule()
    }
    return {status:{ready:true,origin:run.u.origin,pin:run.cert.fingerprint256,...identity},close,...controls}
  }catch(e){await close();throw e}
  finally{master.fill(0);account.password=''}
}

// A signal, stdin EOF or loss of the output pipe must release the same
// helper even when the parent closed its window during startup.
async function main(start){
  check(!process.stdin.isTTY&&!process.stdout.isTTY&&process.argv.length===2)
  process.umask(0o077)
  globalThis.fetch=offline
  const input=createInterface({input:process.stdin,terminal:false,historySize:0})
  const stop=()=>input.close()
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
  process.stdout.on('error',stop)
  let current,heartbeat,last
  try{
    for await(const line of input){
      if(current){
        if(!current.assign||line!=='assign')break
        process.stdout.write(JSON.stringify({assignment:await current.assign()})+'\n')
        continue
      }
      current=await start(line)
      process.stdout.write(JSON.stringify(current.status)+'\n')
      if(current.progress)heartbeat=setInterval(()=>{
        const line=JSON.stringify({progress:current.progress()})
        if(line!==last){last=line;process.stdout.write(line+'\n')}
      },800).unref()
    }
  }finally{
    clearInterval(heartbeat)
    input.close()
    try{await current?.close()}finally{process.stdin.destroy()}
  }
}

export function runPreview(entry,start){
  if(process.argv[1]&&pathToFileURL(process.argv[1]).href===entry)main(start).catch(()=>{
    process.exitCode=1
    if(!process.stdout.isTTY)process.stdout.write('{"ready":false}\n')
  })
}
