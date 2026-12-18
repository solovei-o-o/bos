// Local, reproducible Money Station experience. Launch only from a new demo
// process. No saved credentials, real workspace directory or provider access.
import {randomBytes,randomInt,randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
const root=new URL(import.meta.dirname.endsWith('/mac')?'../runtime/':'../dist/runtime/',import.meta.url)
const load=name=>import(new URL(name+'.mjs',root))
const {init,open,check}=await load('instance')
const {router,listen}=await load('http')
const {append}=await load('work/events')
const {trimCalls}=await load('rooms/handler')
const {handleSiteApi}=await load('core')
import {copy,seed} from './demo-seed.mjs'
const cookie=s=>s.split(';',1)[0]
const connectOff=()=>{throw Error('Offline demo')}
const newId=randomUUID

export async function showcase(lang='uk'){
  check(Object.hasOwn(copy,lang))
  const base=mkdtempSync(join(tmpdir(),'bos-moneystation-')),dir=join(base,'workspace')
  const master=randomBytes(32)
  let run,store,timer,beacon,closing
  async function dispose(){
    clearInterval(timer);clearInterval(beacon)
    try{await run?.stop()}finally{
      try{store?.close()}finally{rmSync(base,{recursive:true,force:true})}
    }
  }
  const close=()=>closing??=dispose()
  try{
    const account={company:'Money Station · DEMO',email:'employee@company.example',password:newId(),
      origin:'https://localhost:'+randomInt(22000,45099),strictHybrid:process.env.BOS_LOOPBACK_HYBRID==='required'}
    await init(dir,master,account,newId())
    store=open(dir,master)
    master.fill(0)
    store.env.BOS_LOCAL_REHEARSAL=true
    store.infrastructureFetch=connectOff
    const normal=router(store)
    const {identity,presence,assign,progress}=await seed(store,account,lang,normal,{handleSiteApi,append,check})
    account.password=''
    const allowed=[identity.employee,identity.colleague,identity.customer,identity.buyer,identity.finance].map(cookie)
    const refuse=()=>Response.json({code:'demo_scope'},{status:403})
    const route=async req=>{
      const path=new URL(req.url).pathname,read=req.method==='GET'||req.method==='HEAD'
      // WebKit intentionally omits credentials on this static PWA request.
      if(read&&path==='/ym-notify/manifest.json')return normal(req)
      const jar=(req.headers.get('cookie')||'').split(/;\s*/)
      const active=allowed.filter(item=>jar.includes(item))
      if(active.length!==1)return refuse()
      const client=active[0]===allowed[2]
      if(path==='/api/bos/visit'){
        if(!client||req.method!=='POST'||(await req.clone().json().catch(()=>null))?.action!=='welcome')return refuse()
      }else if(path.startsWith('/api/')){
        if(client!==(path==='/api/bos/client')||path.endsWith('/upload'))return refuse()
        if(!read&&(/^\/api\/(?:leadgen\/(auth|access|phone|mail)|admin\/|worker-order|bos\/(connectors|company)|team\/(login-keys|frontier|connections|external|oauth|model|send-mail|telegram|google|slack|push))/.test(path)))return refuse()
        if(!read&&['/api/bos/client','/api/bos/clients'].includes(path)){
          const body=await req.clone().json().catch(()=>null)
          if(body?.room&&body.room!==identity.room||['signOut','invite','recover','recovery','configure','assign','access','link'].includes(body?.action))return refuse()
        }
      }else if(!read||(!path.startsWith('/assets/')&&!path.startsWith('/ym-')&&!path.endsWith('.css')&&!['/favicon.ico',...(client?['/client']:['/crm','/buyer'])].includes(path)))return refuse()
      return normal(req)
    }
    run=await listen(store,{bind:'127.0.0.1',disableJobs:true,route})
    timer=setInterval(()=>trimCalls(store.env),5000).unref()
    beacon=setInterval(()=>{void presence().catch(()=>clearInterval(beacon))},30000).unref()
    return {status:{ready:true,origin:run.u.origin,pin:run.cert.fingerprint256,...identity},close,assign,progress}
  }catch(e){await close();throw e}
  finally{master.fill(0)}
}
async function main(){
  check(!process.stdin.isTTY&&!process.stdout.isTTY&&process.argv.length===2)
  process.umask(0o077)
  // The helper is dedicated to this demo and cannot contact a provider.
  globalThis.fetch=connectOff
  const input=createInterface({input:process.stdin,terminal:false,historySize:0})
  const stop=()=>input.close()
  process.once('SIGTERM',stop);process.once('SIGINT',stop);process.stdout.on('error',stop)
  let current,heartbeat,last
  try{
    for await(const line of input){
      if(current){
        if(line!=='assign')break
        process.stdout.write(JSON.stringify({assignment:await current.assign()})+'\n')
      }else{
        current=await showcase(line)
        process.stdout.write(JSON.stringify(current.status)+'\n')
        heartbeat=setInterval(()=>{
          const line=JSON.stringify({progress:current.progress()})
          if(line!==last){last=line;process.stdout.write(line+'\n')}
        },800).unref()
      }
    }
  }finally{clearInterval(heartbeat);input.close();await current?.close();process.stdin.destroy()}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{
  process.exitCode=1
  if(!process.stdout.isTTY)process.stdout.write('{"ready":false}\n')
})
