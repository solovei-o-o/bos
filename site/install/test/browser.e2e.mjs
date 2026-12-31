// UI tests intercept every request. No account or real cloud server is needed.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtempSync,readFileSync,rmSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {token,synthetic} from './mock.mjs'
import {makeUI} from '../ui/build.mjs'
import {prefix,issuer,sha} from '../logic.mjs'
const engine=process.argv[2]||'chromium'
const browserType=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')[engine]
const dir=mkdtempSync(join(tmpdir(),'bos-x-install-'))
const release='d'.repeat(64),point=issuer+prefix
const files=await makeUI(dir,'public',release)
const evidence=process.env.BOS_EVIDENCE
if(evidence)mkdirSync(evidence,{recursive:true})
const browser=await browserType.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}: {})})
const ctx=await browser.newContext({viewport:{width:1536,height:1024},locale:'uk-UA'})
const page=await ctx.newPage()
const errors=[]
let ready=false,claim,attempt=0,dropped=false
const test=synthetic({release,files,keys:[{id:'owner-key',name:'Test key',fingerprint:'00:11:22:ff:ee'}],
  staticFile:async f=>new Response(readFileSync(join(dir,f)))})
async function picture(file){
  await page.evaluate(()=>Promise.all([document.fonts.ready,...Array.from(document.images,i=>i.decode())]))
  if(evidence)await page.screenshot({path:join(evidence,engine+'-'+file+'.png'),animations:'disabled'})
}
page.setDefaultTimeout(7500)
page.on('pageerror',err=>errors.push(err.message))
await ctx.route('**/*',async r=>{
  const q=r.request(),url=new URL(q.url())
  if(url.origin===issuer&&url.pathname.startsWith(prefix)){
    assert.equal(url.search,'')
    if(url.pathname===prefix+'api/order'&&!dropped){dropped=true;return r.abort('failed')}
    const result=await test.app(new Request(url,{method:q.method(),body:q.postData(),headers:await q.allHeaders()}))
    return r.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())})
  }
  if(url.origin==='https://'+test.state.ip){
    if(url.pathname==='/.well-known/bos-setup'){
      attempt++
      const challenge=test.orders[0]?.initscript.trim().split(' ').at(-1)
      return r.fulfill({headers:{'access-control-allow-origin':issuer},json:{v:1,challenge:ready?challenge:'f'.repeat(64)}})
    }
    if(url.pathname==='/'){
      claim=await sha(new URL(q.url()).hash)
      return r.fulfill({body:'<!DOCTYPE html><title>Synthetic VPS</title>'})
    }
  }
  if(url.pathname!=='/favicon.ico')errors.push('Unexpected request to '+url.origin)
  return r.abort()
})
try{
  // A fresh tab with no saved order starts immediately in the right mode.
  for(const lang of ['uk','en','he','ru']){
    const host=await ctx.newPage()
    try{
      await host.goto(point+'#own/'+lang)
      await host.locator('.panel.own .tabs button[aria-pressed=true]').waitFor({timeout:11000})
      assert.equal(await host.locator('html').getAttribute('lang'),lang)
      assert.equal(await host.locator('#token').count(),0)
      const guide=(lang==='uk'?'/':'/'+lang+'/')+'cloud/#local'
      assert.equal(await host.locator('.own a.jump').getAttribute('href'),guide)
      assert.equal(await host.locator('.command').count(),0)
    }finally{await host.close()}
  }
  await page.goto(point)
  const button=text=>page.getByRole('button',{name:text,exact:true})
  const key=page.locator('#token')
  await key.waitFor()
  assert.equal(await page.locator('main input:visible').count(),1)
  assert.equal(await page.locator('.tabs:visible').count(),0)
  assert.match(await page.locator('.office-route').innerText(),/BitLaunch[\s\S]*Vast\.ai/)
  await picture('entry')
  for(const [w,h,lang] of [[1440,900,'uk'],[1280,720,'uk'],[1024,768,'en'],[900,706,'ru'],[820,700,'he'],[360,800,'uk']]){
    await page.setViewportSize({width:w,height:h})
    await page.locator('header select').selectOption(lang)
    await page.waitForFunction(l=>document.documentElement.lang===l,lang)
    await picture(lang+w)
    const metrics=await page.evaluate(()=>({w:document.scrollingElement.scrollWidth,h:document.scrollingElement.scrollHeight,
      bottom:document.querySelector('.cta').getBoundingClientRect().bottom}))
    console.log(w,h,lang,metrics)
    assert.ok(metrics.w<=w+1)
    if(w>1200)assert.ok(metrics.bottom<=h+3)
  }
  await page.setViewportSize({width:1536,height:1024})
  await button('Інструкція').click()
  assert.ok(await page.locator('dialog').isVisible())
  await page.keyboard.press('Escape')
  await page.locator('.advanced summary').click()
  await button('Свій сервер').click()
  await page.locator('input[type=checkbox]').check()
  assert.ok((await page.locator('.command').innerText()).includes(release))
  await picture('own')
  await button('BitLaunch').click()
  await key.fill('synthetic-wrong-key')
  await button('Перевірити сервери').click()
  await page.getByRole('alert').waitFor()
  await key.fill(token)
  await button('Перевірити сервери').click()
  const checkout=button('Орендувати й установити')
  await checkout.waitFor()
  await picture('plan')
  assert.ok(await checkout.isDisabled())
  const consent=page.locator('input[type=checkbox]')
  assert.equal(await page.locator('option[value=vast]').count(),0)
  assert.match(await page.locator('fieldset select').first().locator('option:checked').innerText(),/12/)
  await consent.check()
  const admin=page.locator('fieldset select').last()
  await admin.selectOption('')
  assert.ok(await checkout.isDisabled())
  await admin.selectOption('owner-key')
  assert.ok(await checkout.isDisabled())
  await consent.check()
  await checkout.click()
  await button('Переглянути ціни').waitFor()
  await picture('retry')
  assert.equal(test.orders.length,0)
  await button('Переглянути ціни').click()
  assert.ok(await checkout.isDisabled())
  await consent.check()
  await checkout.click()
  await page.locator('.progress').waitFor()
  await picture('progress')
  assert.equal(test.orders.length,1)
  assert.equal(test.orders[0].sizeID,'small')
  assert.match(JSON.stringify(test.orders[0]),/ vast [a-f0-9]{64}/)
  assert.ok(!JSON.stringify(test.orders).includes(token))
  await page.waitForTimeout(1000)
  assert.ok(attempt)
  assert.ok(!claim)
  const stored=await page.evaluate(()=>[JSON.stringify(sessionStorage),JSON.stringify(localStorage)])
  assert.ok(stored[0].includes('bos.x.order'))
  assert.ok(!stored.join('').includes(token)&&stored[1]==='{}')
  // A slow install, or a suspended tab, must resume for the entire
  // six-hour activation window. Advancing the test clock never rents a VPS.
  await page.addInitScript(()=>{
    const now=Date.now.bind(Date)
    Date.now=()=>now()+95*60*1000
  })
  await page.reload()
  await key.fill(token)
  ready=true
  await button('Перевірити ще раз').click()
  await page.waitForURL('https://'+test.state.ip+'/**',{timeout:14000})
  assert.equal(await sha(new URL(page.url()).hash.slice(1).split('/')[0]),test.orders[0].initscript.trim().split(' ').at(-1))
  assert.equal(test.orders.length,1)
  assert.deepEqual(errors,[])
  console.log(engine,'PASS (intercepted API, 1 synthetic order)')
}catch(e){
  console.warn(errors.slice(0,2))
  await picture('failure').catch(()=>{})
  throw e
}finally{
  await browser.close()
  rmSync(dir,{recursive:true,force:true})
}
