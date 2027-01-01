import {test} from 'node:test'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
const engine=process.env.BOS_BROWSER??'chromium'
const product=require('playwright-core')[engine]
test('New local installation opens inside one window and keeps protected documents across handset and desktop', {timeout:130000},async t=>{
  const browser=await product.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
  const a=await tenant(t),issues=[]
  t.after(async()=>browser.close())
  const p=await browser.newPage({viewport:{width:1384,height:924},ignoreHTTPSErrors:true})
  p.setDefaultTimeout(8500)
  const fail=str=>{issues.push(str);console.log(str.slice(0,270))}
  p.on('response',r=>{const path=new URL(r.url()).pathname
    if(r.status()>=400&&!(r.status()===401&&path==='/api/leadgen/session'))fail(r.status()+' '+path)})
  p.on('pageerror',e=>fail(e.message))
  p.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/i.test(e.text()))fail(e.text().slice(0,280))})
  await p.route('**/*',r=>{
    if(![a.origin,'null'].includes(new URL(r.request().url()).origin)){fail('external request '+new URL(r.request().url()).host);return r.abort()}
    return r.continue()
  })
  const snap=async name=>{if(process.env.BOS_SHOTS)await p.screenshot({path:process.env.BOS_SHOTS+'/bos-'+name+'-'+engine+'.png',animations:'disabled'})}
  const fit=async()=>{
    assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('dialog[open],.ym-inner,.ym-card,.ym-bottom,.sign-in-card,.sign-in-topbar')]
      .filter(f=>f.clientWidth&&f.scrollWidth>f.clientWidth+4).map(f=>f.className)),[])
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  }
  try{
    await p.goto(a.origin)
    await p.locator('input[name=login]').waitFor()
    await snap('login');await fit()
    await p.locator('input[name=login]').fill(a.input.email)
    await p.locator('input[name=password]').fill(a.input.password)
    await p.locator('.sign-in-submit').click()
    // A clean server opens the agent desktop first. Follow its Classic switch
    // and still exercise the entire original office with the same session.
    await p.locator('.wd-logo').waitFor()
    await p.locator('.wd-logo').click()
    await p.locator('.ym[data-page=overview] .ym-page-heading').waitFor()
    await p.locator('.ym-home-agent').waitFor({state:'attached'})
    await snap('home');await fit()
    await p.keyboard.press('Escape')
    if(await p.locator('dialog[open]').count())await p.keyboard.press('Escape')
    const go=async view=>{
      await p.goto(a.origin+'/crm?view='+view)
      await p.locator('.ym[data-page="'+view+'"] .ym-page-heading').waitFor()
    }
    await go('resources')
    const action=name=>p.locator('[data-bos="'+name+'"]')
    await action('edit').click()
    await action('charter').click()
    await p.locator('.bos-company textarea').fill('TEST handbook • 17 <script>throw Error()</script>')
    const saved=p.waitForResponse(r=>r.url().endsWith('/api/bos/company')&&r.request().method()==='POST')
    await action('save').click()
    assert.equal((await saved).status(),200)
    await action('document').waitFor()
    await fit();await snap('charter')
    await p.setViewportSize({width:355,height:810})
    await p.reload()
    await action('charter').click()
    assert.ok((await action('document').innerText()).includes('TEST handbook'))
    await fit();await snap('handset')
    for(const view of ['chat','plan','finance','wallets','calendar','profile','staff','review']){
      await go(view)
      await p.waitForTimeout(390)
      await fit()
      assert.equal(p.context().pages().length,1)
    }
    assert.deepEqual(issues,[])
  }catch(e){
    await snap('fail')
    console.log((await p.locator('body').innerText()).slice(0,320))
    throw e
  }
})
