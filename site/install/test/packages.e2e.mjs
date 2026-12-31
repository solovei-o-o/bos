import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {makeUI} from '../ui/build.mjs'
import {encodeChoice} from '../../../app/components/team/store/files.ts'
import {productFlows,workflowCatalog} from '../../../app/lib/product-flows.ts'
import {resolveSelection,serviceIds,products,forFlow,foundations} from '../../../app/lib/package-catalog.ts'
const out=process.env.BOS_EVIDENCE
if(out)mkdirSync(out,{recursive:true})
const svc='https://office.example.org/',shop='https://installer.example.org/'
const base=mkdtempSync(join(tmpdir(),'bos-market-'))
for(const page of ['public','claim'])await makeUI(join(base,page),page,'a'.repeat(64))
const engine=process.env.BOS_BROWSER??'chromium'
const browser=await createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')[engine].launch({headless:true,...engine==='chromium'?{channel:'chrome'}:{}})
const problems=[]
try{
const ctx=await browser.newContext({viewport:{width:1440,height:938},acceptDownloads:true})
await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url()),claim=u.origin+'/'===svc
  if(![svc,shop].includes(u.origin+'/')){problems.push('Unexpected request '+u.origin);return r.abort()}
  if(claim&&u.pathname==='/setup'){
    const q=r.request().postDataJSON()
    return r.fulfill({json:{selected:'web',phase:'ready',progress:100,...q.op==='install'&&{error:'identity'}}})
  }
  const f=base+(claim?'/claim':'/public')+(u.pathname==='/'?'/index.html':u.pathname)
  if(!existsSync(f)){problems.push(u.pathname);return r.abort()}
  return r.fulfill({path:f})
})
const p=await ctx.newPage()
p.setDefaultTimeout(12000)
p.on('pageerror',err=>problems.push(err.message))
const check=async label=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))))
  const bad=await p.evaluate(()=>Array.from(document.querySelectorAll('dialog.xpk,.xpk-shell,.xpk-scroll,.xpk-card,.xpk-controls,.xpk-top,.xpk-presets,.xpk-heading,.xpk-nav,button[data-office]')).filter(e=>e.clientWidth>0&&e.scrollWidth-e.clientWidth>2).map(e=>[e.className,e.clientWidth,e.scrollWidth]))
  if(bad.length)problems.push([label,bad.slice(0,4)])
  if(out)await p.screenshot({path:out+'/'+label+'.png'})
}
const click=sel=>p.locator(sel).first().click()
const tick=sel=>click(sel+' [role=checkbox]')
const data=n=>p.locator('dialog.xpk [data-'+n+']')
const getFile=async sel=>{
  const [doc]=await Promise.all([p.waitForEvent('download'),click(sel)])
  const buffer=readFileSync(await doc.path())
  console.log('file',doc.suggestedFilename(),buffer.length)
  return {name:doc.suggestedFilename(),buffer,mimeType:'application/json'}
}
for(const [lang,w,h] of [['uk',1440,938],['en',1080,728],['ru',921,725],['he',1152,740],['uk',375,812],['en',320,676]]){
  await p.setViewportSize({width:w,height:h})
  await p.goto('about:blank')
  await p.goto(shop+'#apps/'+lang)
  await p.locator('dialog.xpk[open]').waitFor()
  assert.equal(await p.locator('dialog.xpk').getAttribute('lang'),lang)
  assert.equal(await data('module').count(),products.length)
  await tick('[data-module=CRM]')
  await check(lang+w+'-one')
  await click('[data-inside=Workspace]')
  await tick('[data-app=plan]')
  await check(lang+w+'-apps')
  await click('[data-pick=connectors]')
  await tick('[data-addon=openproject]')
  await check(lang+w+'-links')
  assert.equal(await data('addon').count(),serviceIds.length)
  await click('[data-review]')
  await check(lang+w+'-review')
  await click('[data-confirm]')
  await check(lang+w+'-home')
}
await p.setViewportSize({width:1472,height:928})
await click('[data-office]')
const mod=await getFile('[data-file=Workspace]')
await click('[data-pick=apps]')
const app=await getFile('[data-file=studio]')
await click('[data-pick=connectors]')
const service=await getFile('[data-file=bookstack]')
const profile=await getFile('[data-export]')
assert.deepEqual(JSON.parse(mod.buffer).modules,['Workspace'])
assert.deepEqual(JSON.parse(app.buffer).apps,['studio'])
assert.deepEqual(JSON.parse(service.buffer).connectors,['bookstack'])
assert.deepEqual(JSON.parse(profile.buffer).connectors,['openproject'])
const fake={...mod,buffer:Buffer.from(JSON.stringify({...JSON.parse(mod.buffer),server:'untrusted'}))}
const put=async items=>p.locator('.xpk input[type=file]').setInputFiles(items)
await put([fake])
await p.locator('.xpk-notice[data-error=true]').waitFor()
await put([mod,app,service])
await p.locator('.xpk-review').waitFor()
await check('import')
await click('.xpk-controls .xpk-primary')
assert.ok(await p.locator('.xpk-break[data-mark=plus]').isVisible())
await click('[data-confirm]')
await click('[data-office]')
const saved=await getFile('[data-export]')
assert.deepEqual(JSON.parse(saved.buffer).connectors,['openproject','bookstack'])
await p.keyboard.press('Escape')
// The first activation receives the same list. No service is contacted and
// the link containing the list is removed from browser history immediately.
const expected=JSON.parse(saved.buffer.toString())
const fragment=encodeChoice(resolveSelection(expected))
const activation=svc+'#'+'e'.repeat(64)+'/en'
const reloadClaim=async suffix=>{
  await p.goto('about:blank')
  await p.goto(activation+suffix)
  await p.locator('[data-office]').waitFor()
  assert.equal(p.url(),activation)
}
await reloadClaim(fragment)
await check('owner')
await click('[data-office]')
const exported=await getFile('[data-export]')
assert.deepEqual(JSON.parse(exported.buffer),expected)
await p.keyboard.press('Escape')
await p.locator('input[autocomplete=organization]').fill('Test Atelier')
await p.locator('input[name=email]').fill('demo@example.test')
await p.locator('input[name=password]').fill('SyntheticExample-865!TEST')
const post=p.waitForRequest(r=>r.method()==='POST'&&r.postDataJSON().op==='install')
await click('button[type=submit]')
assert.deepEqual((await post).postDataJSON().packages,expected)
await reloadClaim('/p.error')
await p.locator('[role=alert]').first().waitFor()
assert.equal(await p.locator('button[type=submit]').isDisabled(),true)
await click('[data-office]')
await click('[data-preset=base]')
await click('[data-review]')
await click('[data-confirm]')
assert.equal(await p.locator('button[type=submit]').isDisabled(),false)
let offered=0
for(const f of workflowCatalog('en')){
  const enabled=resolveSelection(forFlow(f))
  assert.ok(productFlows('en',[...foundations,...enabled.apps]).some(row=>row.id===f.id))
  assert.equal(enabled.connectors.length,0)
  offered++
}
await p.goto(shop+'#apps/en/flow/media')
await p.locator('[data-package-flow=media]').waitFor()
await check('media-team')
const media=await getFile('[data-file=flow-media]')
assert.deepEqual(JSON.parse(media.buffer),forFlow(workflowCatalog('en').find(f=>f.id==='media')))
await click('.xpk-controls button')
await p.locator('[data-package-flows]').selectOption('handover')
await p.locator('[data-package-flow=handover]').waitFor()
const both=JSON.parse((await getFile('[data-export]')).buffer)
assert.ok(['plan','chat','docs','aio','adspower','campaigns'].every(a=>both.apps.includes(a)))
console.log(offered+' workflows')
await p.goto('about:blank')
await p.goto(shop+'#apps/en/add/openproject')
await p.locator('[data-share-choice]').waitFor()
const proposed=JSON.parse((await getFile('[data-export]')).buffer)
assert.deepEqual(proposed.connectors,['openproject'])
assert.deepEqual(proposed.apps,[])
assert.ok(!p.url().includes('openproject'))
// Read the fallback without writing to the operator's clipboard.
await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}))
await click('[data-share-choice] button')
const href=await p.locator('[data-share-choice] input').inputValue()
assert.equal(href,shop+'#apps/en/add/openproject')
await click('.xpk-controls button')
await tick('[data-module=CRM]')
await click('[data-review]')
await click('[data-share-choice] button')
const shared=await p.locator('[data-share-choice] input').inputValue()
const sharedBundle=JSON.parse((await getFile('[data-export]')).buffer)
await p.goto('about:blank')
await p.goto(shared)
await p.locator('[data-share-choice]').waitFor()
assert.ok(!p.url().includes('/set/'))
assert.deepEqual(JSON.parse((await getFile('[data-export]')).buffer),sharedBundle)
await check('open-shared')
await p.goto('about:blank')
await p.goto(shop+'#apps/ru/add/unknown')
await p.locator('.xpk-notice[data-error=true]').waitFor()
await p.keyboard.press('Escape')
await p.goto(shop+'#apps/uk/add/studio')
await p.locator('[data-share-choice]').waitFor()
assert.deepEqual(new Set(JSON.parse((await getFile('[data-export]')).buffer).apps),new Set(['campaigns','studio']))
assert.equal(await p.locator('dialog.xpk').getAttribute('lang'),'uk')
console.log('catalog',engine,'activation and download checks',problems)
assert.deepEqual(problems,[])
if(out)writeFileSync(out+'/example.bos.json',saved.buffer)
}finally{await browser.close();rmSync(base,{recursive:true,force:true})}
