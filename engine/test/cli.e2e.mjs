// Exercise the unmodified distribution in a private temporary folder without
// inherited user settings, npm credentials, project accounts or a Keychain entry.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {randomBytes,X509Certificate} from 'node:crypto'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {mkdtempSync,readFileSync,readdirSync,statSync,rmSync,existsSync,chmodSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {request} from 'node:https'
const base=resolve(process.env.BOS_TEST_DISTRIBUTION||fileURLToPath(new URL('../dist/',import.meta.url)))
const node=process.env.BOS_TEST_NODE||process.execPath
const {certificate,status}=await import(pathToFileURL(join(base,'runtime/instance.mjs')))
process.umask(0o077)
test('Offline installer, actual service, rotation, private backup and recovery on another key', {timeout:160000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-qa-'))
  const data=join(dir,'company'),restored=join(dir,'second'),key=join(dir,'root'),reserve=join(dir,'recovery')
  const next=join(dir,'next'),different=join(dir,'different'),file=join(dir,'backup.bos')
  let processServer
  t.after(async()=>{
    if(processServer?.exitCode===null){processServer.kill('SIGTERM');await once(processServer,'exit')}
    rmSync(dir,{recursive:true,force:true})
  })
  const net=createServer()
  net.listen(0,'127.0.0.1')
  await once(net,'listening')
  const origin='https://localhost:'+net.address().port
  net.close()
  await once(net,'close')
  let tls=certificate()
  const input={origin,tls,strictHybrid:true,email:'bos-test@tenant.example',company:'TEST Internal Deployment',
    password:randomBytes(24).toString('base64url'),charter:'TEST policy '+randomBytes(16).toString('hex')}
  const protectedFields=[input.email,input.company,input.password,input.charter,tls.key,'TEST_CLIENT_SECRET','TEST_SLACK_KEY']
  const env={HOME:dir,PATH:'/usr/bin:/bin:/usr/local/bin',BOS_DATA_DIR:data,BOS_MASTER_FILE:key,BOS_RECOVERY_FILE:reserve}
  const cli=join(base,'runtime/cli.mjs')
  const checkText=text=>{
    for(const v of protectedFields)assert.ok(!text.includes(v),'Plaintext detected')
  }
  function run(args,config,expected=0,extra={}){
    const r=spawnSync(node,[cli,...args],{cwd:dir,env:{...env,...extra},
      timeout:30000,input:config===undefined?'':JSON.stringify(config),encoding:'utf8'})
    checkText(r.stderr+r.stdout)
    assert.equal(r.status,expected,r.stderr)
    return r.stdout
  }
  function checkFiles(directory){
    for(const file of readdirSync(directory,{recursive:true})){
      const path=join(directory,file),s=statSync(path)
      assert.equal(s.mode&0o077,0)
      if(s.isFile())checkText(readFileSync(path,'utf8'))
      checkText(file)
    }
  }
  const start=async()=>{
    processServer=spawn(node,[cli,'start'],{cwd:dir,env,stdio:['ignore','pipe','pipe']})
    const proc=processServer
    await new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('Service did not signal readiness')),30000)
      let ready=false
      proc.stdout.on('data',data=>{
        checkText(data.toString())
        if(data.includes('/crm')){ready=true;clearTimeout(timer);ok()}
      })
      proc.stderr.on('data',data=>checkText(data.toString()))
      proc.on('exit',()=>{clearTimeout(timer);if(!ready)fail(Error('Service failed before readiness'))})
    })
  }
  const stop=async()=>{
    const exit=once(processServer,'exit')
    processServer.kill('SIGTERM')
    assert.equal((await exit)[0],0)
    processServer=null
  }
  const send=(path,cookie,body)=>new Promise((ok,fail)=>{
    const req=request(origin+path,{family:4,agent:false,ca:tls.cert,method:body?'POST':'GET',ecdhCurve:'X25519MLKEM768',
      headers:{origin,...cookie?{cookie}:{},'Content-Type':'application/json'}},res=>{
      const chunks=[]
      res.on('data',c=>chunks.push(c))
      res.on('end',()=>ok({code:res.statusCode,data:JSON.parse(Buffer.concat(chunks).toString()),cookie:res.headers['set-cookie']?.[0]?.split(';')[0]}))
    })
    req.on('error',fail)
    req.end(body?JSON.stringify(body):null)
  })
  for(const target of [key,reserve,next,different])run(['keygen',target])
  run(['keygen',key],undefined,1)
  chmodSync(key,0o644)
  run(['init'],input,1)
  chmodSync(key,0o400)
  assert.ok(!existsSync(data))
  run(['init'],input)
  run(['init'],input,1)
  const doctor=JSON.parse(run(['doctor']))
  assert.equal(doctor.integrity,true)
  assert.equal(doctor.certificateSHA256,new X509Certificate(tls.cert).fingerprint256)
  assert.equal(doctor.strictHybrid,true)
  assert.equal(doctor.security.ok,true)
  assert.equal(doctor.security.mode,'required')
  run(['configure'],{connectors:{TEAM_GOOGLE_CLIENT_ID:'TEST'}},1)
  run(['configure'],{connectors:{TEAM_GOOGLE_CLIENT_ID:'TEST',TEAM_GOOGLE_CLIENT_SECRET:'TEST_CLIENT_SECRET'}})
  checkFiles(dir)
  await start()
  assert.equal((await send('/_health')).data.ready,true)
  const login=()=>send('/api/leadgen/auth/login',null,{login:input.email,password:input.password})
  const user=await login()
  assert.equal(user.code,200)
  assert.ok(user.cookie)
  const profile=()=>send('/api/bos/company',user.cookie)
  assert.equal((await profile()).data.charter,input.charter)
  assert.equal((await send('/api/team/auth/options')).data.google,true)
  run(['backup',file],undefined,1)
  run(['doctor'],undefined,1)
  checkFiles(dir)
  await stop()
  run(['configure'],{clear:['TEAM_GOOGLE_CLIENT_ID','TEAM_GOOGLE_CLIENT_SECRET']})
  run(['rotate'],undefined,0,{BOS_NEXT_MASTER_FILE:next})
  run(['doctor'],undefined,1)
  env.BOS_MASTER_FILE=next
  assert.equal(JSON.parse(run(['doctor'])).integrity,true)
  await start()
  assert.equal((await profile()).code,200)
  assert.equal((await send('/api/team/auth/options')).data.google,false)
  await stop()
  const archived=JSON.parse(run(['backup',file]))
  assert.equal(archived.archiveVerified,true)
  run(['backup',file],undefined,1)
  const offline={BOS_DATA_DIR:undefined,BOS_MASTER_FILE:undefined}
  const checked=JSON.parse(run(['verify-backup',file],undefined,0,offline))
  assert.deepEqual(checked,{archiveVerified:true,verifiedObjects:archived.verifiedObjects})
  run(['verify-backup',file],undefined,1,{...offline,BOS_RECOVERY_FILE:key})
  run(['verify-backup',file],undefined,1,{...offline,BOS_RECOVERY_FILE:undefined})
  run(['verify-backup-phrase',file],{passphrase:randomBytes(24).toString('hex')},1,offline)
  env.BOS_MASTER_FILE=different
  env.BOS_DATA_DIR=restored
  run(['restore',file],undefined,1,{BOS_RECOVERY_FILE:key})
  assert.equal(existsSync(restored),false)
  run(['restore',file])
  const cutover=JSON.parse(run(['doctor']))
  assert.notEqual(cutover.certificateSHA256,doctor.certificateSHA256)
  await start()
  await assert.rejects(profile(),e=>e.code==='DEPTH_ZERO_SELF_SIGNED_CERT')
  tls=status(restored,readFileSync(different)).tls
  assert.equal(cutover.certificateSHA256,new X509Certificate(tls.cert).fingerprint256)
  assert.equal((await profile()).code,401)
  const newer=await login()
  assert.equal(newer.code,200)
  assert.equal((await send('/api/bos/company',newer.cookie)).data.charter,input.charter)
  await stop()
  run(['renew-local'])
  assert.notEqual(JSON.parse(run(['doctor'])).certificateSHA256,cutover.certificateSHA256)
  checkFiles(dir)
})
