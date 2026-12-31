// Only on the company's server. Credentials never travel to the installer or model host.
import {createHash} from 'node:crypto'
import {profile,diskFor,gpuQuery} from './catalog.mjs'
import {officeOrigin} from './device.mjs'
import {hex} from './wire.mjs'

const image='nvidia/cuda:12.8.1-runtime-ubuntu24.04@sha256:828c4d878adcaa4265d80c95d8ec877149b49bb2419a4cf3bb6aa889bbb7ca2e'
const binary='node-v24.24.0-linux-x64.tar.gz'
const binarySHA='dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937'
const hash=v=>createHash('sha256').update(v).digest('hex')
const api='https://console.vast.ai/api/v0'
const fail=issue=>{throw Object.assign(Error('Vast selection unavailable'),{issue})}
const metric=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0
const identifier=n=>Number.isSafeInteger(n)&&n>0
const label=value=>String(value??'').replace(/[^\p{L}\d +(),._-]/gu,'').trim().slice(0,90)

export function validToken(key){
  return typeof key==='string'&&/^[a-zA-Z0-9._~+\/=-]{16,512}$/.test(key)
}
async function request(key,path,payload,call,signal){
  if(!validToken(key))fail('key')
  const lease=/^\/asks\/\d+\/$/.test(path),control=/^\/instances\/\d+\/$/.test(path)
  if(!lease&&!control&&path!=='/bundles/')fail('format')
  const timeout=AbortSignal.timeout(control?10000:20000)
  let response
  try{
    response=await call(api+path,{method:control&&!payload?'GET':control||lease?'PUT':'POST',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
      headers:{'content-type':'application/json',authorization:'Bearer '+key},body:JSON.stringify(payload)})
  }catch{fail(lease?'uncertain':'provider')}
  if(!response.ok){
    await response.body?.cancel()
    if([401,403].includes(response.status))fail('key')
    if([400,402,404,409,422].includes(response.status))fail('declined')
    fail(lease?'uncertain':'provider')
  }
  try{
    const parts=[]
    let total=0
    for await(const part of response.body){
      if((total+=part.byteLength)>1024*1024)throw Error()
      parts.push(part)
    }
    return JSON.parse(Buffer.concat(parts).toString('utf8'))
  }catch{fail(lease?'uncertain':'provider')}
}

export async function offers(key,model,call=fetch){
  const ram=profile(model).vram*1000,disk=diskFor(model)
  const data=await request(key,'/bundles/',gpuQuery(model),call)
  if(!Array.isArray(data?.offers))fail('provider')
  const rows=[]
  for(const entry of data.offers){
    const v=entry??{}
    if(!identifier(v.id)||!identifier(v.machine_id)||v.rentable!==true||v.rented!==false||
      !(v.verification==='verified'||v.verification===undefined&&v.verified===true)||v.verified===false||
      !['amd64','x86_64'].includes(v.cpu_arch)||v.num_gpus!==1||!label(v.gpu_name)||
      ![v.gpu_ram,v.disk_space,v.reliability,v.dph_total,v.storage_cost,v.inet_up_cost,v.inet_down_cost,v.cuda_max_good,v.compute_cap,v.duration].every(metric)||
      v.duration<86400||v.cuda_max_good<12.8||v.compute_cap<800||v.reliability<.99||v.dph_total<=0||
      v.gpu_ram<ram||v.disk_space<disk||!label(v.geolocation))continue
    const plan={gpu:label(v.gpu_name),id:v.id,machine:v.machine_id,region:label(v.geolocation),model,disk,ram:v.gpu_ram,
      hourly:v.dph_total,storage:v.storage_cost,down:v.inet_down_cost,up:v.inet_up_cost}
    rows.push({...plan,hours:Math.floor(v.duration/3600),quote:hash(JSON.stringify(plan))})
  }
  if(!rows.length)fail('capacity')
  return rows.sort((a,b)=>a.hourly-b.hourly||a.id-b.id).slice(0,8)
}
export async function confirm(key,model,quote,call=fetch){
  if(!hex(quote))fail('format')
  const plan=(await offers(key,model,call)).find(p=>p.quote===quote)
  if(!plan)fail('price')
  return plan
}
// The runtime can address only one accepted contract. Read back the contract
// and its company label before changing state. Do not retry an uncertain start.
export function instanceAPI({id,label,machine},key,call=fetch){
  if(!identifier(id)||!/^bos-x-[a-f0-9]{20}$/.test(label)||
    (machine!==undefined&&!identifier(machine)))fail('format')
  const path='/instances/'+id+'/'
  const read=async signal=>{
    const value=(await request(key,path,undefined,call,signal))?.instances
    if(!value||value.id!==id||value.label!==label||!identifier(value.machine_id)||
      (machine!==undefined&&value.machine_id!==machine))fail('identity')
    const actual=(value.actual_status??value.cur_state)?.toLowerCase?.()
    const target=(value.intended_status??value.next_state)?.toLowerCase?.()
    if(!actual||(!target&&(value.intended_status??value.next_state)!=null))fail('provider')
    const off=['stopped','inactive','exited'].includes(actual)
    return {machine:value.machine_id,actual,target,stopped:off&&target!=='running',
      stopping:target==='stopped'&&!off,
      pending:actual==='scheduling'||target==='running'&&off,
      failed:['offline','unknown','error','destroyed'].includes(actual)}
  }
  async function set(state,signal){
    if(!['running','stopped'].includes(state))fail('format')
    const result=await request(key,path,{state},call,signal)
    if(result?.success!==true)fail('provider')
  }
  return {read,set}
}
export function gpuStart(origin,model,sha){
  officeOrigin(origin)
  profile(model)
  if(!hex(sha))fail('format')
  return [
    'set -euo pipefail','umask 077','ticket="$BOS_X_TICKET"','unset BOS_X_TICKET',
    'cd /opt','mkdir -p bos-x','cd bos-x',
    'if [ ! -f .installed ]; then',
    '  export DEBIAN_FRONTEND=noninteractive',
    '  apt-get -o Acquire::Retries=4 update -qq',
    '  apt-get install -y --no-install-recommends ca-certificates curl libgomp1 libssl3t64 util-linux',
    '  if ! id -u bosgpu >/dev/null 2>&1; then useradd -M -d /var/lib/bos-x -s /usr/sbin/nologin bosgpu; fi',
    '  install -d -o bosgpu -g bosgpu -m 700 /var/lib/bos-x',
    '  curl -fsS --proto =https --retry 5 -o node.tgz https://nodejs.org/dist/v24.24.0/'+binary,
    '  echo "'+binarySHA+'  node.tgz" | sha256sum --check --status',
    '  tar -xzf node.tgz --strip-components=2 node-v24.24.0-linux-x64/bin/node',
    '  rm node.tgz',
    '  curl -fsS --proto =https --retry 5 -o compute.mjs https://b10s.click/install/x/bin/'+sha+'.mjs',
    '  echo "'+sha+'  compute.mjs" | sha256sum --check --status',
    '  chmod 755 . node; chmod 644 compute.mjs; touch .installed',
    'fi',
    'if [ ! -f /var/lib/bos-x/link.json ]; then',
    '  printf \x27{"origin":"'+origin+'","model":"'+model+'","ticket":"%s"}\x27 "$ticket" > /opt/bos-x/claim',
    '  chmod 600 claim; chown bosgpu:bosgpu claim; mv -f claim /var/lib/bos-x/claim',
    'fi',
    'unset ticket',
    'exec runuser -u bosgpu -- env -i PATH=/usr/local/nvidia/bin:/usr/bin:/bin HOME=/var/lib/bos-x /opt/bos-x/node /opt/bos-x/compute.mjs /var/lib/bos-x /var/lib/bos-x/claim'
  ].join('\n')
}
export async function rent(key,plan,{origin,ticket,artifact,label,dormant=false},call=fetch){
  if(!identifier(plan.id)||plan.disk!==diskFor(plan.model)||!hex(ticket)||!/^bos-x-[a-f0-9]{20}$/.test(label))fail('format')
  const result=await request(key,'/asks/'+plan.id+'/',{
    client_id:'me',label,image,disk:plan.disk,cancel_unavail:!dormant,target_state:dormant?'stopped':'running',runtype:'args',
    args:['bash','-ec',gpuStart(origin,plan.model,artifact)],env:'-e BOS_X_TICKET='+ticket
  },call)
  if(result?.success===false&&!result.new_contract)fail('declined')
  if(!identifier(result?.new_contract)||result.success!==true)fail('uncertain')
  return result.new_contract
}
