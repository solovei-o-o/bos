// Launch the signed office in a fresh private directory without editing
// shell profiles, opening a firewall or installing a certificate authority.
import {spawn,spawnSync} from 'node:child_process'
import {randomBytes,createHash,X509Certificate} from 'node:crypto'
import {mkdirSync,existsSync,lstatSync,copyFileSync,chmodSync,constants,renameSync,unlinkSync,readdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join,resolve,isAbsolute} from 'node:path'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {profile,runtime,machine} from './Server/runtime/x/catalog.mjs'
import {inspectFile,prepareFiles} from './Server/runtime/x/files.mjs'
import {limits} from './Server/runtime/x/runner.mjs'
import {site,certificate,verifyCertificate} from './Server/runtime/instance.mjs'
import {privateV4,endpoint} from './Server/runtime/listener.mjs'
import {guard,read,save,outside} from './Server/runtime/secure.mjs'
import {lock} from './Server/runtime/lock.mjs'
import {privateConnectors} from './Server/runtime/market/private.mjs'

// The builder pins a single machine for online downloads. Full kits
// remain offline even if somebody removes an asset before first launch.
const webTarget=null,model='4b'
const kit=import.meta.dirname,vars=process.env,opts=process.argv.slice(2)
const device=machine(),engine=profile(model),assets=[runtime(device),engine]
const team=opts.includes('--team'),manual=team||opts.includes('--terminal')||process.platform!=='darwin'
const home=resolve(vars.BOS_OFFLINE_HOME||join(homedir(),team?'.bos-x-team':'.bos-x-local'))
const fail=description=>{throw Object.assign(Error(description),{show:true})}
const has=p=>!!lstatSync(p,{throwIfNoEntry:false})
function owned(file,directory=false){
  if(guard(file,directory).uid!==process.getuid())fail('Check file ownership and permissions.')
}
const nonce=()=>randomBytes(32).toString('hex')
const digest=s=>createHash('sha256').update(s).digest('hex')
const put=(file,data)=>save(file,Buffer.from(JSON.stringify(data)+'\n'),has(file))
const load=file=>JSON.parse(read(file,8192))
const localFile=name=>join(home,name)
function settings(){
  if(!team)return {origin:'https://127.0.0.1:8463',host:'127.0.0.1',port:8463}
  const {BOS_ORIGIN,BOS_BIND,BOS_TLS_CERT_FILE,BOS_TLS_KEY_FILE}=vars
  if(!privateV4(BOS_BIND)||![BOS_TLS_CERT_FILE,BOS_TLS_KEY_FILE].every(f=>f&&isAbsolute(f)&&outside(kit,f))||!BOS_ORIGIN)
    fail('For --team provide a private LAN IPv4, company HTTPS name and absolute certificate and key paths outside the kit.')
  const u=site(BOS_ORIGIN),{host,port}=endpoint(u,{bind:BOS_BIND})
  if(!/^[a-z0-9].*\.[a-z]{2,}$/.test(u.hostname)||port<1024)
    fail('Use a company hostname and a port above 1023, such as 8443.')
  return {origin:u.origin,host,port}
}
async function download(cache){
  if(has(cache))owned(cache,true)
  const ctrl=new AbortController(),cancel=()=>ctrl.abort()
  process.once('SIGINT',cancel)
  process.once('SIGTERM',cancel)
  try{
    let last=-1
    await prepareFiles(cache,model,device,{signal:ctrl.signal,progress(file,done,total){
      const percent=Math.floor(100*done/total)
      if(percent!==last&&(percent<last||percent===100||Math.floor(last/5)!==Math.floor(percent/5))){
        console.log(engine.label+' · '+percent+'%')
        last=percent
      }
    }})
  }catch{fail('Check available space, network and AI files. Run again to resume the download.')}
  finally{
    process.off('SIGINT',cancel)
    process.off('SIGTERM',cancel)
  }
}
async function place(file,row,cache){
  const dest=join(cache,row.file),temp=join(cache,'.pending-'+nonce())
  if(has(dest)){
    owned(dest)
    if(!await inspectFile(dest,row))fail('The installed local model or runtime changed. Check the original files.')
    return
  }
  try{
    copyFileSync(file,temp,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE)
    chmodSync(temp,0o600)
    if(!await inspectFile(temp,row))fail('The AI files did not copy correctly. Check the disk space.')
    renameSync(temp,dest)
  }finally{if(has(temp))unlinkSync(temp)}
}
function identity({origin}){
  let cert,key
  if(team){
    cert=vars.BOS_TLS_CERT_FILE
    key=vars.BOS_TLS_KEY_FILE
    owned(cert);owned(key)
  }else{
    const renew=()=>{
      const pair=certificate()
      const name='https-'+nonce()
      save(localFile(name+'.pem'),Buffer.from(pair.cert))
      save(localFile(name+'.key'),Buffer.from(pair.key))
      put(localFile('https.json'),{name})
      return name
    }
    const meta=localFile('https.json')
    let name=has(meta)?load(meta).name:renew()
    if(!/^https-[0-9a-f]{64}$/.test(name))fail('Check the local HTTPS settings.')
    if(new X509Certificate(read(localFile(name+'.pem'),65536)).validToDate.getTime()-Date.now()<86400000)name=renew()
    cert=localFile(name+'.pem')
    key=localFile(name+'.key')
  }
  const certInfo=verifyCertificate(site(origin),{cert:read(cert,65536),key:read(key,65536)})
  return {cert,key,fingerprint:certInfo.fingerprint256}
}
function connect(addr,first,challenge){
  const lang=(vars.LANG||'').split(/[_.-]/)[0]
  const link=first?addr+'/#'+challenge+'/'+(['uk','en','ru','he'].includes(lang)?lang:'uk'):addr+'/'
  console.log('bOS X   '+addr+'   ·   Ctrl+C для зупинки / to stop')
  if(!manual&&process.stdout.isTTY){
    // No activation code in process arguments, history, an HTML file or a log.
    const r=spawnSync('/usr/bin/osascript',['-'],{input:'open location '+JSON.stringify(link)+'\n',stdio:['pipe','ignore','ignore'],timeout:10000})
    if(r.status===0)return
  }
  if(first&&process.stdout.isTTY)console.log('Одноразовий вхід власника / Private setup link (30 min)\n'+link)
}
async function serve(cfg,files,initial){
  const {origin,host,port}=cfg,{cert,key,fingerprint}=files
  const secret=initial?nonce():''
  if(initial)put(localFile('activation.json'),{selected:model,challenge:digest(secret),expires:Date.now()+30*60000})
  const env={PATH:vars.PATH,BOS_RELEASE_PIN:vars.BOS_RELEASE_PIN,BOS_HOME:home,BOS_ORIGIN:origin,BOS_BIND:host,BOS_PORT:String(port),
    BOS_TLS_CERT_FILE:cert,BOS_TLS_KEY_FILE:key,BOS_X_HOME:localFile('ai')}
  if(vars.BOS_PRIVATE_CONNECTORS_FILE!==undefined)env.BOS_PRIVATE_CONNECTORS_FILE=vars.BOS_PRIVATE_CONNECTORS_FILE
  console.log('TLS SHA256 '+fingerprint)
  const child=spawn(process.execPath,['launch.mjs','serve'],{env,cwd:join(kit,'Server'),stdio:['ignore','pipe','inherit']})
  const exited=once(child,'exit')
  let opened=false,stopping=false
  const stop=()=>{if(!stopping){stopping=true;child.kill('SIGTERM')}}
  for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,stop)
  const output=createInterface({input:child.stdout})
  try{
    for await(const line of output){
      const ready=initial?line==='bOS X activation ready':line.startsWith('Workspace bOS  '+origin)
      if(!opened&&!stopping&&ready){
        opened=true
        connect(origin,initial,secret)
      }else if(line.startsWith('Workspace bOS  '))console.log('Офіс готовий / Office ready')
    }
    const [exit]=await exited
    if(!stopping&&(exit!==0||!opened))fail('Office stopped. Check storage, HTTPS, port and model. Your previous data is kept.')
  }finally{
    for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.off(signal,stop)
    if(child.exitCode===null&&!child.signalCode)stop()
  }
}
async function start(){
  if(!opts.every(o=>['--team','--terminal','--check','--prepare'].includes(o)))fail('Use --check, --prepare, --terminal or --team.')
  if(opts.includes('--prepare')&&opts.length!==1)fail('--prepare must run on its own.')
  if(webTarget&&webTarget!==device)fail('Select the kit for this computer.')
  if(!vars.BOS_RELEASE_PIN||!process.getuid())fail('Start with Open bOS.command under a regular user.')
  if(!outside(kit,home)||!outside(home,kit))fail('Choose a private office directory outside the installer.')
  try{limits(model,device)}catch{fail('This configuration needs at least '+engine.ram+' GiB of RAM.')}
  const cfg=settings()
  if(vars.BOS_PRIVATE_CONNECTORS_FILE!==undefined){
    const path=vars.BOS_PRIVATE_CONNECTORS_FILE
    if(!isAbsolute(path)||!outside(kit,path))fail('Choose a private connector file outside the kit.')
    try{privateConnectors(path)}catch{fail('Check BOS_PRIVATE_CONNECTORS_FILE and its private file permissions.')}
  }
  console.log('Перевіряю / Checking '+engine.label+' · '+device)
  const source=join(kit,'AI')
  if(webTarget&&opts.includes('--prepare'))await download(source)
  let bundled=true
  for(const row of assets){
    const asset=join(source,row.file)
    if(webTarget&&!has(asset)){bundled=false;continue}
    if(!await inspectFile(asset,row))fail('The bundled model or runtime is missing or damaged.')
  }
  if(opts.includes('--check')||opts.includes('--prepare')){
    console.log(bundled?'bOS X · Files verified':'bOS X · Starter verified. Run with --prepare for an offline copy.')
    return
  }
  if(!has(home))mkdirSync(home,{mode:0o700})
  owned(home,true)
  const marker=localFile('local-profile.json')
  if(!has(marker)&&readdirSync(home).some(f=>f!=='launcher'))fail('Choose a new private directory or the existing bOS X profile.')
  const dir=localFile('launcher')
  if(!has(dir))mkdirSync(dir,{mode:0o700})
  owned(dir,true)
  const unlock=lock(dir)
  try{
    if(!has(marker))save(marker,Buffer.from(JSON.stringify({...cfg,model})))
    owned(marker)
    const previous=load(marker)
    if(previous.origin!==cfg.origin||previous.host!==cfg.host||previous.port!==cfg.port)
      fail('Use the original office address and interface.')
    const initial=!existsSync(localFile('service.json'))
    // Older launchers always installed 4B. Never change a running office
    // or pull new weights just because a different starter was opened.
    if((previous.model??'4b')!==model||(!initial&&load(localFile('service.json')).model!==model))
      fail('Use the original Qwen edition for this office. For a separate new office set BOS_OFFLINE_HOME to a new private folder.')
    if(initial&&(!process.stdout.isTTY||has(localFile('office'))))fail('First setup requires a private terminal and a new office.')
    const ai=localFile('ai')
    if(!has(ai))mkdirSync(ai,{mode:0o700})
    owned(ai,true)
    const files=identity(cfg)
    if(bundled)for(const row of assets)await place(join(source,row.file),row,ai)
    else await download(ai)
    await serve(cfg,files,initial)
  }finally{unlock()}
}
process.umask(0o077)
await start().catch(e=>{console.error(e.show?e.message:'Check kit, permissions, available space, HTTPS and whether this office is already open.');process.exitCode=1})
