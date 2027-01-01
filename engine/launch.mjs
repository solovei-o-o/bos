// One installation profile per company. The host and the employee clients
// never have to share an OS account or a configuration directory.
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {resolve,join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {supported,inspect} from './verify.mjs'

const root=import.meta.dirname, cli=join(root,'runtime/cli.mjs')
const fail=message=>{throw Object.assign(Error(message),{show:true})}
const settings=process.env
function child(...args){
  const res=spawnSync(process.execPath,[cli,...args],{env:settings,encoding:'utf8',stdio:['ignore','pipe','inherit']})
  if(res.error||res.status!==0)fail('bOS could not complete '+args[0]+'. Check the installation and retry.')
  return res.stdout
}
async function run(){
  process.umask(0o077)
  let [command,...args]=process.argv.slice(2)
  if(!command||command==='--help'){
    console.log('bOS · '+JSON.parse(readFileSync(join(root,'package.json'))).version+
      '\nnode launch.mjs up | setup | doctor | start | serve | check-web | connection | recovery-key FILE | backup FILE | verify-backup FILE | restore FILE | renew-local'+
      '\nnode launch.mjs packages FILE.bos.json ... | setup|init|up --packages FILE.bos.json ... (new offices only)'+
      '\nnode launch.mjs ai list | ai prepare|verify|check 4b|9b|35b [darwin-arm64|linux-arm64|linux-x64|cuda]'+
      '\nnode launch.mjs care status | care backup | care verify | update check | update stage NEW_FOLDER'+
      '\nnode launch.mjs cluster setup|init|plan PROFILE | cluster apply|check|update|renew PROFILE CONTEXT'+
      '\nnode launch.mjs cluster snapshot|verify|restore PROFILE FOLDER ... (see instructions/kubernetes.md)'+
      '\nnode launch.mjs portable NODE_ARCHIVE NEW_FOLDER'+
      '\nnode agents/run.mjs --help\nSee DEPLOY-WITH-AGENT.md for installation, TLS, recovery and handover.')
    return
  }
  if(!supported(process.versions.node))fail('Use Node.js 24.24+ (24.x) or 26.15.1+')
  if(command==='cluster'){
    const script=['snapshot','verify','restore'].includes(args[0])?'recovery':'install'
    const result=spawnSync(process.execPath,[join(root,'runtime/cluster/'+script+'.mjs'),...args],{stdio:'inherit'})
    if(result.error||result.signal)fail('Cluster command did not finish. Check the context and profile before resuming.')
    process.exitCode=result.status
    return
  }
  const packageRoot=process.execPath===resolve(root,'../runtime/node')?resolve(root,'..'):root
  const home=resolve(settings.BOS_HOME||join(homedir(),'.bos-office'))
  const state=resolve(settings.BOS_DATA_DIR||join(home,'office'))
  const key=resolve(settings.BOS_MASTER_FILE||join(home,'keys','master'))
  if(command==='portable'){
    if(args.length!==2||!settings.BOS_RELEASE_PIN)fail('Set BOS_RELEASE_PIN and run portable NODE_ARCHIVE NEW_FOLDER.')
    inspect(settings.BOS_RELEASE_PIN,root)
    const {outside}=await import('./runtime/secure.mjs')
    const dest=resolve(args[1])
    if(![packageRoot,home,state,key].every(p=>outside(p,dest)&&outside(dest,p)))
      fail('Keep the new kit separate from the server, company and keys.')
    const {prepare}=await import('./runtime/portable.mjs')
    console.log(JSON.stringify(prepare(root,settings.BOS_RELEASE_PIN,args[0],args[1])))
    return
  }
  if(command==='ai'){
    if(settings.BOS_RELEASE_PIN||existsSync(join(root,'PROOF.json')))inspect(settings.BOS_RELEASE_PIN,root)
    const {ai}=await import('./runtime/x/ops.mjs')
    return ai(args,settings,packageRoot)
  }
  const customizing=['up','setup','init'].includes(command)&&args[0]==='--packages'
  let selected=[]
  if(command==='packages'||customizing){
    if(settings.BOS_RELEASE_PIN||existsSync(join(root,'PROOF.json')))inspect(settings.BOS_RELEASE_PIN,root)
    const {packageList}=await import('./runtime/market/bundle.mjs')
    const payload=JSON.stringify(packageList(customizing?args.slice(1):args))
    if(command==='packages'){console.log(payload);return}
    if(existsSync(state))fail('An office already exists here. Use Apps → Office setup in the owner account.')
    // Pass normalized IDs only. Never read a user-supplied path again after validation.
    args=[]
    selected=[payload]
  }
  const care=command==='care'&&args.length===1&&['status','backup','verify'].includes(args[0])
  const update=command==='update'&&(args[0]==='check'&&args.length===1||args[0]==='stage'&&args.length===2)
  if(!care&&!update&&(!['up','serve','recovery-key','setup','init','doctor','start','check-web','connection','backup','verify-backup','restore','renew-local','configure'].includes(command)
    ||args.length!==Number(['recovery-key','backup','verify-backup','restore'].includes(command))))fail('Unknown command or arguments. See node launch.mjs --help.')
  if(settings.BOS_RELEASE_PIN||existsSync(join(root,'PROOF.json')))inspect(settings.BOS_RELEASE_PIN,root)
  if(!existsSync(join(root,'runtime/core.mjs')))fail('Use the verified server distribution, or build engine/dist first.')
  const {guard,outside}=await import('./runtime/secure.mjs')
  if(![home,state,key].every(p=>outside(packageRoot,p))||!outside(state,packageRoot)||!outside(state,key))fail('Keep the office and keys outside the release. Keep keys outside the database.')
  if(!settings.BOS_DATA_DIR&&command!=='serve')settings.BOS_HOME=home
  settings.BOS_DATA_DIR=state
  settings.BOS_MASTER_FILE=key
  if(care||update){
    const {administrator}=await import('./runtime/care/admin.mjs')
    return administrator(command,args,{...settings,BOS_HOME:home})
  }
  if(command==='serve'){
    if(!settings.BOS_HOME||!settings.BOS_ORIGIN||settings.BOS_LOCAL_MODEL||settings.BOS_LOCAL_KEY_FILE||settings.BOS_LOCAL_PORT)
      fail('Use a dedicated server profile and TLS origin for serve.')
    const {activate}=await import('./runtime/x/activation.mjs')
    await activate(settings)
    command='start'
  }
  if(command==='backup'&&!outside(packageRoot,resolve(args[0])))fail('Keep backups outside the release.')
  if(command==='recovery-key'){
    const file=resolve(args[0]),parent=resolve(file,'..')
    if(!outside(packageRoot,file)||!outside(state,file)||!outside(home,file)||file===key)
      fail('Use a separate private location outside the company and program directories.')
    guard(parent,true)
    process.stdout.write(child('keygen',file))
    return
  }
  const first=command==='up'&&!existsSync(state)
  if(command==='up'){
    if(first&&(!process.stdin.isTTY||!process.stdout.isTTY))fail('Run up in a private terminal for the first setup. Use init with a private pipe for non-interactive installation.')
    command='start'
  }
  if(first||command==='setup'||command==='init'||command==='restore'){
    if(existsSync(state))fail('An office already exists here. Use start or choose a new BOS_HOME.')
    if(!existsSync(key)){
      if(!process.env.BOS_HOME&&!process.env.HOME)fail('Set BOS_HOME to a private directory.')
      const parent=resolve(key,'..')
      mkdirSync(parent,{mode:0o700,recursive:true})
      guard(parent,true)
      child('keygen',key)
    }
  }
  if(first){
    const res=spawnSync(process.execPath,[cli,'setup',...selected],{env:settings,stdio:'inherit'})
    if(res.status!==0)fail('Setup was not completed. Verify the input and run up again.')
  }
  process.argv=[process.execPath,cli,command,...args,...(first?[]:selected)]
  await import('./runtime/cli.mjs')
}
if(import.meta.main)await run().catch(error=>{
  console.error(error.show?error.message:'bOS stopped. Check release verification, dependencies and directory permissions.')
  process.exitCode=1
})
