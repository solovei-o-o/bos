import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {desktop} from './desktop-fixture.mjs'
import {moduleApps} from '../../app/lib/package-catalog.ts'

const shot=async(p,id)=>{
  await p.evaluate(()=>document.fonts.ready)
  if(process.env.BOS_EVIDENCE)await p.screenshot({path:process.env.BOS_EVIDENCE+'/market-'+id+'.png'})
}
const web=p=>({
  click:s=>p.locator(s).first().click(),
  wait:s=>p.locator(s).first().waitFor(),
  none:s=>p.locator(s).first().waitFor({state:'hidden'}),
  tick:s=>p.locator(s+' [role=checkbox]').first().click(),
  dump:async s=>{
    const f=p.waitForEvent('download')
    await p.locator(s).first().click()
    const file=await f
    return {name:file.suggestedFilename(),mimeType:'application/json',buffer:readFileSync(await file.path())}
  }
})
test('Signed owner office · install, reconnect, import and restore using web + 3D', {timeout:140000}, async t=>{
  const {p,base,issues,a}=await desktop(t,'owner','apps',{width:1344,height:843})
  const {click,wait,none,tick,dump}=web(p)
  const open='[data-packages=apps]'
  const apply=async review=>{
    if(!review)await click('.xpk [data-review]')
    await p.locator('.xpk-password input').fill(a.input.password)
    await click('.xpk [data-confirm]')
    await none('dialog.xpk')
  }
  const compact=async()=>{
    await wait('[data-item=profile]')
    await none('[data-item=finance]')
    assert.equal(await p.locator('[data-item=adspower]').count(),0)
  }
  await wait('[data-item=finance]')
  await shot(p,'app-list')
  await click(open)
  await wait('dialog.xpk')
  await click('[data-preset=base]')
  await tick('[data-module=Workspace]')
  await click('[data-pick=apps]')
  await tick('.xpk [data-app=chat]')
  await shot(p,'app')
  const bundle=await dump('.xpk [data-export]')
  assert.deepEqual(JSON.parse(bundle.buffer).modules,[])
  assert.deepEqual(JSON.parse(bundle.buffer).apps,[...moduleApps('Workspace'),'chat'])
  await click('.xpk [data-review]')
  await shot(p,'review')
  await apply(true)
  await compact()
  await shot(p,'reduced')
  await p.reload()
  await compact()
  await click('[data-destination=connectors]')
  await click('[data-packages=connectors]')
  await wait('[data-addon=asana]')
  await shot(p,'connectors')
  const addon=await dump('[data-file=asana]')
  assert.deepEqual(JSON.parse(addon.buffer).connectors,['asana'])
  await tick('.xpk [data-addon=asana]')
  let expected=0
  a.current.serviceFetch=async url=>{
    assert.equal(new URL(url).hostname,'app.asana.com')
    expected++
    return Response.json({data:{gid:'101',archived:expected>1,name:'TEST_PRIVATE_DO_NOT_SHOW'}})
  }
  await apply()
  await wait('form [data-scope=asana]')
  await shot(p,'grant')
  assert.equal(expected,0)
  await p.locator('input[name=record]').fill('101')
  const token=randomUUID()
  await p.locator('input[name=accessKey]').fill(token)
  const authorize=async action=>{
    await p.locator('input[name=proof]').fill(a.input.password)
    await click('[data-bl='+action+']')
    await wait('.bl-success')
  }
  await authorize('save')
  assert.equal(expected,1)
  await click('[data-service=asana]')
  await wait('[data-service-verified=asana]')
  assert.match(await p.locator('[data-service-verified=asana]').innerText(),/Активний|Active|Активный|פעיל/)
  assert.equal(await p.locator('input[name=accessKey]').inputValue(),'')
  assert.doesNotMatch(await p.locator('body').innerText(),new RegExp(token+'|TEST_PRIVATE_DO_NOT_SHOW'))
  await shot(p,'verified')
  await authorize('verify')
  assert.equal(expected,2)
  await click('[data-service=asana]')
  assert.match(await p.locator('[data-service-verified=asana]').innerText(),/архіві|Archived|архиве|בארכיון/)
  await p.goto(base+'&desk=dashboards')
  await click('[data-option=overview]')
  await wait('[data-receipt=asana]')
  const summary=await p.locator('[data-receipt=asana]').innerText()
  assert.match(summary,/архіві|Archived|архиве|בארכיון/)
  assert.match(summary,/Активний|Active|Активный|פעיל/)
  const checks=await p.locator('[data-receipt=asana] time').evaluateAll(nodes=>nodes.map(el=>({
    at:Date.parse(el.getAttribute('datetime')),shown:!!el.getClientRects().length&&!!el.textContent?.trim()
  })))
  assert.equal(checks.length,2)
  assert.ok(checks.every(c=>c.shown&&Number.isFinite(c.at)))
  assert.ok(checks[0].at>checks[1].at)
  assert.doesNotMatch(summary,new RegExp(token+'|TEST_PRIVATE_DO_NOT_SHOW'))
  await shot(p,'dashboard')
  assert.equal(expected,2)
  await click('[data-receipt=asana]')
  await wait('[data-service-verified=asana]')
  await click('[data-bl=toggle]')
  await authorize('save')
  await click('[data-bl=close]')
  await click('[data-packages=connectors]')
  await wait('[data-addon=asana]')
  await tick('[data-addon=asana]')
  await apply()
  await none('[data-item=asana]')
  assert.equal(expected,2)
  await p.goto(a.origin+'/crm?view=suite')
  await click(open)
  await click('[data-preset=all]')
  await apply()
  await p.goto(base+'&desk=apps')
  await wait('[data-item=finance]')
  await click(open)
  await p.locator('.xpk input[type=file]').setInputFiles(bundle)
  await wait('.xpk-review')
  await click('.xpk-controls button:nth-child(3)')
  await wait('.xpk-password')
  await apply(true)
  await compact()
  assert.deepEqual(issues,[])
})
test('Staff never see owner installation controls', {timeout:55000}, async t=>{
  const {p,issues}=await desktop(t,'buyer','apps')
  await p.locator('[data-item=profile]').waitFor()
  assert.equal(await p.locator('[data-packages]').count(),0)
  await p.locator('[data-destination=connectors]').click()
  await p.locator('[data-webdesk=connectors]').waitFor()
  assert.equal(await p.locator('[data-packages]').count(),0)
  assert.deepEqual(issues,[])
})
test('A small office has one real station per active room, including a core-only space', {timeout:140000},async t=>{
  const {p,base,issues,a,owner}=await desktop(t,'owner','apps',{width:1496,height:900})
  const request=body=>a.query('/api/bos/packages',{headers:{cookie:owner.cookie},body})
  const scenarios=[
    [[],['dot']],
    [['finance'],['dot','finance']],
    [['plan','chat'],['dot','plan','team']],
    [['chat','campaigns','resources'],['dot','team','traffic','standards']],
  ]
  for(const [apps,rooms] of scenarios){
    const revision=(await request()).data.revision
    const saved=await request({password:a.input.password,revision,packages:{format:'bos.pack/1',modules:[],apps,connectors:[]}})
    assert.equal(saved.status,200)
    await p.goto(base+'&desk=thread')
    const nav=p.locator('[data-room-link]')
    await nav.first().waitFor()
    await p.locator('[data-cloud=ready]:not([data-map]) canvas').first().waitFor()
    assert.deepEqual(await nav.evaluateAll(a=>a.map(b=>b.dataset.roomLink)),rooms)
    assert.deepEqual(await p.locator('button[data-seat][data-area]').evaluateAll(a=>a.map(e=>e.dataset.area)),rooms)
    assert.equal(await p.locator('[data-start-task]').count(),Number(rooms.includes('plan')))
    await shot(p,'stage-'+rooms.length)
    await p.locator('[data-destination=dashboards]').click()
    await p.locator('[data-webdesk=dashboards]').waitFor()
    await p.locator('[data-destination=apps]').click()
    await p.locator('[data-item=profile]').waitFor()
    await p.locator('[data-item=suite]').click()
    await p.locator('[data-terminal=suite]').waitFor()
    await p.locator('[data-terminal=suite] [data-packages]').waitFor()
    await p.goto(a.origin+'/crm')
    await p.locator('.ym[data-page=overview]').waitFor()
    await p.locator('[data-home-widget],.ym-home-top').first().waitFor()
    assert.equal(await p.locator('.ym-stats button').count(),2*Number(rooms.includes('plan'))+Number(rooms.includes('finance'))+Number(rooms.includes('team')))
    await shot(p,'classic-'+rooms.length)
  }
  assert.deepEqual(issues,[])
})

test('Already open colleague gets additions and removals within one room, without a new login', {timeout:90000},async t=>{
  const {p,issues,a,owner}=await desktop(t,'buyer','apps')
  const request=body=>a.query('/api/bos/packages',{headers:{cookie:owner.cookie},body})
  const save=async apps=>{
    const revision=(await request()).data.revision
    const saved=await request({password:a.input.password,revision,packages:{format:'bos.pack/1',modules:[],apps,connectors:[]}})
    assert.equal(saved.status,200)
  }
  const check=async(id,state='visible')=>p.locator('[data-item='+id+']').first().waitFor({state,timeout:20000})
  await check('calendar')
  await save(['plan','chat'])
  await check('calendar','hidden')
  await check('plan')
  await save(['plan','chat','calendar'])
  await check('calendar')
  await save(['plan','chat'])
  await check('calendar','hidden')
  await check('plan')
  assert.deepEqual(issues,[])
})
