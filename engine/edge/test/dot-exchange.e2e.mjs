import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {office} from './preview.mjs'
import {response,connect} from './dot-client.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
async function picture(page,name){
 if(!process.env.BOS_EVIDENCE||!page||page.isClosed())return
 await mkdir(process.env.BOS_EVIDENCE,{recursive:true})
 await page.screenshot({path:join(process.env.BOS_EVIDENCE,name+'.png'),animations:'disabled'})
}
for(const engine of ['chromium','webkit'])test(engine+' · select in Dot, authorize in ChatGPT, receive in 3D and review one private answer in the same office',async t=>{
  const lab=await office({dot:true})
  const browser=await browsers[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
  const failures=[]
  const panels=[]
  t.after(async()=>{
    try{
      if(!t.passed)for(const [i,p] of panels.entries())await picture(p,engine+'-exchange-failed-'+i).catch(()=>{})
      for(const p of panels)await p.unrouteAll({behavior:'ignoreErrors'})
    }finally{await browser.close();await lab.dispose()}
  })
  const access=await connect(lab,'owner',undefined,false,true)
  const call=async(name,args={})=>{
    const data=(await response(await access('tools/call',{name,arguments:args}))).result
    return JSON.parse(data.content[0].text)
  }
  async function launch(path){
    const p=await browser.newPage({locale:'uk-UA',viewport:{width:1290,height:835},reducedMotion:'reduce'})
    panels.push(p)
    p.setDefaultTimeout(12500)
    p.on('pageerror',err=>failures.push(err.message))
    await p.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(u.origin===lab.urls.owner||u.protocol==='blob:')return r.continue()
      failures.push('Unexpected request '+u.origin)
      return r.abort()
    })
    await p.goto(lab.urls.owner+path,{waitUntil:'domcontentloaded'})
    return p
  }
  const unseen='Синтетичне питання, яке залишається в bOS'
  const first='З чого команді почати сьогодні?'
  const draft='Спочатку перевір пріоритети. Після цього узгодь із командою дві найважливіші задачі.'
  const p=await launch('/crm?view=dot')
  await p.locator('.assist-switch[aria-pressed=true]').waitFor()
  const scene=await launch('/crm?view=space&mode=cloud')
  await scene.locator('[data-cloud=ready]').waitFor()
  const send=async value=>{
    await p.locator('.personal textarea').fill(value)
    await p.locator('.personal .send').click()
    await p.waitForFunction(()=>document.querySelector('.personal textarea')?.value==='')
  }
  await p.locator('.assist-switch').click()
  await send(unseen)
  await p.locator('.waiting').waitFor()
  assert.equal((await call('bos_dot_take')).status,'nothing_selected')
  await p.locator('.assist-switch').click()
  const offer=p.waitForResponse(r=>r.url().endsWith('/api/bos/dot-assist')&&r.request().postDataJSON().op==='offer')
  await send(first)
  assert.ok((await offer).ok())
  const start=Date.now(),read=await call('bos_dot_take')
  assert.equal(read.status,'received')
  assert.equal(read.question,first)
  assert.deepEqual(Object.keys(read).sort(),['handle','question','status'])
  const received=Date.now()
  await p.locator('.waiting').getByText('Dot отримав запит',{exact:true}).waitFor()
  await p.locator('.instant [data-step="agent.received"]').waitFor()
  await scene.locator('[data-dot-count="2"]').waitFor()
  await picture(p,engine+'-exchange-received')
  const before=Date.now()
  const job=await call('bos_dot_save',{handle:read.handle,answer:draft})
  assert.equal(job.status,'saved')
  await Promise.all([p.locator('.answer').getByText(draft).waitFor(),scene.locator('[data-dot-count="1"]').waitFor()])
  const saved=Date.now()
  const after=await lab.me('owner')
  assert.equal(after.briefs.find(q=>q.text===first).answer,draft)
  assert.equal(after.briefs.find(q=>q.text===unseen).status,'open')
  for(const other of ['finance','buyer','assistant']){
    const s=await lab.me(other)
    assert.ok(!JSON.stringify(s).includes(first)&&!JSON.stringify(s).includes(draft))
  }
  const report=await lab.request('owner','/api/bos/workspace-activity',{})
  for(const item of [first,draft,unseen,read.handle])assert.ok(!JSON.stringify(report).includes(item))
  assert.ok(!await p.getByText(read.handle,{exact:false}).count())
  await picture(p,engine+'-exchange-draft')
  await scene.locator('[data-area=dot]').click()
  const composer=scene.locator('dialog .cw-send-options')
  await composer.locator('input[type=checkbox]').last().waitFor()
  await scene.waitForFunction(()=>document.querySelectorAll('dialog .cw-send-options input').length===2)
  const second='Перевір статус нового дня.'
  const answer='План на день ще не призначено.'
  const confirmed=scene.waitForResponse(r=>r.url().endsWith('/api/bos/dot-assist')&&r.request().postDataJSON().op==='offer')
  const field=scene.locator('dialog form input:not([type=checkbox])').last()
  await field.fill(second);await field.press('Enter')
  assert.ok((await confirmed).ok())
  const next=await call('bos_dot_take')
  assert.equal(next.question,second)
  const reply=await call('bos_dot_save',{handle:next.handle,answer})
  assert.equal(reply.status,'saved')
  await p.locator('.answer').getByText(answer).waitFor()
  await scene.getByText(answer,{exact:true}).first().waitFor()
  await picture(scene,engine+'-exchange-space')
  assert.equal((await lab.me('owner')).briefs.filter(q=>q.status==='open').length,1)
  // A dropped request may retry the very same volatile offer. It must not
  // create a second question or accidentally select an earlier private one.
  let interrupted=0
  await p.route('**/api/bos/dot-assist',route=>{
    const d=route.request().postDataJSON()
    if(d.op==='offer'&&++interrupted===1)return route.abort('failed')
    return route.fallback()
  })
  const a='Перша паралельна перевірка',b='Друга паралельна перевірка'
  const waiting=value=>p.locator('.exchange').filter({hasText:value}).locator('.waiting')
  await p.locator('.assist-switch[aria-pressed=true]').waitFor()
  await send(a);await waiting(a).locator('[data-offer-stop]').waitFor()
  assert.equal(interrupted,2)
  await p.locator('.assist-switch[aria-pressed=true]').waitFor()
  await send(b);await waiting(b).locator('[data-offer-stop]').waitFor()
  const early=await call('bos_dot_take')
  assert.equal(early.question,a)
  await waiting(a).getByText('Dot отримав запит',{exact:true}).waitFor()
  await waiting(b).getByText('Чекаю на Dot',{exact:true}).waitFor()
  const stop=p.waitForResponse(r=>r.url().endsWith('/api/bos/dot-assist')&&r.request().postDataJSON().op==='stop')
  await waiting(b).locator('[data-offer-stop]').click()
  assert.ok((await stop).ok())
  await waiting(b).getByText('Запит у bOS',{exact:true}).waitFor()
  assert.equal((await call('bos_dot_take')).status,'in_progress')
  const result='Синтетичний підсумок для першої перевірки.'
  assert.equal((await call('bos_dot_save',{handle:early.handle,answer:result})).status,'saved')
  await p.locator('.answer').getByText(result).waitFor()
  assert.equal((await call('bos_dot_take')).status,'nothing_selected')
  const end=await lab.me('owner')
  assert.equal(end.briefs.filter(q=>q.text===a).length,1)
  assert.equal(end.briefs.find(q=>q.text===a).answer,result)
  assert.equal(end.briefs.find(q=>q.text===b).status,'open')
  assert.equal(end.briefs.filter(q=>q.status==='open').length,2)
  await picture(p,engine+'-parallel')
  assert.deepEqual(failures,[])
  t.diagnostic(JSON.stringify({pickupMs:received-start,deliveryAndSyncMs:saved-before,source:'local signed OAuth, synthetic caller, isolated storage'}))
})
