// Optional real-workstation test with pre-verified models. Only synthetic local data.
import {createRequire} from 'node:module'
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn,spawnSync} from 'node:child_process'
import {createServer} from 'node:net'
import {randomBytes,createHash} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {certificate} from '../dist/runtime/instance.mjs'
const ai=process.env.BOS_TEST_MODELS
const engine=process.argv[2]||'chromium',selected=process.argv[3]||'4b'
assert.ok(['4b','9b'].includes(selected)&&ai&&!/\s$/.test(ai))
const build=resolve(process.env.BOS_TEST_BUILD||join(import.meta.dirname,'../dist'))
const playwright=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')
const browser=await playwright[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}: {})})
const ctx=await browser.newContext({viewport:{width:1440,height:940},locale:'uk-UA',ignoreHTTPSErrors:true})
const page=await ctx.newPage()
const temp=mkdtempSync(join(tmpdir(),'bos-x-synthetic-'))
const listener=createServer()
await new Promise(ok=>listener.listen(0,'127.0.0.1',ok))
const port=listener.address().port
await new Promise(ok=>listener.close(ok))
const origin='https://127.0.0.1:'+port,token=randomBytes(32).toString('hex')
const password=randomBytes(18).toString('hex')
const owner='demo-owner@example.test'
const digest=createHash('sha256').update(token).digest('hex')
const {cert,key}=certificate()
const out=process.env.BOS_EVIDENCE
const env={BOS_ORIGIN:origin,BOS_X_HOME:ai,BOS_HOME:temp,BOS_TLS_CERT_FILE:join(temp,'cert'),BOS_TLS_KEY_FILE:join(temp,'key'),PATH:process.env.PATH,
  ...(process.env.BOS_RELEASE_PIN?{BOS_RELEASE_PIN:process.env.BOS_RELEASE_PIN}:{})}
for(const [file,value] of [[env.BOS_TLS_KEY_FILE,key],[env.BOS_TLS_CERT_FILE,cert],
  [join(temp,'activation.json'),JSON.stringify({selected,expires:Date.now()+3600000,challenge:digest})]])writeFileSync(file,value,{mode:0o600})
const errors=[],requests=[]
let child,exit,logs=''
function serve(){
  child=spawn(process.execPath,['launch.mjs','serve'],{env,cwd:build,stdio:['ignore','pipe','pipe']})
  exit=once(child,'exit')
  child.stdout.on('data',data=>{logs+=data})
  child.stderr.on('data',data=>{logs+=data})
}
async function stop(){
  if(!child)return
  if(child.exitCode===null&&!child.signalCode)child.kill('SIGTERM')
  await exit
}
const shot=async label=>{
  if(!out)return
  mkdirSync(out,{recursive:true})
  await page.screenshot({path:join(out,engine+'-'+label+'.png'),animations:'disabled'})
}
const opened=async text=>{
  for(let n=0;n<1150;n++){
    if(logs.includes(text))return
    if(child.exitCode!==null)break
    await delay(200)
  }
  throw Error('Server did not start')
}
page.setDefaultTimeout(16000)
page.on('pageerror',err=>errors.push(err.message))
await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url())
  if(u.origin===origin||u.protocol==='blob:'||u.protocol==='data:'){
    requests.push(u.pathname)
    return r.continue()
  }
  errors.push('Unapproved traffic to '+u.hostname)
  return r.abort()
})
try{
  serve()
  await opened('activation ready')
  await page.goto(origin+'/#'+token+'/uk')
  await page.locator('input[name=email]').waitFor()
  await shot('claim')
  await page.locator('input[autocomplete=organization]').fill('Orbit Studio · TEST')
  await page.locator('input[name=email]').fill(owner)
  await page.locator('input[name=password]').fill(password)
  const start=Date.now()
  await page.locator('form button[type=submit]').click()
  const box=page.locator('.wd-thread textarea')
  await box.waitFor({timeout:180000})
  console.log('First automatic login in '+(Date.now()-start)+'ms')
  assert.equal(requests.filter(q=>q==='/api/leadgen/auth/login').length,1)
  assert.ok(!page.url().includes(token))
  await shot('office')
  const ask=async (q,n)=>{
    await box.fill(q)
    await box.press('Enter')
    const reply=page.locator('[data-reply-text]').nth(n)
    await reply.waitFor({timeout:99000})
    const answer=await reply.innerText()
    assert.ok(answer.trim())
    return answer
  }
  assert.equal(await ask('4 * (10 + 3)',0),'52')
  const answer=await ask('Запропонуй коротку українську назву для робочої зустрічі з дизайнером. Лише назву.',1)
  assert.match(answer,/[ЄІЇҐА-Яа-яієґї]/)
  console.log('Ukrainian model answer:',answer.slice(0,100))
  await shot('reply')
  assert.equal(requests.filter(x=>x==='/api/bos/desk/act').length,2)
  assert.ok(!existsSync(join(temp,'activation.json')))
  assert.ok(!readFileSync(join(temp,'service.json'),'utf8').includes(owner))
  await page.goto('about:blank')
  await stop()
  const check=spawnSync(process.execPath,['launch.mjs','doctor'],{env,cwd:build,encoding:'utf8'})
  assert.equal(check.status,0)
  assert.ok(JSON.parse(check.stdout).security.ok)
  logs=''
  serve()
  await opened('Workspace bOS')
  assert.ok(!logs.includes('activation ready'))
  await page.goto(origin+'/')
  await box.waitFor()
  await page.locator('[data-reply-text]').nth(1).waitFor()
  assert.equal(await page.locator('[data-reply-text]').nth(1).innerText(),answer)
  assert.equal(requests.filter(q=>q==='/api/leadgen/auth/login').length,1)
  assert.deepEqual(errors,[])
  console.log(engine,selected,'PASS · first login, exact and model replies, encrypted office, restart, zero external requests')
}catch(e){
  await shot('failure').catch(()=>{})
  console.warn({logs:logs.slice(-650),errors,tail:requests.slice(-12)})
  throw e
}finally{
  await browser.close()
  await stop()
  assert.ok(!logs.includes(password)&&!logs.includes(owner)&&!logs.includes(token))
  rmSync(temp,{recursive:true,force:true})
}
