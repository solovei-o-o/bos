import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {showcase} from '../src/showcase.mjs'
import {randomUUID} from 'node:crypto'
import {engine,snap,fixture} from './service-browser.mjs'
const browser=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')[engine]

test('Finance through Core, reviewer workflow, mobile ledger, feedback to Core and buyer scope',{timeout:90000},async t=>{
  const kit=await showcase(),{origin}=kit.status
  t.after(()=>kit.close())
  const b=await browser.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
  t.after(()=>b.close())
  const problems=[]
  const seat=async(role,path,width=1400,height=960,lang='uk')=>{
    const ctx=await b.newContext({ignoreHTTPSErrors:true,locale:lang,viewport:{width,height}})
    const [name,value]=kit.status[role].split(';')[0].split('=')
    await ctx.addCookies([{name,value,url:origin+'/',secure:true,httpOnly:true,sameSite:'Strict'}])
    await ctx.addInitScript(l=>localStorage.setItem('leadgen.locale.v1',l),lang)
    const p=await ctx.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror',e=>problems.push(e.message.slice(0,95)))
    p.on('response',r=>{if(r.status()>=400)problems.push(r.status()+' '+new URL(r.url()).pathname)})
    await p.route('**/*',r=>[origin,'null'].includes(new URL(r.request().url()).origin)?r.continue():(problems.push('offsite'),r.abort()))
    await p.goto(origin+path+'&lang='+lang)
    await p.locator('[data-page]').first().waitFor({state:'attached'})
    if(await p.locator('dialog[open]').count())await p.keyboard.press('Escape')
    return p
  }
  const fits=async p=>{
    assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.bosfin,.bosfin-card,.bosfin-head,.bosfin-row,.bosfin-fields,.bosfin-entry,.bosfin-event,.bosfin-tabs button')].filter(x=>x.scrollWidth>x.clientWidth+3).map(x=>[x.className,x.scrollWidth-x.clientWidth])),[])
  }
  const item=(p,k)=>p.locator('[data-bf="'+k+'"]')
  const submit=async p=>{
    await item(p,'review').click()
    await item(p,'confirm').click()
    await p.locator('dialog .bosfin-entry').waitFor({state:'detached'})
    await p.locator('.bosfin [role=status].bosfin-pos').waitFor()
  }
  const path='/crm?view=finance&show=ledger'
  const p=await seat('employee','/crm?view=suite')
  let last=p
  try{
    await p.locator('[data-bos=finance-pulse] button.bosfin-pulse-row').filter({hasText:'USD'}).first().click()
    await p.locator('.bosfin-chart').waitFor()
    await fits(p);await snap(p,'finance')
    assert.ok((await p.locator('.bosfin-chart svg').boundingBox()).width>420)
    assert.match((await p.locator('.bosfin-choices button').first().innerText()).replace(/\s/g,''),/12[,.]?500/)
    await p.locator('.bosfin-choices button').nth(1).click()
    await item(p,'explain').click()
    assert.equal(await item(p,'preview').count(),0)
    assert.match(await p.locator('.bosfin-why').innerText(),/DEMO-AD-132/)
    await item(p,'propose').click()
    const due=p.locator('.bosfin-entry input[name=due]')
    assert.equal(await due.inputValue(),new Date(Date.now()+11*86400000).toISOString().slice(0,10))
    assert.equal(await p.locator('.bosfin-entry input[name=amount]').count(),0)
    await p.locator('.bosfin-entry input[name=note]').fill('WAIT · DEMO')
    await submit(p)
    const pending=p.locator('.bosfin-row').filter({hasText:'WAIT · DEMO'})
    await pending.waitFor()
    assert.equal(await pending.locator('[data-action=approve]').count(),0)
    await item(p,'summary').click()
    await p.locator('.bosfin-choices button').first().filter({hasText:/12.500/}).waitFor()
    await item(p,'queue').click()
    const order=p.locator('.bosfin-row').filter({hasText:'DEMO-AD-03'})
    await order.locator('[data-action=approve]').click()
    await submit(p)
    await order.locator('[data-action=paid]').waitFor()
    last=await seat('finance',path,390,844)
    await last.locator('.bosfin-chart').waitFor()
    await fits(last);await snap(last,'finance-mobile')
    await item(last,'queue').click()
    await last.locator('.bosfin-row').filter({hasText:'DEMO-AD-03'}).locator('[data-action=paid]').waitFor()
    const revised=last.locator('.bosfin-row').filter({hasText:'WAIT · DEMO'})
    await revised.locator('[data-action=approve]').click()
    await fits(last);await submit(last)
    await revised.locator('[data-action=paid]').waitFor()
    await item(last,'summary').click()
    await last.locator('.bosfin-choices button').first().filter({hasText:/Без розриву/}).waitFor()
    await last.locator('.bosfin-choices button').last().click()
    await item(last,'collect').click()
    await last.locator('.bosfin-entry [name=amount]').fill('5000.00')
    await last.locator('.bosfin-entry [name=ref]').fill('WIRE-5000-TEST')
    await fits(last);await snap(last,'finance-entry');await submit(last)
    await item(last,'queue').click()
    await last.locator('.bosfin-row').filter({hasText:'DEMO-INV-51'}).filter({hasText:/10.000/}).waitFor()
    await item(last,'journal').click()
    await last.locator('.bosfin-event').filter({hasText:'WIRE-5000-TEST'}).locator('summary').click()
    await last.locator('.bosfin-legs').first().waitFor();await fits(last)
    await item(last,'reconcile').click()
    await last.locator('.bosfin-row').filter({hasText:'DEMO-WIRE-35'}).locator('button').click()
    await submit(last)
    await item(last,'reports').click();await fits(last);await snap(last,'finance-reports')
    await item(last,'interval').selectOption('day')
    await item(last,'bucket').filter({hasText:'20 FTD'}).waitFor()
    await fits(last)
    await item(last,'interval').selectOption('month')
    await item(last,'bucket').filter({hasText:'20 FTD'}).waitFor()
    await item(last,'limits').click();await fits(last)
    assert.equal(await last.locator('.bosfin-row button').count(),0)
    const rtl=await seat('finance',path,394,831,'he')
    last=rtl;await rtl.locator('.bosfin-chart').waitFor();await fits(rtl)
    assert.equal(await rtl.locator('.ym.ya').getAttribute('dir'),'rtl')
    await snap(rtl,'finance-rtl')
    last=await seat('buyer',path,390,844)
    await item(last,'personal').filter({hasText:/Media CPA 200/}).waitFor()
    await item(last,'scope').selectOption('1')
    await item(last,'personal').filter({hasText:'0 FTD · Media CPA —'}).waitFor()
    await item(last,'scope').selectOption('7')
    await item(last,'personal').filter({hasText:/Media CPA 200/}).waitFor()
    assert.doesNotMatch(await item(last,'personal').innerText(),/Full|475|DEMO-/)
    assert.equal(await last.locator('.bosfin').count(),0)
    assert.ok(!(await last.locator('body').innerText()).includes('DEMO-INV-51'))
    await p.goto(origin+'/crm?view=suite')
    await p.locator('.bosfin-pulse-row').filter({hasText:/129.000/}).first().waitFor()
    assert.deepEqual(problems,[])
  }catch(error){
    console.error('Synthetic scene',problems.slice(0,8),(await last.locator('body').innerText()).slice(-500))
    await snap(last,'finance-failure')
    throw error
  }
})

test('Finance aggregates enter the paired Codex thread only after a private preview and explicit send',{timeout:61000},async t=>{
  const {a,owner,staff:p,issues}=await fixture(t,{config:false})
  const proof={device:randomUUID(),secret:'b'.repeat(64)},headers={cookie:owner.cookie}
  const device=async(action,args={})=>{
    const response=await a.query('/api/team/connected-agent',{headers,body:{action,...proof,...args}})
    assert.equal(response.status,200,response.data?.code)
    return response.data
  }
  await device('attach',{replace:null,engines:['codex'],work:true})
  const finance=async(action,fields)=>{
    const body={action,requestId:randomUUID(),day:new Date().toISOString().slice(0,10),node:'core',
      peer:'Private Counterparty TEST',currency:'USD',note:'PRIVATE TEST NOTE',...fields}
    const response=await a.query('/api/bos/finance',{headers,body})
    assert.equal(response.status,200,response.data?.code)
  }
  await finance('account',{amount:10000000,ref:'Bank identifier TEST'})
  await finance('invoice',{amount:345600,ref:'Invoice TEST',due:new Date().toISOString().slice(0,10)})
  const url=a.origin+'/crm?view=finance&show=ledger'
  await p.goto(url)
  const el=name=>p.locator('[data-bf="'+name+'"]')
  await el('explain').click()
  await el('preview').click()
  await el('device').click()
  const context=await el('context').textContent(),prompt=await el('prompt').textContent()
  assert.doesNotMatch(context+prompt,/TEST|Invoice |PRIVATE|Counterparty|identifier|@/)
  assert.match(context,/Cash 100000\.00 · AR 3456\.00/)
  assert.ok(!(await device('pulse')).task)
  const ask=p.waitForResponse(r=>r.url().endsWith('/api/team/connected-agent')&&r.request().method()==='POST')
  await el('send').click()
  assert.equal((await ask).status(),200)
  const item=(await device('pulse')).task
  assert.equal(item.prompt,prompt)
  assert.equal(item.context,context)
  const answer='TEST · Оцінка за наданими підсумками'
  await device('complete',{id:item.id,answer,model:'simulated-test',input:11,output:8})
  await el('answer').waitFor()
  assert.equal(await el('answer').textContent(),answer)
  assert.equal(a.db.prepare('SELECT count(*) n FROM bos_fin_events').get().n,2)
  assert.deepEqual(issues,[])
})
