import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {showcase} from '../src/showcase.mjs'
import {engine,snap} from './service-browser.mjs'
const product=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')[engine]
const sleep=ms=>new Promise(r=>setTimeout(r,ms))

export async function story(t,{locale='uk-UA',size=[1400,930],visitor='employee',scene='workspace'}={}){
  const kit=await showcase(locale==='he-IL'?'he':'uk'),{origin}=kit.status
  t.after(()=>kit.close())
  const browser=await product.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
  t.after(()=>browser.close())
  const [width,height]=size
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,locale,viewport:{width,height}})
  const [name,value]=kit.status[visitor].split(';')[0].split('=')
  await ctx.addCookies([{name,value,url:origin+'/',secure:true,httpOnly:true,sameSite:'Strict'}])
  const p=await ctx.newPage(),issues=[]
  p.setDefaultTimeout(12500)
  await p.route('**/*',r=>{
    if([origin,'null'].includes(new URL(r.request().url()).origin))return r.continue()
    issues.push('offsite');return r.abort()
  })
  p.on('pageerror',e=>issues.push('page error '+e.message.slice(0,80)))
  p.on('response',r=>{if(r.status()>=400)issues.push([r.status(),new URL(r.url()).pathname].join(' '))})
  await p.goto(origin+'/crm?view=space&lang='+locale.slice(0,2)+'&scene='+scene)
  await p.locator('[data-page=space] .b3 canvas[data-calls]').waitFor()
  if(await p.locator('dialog[open]').count())await p.keyboard.press('Escape')
  t.after(()=>assert.deepEqual(issues,[]))
  return p
}
const shown=p=>p.locator('[data-replay-event]')
const cam=p=>p.locator('[data-cam=playback]')
const action=(p,a)=>p.locator('[data-history="'+a+'"]').click()
async function select(p,i){
  await p.locator('[data-replay-range]').focus()
  await p.keyboard.press('Home')
  for(let j=0;j<i;j++)await p.keyboard.press('ArrowRight')
  await sleep(160)
}
test('Playback follows two synthetic colleagues through the 3D office. Pause, seek, filter, real log, keyboard and return.',{timeout:86000},async t=>{
  const p=await story(t)
  await cam(p).click()
  await p.locator('[data-theatre] canvas[data-calls]').waitFor()
  await shown(p).waitFor()
  assert.equal(await shown(p).getAttribute('data-source'),'demo')
  assert.equal(await p.locator('[data-replay-range]').getAttribute('max'),'13')
  await action(p,'speed')
  await action(p,'play')
  await p.locator('[data-replay-event="crm.open"]').waitFor()
  await action(p,'play')
  const stamp=await shown(p).textContent()
  await sleep(1400)
  assert.equal(await shown(p).textContent(),stamp)
  await action(p,'next')
  assert.equal(await shown(p).getAttribute('data-replay-event'),'customer.open')
  await action(p,'list')
  await snap(p,'history-sale')
  await p.locator('[data-replay-jump="7"]').click()
  await sleep(240)
  await snap(p,'history-buyer')
  assert.match(await shown(p).textContent(),/Kai/)
  await action(p,'prev')
  await action(p,'list')
  await select(p,10)
  assert.equal(await shown(p).getAttribute('data-replay-event'),'adspower.active')
  await snap(p,'history-space')
  await p.locator('[data-replay-who]').selectOption({label:'Kai'})
  assert.equal(await p.locator('[data-replay-range]').getAttribute('max'),'6')
  await select(p,6)
  assert.equal(await shown(p).getAttribute('data-replay-event'),'ads.meta')
  await p.locator('[data-story]').click()
  await shown(p).waitFor()
  assert.notEqual(await shown(p).getAttribute('data-source'),'demo')
  await snap(p,'history-log')
  await action(p,'privacy')
  await p.locator('.br-privacy').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.br-privacy').waitFor({state:'detached'})
  await shown(p).waitFor()
  await p.locator('[data-story]').click()
  await p.locator('[data-replay-event][data-source=demo]').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.b3-live').waitFor()
  await p.locator('[data-page=space] .b3 canvas[data-calls]').waitFor()
  assert.equal(await p.locator('[data-theatre]').count(),0)
})
test('Core playback fits mobile and honours reduced motion',{timeout:55000},async t=>{
  const p=await story(t,{locale:'he-IL',size:[375,762],scene:'core'})
  await p.emulateMedia({reducedMotion:'reduce'})
  await cam(p).click()
  await shown(p).waitFor()
  await p.locator('[data-theatre] canvas[data-calls]').waitFor()
  await select(p,5)
  await snap(p,'history-mobile')
  await action(p,'list')
  await snap(p,'history-list')
  await p.setViewportSize({width:320,height:599})
  await sleep(170)
  await snap(p,'history-pocket')
  assert.equal(await p.evaluate(()=>document.querySelector('.br-screen').scrollWidth-innerWidth<=0),true)
  await action(p,'close')
  await p.locator('.b3-live').waitFor()
})

test('In-space AIO and AdsPower apps. The demo is offline, records only actions and blocks password input.',{timeout:62000},async t=>{
  const p=await story(t)
  const marked=[]
  p.on('request',r=>{
    if(r.url().endsWith('/api/bos/work')){
      const body=r.postDataJSON()
      if(body.action==='record')marked.push(body)
    }
  })
  await snap(p,'apps')
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{
    if(!value.startsWith('https://campaign.example.test/'))throw Error()
  }}}))
  await p.locator('[data-app=aio]').click()
  await p.locator('[data-page=aio] [data-outside=aio] [data-tab=campaigns]').click()
  assert.equal(new URL(p.url()).searchParams.get('view'),'aio')
  await p.locator('[data-example=copy]').click()
  await p.locator('[data-example=copy] svg.lucide-check').waitFor()
  await snap(p,'aio')
  await p.locator('[data-example=next]').click()
  await p.locator('[data-example=start]').click()
  await p.locator('[data-platform=meta]').click()
  await p.waitForTimeout(250)
  await snap(p,'ads')
  assert.equal(new URL(p.url()).searchParams.get('view'),'adspower')
  assert.equal(await p.locator('[data-outside=aio]').count(),0)
  await p.locator('[data-app=aio]').click()
  await p.locator('[data-outside=aio] [data-tab=campaigns][aria-pressed=true]').waitFor()
  await p.locator('[data-app=adspower]').click()
  await p.locator('[data-outside=adspower] [data-platform=meta][aria-pressed=true]').waitFor()
  assert.equal(await p.locator('iframe').count(),0)
  for(const step of ['aio.campaigns','tracker.copied','adspower.active','ads.meta'])assert(marked.some(r=>r.event===step),step)
  assert.equal(JSON.stringify(marked).includes('campaign.example'),false)
  assert.equal(JSON.stringify(marked).includes('DEMO-42'),false)
  await p.locator('[data-vault]').click()
  await p.locator('[data-locker] article').waitFor()
  assert.equal(await p.locator('[data-locker] input').count(),0)
  await p.locator('[data-cam=return]').click()
  await p.setViewportSize({width:390,height:799})
  await p.locator('[data-app=adspower]').waitFor()
  await snap(p,'apps-phone')
  await p.locator('[data-app=adspower]').click()
  await p.locator('[data-example=start]').click()
  await snap(p,'ads-phone')
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.equal(await p.evaluate(()=>{
    const icon=document.querySelector('[data-app=adspower]').getBoundingClientRect()
    const crew=document.querySelector('.b3-live').getBoundingClientRect()
    return icon.bottom<=crew.top || icon.right<=crew.left
  }),true)
})
test('Replay for a technical colleague has no other employees, ad launcher or demo history',{timeout:42000},async t=>{
  const p=await story(t,{visitor:'colleague'})
  await p.waitForTimeout(420)
  assert.equal(await p.locator('[data-app=aio],[data-app=adspower]').count(),0)
  await cam(p).click()
  await shown(p).waitFor()
  assert.equal(await p.locator('[data-story],[data-replay-who]').count(),0)
  assert.match(await shown(p).textContent(),/Alex/)
})

test('Live replay checks the viewer in the feed, without polling twice, and clears the old team on a change',{timeout:55000},async t=>{
  const p=await story(t)
  await cam(p).click()
  await shown(p).waitFor()
  let rejectViewer=false,pages=0,checks=0
  await p.route('**/api/bos/work',async route=>{
    const request=route.request().postDataJSON()
    if(request.action==='capabilities')checks++
    if(request.action==='replay'&&Number.isInteger(request.after)){
      pages++
      if(rejectViewer){
        return route.fulfill({json:{viewer:'TEST-other-session',team:false,events:[]}})
      }
    }
    return route.fallback()
  })
  await action(p,'live')
  await p.locator('[data-history=live][aria-pressed=true]').waitFor()
  await shown(p).waitFor()
  // Cross a full passive ACL check and more than three live intervals.
  await p.waitForTimeout(15700)
  assert.ok(pages>=2)
  assert.equal(checks,0)
  rejectViewer=true
  await p.evaluate(()=>window.dispatchEvent(new Event('bos:work-update')))
  await p.locator('.br-empty').waitFor()
  assert.equal(await shown(p).count(),0)
  assert.equal(await p.locator('[data-replay-who]').count(),0)
})
