// Run explicitly on a QA host with loopback port 8864 free. No existing bOS,
// browser profile, personal agent or server credential is used.
import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {createInterface} from 'node:readline'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {snap,engine} from './service-browser.mjs'
const { [engine]:browserType }=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')
const {unzipSync}=createRequire(new URL('../../app/package.json',import.meta.url))('fflate')
const dir=resolve(process.env.BOS_TEST_DISTRIBUTION||join(import.meta.dirname,'../dist'))
const node=process.env.BOS_TEST_NODE||process.execPath
const previous=process.env.BOS_TEST_PREVIOUS_DISTRIBUTION
let entry=join(previous||dir,'launch.mjs')
const cli=join(dir,'agents/run.mjs')
const model=process.env.BOS_TEST_MODEL
process.umask(0o077)

test('Fresh office from released files, isolated employee browser, MCP stdio and clean restore',{timeout:175000},async t=>{
  const base=mkdtempSync(join(tmpdir(),'bOS test company '))
  const config={company:'TEST · Nova Office',email:'qa@office.test',password:randomUUID(),
    ...(process.env.BOS_TEST_STRICT==='1'?{strictHybrid:true}:{})}
  const office=join(base,'company'),backup=join(base,'copy.bos'),key=join(base,'recovery')
  const publicConfig=join(base,'connection.json')
  const env={PATH:'/usr/bin:/bin:/usr/local/bin',HOME:base,BOS_HOME:office,BOS_RECOVERY_FILE:key,
    ...(process.env.BOS_TEST_PIN?{BOS_RELEASE_PIN:process.env.BOS_TEST_PIN}:{})}
  if(previous){
    assert.match(process.env.BOS_TEST_PREVIOUS_PIN||'',/^[a-f0-9]{64}$/)
    assert.match(process.env.BOS_TEST_PIN||'',/^[a-f0-9]{64}$/)
    env.BOS_RELEASE_PIN=process.env.BOS_TEST_PREVIOUS_PIN
  }
  const children=new Set()
  const run=(args,input,ok=true,cmd=entry)=>{
    const r=spawnSync(node,[cmd,...args],{env,input:input?JSON.stringify(input):'',cwd:base,encoding:'utf8',timeout:30000})
    assert.ok(!r.stdout.includes(config.password)&&!r.stderr.includes(config.password))
    assert.equal(r.status,ok?0:1,args[0]+' '+r.stderr.slice(0,200))
    return r.stdout
  }
  const proc=(argv,options={})=>{
    const child=spawn(node,argv,{env,cwd:base,...options})
    children.add(child)
    child.on('exit',()=>children.delete(child))
    return child
  }
  const stop=async child=>{
    const exit=once(child,'exit')
    child.kill('SIGTERM')
    return (await exit)[0]
  }
  t.after(async()=>{
    await Promise.all([...children].map(stop))
    rmSync(base,{recursive:true,force:true})
  })
  run(['up'],undefined,false)
  run(['init'],config)
  run(['init'],config,false)
  assert.equal(statSync(join(office,'keys/master')).mode&0o077,0)
  run(['recovery-key',join(office,'misplaced')],undefined,false)
  run(['recovery-key',key])
  run(['recovery-key',key],undefined,false)
  const info=JSON.parse(run(['doctor']))
  assert.ok(info.integrity&&info.security.ok)
  if(config.strictHybrid)assert.equal(info.security.mode,'required')
  const publicText=run(['connection'])
  assert.deepEqual(JSON.parse(publicText),{version:1,origin:'https://localhost:8864',pin:info.certificateSHA256})
  writeFileSync(publicConfig,publicText,{mode:0o600})
  const start=async(fresh=true)=>{
    const local=model&&fresh?{BOS_LOCAL_MODEL:model,BOS_LOCAL_PORT:process.env.BOS_TEST_MODEL_PORT}:{}
    const host=proc([entry,'up'],{env:{...env,...local}})
    const ready=new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('No startup message')),19000)
      host.stdout.on('data',v=>{if(v.includes('desk=thread')){clearTimeout(timer);ok()}})
      host.once('exit',()=>{clearTimeout(timer);fail(Error('Startup failed. Check whether port 8864 is occupied.'))})
    })
    await ready
    assert.deepEqual(JSON.parse(run(['check-web'])),{origin:info.origin,listener:'loopback',
      ready:true,work:302,app:200,codeMatches:true,anonymousCompany:401})
    const link=JSON.parse(run(['connection']))
    assert.equal(link.origin,info.origin)
    assert.equal(link.pin===info.certificateSHA256,fresh)
    return host
  }
  let host=await start()
  const browser=await browserType.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
  t.after(()=>browser.close())
  const errors=[]
  async function login(){
    const ctx=await browser.newContext({locale:'uk-UA',ignoreHTTPSErrors:true,viewport:{width:1504,height:970},serviceWorkers:'block'})
    const p=await ctx.newPage()
    p.setDefaultTimeout(15500)
    p.on('pageerror',e=>errors.push(e.name))
    await p.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(!['data:','blob:'].includes(u.protocol)&&u.origin!==info.origin){errors.push('external');return r.abort()}
      return r.continue()
    })
    await p.goto(info.origin+'/')
    await p.locator('input[name=login]').fill(config.email)
    await p.locator('input[name=password]').fill(config.password)
    await p.locator('.sign-in-submit').click()
    await p.locator('[data-webdesk=thread]').waitFor()
    return p
  }
  const p=await login(),l=s=>p.locator(s)
  assert.equal(await l('.wd-logo small').textContent(),config.company)
  const ask=l('[data-room-ask=dot]')
  if(model){
    await l('[data-destination=connectors]').click()
    await l('[data-item=local-model]').click()
    await l('[data-probe-model]').click()
    await l('[data-probe-result=ready]').waitFor({timeout:26000})
    await snap(p,'local-confirmed')
    await p.keyboard.press('Escape')
    await l('[data-room-link=dot]').click()
    await ask.waitFor()
    t.diagnostic('A fixed health question reached the configured local model, outside the private conversation')
  }
  const prompt=model?'Порахуй 19 + 4. Напиши тільки відповідь цифрами.':'Synthetic private note for the restore test'
  assert.equal(await l('[data-station-msg]').count(),0)
  const began=performance.now()
  await ask.fill(prompt)
  await ask.press('Enter')
  await l(model?'[data-delivery=done]':'[data-delivery=draft]').waitFor({timeout:101000})
  if(model)assert.match(await l('.orb-response p').innerText(),/\b23\b/)
  t.diagnostic('Private '+(model?'model reply':'draft')+' visible in '+Math.round(performance.now()-began)+' ms')
  await delay(800)
  await snap(p,'clean-company')
  if(model){
    await l('[data-continue-ask]').click()
    await l('.orb-quoted summary').click()
    assert.equal(await l('.orb-quoted p').first().textContent(),prompt)
    await ask.fill('Якою була твоя відповідь? Напиши тільки одне число.')
    await snap(p,'selected-exchange')
    await ask.press('Enter')
    await l('[data-delivery=done]').nth(1).waitFor({timeout:101000})
    assert.match(await l('.orb-response p').last().innerText(),/\b23\b/)
    assert.equal(await l('.orb-quoted').count(),0)
    await ask.fill('Keep this private draft')
    await l('[data-response-task]').first().click()
    const preview=l('[data-task-preview]')
    assert.match(await preview.locator('input').first().inputValue(),/23/)
    await preview.locator('button[type=button]').first().click()
    assert.equal(await ask.inputValue(),'Keep this private draft')
    await l('[data-response-task]').first().click()
    await preview.locator('input').first().fill('Check the calculation')
    await preview.locator('button[type=submit]').click()
    await l('.wd-created').waitFor()
    assert.equal(await ask.inputValue(),'Keep this private draft')
    await snap(p,'followup-task')
  }
  await l('[data-destination=mcp]').click()
  let profile
  if(process.env.BOS_TEST_PIN){
    for(const client of ['codex','openclaw','hermes','qwencode']){
      await l('[data-destination=connectors]').click()
      await l('[data-item='+client+']').click()
      const [download]=await Promise.all([p.waitForEvent('download',{timeout:14000}),l('[data-kit='+client+']').click()])
      assert.equal(download.suggestedFilename(),'bOS-'+client+'.zip')
      const files=unzipSync(readFileSync(await download.path()))
      assert.equal(Buffer.from(files['connection.json']).toString(),publicText)
      const folder=join(base,'QA download '+client)
      assert.deepEqual(Object.keys(files).sort(),['connection.json',...['LICENSE','NOTICE','START.md',
        'PROOF.json','agents/frontier-mcp.mjs','agents/local-profile.mjs','agents/model-address.mjs','agents/run.mjs','agents/skills/bos-office/SKILL.md',
        'agents/skills/bos-office/agents/openai.yaml','package.json','start.mjs','verify.mjs'].map(k=>client+'/'+k)].sort())
      for(const [name,bytes] of Object.entries(files)){
        assert.ok(!name.includes('..')&&(name==='connection.json'||name.startsWith(client+'/')))
        assert.ok(!Buffer.from(bytes).includes(config.password))
        const f=join(folder,name)
        mkdirSync(dirname(f),{recursive:true})
        writeFileSync(f,bytes)
      }
      const start=join(folder,client,'start.mjs')
      assert.equal(JSON.parse(run(['test',join(folder,'connection.json')],undefined,true,start)).tools.length,8)
      if(client==='codex')assert.equal(await l('[data-local-engine]').count(),0)
      else{
        if(client==='qwencode')profile=JSON.parse(run(['plan',join(folder,'connection.json')],undefined,true,start))
        const option=l('[data-local-engine] input[type=checkbox]')
        const line=l('.wd-install .wd-code code')
        assert.equal(await line.innerText(),'node '+client+'/start.mjs up connection.json')
        await option.check()
        await l('[data-day-only]').waitFor()
        assert.deepEqual(await l('.bf-agents [data-scope]').evaluateAll(nodes=>nodes.map(n=>n.dataset.scope)),['work'])
        assert.equal(await l('.bf-agents .bf-check').count(),0)
        assert.equal(await l('.bf-agents .bf-grant').isDisabled(),true)
        const input=l('[data-model-id]'),port=l('[data-local-engine] input[inputmode=numeric]')
        await input.fill('bad;command')
        assert.equal(await line.count(),0)
        await input.fill('office/model:1.0')
        await port.fill('8864')
        assert.equal(await line.count(),0)
        await port.fill('8081')
        assert.equal(await line.innerText(),'node '+client+'/start.mjs local connection.json office/model:1.0 8081')
        await snap(p,'agent-local'+(client==='qwencode'?'':'-'+client))
        await option.uncheck()
        await l('.bf-agents .bf-check').waitFor()
        assert.equal(await line.innerText(),'node '+client+'/start.mjs up connection.json')
        await snap(p,'agent-download'+(client==='qwencode'?'':'-'+client))
      }
    }
  }else profile=JSON.parse(run(['qwencode','plan',publicConfig],undefined,true,cli))
  const {BOS_RECOVERY_FILE,BOS_HOME,BOS_RELEASE_PIN,...publicEnv}=env
  const processMCP=proc(profile.args,{env:publicEnv})
  const next=createInterface({input:processMCP.stdout})[Symbol.asyncIterator]()
  let id=0
  const rpc=async(method,params)=>{
    processMCP.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id:++id})+'\n')
    const line=await next.next()
    const res=JSON.parse(line.value)
    assert.equal(res.id,id)
    return res.result
  }
  await rpc('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'private-qa',version:'1'},capabilities:{}})
  processMCP.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n')
  assert.equal((await rpc('tools/list',{})).tools.length,8)
  const request=async name=>JSON.parse((await rpc('tools/call',{name,arguments:{}})).content[0].text)
  assert.equal((await request('bos_my_day')).error,'pair_first')
  const pairing=await request('bos_pair')
  assert.ok(pairing.code?.startsWith('BOS2.qwencode.'))
  await l('.bf-agents input[dir=ltr]').fill(pairing.code)
  await l('[data-scope=work]').click()
  await l('.bf-grant').click()
  await l('.bf-revoke').waitFor()
  await l('[data-room-link=dot]').click()
  assert.equal((await request('bos_my_day')).area,'work')
  await l('[data-mcp-client=qwencode]').waitFor()
  await snap(p,'clean-mcp')
  await l('[data-destination=mcp]').click()
  await l('.bf-revoke').click()
  await l('.bf-revoke').waitFor({state:'detached'})
  assert.notEqual((await request('bos_my_day')).area,'work')
  processMCP.stdin.end()
  if(!previous){
    assert(info.product.structureOK)
    assert.equal(info.product.modules.length,8)
    await p.locator('[data-room-link=dot]').click()
    await ask.fill('/flow daily')
    await ask.press('Enter')
    await l('[data-selected-flow=daily]').waitFor()
    await l('[data-flow-start]').click()
    const first=l('[data-flow-panel] [role=checkbox]').first()
    await first.click()
    await l('[data-flow-panel] [aria-checked=true]').first().waitFor()
    assert.equal(await l('[data-flow-panel] [role=checkbox]').count(),4)
  }
  await p.context().close()
  assert.equal(await stop(host),0)
  assert.equal(JSON.parse(run(['backup',backup])).archiveVerified,true)
  assert.equal(JSON.parse(run(['verify-backup',backup])).archiveVerified,true)
  assert.ok(!readFileSync(backup).includes(prompt))
  if(previous){
    // Use the previous release and its own identity to write the fixture.
    // The candidate must read both the stopped office and the independent archive.
    entry=join(dir,'launch.mjs')
    env.BOS_RELEASE_PIN=process.env.BOS_TEST_PIN
    assert.equal(JSON.parse(run(['doctor'])).integrity,true)
    assert.equal(JSON.parse(run(['verify-backup',backup])).archiveVerified,true)
    host=await start()
    const active=await login()
    await active.locator('[data-station-msg]').first().waitFor()
    assert.equal(await active.locator('[data-station-msg] > p').first().innerText(),prompt)
    assert.equal(await active.locator('.wd-logo small').textContent(),config.company)
    await active.locator('[data-destination=connectors]').click()
    await active.locator('.wd-care [data-bl=care]').click()
    await active.locator('.wd-care [data-care=backup]').click()
    await active.locator('#bl-care-report dd').filter({hasText:'1 / 7'}).waitFor()
    await snap(active,'existing-office-care')
    await active.context().close()
    assert.equal(await stop(host),0)
    t.diagnostic('Existing office, user, private draft, TLS identity and independent archive verified with the candidate')
  }
  env.BOS_HOME=join(base,'restored')
  run(['restore',backup])
  const restored=JSON.parse(run(['doctor']))
  assert.notEqual(restored.certificateSHA256,info.certificateSHA256)
  assert.equal(restored.integrity,true)
  assert(restored.product.structureOK)
  host=await start(false)
  const q=await login()
  await q.locator('[data-station-msg]').first().waitFor()
  assert.equal(await q.locator('[data-station-msg] > p').first().innerText(),prompt)
  assert.equal(await q.locator('[data-station-msg]').count(),model?2:1)
  if(model)assert.match(await q.locator('.orb-response p').last().innerText(),/\b23\b/)
  if(!previous){
    const command=q.locator('[data-room-ask=dot]')
    await command.fill('/flow daily')
    await command.press('Enter')
    await q.locator('[data-selected-flow=daily]').waitFor()
    const checks=q.locator('[data-flow-panel] [role=checkbox]')
    await checks.first().waitFor()
    assert.deepEqual(await checks.evaluateAll(nn=>nn.map(n=>n.getAttribute('aria-checked'))),['true','false','false','false'])
    await q.locator('[data-flow-close]').click()
    t.diagnostic('A workflow and the exact checklist state survived a clean restore')
  }
  await q.locator('[data-destination=mcp]').click()
  await q.locator('.bf-grant').waitFor()
  assert.equal(await q.locator('.bf-revoke').count(),0)
  await q.context().close()
  assert.equal(await stop(host),0)
  assert.deepEqual(errors,[])
})
