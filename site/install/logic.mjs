// Public installer logic. No customer accounts, office API or financial integrations.
import {publicIPv4} from '../../engine/runtime/x/address.mjs'
import {models} from '../../engine/runtime/x/catalog.mjs'
export const issuer='https://b10s.click'
export const prefix='/install/x/'
export const validSHA=text=>typeof text==='string'&&/^[a-f0-9]{64}$/.test(text)
const validID=id=>typeof id==='string'&&/^[A-Za-z0-9._-]{1,96}$/.test(id)&&!id.startsWith('.')
export const nameFor=hash=>'bos-x-'+hash.slice(0,20)
export const planTypes={
  '9b':{ram:models['9b'].ram,cpu:4,disk:50},
  '4b':{ram:models['4b'].ram,cpu:2,disk:40},
  vast:{ram:4,cpu:2,disk:40},
  web:{ram:4,cpu:2,disk:40},
  '35b':{ram:models['35b'].ram,cpu:8,disk:80,selfOnly:true}
}
export const bytes=value=>new TextEncoder().encode(value)
export const hex=value=>Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,'0')).join('')
export const sha=async data=>hex(await crypto.subtle.digest('SHA-256',bytes(data)))
export function problem(error,status=400){throw Object.assign(Error('Installer request failed'),{error,status})}
const providers={0:'DigitalOcean',1:'Vultr',2:'Linode',4:'BitLaunch'}
const api='https://app.bitlaunch.io/api'
export const isToken=token=>typeof token==='string'&&/^[A-Za-z0-9_.=~+/:-]{16,3072}$/.test(token)
const clean=text=>typeof text==='string'?text.replace(/[^\p{L}\p{N} ()+.,:_-]/gu,'').trim().slice(0,64):''
const list=a=>Array.isArray(a)?a:[]
const integer=n=>Number.isSafeInteger(n)&&n>0
const uniq=rows=>[...new Map(rows.filter(Boolean).filter(r=>validID(r.id)).map(row=>[row.id,row])).values()]
const included=(items,...ids)=>list(items).some(item=>ids.includes(String(item)))

export async function bounded(stream,limit){
  if(!stream)problem('format')
  const reader=stream.getReader(),pieces=[]
  let total=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if((total+=value.length)>limit){await reader.cancel();problem('format',413)}
    pieces.push(value)
  }
  const bytes=new Uint8Array(total)
  let offset=0
  for(const value of pieces){bytes.set(value,offset);offset+=value.length}
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
  catch{problem('format')}
}

export function client(token,call=fetch){
  if(!isToken(token))problem('key',401)
  return async(path,data)=>{
    if(!/^\/(?:user|servers|ssh-keys|hosts-create-options\/[0124])$/.test(path)||data&&path!=='/servers')problem('format')
    let res
    try{
      res=await call(api+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json',
        ...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),
        redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(data?25000:12000)})
    }catch{problem('provider',503)}
    if(!res.ok){
      await res.body?.cancel()
      if(res.status===401||res.status===403)problem('key',401)
      if(res.status===429)problem('slow',429)
      if([400,402,422].includes(res.status))problem('rejected',422)
      problem('provider',503)
    }
    return bounded(res.body,2097152)
  }
}
export async function customer(get){
  const u=await get('/user')
  const {id,emailConfirmed}=u?.user??u??{}
  if(!validID(id))problem('provider',502)
  if(emailConfirmed===false)problem('confirm',403)
  return sha('bOS-X/account/'+id)
}

function offers(data,id,keys){
  const opt=data?.hostOptions
  if(!Object.hasOwn(providers,id)||data?.hostID!==id||data.available!==true||
    !(opt?.userScript===true||opt?.userScripts===true&&opt.userScript===undefined))return []
  const rows=[]
  for(const os of list(data.image)){
    if(os?.windows||Number(os?.extraCostPerMonth||0)!==0||!/^ubuntu\b/i.test(os?.name))continue
    for(const version of uniq([os.version,...list(os.versions)])){
      if(!/\b24\.04\b/.test(version.description)||/arm|aarch|i386|x86[_ -]?32|32[- ]?bit|beta/i.test(version.description))continue
      if(!keys.length&&version.passwordUnsupported)continue
      for(const size of list(data.size)){
        const {id:sizeID,cpuCount:cpu,memoryMB:ram,diskGB:disk,costPerMonth:monthly,bandwidthGB:traffic,slug}=size
        const hourly=size.costPerHr??size.costPerHour
        if(!validID(sizeID)||![cpu,ram,disk,hourly].every(integer)||typeof monthly!=='number'||!(monthly>0&&monthly<100000)||
          disk<Number(os.minDiskSize||0)||ram<4096||cpu<2||disk<40||/arm|aarch/i.test(sizeID+' '+slug))continue
        for(const area of list(data.region)){
          for(const region of uniq([area.subregion,...list(area.subregions)])){
            if(included(region.unavailableSizes,sizeID,slug)||included(os.unavailableRegions,region.id,region.slug,String(area.id)))continue
            const city=clean(area.name)
            if(!city||!/^[a-z]{2}$/i.test(area.iso??''))continue
            rows.push({hostID:id,hostImageID:version.id,sizeID,regionID:region.id,
              location:city,iso:area.iso.toUpperCase(),provider:providers[id],ram,cpu,disk,monthly,hourly,
              traffic:integer(traffic)?traffic:null,password:version.passwordUnsupported!==true})
          }
        }
      }
    }
  }
  return rows
}
const regionOrder=['NL','DE','PL','GB','FR','FI','SE','CA','US']
const rank=iso=>regionOrder.includes(iso)?regionOrder.indexOf(iso):regionOrder.length
const byCost=(a,b)=>a.monthly-b.monthly||a.hourly-b.hourly||rank(a.iso)-rank(b.iso)||b.cpu-a.cpu||a.sizeID.localeCompare(b.sizeID)||a.regionID.localeCompare(b.regionID)
export async function catalogue(get,release,account){
  if(!validSHA(account))problem('format')
  const results=await Promise.allSettled([get('/ssh-keys'),...[4,0,1,2].map(n=>get('/hosts-create-options/'+n))])
  if(results[0].status!=='fulfilled')throw results[0].reason
  const body=results[0].value
  const keys=uniq(list(Array.isArray(body)?body:body?.keys)).map(k=>({id:k.id,name:clean(k.name),hint:clean(k.fingerprint?.slice(-11))}))
  const good=results.slice(1).filter(r=>r.status==='fulfilled')
  if(!good.length)throw results[1].reason
  const rows=results.slice(1).flatMap((res,i)=>res.status==='fulfilled'?offers(res.value,[4,0,1,2][i],keys):[]).sort(byCost)
  const choices=[]
  for(const [model,requirements] of Object.entries(planTypes)){
    if(requirements.selfOnly)continue
    const eligible=rows.filter(s=>s.ram>=requirements.ram*1024&&s.cpu>=requirements.cpu&&s.disk>=requirements.disk)
    const best=new Map()
    for(const s of eligible){
      if(best.size>=24)break
      const label=s.location+' '+s.iso
      if(!best.has(label))best.set(label,s)
    }
    for(const s of best.values()){
      const offer={model,...s}
      choices.push({...offer,id:await sha(JSON.stringify({offer,keys,release,account}))})
    }
  }
  if(!choices.length)problem('capacity',409)
  return {choices,keys,partial:good.length<4}
}
export function boot(release,challenge,model){
  if(!validSHA(release)||!validSHA(challenge)||!Object.hasOwn(planTypes,model)||planTypes[model].selfOnly)problem('format')
  // Only release constants, an approved model code and a public commitment
  // are sent to cloud-init. No credentials in the script or process arguments.
  return ['#!/bin/bash','set -euo pipefail','umask 077','work=$(mktemp -d /root/.bos-XXXXXXXX)','cd "$work"',
    'curl --proto "=https" --fail --silent --show-error --retry 5 --max-time 120 -o launch.sh '+issuer+prefix+'bin/'+release+'.sh',
    'echo "'+release+'  launch.sh" | sha256sum --check --status',
    'exec /bin/bash launch.sh '+model+' '+challenge,''].join('\n')
}
function match(server,name){
  if(!server||server.name!==name||!validID(server.id))return null
  return {name,status:publicIPv4(server.ipv4)?'address':'pending',
    ...(publicIPv4(server.ipv4)?{ip:server.ipv4}:{})}
}
export async function lookup(get,name){
  const all=await get('/servers')
  const servers=Array.isArray(all)?all:all?.servers
  if(!Array.isArray(servers))problem('provider',502)
  const selected=servers.filter(s=>s?.name===name)
  if(selected.length>1)problem('ambiguous',409)
  return match(selected[0],name)
}
export async function order(get,ledger,account,release,body){
  const {challenge,quote,ssh,secret,accept}=body
  if(!validSHA(challenge)||!validSHA(quote)||accept!==true)problem('format')
  const name=nameFor(challenge)
  const existing=await lookup(get,name)
  if(existing)return existing
  const {keys,choices}=await catalogue(get,release,account)
  const plan=choices.find(p=>p.id===quote)
  if(!plan)problem('price',409)
  const access={}
  if(ssh&&keys.some(k=>k.id===ssh)&&!secret)access.sshKeys=[ssh]
  else if(!ssh&&!keys.length&&plan.password&&typeof secret==='string'&&/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@%+=_-])[a-zA-Z0-9!@%+=_-]{24,64}$/.test(secret))
    access.password=secret
  else problem('ssh',409)
  const {hostID,regionID,hostImageID,sizeID}=plan
  const server={name,hostID,hostImageID,sizeID,regionID,...access,initscript:boot(release,challenge,plan.model)}
  const status=await ledger(account,challenge,'hold')
  if(status==='closed')problem('price',409)
  if(status==='same')return {name,status:'pending'}
  if(status!=='held')problem('busy',409)
  try{
    const reply=await get('/servers',{server})
    const row=match(reply?.server??reply,name)
    return row??{name,status:'unknown'}
  }catch(e){
    if(['key','rejected'].includes(e?.error)){
      await ledger(account,challenge,'release')
      throw e
    }
    // A timeout may happen after billing starts. Poll, never POST again.
    return {name,status:'unknown'}
  }
}
