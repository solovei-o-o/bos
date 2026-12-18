import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,snap} from './service-browser.mjs'

test('Owner live view follows only fresh work from a different authenticated buyer. Scrubbing stops follow and outside pages require a click.',{timeout:60000},async t=>{
  const {staff:p,a,issues,member}=await fixture(t)
  const buyer=await member('buying_head','Yana')
  const post=(event)=>a.query('/api/bos/work',{headers:{cookie:buyer.cookie},body:{action:'record',event,requestId:randomUUID()}})
  const example='https://app.aio.tech'
  let loads=0
  await p.route(example+'/**',async r=>{
    assert.equal(r.request().headers().referer,undefined)
    assert.equal(r.request().headers().cookie,undefined)
    loads++
    return r.fulfill({contentType:'text/html',body:'<h1>Sandbox · AIO · DEMO</h1>'})
  })
  const page=await p.goto(a.origin+'/crm?view=aio')
  assert.match(page.headers()['content-security-policy'],/frame-src[^;]*https:\/\/app.aio.tech/)
  const guest=await a.query('/client')
  assert(!guest.h['content-security-policy'].includes('app.aio.tech'))
  await p.locator('[data-tab=campaigns]').waitFor()
  assert.equal(loads,0)
  await p.locator('[data-tab=campaigns]').click()
  await p.frameLocator('[data-outside=aio] iframe').locator('h1').waitFor()
  assert.equal(loads,1)
  await p.locator('[data-out-close]').click()
  await p.goto(a.origin+'/crm?view=space')
  await p.locator('.b3 canvas[data-calls]').waitFor()
  await p.locator('[data-cam=playback]').click()
  await p.locator('[data-history=live]').click()
  await p.locator('[data-history=live][aria-pressed=true]').waitFor()
  for(const event of ['tracker.open','tracker.copied','adspower.open'])assert.equal((await post(event)).status,200)
  const now=p.locator('[data-replay-event="adspower.open"]')
  await now.waitFor()
  assert.match(await now.textContent(),/Yana/)
  await p.waitForTimeout(780)
  await snap(p,'live')
  await p.locator('[data-history=prev]').click()
  await p.locator('[data-history=live][aria-pressed=false]').waitFor()
  const copied=p.locator('[data-replay-event="tracker.copied"]')
  await copied.waitFor()
  await post('ads.meta')
  await p.waitForTimeout(4900)
  await copied.waitFor()
  await p.locator('[data-history=reload]').click()
  await p.locator('[data-replay-who]').selectOption({label:'TEST Yana'})
  await p.locator('[data-replay-range]').focus()
  await p.keyboard.press('End')
  await p.locator('[data-replay-event="ads.meta"][data-source=declared]').waitFor()
  await p.locator('[data-history=list]').click()
  await snap(p,'review')
  assert.deepEqual(issues,[])
})

test('A whole-day filter finds early people across the 500-event boundary and preserves the selected date', {timeout:62000},async t=>{
  const {staff:p,a,member,issues}=await fixture(t)
  const sales=await member('manager','Early'),buyer=await member('buying_head','Busy')
  for(const [actor,event] of [[sales,'crm.open'],[buyer,'tracker.open']]){
    const r=await a.query('/api/bos/work',{headers:{cookie:actor.cookie},body:{action:'record',event,requestId:randomUUID()}})
    assert.equal(r.status,200)
  }
  const day=await p.evaluate(()=>{
    const d=new Date()
    d.setDate(d.getDate()-2);d.setHours(8,0,0,0)
    return {at:d.valueOf(),label:new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
  })
  const db=a.db
  db.prepare('UPDATE bos_work_events SET at=? WHERE person=?').run(day.at,sales.member)
  db.prepare('UPDATE bos_work_events SET at=? WHERE person=?').run(day.at+60000,buyer.member)
  const add=db.prepare("INSERT INTO bos_work_events(workspace,person,identity,role,event,source,at) SELECT workspace,person,identity,role,'tracker.copied','app',? FROM bos_work_events WHERE person=? LIMIT 1")
  for(let i=0;i<501;i++)add.run(day.at+120000+i*1000,buyer.member)
  await p.goto(a.origin+'/crm?view=space')
  await p.locator('[data-cam=playback]').click()
  const date=p.locator('[data-replay-date]')
  await date.fill(day.label)
  await p.locator('[data-history=older]:enabled').waitFor()
  const who=p.locator('[data-replay-who]')
  assert.equal(await p.locator('[data-replay-range]').getAttribute('max'),'499')
  await who.selectOption({label:'TEST Early'})
  const cursor=p.locator('[data-replay-event="crm.open"]')
  await cursor.waitFor()
  assert.match(await cursor.textContent(),/TEST Early/)
  assert.equal(await date.inputValue(),day.label)
  await who.selectOption('')
  await p.locator('[data-history=older]:enabled').click()
  await p.locator('[data-history=newer]:enabled').waitFor()
  assert.equal(await p.locator('[data-replay-range]').getAttribute('max'),'2')
  await cursor.waitFor()
  await snap(p,'early')
  assert.deepEqual(issues,[])
})

test('Private chat routes to team playback, AIO, AdsPower and the locker without sending a prompt or loading an external page', {timeout:70000},async t=>{
  const {staff:p,a,issues}=await fixture(t)
  const sent=[],offsite=[]
  const phrases=['покажи повтор команди','/aio','/adspower','/locker']
  p.on('request',r=>{
    const url=new URL(r.url())
    if(r.postData()&&phrases.some(q=>r.postData().includes(q)))sent.push(url.pathname)
  })
  await p.route('https://app.aio.tech/**',r=>{offsite.push('aio');return r.abort()})
  for(const [i,selector] of ['[data-theatre]','[data-outside=aio]','[data-outside=adspower]','[data-locker]'].entries()){
    if(i)await p.goto(a.origin+'/crm')
    const box=p.locator('.aj-compose textarea:visible').first()
    await box.fill(phrases[i]);await box.press('Enter')
    await p.locator(selector).waitFor()
    if(i===0)await p.locator('[data-history=close]').click()
  }
  assert.deepEqual(offsite,[])
  assert.deepEqual(sent,[])
  assert.deepEqual(issues,[])
})
