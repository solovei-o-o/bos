// Check the join between the two Workers, with both sets of local release files.
// Browser connections are intercepted. Quotes use synthetic inventory only.
import {createRequire} from 'node:module'
import {readFileSync as file} from 'node:fs'
import {resolve,join} from 'node:path'
import {strict as assert} from 'node:assert'
import {issuer,prefix} from '../logic.mjs'
import {synthetic,token} from './mock.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const [portal,installer,engine]=process.argv.slice(2)
const root=resolve(portal,'public'),setup=resolve(installer,'public')
const receipt=JSON.parse(file(join(installer,'receipt.json')))
const types={woff2:'font/woff2',js:'text/javascript',html:'text/html; charset=utf-8',svg:'image/svg+xml',css:'text/css',webp:'image/webp',png:'image/png'}
const offers=synthetic({release:receipt.release})
const errors=[]
const browser=await browsers[engine].launch({headless:true,...engine==='chromium'?{channel:'chrome'}:{}})
const variants={cloud:{gpu:['35b','9b','4b'],cpu:['4b','9b'],web:['web']},local:{cpu:['4b','9b']},server:{gpu:['35b','9b','4b'],cpu:['35b','4b','9b'],web:['web']}}
let runs=0
try{
  const ctx=await browser.newContext({serviceWorkers:'block'})
  await ctx.route('**/*',async r=>{
    const q=r.request(),{pathname:path,origin,search}=new URL(q.url())
    if(origin===issuer&&!search){
      if(path===prefix+'api/options'&&q.method()==='POST'&&q.postDataJSON().token===token){
        const result=await offers.app(new Request(q.url(),{method:'POST',headers:{...await q.allHeaders(),origin:issuer},body:q.postData()}))
        return r.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())})
      }
      if(q.method()==='GET'&&!path.includes('/api/')){
        const folder=path.startsWith(prefix)?setup:root
        const src=path.slice(folder===root?1:prefix.length)+(path.endsWith('/')?'index.html':'')
        const type=types[src.split('.').pop()]
        if(type&&!src.includes('..'))return r.fulfill({contentType:type,body:file(join(folder,src))})
      }
    }
    errors.push(q.method()+' '+path)
    await r.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(7500)
  for(const lang of ['uk','en','ru','he']){
    await page.setViewportSize({width:lang==='he'?390:1366,height:840})
    const start=issuer+(lang==='uk'?'/':'/'+lang+'/')+'install/'
    for(const [place,choices] of Object.entries(variants))for(const [compute,models] of Object.entries(choices))for(const model of models){
      const selection=place+'/'+compute+'/'+model
      const entry=start+'#'+selection
      await page.goto(entry)
      const next=page.locator('[data-continue]:visible')
      const mode=place==='server'?'own':place==='local'?'local':compute==='gpu'?'cloud':'cpu'
      const suffix=compute==='gpu'?'gpu-'+model:model
      await next.waitFor()
      assert.equal(await next.getAttribute('href'),prefix+'#'+mode+'/'+lang+'/'+suffix)
      await next.click()
      await page.waitForURL(u=>u.pathname===prefix)
      await page.locator('header select').waitFor()
      assert.equal(await page.locator('header select').inputValue(),lang)
      assert.equal(await page.locator('html').getAttribute('dir'),lang==='he'?'rtl':'ltr')
      const back=page.locator('a.all-paths')
      assert.equal(await back.getAttribute('href'),entry.slice(issuer.length))
      if(place==='local'){
        assert.equal(await page.locator('#edition').inputValue(),model)
        assert.equal(await page.locator('#token').count(),0)
      }else if(place==='server'){
        assert.equal(await page.locator('.panel select').inputValue(),compute==='gpu'?'vast':model)
        assert.equal(await page.locator('.command').count(),0)
        await page.locator('.terms input').check()
        const arg=compute!=='gpu'?model:model==='35b'?'vast':'vast-'+model
        const command=await page.locator('.command').innerText()
        assert(command.includes(receipt.release)&&command.endsWith("launch.sh "+arg+" self'"))
      }else if(compute==='gpu'){
        assert((await page.locator('.office-route').innerText()).includes(model.toUpperCase()))
      }else{
        await page.locator('#token').fill(token)
        await page.locator('form .cta').click()
        await page.locator('fieldset').waitFor()
        assert.equal(await page.locator('fieldset select').first().inputValue(),model)
        assert.equal(await page.locator('fieldset select').first().locator('option').count(),1)
        await page.locator('form button.back').click()
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,lang+' '+selection)
      await back.click()
      await page.waitForURL(entry)
      assert.equal(await next.getAttribute('href'),prefix+'#'+mode+'/'+lang+'/'+suffix)
      runs++
    }
  }
  // Refresh only the utility of an existing installation. Never prepare
  // a purchase or start an office upgrade just by visiting this page.
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}}))
  for(const [lang,width] of [['uk',1320],['en',890],['ru',360],['he',320]]){
    await page.setViewportSize({width,height:820})
    await page.goto('about:blank')
    await page.goto(issuer+prefix+'#update/'+lang)
    const panel=page.locator('.maintenance')
    await panel.waitFor()
    assert.equal(await page.locator('header select').inputValue(),lang)
    assert.equal(await page.locator('#token').count(),0)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,lang+' update')
    const command=await panel.locator('.refresh').innerText()
    assert(command.includes(receipt.release)&&command.includes('sha256sum --check --status')&&command.endsWith("launch.sh refresh-updater'"))
    assert(!command.includes(' apply'))
    await panel.locator('.copy').click()
    await page.waitForFunction(text=>window.copied===text,command)
    const guide=(lang==='uk'?'/':'/'+lang+'/')+'guide/care/'
    assert.equal(await panel.locator('.jump').getAttribute('href'),guide)
    await panel.locator('button.back').click()
    await page.locator('.advanced summary').click()
    await page.locator('.advanced button').last().click()
    await panel.waitFor()
    assert.equal(await panel.locator('.refresh').innerText(),command)
    assert(new URL(page.url()).hash==='#update/'+lang)
  }
  console.log(engine,'maintenance link, clipboard, digest and four layouts OK')
  assert.equal(offers.orders.length,0)
  assert.deepEqual(errors,[])
  assert.equal(runs,60)
  console.log(engine,runs,'wizard round trips including model, server command, language, layout and CPU price. No orders.')
}finally{await browser.close()}
