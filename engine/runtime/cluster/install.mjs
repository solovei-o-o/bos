// Run from the verified release. The cluster context is required for every
// operation with effects. Local init/plan never contact a Kubernetes API.
import {existsSync,unlinkSync} from 'node:fs'
import {localInput} from '../owner-prompt.mjs'
import {inspect} from '../../verify.mjs'
import {ensure,namespace,plan,validate,tlsNames,keyName} from './kube.mjs'
import {profile,load,store,renewed} from './profile.mjs'
import {client,stage,ready,installed,expiration} from './control.mjs'
process.umask(0o077)
const [action,file,context,...extra]=process.argv.slice(2)
const usage='node runtime/cluster/install.mjs  setup PROFILE | init PROFILE < private-input.json | plan PROFILE | apply|check|update|renew PROFILE CONTEXT'
async function input(){
  ensure(!process.stdin.isTTY,'Use JSON on a private stdin pipe')
  const chunks=[]
  let total=0
  for await(const data of process.stdin){
    total+=data.length
    ensure(total<131072,'Input too long')
    chunks.push(data)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
function rotate(file,p,c,body){
  const pending=file+'.renewing',o=p.options
  let next
  if(existsSync(pending)){
    // If contact was lost during a rollout, resume the same generation. In
    // particular never regenerate the signing authority halfway through.
    next=load(pending)
    ensure(!next.bootstrap&&next.options.certId&&next.options.tenant===o.tenant&&
      next.keys.master===p.keys.master&&next.options.namespace===o.namespace&&next.options.pin===o.pin&&
      [next.previous,next.options.certId].includes(o.certId??'')&&body&&Object.keys(body).length===0,
      'Resume this profile with renew and empty JSON')
    installed(c,o,next.options)
  }else{
    installed(c,o)
    next={...renewed(p,body),previous:o.certId??''}
    store(pending,next,false)
  }
  const {previous,...active}=next
  const report=stage(c,active)
  installed(c,active.options)
  // Commit before retiring old private material. All five mounts have been
  // replaced and readiness (including TLS to both backends) has succeeded.
  store(file,active,true)
  const retired={...o,certId:previous||undefined}
  for(const name of tlsNames){
    const secret=keyName(retired,name)
    ensure(secret!==keyName(active.options,name),'Refusing to retire current credentials')
    const label=c.lookup('secret/'+secret,'{.metadata.labels.app\\.kubernetes\\.io/component}')
    if(label==='installation')c.removeSecret(secret)
  }
  unlinkSync(pending)
  console.info(JSON.stringify(report))
}
async function setup(){
  const env=process.env
  inspect(env.BOS_RELEASE_PIN)
  ensure(env.BOS_RELEASE_PIN&&env.BOS_RECOVERY_FILE,'Provide BOS_RELEASE_PIN and BOS_RECOVERY_FILE')
  return localInput(async ask=>{
    const value=async(key,label)=>env[key]||await ask(label)
    const origin=await value('BOS_ORIGIN','Адреса офісу, наприклад https://work.example.org')
    const namespace=await value('BOS_NAMESPACE','Окремий простір Kubernetes, наприклад bos-acme')
    const image=await value('BOS_IMAGE','Образ bOS з реєстру та @sha256')
    const certFile=await value('BOS_TLS_CERT_FILE','Файл сертифіката HTTPS')
    const keyFile=await value('BOS_TLS_KEY_FILE','Файл закритого ключа HTTPS')
    const providers=(env.BOS_CLUSTER_MODELS??'').split(',').map(p=>p.trim()).filter(Boolean)
    const workers=Number(env.BOS_CLUSTER_WORKERS??2)
    return {origin,namespace,image,certFile,keyFile,providers,workers,pin:env.BOS_RELEASE_PIN,
      storageClass:env.BOS_STORAGE_CLASS||undefined,pullSecret:env.BOS_PULL_SECRET||undefined}
  })
}
async function run(){
  if(!action||action==='help'){console.info(usage);return}
  ensure(!extra.length&&file,usage)
  if(action==='init'||action==='setup'){
    ensure(!context,usage)
    ensure(!existsSync(file)&&!existsSync(file+'.renewing'),'Choose a new private profile path')
    const info=action==='setup'?await setup():await input()
    inspect(info.pin)
    const p=profile(info)
    store(file,p,false)
    console.info('Private installation profile ready. Keep a separate copy of the recovery file.')
    return
  }
  const p=load(file),o=p.options
  if(action==='plan'){
    ensure(!context,usage)
    inspect(o.pin)
    console.log(JSON.stringify({kind:'List',apiVersion:'v1',items:[namespace(o),...plan(o)]},null,2))
    return
  }
  const c=client(o,context)
  if(action==='renew'){
    inspect(o.pin)
    ensure(!p.bootstrap,'Install the office first')
    return rotate(file,p,c,await input())
  }
  ensure(!existsSync(file+'.renewing'),'First resume renew with empty JSON')
  if(action==='check'){
    inspect(o.pin);installed(c,o)
    console.log(JSON.stringify({...ready(c),...expiration(p.keys)}))
    return
  }
  if(action==='update'){
    const {pin,image,workers=o.workers,providers=o.providers}=await input()
    inspect(pin)
    ensure(!p.bootstrap,'Install the current office before updating')
    validate({...o,pin,image,workers,providers})
    installed(c,o)
    Object.assign(o,{pin,image,workers,providers})
  }else{
    ensure(action==='apply',usage)
    inspect(o.pin)
    if(!p.bootstrap)installed(c,o)
  }
  const report=stage(c,p)
  if(p.bootstrap||action==='update'){
    delete p.bootstrap
    store(file,p,true)
  }
  console.info(JSON.stringify(report))
  console.info('Ready on the private service bos-office:8443 in '+o.namespace)
}
run().catch(e=>{
  console.error(e.operator===true||e.safe===true?e.message:'Installation failed. Verify the release pin, files, private permissions and recovery key.')
  process.exitCode=1
})
