import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {join} from 'node:path'
import {test} from 'node:test'
import {docs} from './library.mjs'
const base=new URL(process.env.BOS_URL??'http://127.0.0.1:4631').origin
const host=process.env.BOS_ORIGIN??base
const shots=process.env.BOS_SHOTS
const pw=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')
for(const engine of ['chromium','webkit'])test(engine+' • documentation and fresh setup across all languages',{timeout:160000},async()=>{
  const b=await pw[engine].launch({headless:true,...engine==='chromium'?{channel:'chrome'}:{}})
  const errors=[]
  try{
    const p=await b.newPage()
    p.on('pageerror',e=>errors.push(e.message))
    p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.status()+' '+r.url())})
    p.on('request',r=>{if(!r.url().startsWith(base+'/'))errors.push('external request')})
    const fits=async(path,width)=>{
      await p.setViewportSize({width,height:width<500?812:900})
      const found=await p.evaluate(()=>[...document.querySelectorAll('html, main, h1, h2, nav, .actions, .cta, .downloads, .hero, .prompt, .path, .library, .source, .article :is(p,li)')].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+3).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth]))
      assert.deepEqual(found,[],path+' '+width+': '+JSON.stringify(found.slice(0,6)))
    }
    for(const id of ['uk','en','he','ru']){
      const dir=base+(id==='uk'?'':'/'+id)+'/guide/'
      const page=await p.goto(dir)
      assert(page.ok(),dir)
      assert.equal(await p.locator('html').getAttribute('lang'),id)
      assert.equal(await p.locator('html').getAttribute('dir'),id==='he'?'rtl':'ltr')
      assert.equal(await p.locator('.library a').count(),docs.length)
      const request=await p.locator('#request').textContent()
      assert.equal(new URL(await p.locator('#codex').getAttribute('href')).searchParams.get('prompt'),request)
      assert(request.includes(host+'/download/bOS-8.0.0-source.bundle'))
      assert(request.includes('~/Developer/bOS')&&request.includes('start-mac.sh demo')&&request.match(/[a-f0-9]{64}/))
      assert.equal(await p.locator('#finance').getAttribute('href'),'/demo/?lang='+id+'&view=finance')
      assert.equal(await p.locator('#bundle').getAttribute('href'),'/download/bOS-8.0.0-source.bundle')
      for(const w of [320,390,768,880,1278]){
        await fits(dir,w)
        if(shots&&engine==='chromium'&&[390,1278].includes(w)&&['uk','he'].includes(id))
          await p.screenshot({path:join(shots,'guide-'+id+'-'+w+'.png')})
      }
      await p.locator('.prompt summary').click()
      await fits(dir,320)
      await p.locator('.library a[href$="/security/"]').click()
      // Chromium can expose the next document before its render-blocking CSS
      // has arrived. Measure the actual painted layout and still fail on 404s.
      await p.waitForURL(dir+'security/',{waitUntil:'load'})
      await p.locator('.source').waitFor()
      await p.evaluate(()=>document.fonts.ready.then(()=>undefined))
      assert.equal(await p.locator('body').evaluate(el=>getComputedStyle(el).marginTop),'0px')
      assert.equal(p.url(),dir+'security/')
      assert.equal(await p.locator('h1').count(),1)
      await fits(dir+'security',320)
      await p.selectOption('select',id==='uk'?'he':'uk')
      await p.waitForURL(base+(id==='uk'?'/he':'')+'/guide/security/')
      assert.equal(await p.locator('html').getAttribute('lang'),id==='uk'?'he':'uk')
    }
    if(engine==='chromium')for(const [slug] of docs){
      const path=base+'/guide/'+slug+'/'
      const r=await p.goto(path)
      assert.ok(r.ok(),path)
      await fits(path,320)
      assert.equal(await p.locator('h1').count(),1,slug)
    }
    assert.deepEqual(errors,[])
  }finally{await b.close()}
})
