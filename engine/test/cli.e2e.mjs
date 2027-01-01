// Exercise the unmodified distribution in a private temporary folder without
// inherited user settings, npm credentials, project accounts or a Keychain entry.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {randomBytes,X509Certificate,createPrivateKey} from 'node:crypto'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {mkdtempSync,writeFileSync,readFileSync,readdirSync,statSync,rmSync,existsSync,chmodSync} from 'node:fs'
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
  // macOS LibreSSL otherwise encodes explicit parameters, rejected by browsers.
  const spki=new X509Certificate(tls.cert).publicKey.export({format:'der',type:'spki'})
  assert.ok(spki.includes(Buffer.from('06082a8648ce3d030107','hex')),'P-256 named parameters')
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
  assert.deepEqual(JSON.parse(run(['check-web'])),{
    origin,listener:'loopback',ready:true,work:302,app:200,codeMatches:true,anonymousCompany:401
  })
  run(['connection'],undefined,1,{BOS_ORIGIN:'https://wrong.example.org'})
  run(['check-web'],undefined,1,{BOS_ORIGIN:'https://wrong.example.org'})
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
  run(['check-web'],undefined,1)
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

// In an offline guest the public-looking name below only ever reaches the
// local test socket. Certificate validation, SNI and the office Host still run.
test('Company HTTPS name, direct web access and fresh authority after recovery',{timeout:140000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-web-only-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const generated=spawnSync(node,['--input-type=module','-e',
    'import {certificate} from '+JSON.stringify(pathToFileURL(join(base,'runtime/instance.mjs')).href)+';certificate()'],
    {cwd:dir,env:{PATH:'/usr/bin:/bin:/usr/local/bin',HOME:dir},timeout:8000})
  assert.equal(generated.status,0)
  assert.deepEqual(readdirSync(dir),[],'No unsealed locally generated key files')
  const net=createServer()
  net.listen(0,'127.0.0.1')
  await once(net,'listening')
  const port=net.address().port
  net.close()
  await once(net,'close')
  const launch=join(base,'launch.mjs'),key=join(dir,'tls.key'),cert=join(dir,'tls.pem')
  const backup=join(dir,'clean.bos'),cred={email:'admin@office.example.org',password:randomBytes(24).toString('hex')}
  const env={PATH:'/usr/bin:/bin:/usr/local/bin',HOME:dir,BOS_HOME:join(dir,'tenant'),
    BOS_RECOVERY_FILE:join(dir,'reserve'),BOS_TLS_CERT_FILE:cert,BOS_TLS_KEY_FILE:key,
    BOS_BIND:'127.0.0.1',BOS_PORT:String(port),BOS_ORIGIN:'https://office.example.org',
    ...(process.env.BOS_TEST_PIN?{BOS_RELEASE_PIN:process.env.BOS_TEST_PIN}:{})}
  // Only for the disposable, networkless Linux guest with this synthetic
  // interface and names in /etc/hosts. Ordinary tests bind solely to loopback.
  const isolated=process.env.BOS_LINUX_INTERNAL_PROBE==='yes'
  if(isolated)Object.assign(env,{BOS_BIND:'192.168.170.26',BOS_PORT:'443',NODE_EXTRA_CA_CERTS:cert})
  function newPair(host){
    const made=spawnSync('openssl',['req','-config',join(base,'runtime/localhost.cnf'),'-newkey','ec',
      '-pkeyopt','ec_paramgen_curve:prime256v1','-pkeyopt','ec_param_enc:named_curve','-nodes','-x509','-days','2','-sha256','-subj','/CN='+host,
      '-addext','subjectAltName=DNS:'+host,'-addext','extendedKeyUsage=serverAuth'],{env,cwd:dir,timeout:10000})
    assert.equal(made.status,0)
    try{
      writeFileSync(key,createPrivateKey(made.stdout).export({format:'pem',type:'pkcs8'}),{mode:0o600})
      writeFileSync(cert,new X509Certificate(made.stdout).toString(),{mode:0o600})
    }finally{made.stdout.fill(0)}
  }
  function cmd(args,body,ok=true,settings=env){
    const r=spawnSync(node,[launch,...args],{env:settings,cwd:dir,input:body?JSON.stringify(body):'',encoding:'utf8',timeout:30000})
    assert.equal(r.status,ok?0:1,args[0]+' did not respect its preconditions')
    assert.ok(![cred.password,'PRIVATE KEY'].some(word=>(r.stdout+r.stderr).includes(word)))
    return r.stdout
  }
  async function visit(previous){
    const {hostname}=new URL(env.BOS_ORIGIN)
    const p=spawn(node,[launch,'start'],{env,cwd:dir,stdio:['ignore','pipe','pipe']})
    const done=once(p,'exit')
    try{
      await new Promise((ok,fail)=>{
        const id=setTimeout(()=>fail(Error('No web office ready signal')),14000)
        p.stdout.on('data',d=>{if(d.includes('/crm')){clearTimeout(id);ok()}})
        p.once('exit',()=>{clearTimeout(id);fail(Error('Unexpected server exit'))})
      })
      assert.deepEqual(JSON.parse(cmd(['connection'])),{version:1,origin:env.BOS_ORIGIN,pin:'public'})
      if(isolated){
        const info=JSON.parse(cmd(['check-web']))
        assert.deepEqual(info,{origin:env.BOS_ORIGIN,listener:'lan',ready:true,work:302,app:200,codeMatches:true,anonymousCompany:401})
        console.log('Isolated LAN • port 443, correct build, login required and client configuration available while running')
      }
      const call=(path,cookie,body,host=hostname)=>new Promise((ok,fail)=>{
        const req=request({hostname:env.BOS_BIND,port:+env.BOS_PORT,servername:hostname,path,agent:false,ca:readFileSync(cert),
          ecdhCurve:'X25519MLKEM768',method:body?'POST':'GET',headers:{host,origin:env.BOS_ORIGIN,
          'content-type':'application/json',...cookie?{cookie}:{}}},res=>{
          res.resume()
          res.on('end',()=>ok({status:res.statusCode,location:res.headers.location,cookie:res.headers['set-cookie']?.[0]?.split(';')[0]}))
        })
        req.on('error',fail).setTimeout(6000,()=>req.destroy(Error('timeout')))
        req.end(body?JSON.stringify(body):null)
      })
      assert.equal((await call('/_health')).status,200)
      const entry=await call('/work')
      assert.equal(entry.status,302)
      assert.equal(entry.location,'/crm?view=space&mode=cloud&scene=orbit&desk=thread')
      assert.equal((await call(entry.location)).status,200)
      assert.equal((await call('/api/bos/company',previous)).status,401)
      const signed=await call('/api/leadgen/auth/login',null,{login:cred.email,password:cred.password})
      assert.equal(signed.status,200)
      assert.ok(signed.cookie)
      assert.equal((await call('/api/bos/company',signed.cookie)).status,200)
      assert.ok((await call('/api/bos/company',signed.cookie,null,'wrong.example.org')).status>=400)
      return signed.cookie
    }finally{
      if(p.exitCode===null)p.kill('SIGTERM')
      await done
    }
  }
  newPair('office.example.org')
  cmd(['init'],{company:'TEST web only',...cred})
  const one=JSON.parse(cmd(['doctor']))
  assert.ok(one.integrity&&one.strictHybrid)
  assert.equal(one.listener,isolated?'lan':'loopback')
  assert.deepEqual(JSON.parse(cmd(['connection'])),{version:1,origin:env.BOS_ORIGIN,pin:'public'})
  const cookie=await visit()
  cmd(['recovery-key',env.BOS_RECOVERY_FILE])
  cmd(['backup',backup])
  cmd(['verify-backup',backup])
  env.BOS_HOME=join(dir,'restored')
  cmd(['restore',backup])
  cmd(['doctor'],null,false,{...env,BOS_TLS_CERT_FILE:'',BOS_TLS_KEY_FILE:''})
  assert.ok(JSON.parse(cmd(['doctor'])).integrity)
  env.BOS_ORIGIN='https://restore.example.org'
  cmd(['doctor'],null,false)
  newPair('restore.example.org')
  cmd(['configure'],{origin:env.BOS_ORIGIN})
  const two=JSON.parse(cmd(['doctor']))
  assert.equal(two.origin,env.BOS_ORIGIN)
  assert.notEqual(two.certificateSHA256,one.certificateSHA256)
  await visit(cookie)
})
