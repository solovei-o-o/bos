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
for(const engine of ['chromium','webkit'])test(engine+' · Dot alone acknowledges a live thread, then agrees with a separate 3D panel',async t=>{
  const lab=await office({dot:true})
  const browser=await browsers[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
  const failures=[]
  const panels=[]
  t.after(async()=>{
    try{
      if(!t.passed)for(const [i,p] of panels.entries())await picture(p,engine+'-check-failed-'+i).catch(()=>{})
      for(const p of panels)await p.unrouteAll({behavior:'ignoreErrors'})
    }finally{await browser.close();await lab.dispose()}
  })
  const access=await connect(lab)
  const call=async(after=0)=>(await response(await access('tools/call',
    {name:'bos_dot_follow',arguments:{after}}))).result.structuredContent
  const page=async path=>{
    const p=await browser.newPage({locale:'uk-UA',timezoneId:engine==='chromium'?'America/Los_Angeles':'Europe/Warsaw',viewport:{width:1380,height:855},reducedMotion:'reduce'})
    panels.push(p)
    p.setDefaultTimeout(11000)
    p.on('pageerror',err=>failures.push(err.message))
    await p.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.protocol==='blob:')return r.continue()
      if(u.origin!==lab.urls.owner||u.pathname==='/api/act'||/\/api\/tool$/.test(u.pathname)&&
        !['bos_dot_inbox','bos_my_work'].includes(req.postDataJSON().name)){
        failures.push('Unexpected request '+u.origin+u.pathname)
        return r.abort()
      }
      return r.continue()
    })
    const watch=p.waitForRequest(r=>r.url().endsWith('/api/bos/dot-live')&&r.postDataJSON().op==='watch')
    await p.goto(lab.urls.owner+path,{waitUntil:'domcontentloaded'})
    await watch
    return p
  }
  await lab.act('owner','task',{title:'Синтетичне завдання'})
  await lab.act('owner','ask',{text:'Синтетична перевірка черги',context:false})
  const chat=await page('/crm?view=dot')
  const box=chat.locator('.check-trail'),draft=chat.locator('.personal textarea')
  const text='Залишити в редакторі'
  // Use the focused editor, including after switching between two pages.
  // Assert what WebKit inserted before looking for a subsequent server event.
  const enter=async value=>{
    await chat.bringToFront()
    await draft.click()
    assert.equal(await draft.inputValue(),'')
    if(/^[a-z/]+$/.test(value))await draft.pressSequentially(value)
    else await chat.keyboard.insertText(value)
    assert.equal(await draft.inputValue(),value)
  }
  await enter(text)
  const times=locator=>locator.locator('[data-phase]').evaluateAll(nodes=>nodes.map(node=>({
    phase:node.getAttribute('data-phase'),at:Date.parse(node.querySelector('time').dateTime)})))
  const check=async()=>{
    const first=await call()
    assert.equal(first.status,'checking')
    const values=await Promise.all(first.watchAfter.map(next=>call(next)))
    const done=values.find(e=>e.status==='verified')
    assert.ok(done)
    assert.deepEqual(done.steps.map(s=>s.phase),['queued','reading','inbox','verified'])
    assert.equal(done.pending,1)
    assert.equal(done.tasks,1)
    assert.equal(done.expenses,0)
    await box.locator('[data-phase=verified]').waitFor()
    await chat.waitForFunction(t=>Date.parse(document.querySelector('.check-trail [data-phase=verified] time')?.dateTime)===t,done.steps[3].at)
    assert.deepEqual(await times(box),done.steps)
    assert.equal(await draft.inputValue(),text)
    assert.deepEqual(await box.locator('dd').allTextContents(),['1','0','1','0'])
    return done
  }
  const first=await check()
  await chat.locator('[data-channel-setup]').click()
  await chat.locator('.bos-channel[open] [data-grant=counts]').waitFor()
  assert.equal(await chat.locator('.assist-switch').count(),0)
  await picture(chat,engine+'-counts-ready')
  await chat.keyboard.press('Escape')
  await picture(chat,engine+'-dot-only')
  await box.locator('.check-head').click()
  assert.equal(await box.locator('dd').count(),0)
  const world=await page('/crm?view=space&mode=cloud')
  await world.locator('[data-cloud=ready]').waitFor()
  await chat.setViewportSize({width:809,height:693})
  // A new check is a different user action. Respect the server's 1400ms
  // duplicate guard measured from the first check's actual start time.
  const remaining=first.steps[0].at+1450-Date.now()
  if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining))
  const second=await check()
  assert.ok(first.steps[3].at<second.steps[0].at)
  await world.locator('.cw-run [data-phase=verified]').waitFor()
  assert.deepEqual(await times(world.locator('.cw-trace')),second.steps)
  for(const screen of [chat,world]){
    const clocks=await screen.locator('[data-zone] [data-phase] time').evaluateAll(nodes=>nodes.map(el=>{
      const at=new Date(el.dateTime)
      return [el.textContent,el.closest('[data-zone]').dataset.zone,at.getHours(),at.getMinutes(),at.getSeconds(),el.title]
    }))
    assert.equal(clocks.length,4)
    for(const [text,zone,h,m,s,title] of clocks){
      assert.equal(zone,engine==='chromium'?'America/Los_Angeles':'Europe/Warsaw')
      assert.equal(text.slice(0,8),[h,m,s].map(v=>String(v).padStart(2,'0')).join(':'))
      assert.match(title,/Z · .+ Europe\/Kyiv$/)
    }
  }
  await picture(chat,engine+'-dot-parallel')
  await picture(world,engine+'-space-parallel')
  const agents=(await lab.request('owner','/api/bos/workspace-activity',{minutes:15})).kinds.agent
  assert.equal(agents,2,'Duplicate receipts must count once per job')
  await draft.fill('')
  await enter('/focus')
  await draft.press('Enter')
  await chat.locator('.check-trail[data-origin=panel][data-stage=verified]').waitFor()
  assert.equal(await box.locator('li[data-phase]').count(),0)
  assert.equal(await draft.inputValue(),'')
  // The exact single-word check in a counts-only account must not leave
  // a permanently pending private question in the user's inbox.
  const before=await lab.me('owner')
  await enter('test')
  await chat.locator('[data-connection-test]').waitFor()
  await draft.press('Enter')
  await chat.locator('.bos-channel[open] [data-check-only]').waitFor()
  await chat.locator('.bos-channel[open] [data-grant=counts]').waitFor()
  assert.equal(await draft.inputValue(),'')
  await picture(chat,engine+'-connection-check')
  await chat.keyboard.press('Escape')
  await enter('тест')
  await chat.locator('[data-connection-test] button').click()
  assert.equal(await chat.locator('[data-connection-test]').count(),0)
  assert.equal(await draft.inputValue(),'тест')
  await draft.fill('test with additional detail')
  assert.equal(await chat.locator('[data-connection-test]').count(),0)
  await draft.fill('')
  await world.locator('[data-area=dot]').click()
  const chamber=world.locator('dialog form input:not([type=checkbox])').last()
  await chamber.fill('Test')
  await world.locator('dialog [data-connection-test]').waitFor()
  await chamber.press('Enter')
  await world.locator('dialog [data-check-only]').waitFor()
  const after=await lab.me('owner')
  assert.deepEqual(after.briefs,before.briefs)
  assert.deepEqual(failures,[])
})
