// Private IPC between the local macOS window and its bundled service.
// No arguments, environment or files carry credentials. Closing the pipe,
// including abnormal termination of the parent, stops the HTTPS listener.
import {macLab} from './lab/codex.mjs'
import {randomUUID,X509Certificate} from 'node:crypto'
import {existsSync,mkdtempSync,renameSync,rmSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {createInterface} from 'node:readline'
import {key,prepareKey} from './credentials.mjs'
import {init,status,open,check,certificate,configure,site,local} from './instance.mjs'
import {lock} from './lock.mjs'
import {handleSiteApi} from './core.mjs'
import {listen,safeCode} from './http.mjs'
import {backup,restore,phrase} from './archive.mjs'
import {guard,save,read,Safe} from './secure.mjs'
process.umask(0o077)
// Fast user switching keeps the first user's helper alive. Legacy installations
// retain their registered endpoint. Each new home uses its own loopback port.
// The endpoint never grants access: the launcher still verifies the TLS pin.
const legacy='https://localhost:8864'
const profileOrigin='https://localhost:'+(30000 + (process.getuid() % 10000))

function write(value){process.stdout.write(JSON.stringify(value)+'\n')}
// A Mac profile is a hint for unlocking a *local* password vault, never a
// server identity. The key comes from authenticated, device-only Keychain
// storage. This record does not travel in a .bos archive.
function localAccount(dir,master,id,payload,create=false){
  if(!payload.profile)return null
  check(/^[a-f0-9]{24}$/.test(payload.profile))
  const file=join(dir,'device-profile')
  if(!create&&!existsSync(file))return null
  const box=new Safe(master,id,'desktop/credential')
  let raw
  try{
    if(create){
      raw=Buffer.from(JSON.stringify({profile:payload.profile,email:payload.email,password:payload.password}))
      save(file,box.wrap('unlock',raw))
      return null
    }
    raw=box.unwrap('unlock',read(file,8192))
    const record=JSON.parse(raw.toString('utf8'))
    return record.profile===payload.profile&&record.email===payload.email?record:null
  }finally{raw?.fill(0);box.close()}
}
async function launch(){
  check(!process.stdin.isTTY&&!process.stdout.isTTY&&process.argv.length===2&&process.env.BOS_DATA_DIR,'Use Workspace bOS')
  const dir=resolve(process.env.BOS_DATA_DIR)
  check(dir!=='/'&&!dir.startsWith(resolve(import.meta.dirname,'..')+'/'))
  const control=createInterface({input:process.stdin,terminal:false,historySize:0})
  const stop=()=>control.close()
  process.once('SIGTERM',stop);process.once('SIGINT',stop);process.stdout.on('error',stop)
  let run,db,release,started=false,exportTo
  try{
    for await(const line of control){
      if(line==='stop')break
      check(line.length>0&&line.length<4096)
      if(started){
        // Backup is offline. The application shuts down cleanly after one export.
        const p=JSON.parse(line)
        check(p.op==='backup'&&typeof p.path==='string'&&p.path.startsWith('/')&&p.path.endsWith('.bos'))
        exportTo={path:p.path,passphrase:phrase(p.passphrase)}
        break
      }
      const payload=JSON.parse(line),fresh=!existsSync(join(dir,'installation')),id=randomUUID()
      const recovering=fresh&&payload.op==='restore'
      let autoLogin=null
      check(recovering||payload.op===(fresh?'init':'start'),'Installation state changed')
      if(recovering)check(typeof payload.path==='string'&&payload.path.startsWith('/')&&payload.path.endsWith('.bos'))
      if(fresh){
        guard(dirname(dir),true)
        check(!existsSync(dir),'Choose a new storage folder')
      }
      const {master,register}=fresh?prepareKey(dir,id):{master:key(dir)}
      try{
        if(fresh){
          const stage=mkdtempSync(join(dirname(dir),'.setup-')),destination=join(stage,'local')
          try{
            if(recovering){
              restore(destination,master,payload.path,phrase(payload.passphrase))
              payload.passphrase=''
              const previous=status(destination,master).origin
              check(previous===legacy||previous===profileOrigin||/^https:\/\/localhost:3[0-9]{4}$/.test(previous),'This installation is not local')
              // Restore an explicit local backup under this Mac login's own
              // address and issue a new certificate. Never retarget a remote.
              if(previous!==profileOrigin)configure(destination,master,{origin:profileOrigin})
            }else{
              const {company,email,password}=payload
              await init(destination,master,{company,email,password,origin:profileOrigin},id)
              localAccount(destination,master,id,payload,true)
            }
            save(join(destination,'desktop-key'),id)
            check(!existsSync(dir))
            register()
            renameSync(destination,dir)
          }finally{rmSync(stage,{recursive:true,force:true})}
        }
        release=lock(dir)
        const c=status(dir,master)
        check(local(site(c.origin))&&(c.origin===legacy||c.origin===profileOrigin),'This installation is not local')
        const cert=new X509Certificate(c.tls.cert)
        if(cert.validToDate.getTime()<Date.now()+3*86400000)configure(dir,master,{tls:certificate()})
        db=open(dir,master)
        if(!fresh)autoLogin=localAccount(dir,master,c.id,payload)
      }finally{master.fill(0)}
      // LocalService runs a private helper. The OS may tighten the live
      // transport but cannot relax the stored policy or rewrite a backup.
      const flag=process.env.BOS_LOOPBACK_HYBRID
      check(flag===undefined||flag==='required','Unexpected loopback TLS policy')
      const hybridRequired=flag==='required'||db.c.strictHybrid===true
      const serving={...db,lab:macLab(),c:{...db.c,strictHybrid:hybridRequired}}
      run=await listen(serving)
      const response={ready:true,origin:run.u.origin,pin:run.cert.fingerprint256,hybridRequired}
      // The first setup is itself a sign-in. No launch URLs or external browser.
      if(fresh&&!recovering||autoLogin){
        const account=autoLogin??payload
        const res=await handleSiteApi(new Request(run.u.origin+'/api/leadgen/auth/login',{
          method:'POST',headers:{origin:run.u.origin,'Content-Type':'application/json','cf-connecting-ip':'127.0.0.1'},
          body:JSON.stringify({login:account.email.trim(),password:account.password})}),db.env)
        const cookie=res.headers.getSetCookie()[0]
        if(res.ok&&/^__Host-leadgen_session=[0-9a-f]{64}; /.test(cookie))response.cookie=cookie
        payload.password='';account.password='';autoLogin=null
      }
      started=true
      write(response)
      // Check public release metadata once per local service launch. No work
      // data leaves the Mac and neither an agent nor an update is launched.
      if(serving.lab&&!process.env.BOS_MASTER_FILE){
        void import('./lab/news.mjs').then(m=>m.reviewNews(serving.env)).catch(()=>{})
      }
    }
  }finally{
    control.close()
    try{await run?.stop()}finally{db?.close();release?.()}
    process.stdin.destroy()
  }
  if(exportTo){
    const master=key(dir)
    try{backup(dir,master,exportTo.path,exportTo.passphrase);write({backup:true})}
    finally{master.fill(0);exportTo.passphrase=''}
  }
}
launch().catch(e=>{
  const message=e.code==='EADDRINUSE'?'port':e.code==='ENOENT'?'file':e.safe?e.message:safeCode(e)
  if(!process.stdout.isTTY)write({ready:false,error:message})
  process.exitCode=1
  process.stdin.destroy()
})
