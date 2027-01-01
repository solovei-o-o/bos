import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {guide} from '../first-run/build.mjs'

const engine=process.env.BOS_BROWSER??'chromium'
const browserType=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')[engine]
for(const runner of ['node','portable'])test('Offline START.html · '+runner+' · no traffic or storage, separate web settings and local model',{timeout:45000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bOS · запуск '))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'START.html')
  writeFileSync(file,guide(workspaceVersion,'b'.repeat(64)).replace('data-runner="node"','data-runner="'+runner+'"'))
  const browser=await browserType.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
  t.after(()=>browser.close())
  const p=await browser.newPage({locale:'uk-UA',viewport:{width:1440,height:960}})
  p.setDefaultTimeout(5000)
  const issues=[]
  p.on('pageerror',err=>issues.push(err.message))
  p.on('console',message=>{if(message.type()==='error')issues.push(message.text())})
  p.on('request',req=>{if(!req.url().startsWith('file:'))issues.push('External request')})
  await p.context().setOffline(true)
  await p.goto(pathToFileURL(file).href)
  assert.deepEqual(issues,[])
  const el=id=>p.locator('#'+id)
  const choose=(id,value)=>el(id).selectOption(value)
  // WebKit's Playwright screenshot helper injects inline "body {}". Keep CSP active.
  const shot=async label=>{if(process.env.BOS_SHOTS&&engine==='chromium'){
    await p.screenshot({path:join(process.env.BOS_SHOTS,'start-'+engine+'-'+runner+'-'+label+'.png'),fullPage:true,caret:'initial'})
  }}
  assert.match(await el('command').inputValue(),runner==='portable'?/bash \.\/bos setup/:/node launch\.mjs setup/)
  await choose('lang','uk')
  assert.equal(await p.locator('h1').innerText(),'Розгорніть свій простір')
  await shot('local')
  await p.locator('#extras summary').click()
  await choose('extra','Apps/bOS-plan.bos.json')
  assert.equal(await el('starter').inputValue(),'base')
  await choose('extra','Connectors/bOS-asana.bos.json')
  const root=(runner==='portable'?'workspace/':'')+'instructions/Packages/'
  const option=await el('command').inputValue()
  assert.ok(option.includes(' setup --packages '+root+'Presets/bOS-base.bos.json '+root+'Apps/bOS-plan.bos.json '+root+'Connectors/bOS-asana.bos.json'))
  await choose('lang','he')
  assert.equal(await el('command').inputValue(),option)
  await choose('lang','uk')
  await shot('modules')
  await p.locator('#chosen button').last().click()
  await choose('starter','all')
  assert.equal(await p.locator('#chosen button').count(),0)
  assert.ok(!(await el('command').inputValue()).includes('--packages'))
  await p.locator('#extras summary').click()
  await el('review').click()
  assert.match(await el('command').inputValue(),/BOS_HOME="\$HOME\/\.bos-local"/)
  await choose('action','start')
  assert.doesNotMatch(await el('command').inputValue(),/ setup\n/)
  await choose('home','.bos-office')
  assert.match(await el('command').inputValue(),/\.bos-office/)
  await choose('action','check-web')
  assert.match(await el('command').inputValue(),/ check-web\n\)/)
  assert.match(await el('flags').innerText(),/anonymousCompany=401/)
  await choose('action','doctor')
  assert.equal(await el('office').isVisible(),false)
  await choose('action','new')
  await el('review').click()
  await p.locator('.switch [value=lan]+span').click()
  assert.ok(await el('copy').isDisabled())
  await el('host').fill('office.example.org')
  await el('ip').fill('192.168.10.31')
  assert.equal(await el('command').inputValue(),'')
  await el('host').fill('desk.company.test')
  assert.match(await el('command').inputValue(),/BOS_BIND=192\.168\.10\.31 BOS_PORT=443/)
  await el('ca').check()
  await el('inference').check()
  await el('model').fill('a && do-it')
  assert.equal(await el('command').inputValue(),'')
  await el('model').fill('qa/office+small:4bit')
  await choose('link','proxy')
  await el('port').fill('8443')
  assert.ok(await el('copy').isDisabled())
  await el('port').fill('8100')
  await shot('lan')
  await p.locator('.switch [value=agent]+span').click()
  assert.match(await el('command').inputValue(),runner==='portable'?/workspace\/instructions\/local-company\.md/:/Прочитай instructions\/local-company\.md/)
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('disabled')}}}))
  await el('copy').click()
  await el('command').waitFor()
  assert.equal(await el('command').evaluate(n=>n.selectionEnd-n.selectionStart===n.value.length),true)
  await el('review').click()
  for(const lang of ['uk','ru','he','en']){
    await choose('lang',lang)
    for(const [width,height] of [[1440,920],[983,886],[820,540],[390,849]]){
      await p.setViewportSize({width,height})
      assert.equal(await p.locator('html').getAttribute('dir'),lang==='he'?'rtl':'ltr')
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,lang+'/'+width)
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('button,label span:not(.sr),select,h1,h2,input:not([type=radio]),header')]
        .filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.innerText.slice(0,40))),[],lang+'/'+width)
      if(lang==='he'&&width===820)await shot('he')
    }
  }
  assert.equal(await el('url').innerText(),'https://desk.company.test/work')
  assert.equal(await el('guide').getAttribute('href'),(runner==='portable'?'workspace/':'')+'instructions/local-company.md')
  await choose('action','check-web')
  assert.doesNotMatch(await el('command').inputValue(),/office\+small/)
  assert.match(await el('command').inputValue(),/BOS_BIND=127\.0\.0\.1 BOS_PORT=8443/)
  assert.deepEqual(issues,[])
})
