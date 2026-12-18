import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {randomUUID} from 'node:crypto'
import {resolve,dirname,join} from 'node:path'
import {existsSync,readFileSync} from 'node:fs'
import {generateFile,keyfile,key,second} from './credentials.mjs'
import {init,open,check,configure,verifyCertificate,site,local,certificate,status} from './instance.mjs'
import {backup,verifyBackup,restore,doctor,rotate,phrase} from './archive.mjs'
import {lock} from './lock.mjs'
import {listen,safeCode} from './http.mjs'
import {read} from './secure.mjs'
import {fullProtection} from './protection.mjs'
import {supported} from '../verify.mjs'

process.umask(0o077)
const env=process.env
const out=(...args)=>console.log(...args)
const [command,arg,...extra]=process.argv.slice(2)
const usage='bOS • keygen <file> | init | setup | start | doctor | configure | backup <file> | verify-backup <file> | verify-backup-phrase <file> | restore <file> | restore-phrase <file> | rotate | renew-local'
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
function suppliedTLS(){
  const a=env.BOS_TLS_CERT_FILE,b=env.BOS_TLS_KEY_FILE
  if(!a&&!b)return undefined
  check(a&&b,'Both TLS files are required')
  return {cert:readFileSync(a,'utf8'),key:read(b,65536).toString('utf8')}
}
async function main(){
  check(supported(process.versions.node),'Use Node.js 24.24.0+ LTS or Node.js 26.15.1+')
  check(!extra.length&&(!arg||['keygen','backup','verify-backup','verify-backup-phrase','restore','restore-phrase'].includes(command)),usage)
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
    if(env.BOS_ORIGIN)config.origin=env.BOS_ORIGIN
    if(env.BOS_TLS_KEY_FILE||env.BOS_TLS_CERT_FILE)config.tls=suppliedTLS()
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
        if(env.BOS_TLS_CERT_FILE||env.BOS_TLS_KEY_FILE)i.c.tls=suppliedTLS()
        if(env.BOS_ORIGIN)check(env.BOS_ORIGIN===i.c.origin,'Incorrect installation origin. Stop and verify BOS_ORIGIN.')
        const cert=verifyCertificate(site(i.c.origin),i.c.tls)
        if(command==='doctor'){
          const security=await fullProtection(i)
          check(security.ok,'Check local cryptography, storage settings and certificate')
          out(JSON.stringify({...doctor(i,true),security,strictHybrid:i.c.strictHybrid,certificateSHA256:cert.fingerprint256,
            tlsExpiry:cert.validToDate.toISOString()}))
          return
        }
        const live=await listen(i,{bind:env.BOS_BIND,port:env.BOS_PORT})
        out('Workspace bOS  '+i.c.origin+'/crm')
        if(local(live.u))out('Local TLS SHA256 '+cert.fingerprint256)
        await new Promise(ok=>{
          process.once('SIGINT',ok)
          process.once('SIGTERM',ok)
          live.server.once('error',ok)
        })
        await live.stop()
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
