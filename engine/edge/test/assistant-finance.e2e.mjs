import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {office} from './preview.mjs'
const {chromium}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')

test('open every assistant Finance tab through the ordinary menu',async t=>{
  const lab=await office({outboundService:async()=>Response.json({count:2,results:[
    {id:1,daily_limit:'735.50',otp:'PRIVATE'},{id:2,daily_limit:'99999',masked_number:'PRIVATE'}]})})
  t.after(lab.dispose)
  lab.bindings.BOS_WORKSPACE_ASSISTANT_ID=(await lab.me('owner')).people.find(p=>p.role==='assistant').id
  lab.bindings.BOS_FLEXCARD_KEY=randomUUID()
  await lab.pin()
  await lab.request('owner','/api/bos/finance',{action:'account',node:'core',currency:'USD',day:new Date().toISOString().slice(0,10),
    ref:'PRIVATE entry',peer:'PRIVATE bank',amount:12345,requestId:randomUUID()})
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
  t.after(()=>browser.close())
  const origin=lab.urls.assistant
  for(const phone of [false,true]){
    if(phone){
      const path='/api/bos/flexcard',cards=await lab.request('owner',path)
      await lab.request('owner',path,{ref:cards.rows[0].ref,share:true,revision:cards.revision})
    }
    const page=await browser.newPage({viewport:phone?{width:390,height:810}:{width:1440,height:920},isMobile:phone,hasTouch:phone,
      storageState:{cookies:[],origins:[{origin,localStorage:[{name:'leadgen.locale.v1',value:phone?'he':'uk'}]}]}})
    page.setDefaultTimeout(7500)
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
    const issues=[]
    page.on('pageerror',e=>issues.push(e.message))
    page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),new URL(r.url()).pathname])})
    page.on('request',r=>{if(/\/api\/(bos\/(finance|flexcard)(\?|$)|team\/wallets)/.test(r.url()))issues.push(r.url())})
    await page.goto(origin+'/crm',{waitUntil:'domcontentloaded'})
    const dest=page.locator('.ym-sidebar [data-destination=finance]')
    await dest.waitFor({state:'attached'})
    if(phone)await page.locator('.ym-bottom button[aria-expanded]').click()
    for(const summary of ['[data-bos=all-sections]:not([open]) > summary','.ya-group:not([open]):has([data-destination=finance]) > summary']){
      if(!await dest.isVisible()&&await page.locator(summary).first().isVisible())await page.locator(summary).first().click()
    }
    await dest.click()
    const own=page.locator('[data-orbit=finance]')
    await own.waitFor()
    const section=async id=>{
      const button=page.locator('[data-section="'+id+'"]')
      if(!await button.isVisible())await page.locator('[data-bos=more-finance]').click()
      await button.click()
    }
    const check=async id=>{
      const box=page.locator('[data-finance-read="'+id+'"]')
      await box.waitFor()
      assert.doesNotMatch(await box.innerText(),/PRIVATE/)
      if(id==='journal')assert.match(await box.innerText(),/123[.,]45/)
      if(id==='flexcard'){
        assert.match(await box.innerText(),phone?/735[.]50/:/Немає доступних карток/)
        assert.doesNotMatch(await box.innerText(),/99999/)
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id)
    }
    for(const [id,tabs] of Object.entries({ledger:['summary','queue','limits','reconcile','reports','journal','liquidity','cashflow'],
      payables:['payables','register'],reports:['published','reports','cashflow'],wallets:['wallets','movements'],flexcard:[],
      'core-finance':[],'core-budget':[],'core-growth':[]})){
      await section(id)
      if(['ledger','payables'].includes(id))await page.locator('[data-finance-mode]').click()
      if(!tabs.length)await check(id)
      for(const tab of tabs){
        await page.locator('[data-bf="'+tab+'"]').click()
        await check(tab)
      }
    }
    await section('finance')
    await own.focus()
    await page.keyboard.press('Enter')
    await page.locator('[data-orbit-form=finance]').waitFor()
    assert.deepEqual(issues,[])
    await page.close()
  }
})
