import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {randomUUID} from 'node:crypto'
import {resolve,dirname,join} from 'node:path'
import {existsSync,readFileSync} from 'node:fs'
import {generateFile,keyfile,key,second} from './credentials.mjs'
import {endpoint} from './listener.mjs'
import {modelSettings} from './local-model.mjs'
import {init,open,check,configure,verifyCertificate,site,local,certificate,status} from './instance.mjs'
import {backup,verifyBackup,restore,doctor,rotate,phrase} from './archive.mjs'
import {lock} from './lock.mjs'
import {transport} from './transport.mjs'
import {listen,safeCode,deskAddress} from './http.mjs'
import {read} from './secure.mjs'
import {fullProtection} from './protection.mjs'
import {supported} from '../verify.mjs'

process.umask(0o077)
const env=process.env
const out=(...args)=>console.log(...args)
const [command,arg,...extra]=process.argv.slice(2)
const usage='bOS • keygen <file> | init | setup | start | doctor | check-web | connection | configure | backup <file> | verify-backup <file> | verify-backup-phrase <file> | restore <file> | restore-phrase <file> | rotate | renew-local'
async function json(){
  check(!process.stdin.isTTY,'Pass configuration as JSON through a private pipe, or run setup')
  const chunks=[]
  let size=0
  for await(const chunk of process.stdin){
    size+=chunk.length
    check(size<=1024*1024,'Input too large')
    chunks.push(chunk)
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}
  catch{check(false,'Expected valid JSON on standard input')}
}
async function localInput(){
  check(process.stdin.isTTY&&process.stdout.isTTY,'Run setup in a private interactive terminal')
  let hidden=false
  const stream=new Writable({write(str,encoding,done){if(!hidden)process.stdout.write(str,encoding);done()}})
  const rl=createInterface({input:process.stdin,output:stream,terminal:true,historySize:0})
  const ask=async(label,secret=false)=>{
    process.stdout.write(label+'  ')
    try{hidden=secret;return await rl.question('')}finally{hidden=false;if(secret)out()}
  }
  try{
    out('Workspace bOS  ·  Локальне встановлення')
    const company=await ask('Назва компанії')
    const email=await ask('Робоча пошта власника')
    const password=await ask('Пароль від 16 символів, введення приховано',true)
    check(password===await ask('Повторіть пароль',true),'Паролі відрізняються')
    return {company,email,password}
  }finally{rl.close()}
}
const listener={bind:env.BOS_BIND,port:env.BOS_PORT}
function hostIdentity(c){
  if(env.BOS_TLS_CERT_FILE||env.BOS_TLS_KEY_FILE)c.tls=suppliedTLS()
  if(env.BOS_ORIGIN)check(env.BOS_ORIGIN===c.origin,'Incorrect installation origin. Stop and verify BOS_ORIGIN.')
  const u=site(c.origin)
  return {u,cert:verifyCertificate(u,c.tls),binding:endpoint(u,listener)}
}
function suppliedTLS(){
  const a=env.BOS_TLS_CERT_FILE,b=env.BOS_TLS_KEY_FILE
  if(!a&&!b)return undefined
  check(a&&b,'Both TLS files are required')
  return {cert:readFileSync(a,'utf8'),key:read(b,65536).toString('utf8')}
}
async function main(){
  check(supported(process.versions.node),'Use Node.js 24.24.0+ LTS or Node.js 26.15.1+')
  check(!extra.length&&(!arg||['keygen','backup','verify-backup','verify-backup-phrase','restore','restore-phrase','init','setup'].includes(command)),usage)
  if(command==='keygen'){generateFile(arg);out('Key stored with private permissions');return}
  if(!command||command==='help'){out(usage);return}
  if(command==='verify-backup'||command==='verify-backup-phrase'){
    check(arg,'Set the archive path')
    const k=command==='verify-backup-phrase'?phrase((await json()).passphrase):second(env.BOS_DATA_DIR)
    try{out(JSON.stringify(verifyBackup(resolve(arg),k)))}
    finally{if(Buffer.isBuffer(k))k.fill(0)}
    return
  }
  check(env.BOS_DATA_DIR,'Set BOS_DATA_DIR to a dedicated directory outside this package')
  const dir=resolve(env.BOS_DATA_DIR)
  check(dir!==dirname(dir)&&!dir.startsWith(resolve(import.meta.dirname,'..')+'/'),'Keep data outside the distribution')
  if(command==='init'||command==='setup'){
    const config=command==='setup'?await localInput():await json()
    if(arg){
      check(config.packages===undefined,'Choose either --packages or packages in the installation input')
      config.packages=JSON.parse(arg)
    }
    if(env.BOS_ORIGIN)config.origin=env.BOS_ORIGIN
    if(env.BOS_TLS_KEY_FILE||env.BOS_TLS_CERT_FILE)config.tls=suppliedTLS()
    endpoint(site(config.origin??'https://localhost:8864'),listener)
    check(env.BOS_MASTER_FILE,'Set BOS_MASTER_FILE to the company secret file')
    const id=randomUUID(),master=key(dir)
    try{await init(dir,master,config,id)}finally{master.fill(0)}
    out('Workspace bOS is ready')
    return
  }
  if(command==='restore'||command==='restore-phrase'){
    check(arg&&env.BOS_MASTER_FILE,'Set a new BOS_MASTER_FILE for the restored copy')
    const master=key(dir),k=command==='restore-phrase'?phrase((await json()).passphrase):second(dir)
    try{out(restore(dir,master,resolve(arg),k))}
    finally{master.fill(0);if(Buffer.isBuffer(k))k.fill(0)}
    return
  }
  const master=key(dir)
  let release
  try{
    if(command==='check-web'||command==='connection'){
      // A read-only view works while the office process owns the database lock.
      const c=status(dir,master)
      master.fill(0)
      const {u,cert,binding}=hostIdentity(c)
      if(command==='check-web'){
        const {checkWeb}=await import('./web-check.mjs')
        out(JSON.stringify(await checkWeb(u,cert,binding,deskAddress)))
      }else{
        const {connection}=await import('./agent-kits.mjs')
        try{out(JSON.stringify(connection(c)))}
        catch{check(false,'Agents require https://localhost:8864 or the company HTTPS domain on port 443.')}
      }
      return
    }
    if(command==='backup'){
      check(arg,'Set the archive path')
      const k=second(dir)
      try{out(JSON.stringify(backup(dir,master,resolve(arg),k)))}finally{k.fill(0)}
      return
    }
    if(command==='rotate'){
      check(env.BOS_NEXT_MASTER_FILE,'Provide BOS_NEXT_MASTER_FILE')
      const k=keyfile(env.BOS_NEXT_MASTER_FILE,dir)
      try{rotate(dir,master,k)}finally{k.fill(0)}
      out('New wrapping key is active. Update BOS_MASTER_FILE before restart.')
      return
    }
    release=lock(dir)
    if(command==='configure'||command==='renew-local'){
      let change
      if(command==='renew-local'){
        check(local(site(status(dir,master).origin)),'Use the company certificate for a public origin')
        change={tls:certificate()}
      }else{
        change=await json()
        if(env.BOS_TLS_KEY_FILE||env.BOS_TLS_CERT_FILE)change.tls=suppliedTLS()
      }
      configure(dir,master,change)
      out('Settings saved')
      return
    }
    if(command==='doctor'||command==='start'){
      const i=open(dir,master)
      master.fill(0)
      try{
        i.inventory.loadPrivate(env.BOS_PRIVATE_CONNECTORS_FILE)
        const {cert,binding}=hostIdentity(i.c)
        if(command==='doctor'){
          const security=await fullProtection(i)
          check(security.ok,'Check local cryptography, storage settings and certificate')
          const {readiness}=await import('./readiness.mjs')
          const product=readiness(i)
          out(JSON.stringify({...doctor(i,true),product,origin:i.c.origin,security,listener:binding.mode,strictHybrid:i.c.strictHybrid,certificateSHA256:cert.fingerprint256,
            tlsExpiry:cert.validToDate.toISOString()}))
          check(product.structureOK,'Check module schemas and installed bOS files')
          return
        }
        const {managed}=await import('./x/ops.mjs')
        const control=new AbortController()
        const stop=()=>control.abort()
        process.once('SIGINT',stop)
        process.once('SIGTERM',stop)
        let model,live,care,refresh=false
        const updateTLS=()=>{
          if(!live){refresh=true;return}
          try{
            const tls=suppliedTLS()
            i.settings.replaceTLS(tls)
            live.server.setSecureContext(transport(i.c))
            out('TLS certificate reloaded')
          }catch{process.stderr.write('Could not reload TLS. The previous certificate remains active. Check certificate files.\n')}
        }
        if(env.BOS_TLS_CERT_FILE&&env.BOS_TLS_KEY_FILE)process.on('SIGHUP',updateTLS)
        try{
          model=await managed(env,modelSettings(env,binding.port),control.signal,i.c)
          control.signal.throwIfAborted()
          if(env.BOS_HOME&&env.BOS_MASTER_FILE){
            const {maintain}=await import('./care/service.mjs')
            care=maintain(i,env)
            if(model.done)care.signal('ai',false)
          }
          live=await listen(i,{...listener,model:model.config,relay:model.relay})
          out('Workspace bOS  '+i.c.origin+deskAddress)
          if(local(live.u))out('Local TLS SHA256 '+cert.fingerprint256)
          live.server.once('error',stop)
          if(model.done)model.done.then(()=>{
            if(!control.signal.aborted)care?.signal('ai',true)
            if(!control.signal.aborted)process.stderr.write('Local AI stopped. Office is available. Check ai check and restart to restore inference.\n')
          })
          if(refresh)updateTLS()
          if(!control.signal.aborted)await new Promise(ok=>control.signal.addEventListener('abort',ok,{once:true}))
        }finally{
          process.off('SIGHUP',updateTLS)
          process.off('SIGINT',stop)
          process.off('SIGTERM',stop)
          try{await model?.stop?.()}finally{try{await live?.stop()}finally{await care?.close()}}
        }
        return
      }finally{i.close()}
    }
    check(false,usage)
  }finally{master.fill(0);release?.()}
}
main().catch(e=>{
  const msg=e.safe?e.message:e.code==='EADDRINUSE'?'Port already in use':e.code==='EEXIST'?'Will not overwrite existing file':
    e.code==='ENOENT'?'Required file or data directory not found':'Operation unavailable. Check the key, storage, access mode and installation ('+safeCode(e)+').'
  process.stderr.write(msg+'\n')
  process.exitCode=1
})
