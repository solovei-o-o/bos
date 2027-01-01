// Only explicitly authorised auto-pause stores a sealed Vast credential.
// Never persist the activation secret, password or plain text profile. A prepared
// company is committed by rename. Only the server process can create it.
import {createHash,timingSafeEqual} from 'node:crypto'
import {existsSync,mkdtempSync,renameSync,mkdirSync,unlinkSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {readFileSync} from 'node:fs'
import {save,read,guard} from '../secure.mjs'
import {init,site,check,configure,status,installationId,verifyCertificate} from '../instance.mjs'
import {normalized} from '../market/inventory.mjs'
import {generateFile,keyfile} from '../credentials.mjs'
import {lock} from '../lock.mjs'
import {authorizeDevice} from './relay.mjs'
import {hex} from './wire.mjs'
import {modelProgress} from './catalog.mjs'
import {directory,prepareFiles} from './files.mjs'
import {location} from './ops.mjs'
import {offers,confirm,rent} from './vast.mjs'
import {limits} from './runner.mjs'
import {powerStore,validIdle} from './power-store.mjs'

const readJson=file=>JSON.parse(read(file,4096))
const writeJson=(file,data)=>save(file,JSON.stringify(data),true)
const bad=issue=>{throw Object.assign(Error('Office setup pending'),{issue})}
const mark=value=>createHash('sha256').update(value).digest('hex')
const inHours=6*3600000
export function layout(env){
  const home=resolve(env.BOS_HOME),root=join(home,'office'),credentials=join(home,'keys','master')
  check(env.BOS_DATA_DIR===root&&env.BOS_MASTER_FILE===credentials,'Use a dedicated office folder')
  guard(home,true)
  const origin=site(env.BOS_ORIGIN).origin
  const tls={cert:read(env.BOS_TLS_CERT_FILE,65536).toString('utf8'),key:read(env.BOS_TLS_KEY_FILE,65536).toString('utf8')}
  verifyCertificate(new URL(origin),tls)
  const ai=location(env)
  return {home,root,credentials,ai,origin,tls,state:join(home,'service.json'),grant:join(home,'activation.json')}
}
function readGrant(paths){
  const value=readJson(paths.grant)
  check(hex(value.challenge)&&['4b','9b','35b','vast','web'].includes(value.selected)&&Number.isSafeInteger(value.expires)&&
    value.expires<=Date.now()+inHours+120000,'Check activation settings')
  return value
}
function current(paths){
  const state=readJson(paths.state)
  check((state.compute==='none'&&state.model==='web'||['server','vast'].includes(state.compute)&&['4b','9b','35b'].includes(state.model))&&
    /^[a-f0-9-]{36}$/.test(state.id)&&/^\.office-[a-zA-Z0-9]{6}$/.test(state.folder),'Check installed bOS configuration')
  return state
}
function commit(paths){
  const {home,root,state,credentials,tls,origin}=paths
  const record=current(paths)
  const final=existsSync(root)
  const source=final?root:join(home,record.folder)
  check(record.id===installationId(source),'Check office identity')
  const unlock=lock(source),master=keyfile(credentials,source)
  try{
    const previous=status(source,master)
    check(previous.origin===origin,'The server address has changed. Check the original company origin first.')
    // Refresh on certificate renewal without changing any company settings.
    if(tls.cert!==previous.tls.cert||tls.key!==previous.tls.key)configure(source,master,{tls})
  }finally{master.fill(0);unlock()}
  if(!final)renameSync(source,root)
  if(record.phase!=='live')writeJson(state,{...record,phase:'live'})
  if(existsSync(paths.grant))unlinkSync(paths.grant)
  return record
}

async function makeOffice(paths,details,model,compute){
  const {root,credentials,home,origin,tls}=paths
  if(existsSync(root)||existsSync(paths.state))bad('taken')
  mkdirSync(join(home,'keys'),{recursive:true,mode:0o700})
  guard(join(home,'keys'),true)
  if(!existsSync(credentials))generateFile(credentials)
  const master=keyfile(credentials,root)
  const temp=mkdtempSync(join(home,'.office-'))
  try{
    const {email,company,password}=details
    if([email,company,password].some(value=>typeof value!=='string'))bad('identity')
    const id=await init(temp,master,{email,company:company.trim(),password,preset:'empty',packages:details.packages,origin,tls})
    return {folder:temp.slice(home.length+1),id,model,compute}
  }catch(e){
    rmSync(temp,{recursive:true,force:true})
    bad(e.safe||e.issue?'identity':'office')
  }finally{master.fill(0)}
}

export async function provision(paths,options={}){
  if(existsSync(paths.state))return {existing:commit(paths)}
  check(!existsSync(paths.root),'There is already a company on this server.')
  const grant=readGrant(paths)
  const remote=grant.selected==='vast',withoutModel=grant.selected==='web'
  const {ai}=paths
  await directory(ai,true)
  const now=options.now??Date.now
  let phase=remote?'choose':withoutModel?'ready':'loading',progress=0,working=false,finished,task
  const control=new AbortController()
  const checkLink=code=>{
    if(now()>=grant.expires)bad('expired')
    if(!hex(code)||!timingSafeEqual(Buffer.from(grant.challenge),Buffer.from(mark(code))))bad('link')
  }
  const getState=()=>({selected:grant.selected,phase,progress})
  function prepare(){
    if(withoutModel||remote||working||finished)return
    phase='loading'
    progress=0
    working=true
    task=(async()=>{
      try{
        const model=grant.selected
        if(options.prepare)await options.prepare(ai,model,control.signal)
        else{
          limits(model)
          await prepareFiles(ai,model,undefined,{signal:control.signal,progress:modelProgress(model,n=>{progress=n})})
        }
        progress=100
        phase='ready'
      }catch{phase='paused'}
      finally{working=false}
    })()
  }
  async function handle(input){
    checkLink(input?.code)
    if(input.op==='state')return getState()
    if(finished)bad('taken')
    if(input.op==='resume'&&!remote&&phase==='paused'){prepare();return getState()}
    if(working)bad('busy')
    const model=remote?input.model:grant.selected
    if(!withoutModel&&!['35b','4b','9b'].includes(model))bad('format')
    working=true
    let staged
    try{
      if(input.op==='list'&&remote){
        return {offers:await offers(input.key,model,options.call)}
      }
      if(input.op!=='install'||!remote&&phase!=='ready'||remote&&input.consent!==true)bad('format')
      // Resolve the package set before even confirming the remote quote.
      // No office inventory is ever part of the compute provider's request.
      if(input.packages!==undefined)try{normalized(input.packages)}catch{bad('format')}
      // Older installers never consented to a stored control credential.
      const minutes=input.idleMinutes===undefined?0:input.idleMinutes
      if(!validIdle(minutes)||minutes&&(!remote||input.powerConsent!==true))bad('format')
      const plan=remote?await confirm(input.key,model,input.quote,options.call):null
      checkLink(input.code)
      staged=await makeOffice(paths,input,model,remote?'vast':withoutModel?'none':'server')
      if(plan){
        const label='bos-x-'+grant.challenge.slice(0,20)
        const ticket=authorizeDevice(ai,model,now(),true,!!minutes)
        const artifact=options.artifact??readFileSync(new URL('./compute.sha256',import.meta.url),'utf8').trim()
        if(!hex(artifact))bad('office')
        // The intent must be durable before PUT. On a lost response or a
        // process restart the existing office opens, without another order.
        staged.gpu={label,receipt:'unknown',machine:plan.machine}
        writeJson(paths.state,{...staged,phase:'requested'})
        try{
          const id=await rent(input.key,plan,{origin:paths.origin,artifact,ticket,label,dormant:!!minutes},options.call)
          staged.gpu={label,receipt:'accepted',id,machine:plan.machine}
        }catch(e){
          if(['key','declined','format'].includes(e.issue)){
            unlinkSync(paths.state)
            throw e
          }
        }
        if(minutes&&staged.gpu.receipt==='accepted'){
          // Keep the accepted contract even if the storage device fails.
          // The owner can reconnect its key without renting another GPU.
          staged.gpu.deferred=true
          writeJson(paths.state,{...staged,phase:'requested'})
          const temp=join(paths.home,staged.folder),master=keyfile(paths.credentials,temp)
          try{
            const c=status(temp,master)
            powerStore(ai,c,staged).save({key:input.key,machine:plan.machine,minutes})
          }catch{staged.gpu.powerIssue=true}
          finally{master.fill(0)}
        }
      }
      writeJson(paths.state,{...staged,phase:'ready'})
      finished=commit(paths)
      phase='installed'
      return {installed:true,gpu:staged.gpu}
    }catch(error){
      if(staged&&!existsSync(paths.state)&&!existsSync(paths.root))
        rmSync(join(paths.home,staged.folder),{recursive:true,force:true})
      throw error
    }finally{working=false}
  }
  if(!remote&&now()<grant.expires)prepare()
  return {handle,
    async stop(){control.abort();await task},
    get result(){return finished},
    publicStatus:()=>now()<grant.expires&&!finished?{v:1,challenge:grant.challenge}:null}
}
