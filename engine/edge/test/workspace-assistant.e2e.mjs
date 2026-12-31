import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {office} from './preview.mjs'
const {chromium}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')

test('assistant workspace on desktop and RTL mobile with isolated external frames',async t=>{
  const lab=await office()
  t.after(lab.dispose)
  lab.bindings.BOS_WORKSPACE_ASSISTANT_ID=(await lab.me('owner')).people.find(p=>p.role==='assistant').id
  await lab.pin()
  const origin=lab.urls.assistant
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
  t.after(()=>browser.close())
  for(const phone of [false,true]){
    const page=await browser.newPage({locale:phone?'he-IL':'uk-UA',isMobile:phone,hasTouch:phone,
      viewport:phone?{width:390,height:810}:{width:1440,height:920}})
    if(phone)await page.addInitScript(host=>{if(location.origin===host&&window===top)localStorage.setItem('leadgen.locale.v1','he')},origin)
    page.setDefaultTimeout(12000)
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.fulfill({body:'Synthetic'}))
    const issues=[]
    page.on('pageerror',e=>issues.push(e.message))
    page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),new URL(r.url()).pathname])})
    for(const id of ['crm','traffic','team','projects','cash','aio','adspower','development']){
      await page.goto(origin+'/crm?view='+id,{waitUntil:'domcontentloaded'})
      const panel=id==='development'?'.bd-request textarea':['aio','adspower'].includes(id)?
        '[data-outside="'+id+'"]':'[data-workspace-overview="'+id+'"] article'
      await page.locator(panel).first().waitFor()
      if(phone)assert.equal(await page.locator('.ym.ya').evaluate(el=>getComputedStyle(el).direction),'rtl')
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),id)
      if(id==='development'){
        await page.locator(panel).fill('Synthetic workspace proposal')
        await page.keyboard.press('Tab')
        await page.keyboard.press('Enter')
        await page.locator('.bd-request [role=status]').waitFor()
      }
    }
    assert.deepEqual(issues,[])
    await page.close()
  }
})
