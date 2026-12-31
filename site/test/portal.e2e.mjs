import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {preview} from '../dev.mjs'
import {download} from '../src/worker.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
const engine=process.env.BOS_BROWSER||'chromium'
const browser=require('playwright-core')[engine]
const root=process.env.BOS_SITE_FOLDER
test('Walkthrough, device layouts, four languages, offline and loopback Mac download', {timeout:115000},async t=>{
  const a=await preview({folder:root,port:0,local:!!root})
  t.after(a.close)
  const b=await browser.launch({headless:true,...engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null})
  t.after(()=>b.close())
  const p=await b.newPage({viewport:{width:1440,height:922},reducedMotion:'reduce'})
  p.setDefaultTimeout(5200)
  const failures=[]
  p.on('pageerror',e=>failures.push(e.message))
  p.on('response',r=>{if(r.status()>=400)failures.push(r.status()+' '+r.url())})
  p.on('console',m=>{if(m.type()==='error')failures.push([m.text().slice(0,280),m.location().url?.slice(-42),m.location().lineNumber])})
  await p.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(!['file:','data:'].includes(u.protocol)&&u.origin!==a.base){failures.push(u.hostname);return r.abort()}
    return r.continue()
  })
  const shot=async name=>{
    // Playwright's WebKit screenshot code injects an inline style block
    // rejected by the portal CSP. Run WebKit with the policy unmodified.
    if(process.env.BOS_SHOTS&&engine==='chromium')await p.screenshot({caret:'initial',path:join(process.env.BOS_SHOTS,'portal-'+name+'-'+engine+'.png')})
  }
  const fit=async(label)=>{
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label)
    assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('section, .steps, .frame, .subnav, .toggle, .top, .actions, .note, .first-window, .tools, .btn, .walk')]
      .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+3).map(el=>el.className)),[],label)
  }
  try{
    await p.goto(a.base)
    await p.locator('#availability').waitFor()
    await p.waitForLoadState('networkidle')
    assert.equal(await p.locator('#download-mac').isVisible(),!!root)
    await shot('start')
    for(const [i,module] of ['suite','crm','tracker','workspace'].entries()){
      await p.locator('[data-product='+module+']').click()
      await p.locator('#preview').evaluate(img=>img.decode())
      await p.locator('[data-full=main]').click()
      await p.locator('#viewer[open]').waitFor()
      assert.ok((await p.locator('#large').getAttribute('src')).endsWith('/'+module+'.png'))
      await p.keyboard.press('Escape')
      await p.locator('#viewer').waitFor({state:'hidden'})
      await p.locator('[data-step]').nth(i).click()
      await p.locator('#demoview').evaluate(img=>img.decode())
    }
    await p.locator('[data-product=trading]').click()
    assert.ok((await p.locator('#preview').getAttribute('src')).endsWith('/trading.png'))
    await p.locator('[data-product=finance]').click()
    await p.locator('#preview').evaluate(img=>img.decode())
    assert.ok((await p.locator('#preview').getAttribute('src')).endsWith('/finance.png'))
    assert.equal(await p.locator('#program').innerText(),'06')
    assert.equal(await p.locator('#finance-link').getAttribute('href'),'/demo/?lang=uk&view=finance')
    assert.equal(await p.locator('#workspace-demo').getAttribute('href'),'/demo/?lang=uk&view=finance')
    await p.locator('[data-product=suite]').click()
    const advance=async(i=-1)=>p.locator('#options button').nth(i).click()
    await advance()
    assert.equal(await p.locator('#exchange').getAttribute('data-person'),'1')
    await p.locator('#cooperate').evaluate(el=>el.scrollIntoView())
    await shot('cooperate')
    await advance()
    await advance(0)
    assert.match(await p.locator('#suggestion').textContent(),/14:00/)
    await advance()
    assert.match(await p.locator('#draft').textContent(),/16:30/)
    await advance()
    await advance(0)
    assert.match(await p.locator('#draft').textContent(),/16:30/)
    await advance()
    assert.equal(await p.locator('#exchange').getAttribute('data-person'),'0')
    await advance();await advance();await advance(0);await advance(0)
    assert.match(await p.locator('#draft').textContent(),/14:00/)
    await p.locator('#restart').click()
    await p.locator('[data-full=case]').click()
    await p.locator('#large').evaluate(img=>img.decode())
    await p.keyboard.press('Escape')
    await p.locator('#next').click()
    assert.equal(await p.locator('[data-step]').first().getAttribute('aria-pressed'),'true')
    for(const [id,sel] of [['case','#tour'],['install','#install']]){
      await p.locator(sel).evaluate(el=>el.scrollIntoView())
      await p.locator('#first').evaluate(img=>img.decode())
      await shot(id)
    }
    for(const lang of ['en','he','ru','uk']){
      await p.selectOption('#language',lang)
      for(const k of [1,2,0]){
        await p.locator('[data-mode]').nth(k).click()
        assert.equal(await p.locator('#instructions li').count(),3)
        assert.equal(await p.locator('#release').isVisible(),k!==2)
      }
      await p.locator('[data-product=suite]').click()
      await p.evaluate(()=>scrollTo(0,0))
      for(const w of [1430,1050,831,740,390,340,320]){
        await p.setViewportSize({width:w,height:840})
        await fit(lang+' '+w)
        if(w===390||w===1430)await shot(lang+'-'+w)
      }
    }
    if(root){
      const r=await fetch(a.base+download,{headers:{range:'bytes=0-63'}})
      assert.equal(r.status,206)
      assert.equal((await r.arrayBuffer()).byteLength,64)
      const [d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),p.click('#download-mac')])
      assert.equal(await d.failure(),null)
      assert.equal(d.suggestedFilename(),download.split('/').pop())
      const delivered=createHash('sha256').update(readFileSync(await d.path())).digest('hex')
      const original=createHash('sha256').update(readFileSync(join(root,download))).digest('hex')
      assert.equal(delivered,original)
      await d.delete()
      await p.goto(pathToFileURL(join(root,'index.html')).href)
      await p.locator('#download-mac').waitFor()
      assert.equal(await p.getAttribute('#download-mac','href'),download.slice(1))
      await p.locator('#integrity summary').click()
      await p.locator('#checksum').waitFor()
      assert.equal(await p.innerText('#checksum'),original)
      await fit('expanded checksum')
      await p.locator('#integrity summary').click()
      await p.locator('[data-product=tracker]').click()
      await p.locator('#preview').evaluate(img=>img.decode())
      await p.locator('#hero-mac').click()
      await fit('offline')
    }
    assert.deepEqual(failures,[])
  }catch(e){await shot('fail');console.log(failures.slice(0,3));throw e}
})
