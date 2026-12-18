// Runs inside an isolated guest on a copy of the release archive.
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {request} from 'node:https'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {randomBytes} from 'node:crypto'
const node=process.execPath,env=process.env
const input={company:'TEST Linux company',email:'test-owner@example.test',charter:'TEST arm64',
  password:randomBytes(20).toString('hex'),strictHybrid:true}
const origin=env.BOS_ORIGIN,server=new URL(origin)
assert.equal(process.getuid(),1000)
assert.equal(process.versions.node,'24.24.0')
assert.equal(process.versions.openssl,'3.5.10')
assert.equal(process.platform,'linux')
assert.equal(process.arch,'arm64')
console.log('Linux runtime',process.version,process.versions.openssl,process.getuid())
function doRun(args,data,expected=0){
  const r=spawnSync(node,args,{input:data?JSON.stringify(data):'',encoding:'utf8',timeout:16000,env})
  if(r.status!==expected)console.error(args[1]||args[0],r.error?.code||'',r.stderr?.slice(0,350))
  assert.equal(r.status,expected)
  return r.stdout
}
const cli=(args,data,code)=>doRun(['docker/run.mjs',...args],data,code)
const tls={hostname:'127.0.0.1',port:8443,agent:false,servername:server.hostname,ca:readFileSync(env.BOS_TLS_CERT_FILE),
  minVersion:'TLSv1.3',ecdhCurve:'X25519MLKEM768',timeout:7000}
async function send(path,cookie,value,settings={}){
  return new Promise((ok,fail)=>{
    const r=request({...tls,...settings,path,method:value?'POST':'GET',headers:{host:server.host,origin,'content-type':'application/json',...cookie?{cookie}:{}}},res=>{
      const a=[]
      res.on('data',c=>a.push(c))
      res.on('end',()=>ok({status:res.statusCode,body:Buffer.concat(a).toString(),
        cookie:res.headers['set-cookie']?.[0].split(';')[0]}))
    })
    r.on('timeout',()=>r.destroy(Error('timeout')))
    r.on('error',fail)
    r.end(value?JSON.stringify(value):null)
  })
}
async function withService(test){
  const p=spawn(node,['docker/run.mjs','start'],{stdio:['ignore','pipe','inherit'],env})
  try{
    await new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('not ready')),12500)
      p.stdout.on('data',chunk=>{if(chunk.includes('/crm')){clearTimeout(timer);ok()}})
      p.once('exit',()=>{clearTimeout(timer);fail(Error('unexpected exit'))})
    })
    doRun(['docker/health.mjs'])
    assert.equal((await send('/crm')).status,200)
    assert.equal((await send('/api/bos/company')).status,401)
    await assert.rejects(send('/_health',null,null,{ecdhCurve:'X25519'}),e=>(e.code==='EPROTO'||e.code?.startsWith('ERR_SSL'))&&/handshake failure/i.test(e.message))
    await test()
  }finally{
    if(p.exitCode===null){
      const closed=once(p,'exit')
      p.kill('SIGTERM')
      assert.equal((await closed)[0],0)
    }
  }
}
async function login(){
  const u=await send('/api/leadgen/auth/login',null,{login:input.email,password:input.password})
  assert.equal(u.status,200)
  assert.ok(u.cookie)
  const data=await send('/api/bos/company',u.cookie)
  assert.equal(data.status,200)
  assert.equal(JSON.parse(data.body).charter,input.charter)
  return u.cookie
}
assert.ok(JSON.parse(doRun(['verify.mjs','--pin',env.BOS_RELEASE_PIN])).verifiedPin)
doRun(['-e',"require('better-sqlite3-multiple-ciphers')(':memory:').close()"])
cli(['init'],input)
{
  const report=JSON.parse(cli(['doctor']))
  assert.equal(report.integrity,true)
  assert.equal(report.security.ok,true)
  assert.equal(report.security.mode,'required')
  for(const key of ['storage','envelopes','signatures','hybrid','valid'])assert.equal(report.security[key],true)
}
console.log('Release pin, SQLCipher, envelope, ML-DSA, hybrid policy, certificate and doctor OK')
let oldCookie
await withService(async()=>{
  oldCookie=await login()
  cli(['backup','/backup/locked.bos'],null,1)
})
console.log('TLS, hybrid required, health, login, roles, exclusive maintenance and shutdown OK')
assert.equal(JSON.parse(cli(['backup','/backup/company.bos'])).archiveVerified,true)
assert.equal(JSON.parse(cli(['verify-backup','/backup/company.bos'])).archiveVerified,true)
env.BOS_DATA_DIR='/srv/bos/new'
env.BOS_MASTER_FILE='/run/secrets/bos_new'
cli(['restore','/backup/company.bos'])
{
  const report=JSON.parse(cli(['doctor']))
  assert.equal(report.integrity,true)
  assert.equal(report.security.ok,true)
  assert.equal(report.security.mode,'required')
  for(const key of ['storage','envelopes','signatures','hybrid','valid'])assert.equal(report.security[key],true)
}
await withService(async()=>{
  assert.equal((await send('/api/bos/company',oldCookie)).status,401)
  await login()
})
console.log('Encrypted backup and recovery to another key, expired old session, login OK')
