import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {preview} from '../dev.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
const engine=process.env.BOS_BROWSER||'chromium'
const browser=require('playwright-core')[engine]
const root=process.env.BOS_SITE_FOLDER
const shots=process.env.BOS_SHOTS

test('The same local scenes open from disk and HTTP. Camera, keyboard, chat, fallbacks and privacy survive the tour.',{timeout:120000},async t=>{
 const site=await preview({folder:root,port:0,local:!!root})
 t.after(site.close)
 const b=await browser.launch({headless:true,...engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null})
 t.after(()=>b.close())
 const failing=[],requests=[]
 const p=await b.newPage({viewport:{width:1440,height:912}})
 p.setDefaultTimeout(9200)
 p.on('pageerror',e=>failing.push(e.message))
 p.on('response',r=>{if(r.status()>=400)failing.push(r.status()+' '+r.url())})
 p.on('console',m=>{if(m.type()==='error')failing.push(m.text().slice(0,176))})
 // Capture attempts without ever writing to the system clipboard.
 await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.testCopied=text}}))
 await p.route('**/*',r=>{
   const u=new URL(r.request().url())
   requests.push(u.pathname.split('/').at(-1))
   if(r.request().method()!=='GET'||!['file:','data:'].includes(u.protocol)&&u.origin!==site.base){
     failing.push('off site');return r.abort()
   }
   return r.continue()
 })
 // WebKit screenshots inject a style tag to synchronize animations.
 // Keep the real CSP active. Use Chromium for optional local evidence.
 const shot=async name=>{if(shots&&engine==='chromium')await p.screenshot({caret:'initial',path:join(shots,name+'.png')})}
 const ready=where=>p.locator('#preview3d[data-ready="'+where+'"] canvas').waitFor({state:'visible'})
 const click=id=>p.locator(id).click()
 const fits=async label=>{
   const overflow=await p.evaluate(()=>['html','#preview3d','.map-head','#map-board','.map-summary','#map-alt','#map-bar','#map-copy'].filter(id=>{
     const el=document.querySelector(id)
     return el.clientWidth&&(el.scrollWidth>el.clientWidth+1||id!=='html'&&id!=='#map-alt'&&el.scrollHeight>el.clientHeight+1)
   }))
   assert.deepEqual(overflow,[],label)
 }
 const canvas=p.locator('#map-world canvas')
 try{
   await p.goto(site.base)
   assert.ok(!requests.includes('spatial.js'))
   assert.ok(await p.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(x=>x.id);return new Set(ids).size===ids.length}))
   assert.equal(await p.locator('#open3d').getAttribute('aria-haspopup'),'dialog')
   const before=requests.length
   await shot('start')
   await click('#open3d')
   await ready('workspace')
   await fits('desktop')
   await shot('workspace')
   await click('#map-pause')
   await click('[data-stop="2"]')
   assert.match(await p.locator('#map-copy h3').textContent(),/Календар/)
   const prior=await canvas.getAttribute('data-orbit')
   await p.keyboard.press('ArrowLeft')
   await p.waitForFunction(angle=>document.querySelector('#map-world canvas').dataset.orbit!==angle,prior)
   await click('[data-cam=in]')
   await p.waitForFunction(()=>+document.querySelector('#map-world canvas').dataset.zoom>1)
   await click('[data-cam=home]')
   await canvas.evaluate(c=>{window.firstSurface=c})
   for(let i=0;i<9;i++){
     const next=i%2?'workspace':'core'
     await click('[data-scene="'+next+'"]')
     await ready(next)
     assert.ok(await canvas.evaluate(c=>c===window.firstSurface))
   }
   await p.evaluate(()=>{delete window.firstSurface})
   await shot('core')
   await p.keyboard.press('5')
   await click('#map-action')
   await ready('workspace')
   await canvas.evaluate(c=>{
     window.dropped=false
     c.addEventListener('webglcontextlost',()=>{window.dropped=true},{once:true})
   })
   await click('#map-list')
   assert.equal(await canvas.count(),0)
   await p.waitForFunction(()=>window.dropped,null,{timeout:2300})
   await click('#map-alt [data-stop="6"]')
   await click('#map-list')
   await ready('workspace')
   assert.equal(await p.locator('#map-copy h3').textContent(),'Tracker')
   await click('#map-action')
   await p.locator('#preview3d').waitFor({state:'hidden'})
   assert.equal(await p.locator('[data-product=tracker]').getAttribute('aria-pressed'),'true')
   await p.waitForFunction(()=>!document.querySelector('#map-world canvas'))
   assert.equal(requests.slice(before).filter(x=>x==='spatial.js').length,1)
   assert.ok(!requests.slice(before).some(v=>v==='release'||v.startsWith('api')))
   await p.emulateMedia({reducedMotion:'reduce'})
   for(const [lang,width,height] of [['he',320,568],['en',812,375],['ru',390,844],['uk',393,825]]){
     await p.setViewportSize({width,height})
     await p.selectOption('#language',lang)
     await click('#open3d')
     await ready('workspace')
     assert.equal(await p.locator('#map-pause').isVisible(),false)
     await fits(lang+' workspace')
     await shot(lang)
     await click('[data-scene=core]')
     await ready('core')
     await fits(lang+' core')
     await click('#next3d')
     await fits(lang+' after selection')
     await p.keyboard.press('Escape')
     await p.waitForFunction(()=>!document.querySelector('#map-world canvas'))
     assert.equal(await p.evaluate(()=>document.activeElement.id),'open3d')
   }
   await click('#open3d')
   await ready('workspace')
   await canvas.evaluate(c=>c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
   await p.locator('#map-alt p').waitFor()
   await click('#map-alt [data-stop="3"]')
   await click('#map-action')
   assert.equal(await p.evaluate(()=>document.activeElement.id),'exchange')
   await p.locator('#options button').last().click()
   assert.equal(await p.locator('#exchange').getAttribute('data-person'),'1')
   await p.goto(pathToFileURL(resolve(root||'public','index.html')).href)
   const offline=requests.length
   await click('#open3d')
   await ready('workspace')
   await click('[data-scene=core]')
   await ready('core')
   await p.keyboard.press('6')
   await click('#map-action')
   assert.equal(await p.locator('[data-mode="1"]').getAttribute('aria-pressed'),'true')
   assert.ok(requests.slice(offline).every(v=>v!=='release'))
   if(root){
     await p.locator('#integrity summary').click()
     await click('#copy')
     const value=await p.locator('#checksum').textContent()
     assert.match(value,/^[a-f0-9]{64}$/)
     assert.equal(await p.evaluate(()=>window.testCopied),value)
   }
   assert.deepEqual(failing,[])
 }finally{
   if(failing.length)console.log('Portal issues',failing)
   if(shots)await shot('last')
 }
})

test('Retina and zoom keep both 3D surfaces aligned with the interactive map',{timeout:110000},async t=>{
  const b=await browser.launch({headless:true,...engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null})
  t.after(()=>b.close())
  const pageURL=pathToFileURL(resolve(root||'public','index.html')).href
  for(const dpr of [2,3,1.25,1]){
    const p=await b.newPage({locale:'uk-UA',deviceScaleFactor:dpr,viewport:{width:410,height:824},hasTouch:true,isMobile:true})
    p.setDefaultTimeout(9500)
    try{
      await p.route('**/*',r=>['file:','data:'].includes(new URL(r.request().url()).protocol)?r.continue():r.abort())
      await p.goto(pageURL)
      await p.locator('#open3d').tap()
      let at='workspace'
      for(const [width,height] of [[410,824],[1440,912],[812,375]]){
        await p.setViewportSize({width,height})
        for(let i=0;i<2;i++){
          if(i){
            at=at==='workspace'?'core':'workspace'
            await p.locator('[data-scene="'+at+'"]').tap()
          }
          const el=p.locator('#preview3d[data-ready="'+at+'"] #map-world canvas')
          await el.waitFor()
          const dims=await el.evaluate(async c=>{
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
            const h=c.closest('#map-world')
            const stage=h.getBoundingClientRect(),screen=c.getBoundingClientRect()
            return {dpr:window.devicePixelRatio,css:[screen.width,screen.height],
              stage:[stage.width,stage.height],buffer:[c.width,c.height],
              delta:Math.max(...['left','top','right','bottom'].map(k=>Math.abs(stage[k]-screen[k])))}
          })
          assert.ok(dims.delta<=1,at+' '+JSON.stringify(dims))
          assert.ok(dims.buffer[0]*dims.buffer[1]<=2770000)
          assert.ok(dims.buffer[0]>=dims.css[0]-1&&dims.buffer[1]>=dims.css[1]-1)
          if(dpr>=2&&width===410)assert.ok(dims.buffer[0]>=1.95*dims.css[0])
          const choice=at==='workspace'?2:1
          await p.locator('#map-world [data-stop="'+choice+'"]').tap()
          await p.locator('#map-world [data-stop="'+choice+'"][aria-pressed=true]').waitFor()
        }
      }
      console.log(JSON.stringify({engine,dpr,sizes:3,aligned:6}))
    }finally{await p.close()}
  }
})
