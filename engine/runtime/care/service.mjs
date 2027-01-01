import {X509Certificate} from 'node:crypto'
import {existsSync,rmSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {resolveSiteActor} from '../core.mjs'
import {guard,save,read} from '../secure.mjs'
import {keyfile} from '../credentials.mjs'
import {verifyBackup} from '../archive.mjs'
import {checkChannel,digest,installed,newer} from './channel.mjs'
import {profile,entries,makeSnapshot,available} from './snapshots.mjs'

const hour=3600000,day=24*hour,second=1000
const codes=['storage','backup','replica','retention','key','overdue','disk','certificate','channel','upgrade','ai']
const date=x=>Number.isSafeInteger(x)&&x>0?x:null
const validRelease=x=>{try{newer(x);return x}catch{return null}}
const log=entry=>process.stderr.write(JSON.stringify({event:'bos.care',...entry})+'\n')
const journal=p=>join(p.state,'report.json')
const clean=e=>date(e?.at)&&codes.includes(e?.code)&&typeof e?.active==='boolean'?{at:e.at,code:e.code,active:e.active}:null
const fresh=()=>({verified:null,mirrored:null,lastAttempt:null,checked:null,latest:null,sameSchema:null,active:[],history:[]})
function stored(p){
  if(!existsSync(journal(p)))return fresh()
  const data=JSON.parse(read(journal(p),32768))
  return {verified:date(data.verified),mirrored:date(data.mirrored),lastAttempt:date(data.lastAttempt),
    checked:date(data.checked),latest:validRelease(data.latest),sameSchema:typeof data.sameSchema==='boolean'?data.sameSchema:null,
    active:codes.filter(c=>data.active.includes(c)),history:data.history.map(clean).filter(Boolean).slice(-40)}
}
function list(p){
  try{return entries(p.vault)}catch{return []}
}
function validKey(p){
  if(!existsSync(join(p.state,'recovery.sha256')))return !entries(p.vault).length
  const recovery=keyfile(p.recovery,p.dir)
  try{return digest(recovery)===read(join(p.state,'recovery.sha256'),64).toString()}finally{recovery.fill(0)}
}
function report(p,data,env,busy=null){
  const files=p?list(p):[]
  const due=p?(data.verified&&files.length?data.verified+p.hours*hour:0):null
  return {version:installed,enabled:!!p,run:busy,hours:p?.hours??null,keep:p?.keep??null,count:files.length,
    replica:!!p?.mirror,mirrorAt:data.mirrored,automatic:env.BOS_UPDATE_CHECK==='1',separateKey:!!p?.external,
    ...data,next:due,history:data.history.slice(-12).reverse()}
}
export function localReport(dir,env){
  const p=profile(dir,env)
  return report(p,stored(p),env)
}
export function verifyLatest(dir,env){
  const p=profile(dir,env),latest=entries(p.vault)[0]
  if(!latest||!validKey(p))throw Error('Missing backup or recovery key')
  const k=keyfile(p.recovery,p.dir)
  try{
    const local=verifyBackup(join(p.vault,latest),k)
    const mirror=p.mirror?verifyBackup(join(p.mirror,latest),k).archiveVerified:null
    return {...local,mirror}
  }finally{k.fill(0)}
}
export function maintain(instance,env,{clock=Date.now,channel=checkChannel,notify=log,schedule=true}={}){
  let p,data,job=null,running=null,closed=false,first,timer,refusedUntil={},dirty=false
  const now=()=>clock()
  function alert(code,active){
    if(data.active.includes(code)===!!active)return
    if(active)data.active.push(code)
    else data.active=data.active.filter(c=>c!==code)
    const event={at:now(),code,active:!!active}
    data.history.push(event)
    data.history=data.history.slice(-40)
    dirty=true
    notify(event)
  }
  function persist(){
    if(!p||!dirty)return
    try{save(journal(p),JSON.stringify(data),true);dirty=false}catch{alert('storage',true)}
  }
  try{
    p=profile(instance.dir,env)
    data=stored(p)
    // Only the office writer can start this service. A crash may have left
    // encrypted staging data before the child finished.
    for(const n of readdirSync(p.state)){
      if(/^snapshot-[A-Za-z0-9]{6}$/.test(n)){
        guard(join(p.state,n),true)
        rmSync(join(p.state,n),{recursive:true})
      }
    }
  }catch{p=null;data=fresh();alert('storage',true)}
  function health(){
    if(!p)return
    try{
      const names=entries(p.vault)
      const newest=Number(names[0]?.split('-')[1]||0)
      const overdue=!!data.verified&&(!names.length||newest>now()+300000||now()-newest>p.hours*hour+hour||data.verified>now()+300000)
      alert('overdue',overdue)
      alert('disk',[p.state,p.vault,instance.dir].some(x=>available(x)<512*1024*1024))
      const cert=new X509Certificate(instance.c.tls.cert)
      alert('certificate',cert.validToDate-now()<Math.min(7*day,(cert.validToDate-cert.validFromDate)/5))
      alert('storage',false)
      alert('upgrade',!!data.latest&&newer(data.latest))
    }catch{alert('storage',true)}
    try{alert('key',!validKey(p))}catch{alert('key',true)}
    if(p.mirror&&data.verified){
      try{
        const latest=entries(p.vault)[0]
        alert('replica',!latest||!entries(p.mirror).includes(latest))
      }catch{alert('replica',true)}
    }else if(!p.mirror)alert('replica',false)
    persist()
  }
  function view(){return report(p,data,env,running)}
  async function snapshot(){
    data.lastAttempt=now();dirty=true
    try{
      const result=await makeSnapshot(instance,p)
      data.verified=now()
      if(result.mirrored)data.mirrored=data.verified
      alert('backup',false)
      alert('retention',!result.pruned)
      alert('replica',p.mirror&&!result.mirrored)
      notify({at:data.verified,status:'archive_verified'})
      return true
    }catch{alert('backup',true);return false}
  }
  async function checkUpdates(){
    try{
      const latest=await channel(data.latest&&newer(data.latest)?data.latest:installed)
      data.checked=now()
      data.latest=latest.version
      data.sameSchema=latest.sameSchema
      dirty=true
      alert('upgrade',newer(data.latest))
      alert('channel',false)
      return true
    }catch{alert('channel',true);return false}
  }
  function trigger(action,{manual=false}={}){
    if(closed||!p||job||!['backup','check'].includes(action)||manual&&refusedUntil[action]>now())return null
    if(manual)refusedUntil[action]=now()+15*second
    running=action
    job=Promise.resolve().then(action==='backup'?snapshot:checkUpdates).finally(()=>{
      job=null;running=null;health();persist()
    })
    return job
  }
  let attempted=0
  async function tick(){
    if(!p||closed||job)return
    health()
    const due=!data.verified||!list(p).length||data.verified>now()+300000||now()-data.verified>=p.hours*hour
    if(due&&(!data.lastAttempt||now()<data.lastAttempt||now()-data.lastAttempt>=15*60*second))await trigger('backup')
    if(env.BOS_UPDATE_CHECK==='1'&&(!data.checked||now()-data.checked>=day)&&now()-attempted>=hour){
      attempted=now()
      await trigger('check')
    }
  }
  const attempt=()=>tick().catch(()=>{alert('storage',true);persist()})
  health()
  if(schedule&&p){
    first=setTimeout(attempt,15000).unref()
    timer=setInterval(attempt,15*60*second).unref()
  }
  const service={view,trigger,tick,health,signal:(code,enabled)=>{if(codes.includes(code)){alert(code,enabled);persist()}},
    async close(){closed=true;clearTimeout(first);clearInterval(timer);await job}}
  instance.care=service
  return service
}

export async function careView(req,instance){
  const {env,care}=instance,actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  const respond=(code,status)=>Response.json({code},{status})
  if(actor.appRole!=='owner'||actor.mobileGrant)return respond('owner_required',403)
  const url=new URL(req.url)
  if(url.search)return respond('invalid_query',400)
  if(!care)return respond('care_unavailable',503)
  if(req.method==='GET')return Response.json(care.view())
  if(req.method!=='POST')return respond('invalid_method',405)
  if(req.headers.get('origin')!==instance.c.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return respond('origin',403)
  const payload=await req.json().catch(()=>null)
  if(!payload||Object.keys(payload).length!==1||!['backup','check'].includes(payload.action))return respond('invalid_action',400)
  await actor.validate(env.DB)
  if(!care.trigger(payload.action,{manual:true}))return respond('busy',409)
  return Response.json(care.view(),{status:202})
}
