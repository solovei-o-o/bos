import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {randomUUID as uid} from 'node:crypto'
import {office} from './preview.mjs'
const {chromium}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')

test('save and reopen all five Finance forms through the desktop menu',async t=>{
  const outbound=[]
  const lab=await office({outboundService:async req=>{
    outbound.push([req.method,new URL(req.url).pathname])
    return Response.json({count:2,results:[{id:1,daily_limit:'10'},{id:2,daily_limit:'99999'}]})
  }})
  t.after(lab.dispose)
  lab.bindings.BOS_WORKSPACE_ASSISTANT_ID=(await lab.me('owner')).people.find(p=>p.role==='assistant').id
  lab.bindings.BOS_FLEXCARD_KEY=uid()
  await lab.pin()
  const day=new Date().toISOString().slice(0,10)
  const owner=(path,b)=>lab.request('owner',path,b)
  const path='/api/bos/flexcard',cards=await owner(path)
  await owner(path,{ref:cards.rows[0].ref,share:true,revision:cards.revision})
  const entry=(action,fields)=>owner('/api/bos/finance',{action,requestId:uid(),ref:uid(),currency:'USD',day,...fields})
  const account=await entry('account',{peer:'PRIVATE',node:'core',amount:100000})
  const bill=await entry('bill',{peer:'PRIVATE',node:'core',due:day,amount:1500})
  await entry('settle',{account:account.id,target:bill.id,due:day,amount:1500})
  await lab.act('buyer','cost',{title:'PRIVATE expense',amount:'38',currency:'USD',category:'media',due:day})
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
  t.after(()=>browser.close())
  const origin=lab.urls.assistant,page=await browser.newPage({viewport:{width:1440,height:920}})
  page.setDefaultTimeout(7500)
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message))
  page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),new URL(r.url()).pathname])})
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const find=s=>page.locator(s)
  const click=async s=>find(s).first().click()
  const save=async(s,path)=>{
    const [r]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith(path)),click(s)])
    assert.ok(r.ok(),await r.text())
  }
  const tab=async id=>{
    const button='[data-section="'+id+'"]'
    if(!await find(button).isVisible())await click('[data-bos=more-finance]')
    await click(button)
  }
  try{
    await page.goto(origin+'/crm',{waitUntil:'domcontentloaded'})
    const dest=find('.ym-sidebar [data-destination=finance]')
    await dest.waitFor({state:'attached'})
    for(const s of ['[data-bos=all-sections]:not([open]) > summary','.ya-group:not([open]):has([data-destination=finance]) > summary']){
      if(!await dest.isVisible()&&await find(s).first().isVisible())await click(s)
    }
    await dest.click()
    await click('.ym-expense .ym-primary')
    await save('form:has([name=comment]) .ym-primary','/api/team/finance')
    await find('[data-ap-open]').waitFor()
    await click('[data-orbit=finance]')
    const form='[data-orbit-form=finance]'
    await find(form+' textarea').fill('Office supplies')
    await find(form+' [name=amount]').fill('21')
    await save(form+' button.ym-primary','/api/team/finance')
    await click('[data-request-edit]')
    await find(form+' textarea').fill('Office supplies updated')
    await save(form+' button.ym-primary','/api/team/finance')
    await tab('ledger')
    await find('[data-bf=new]').selectOption('invoice')
    for(const [field,value] of Object.entries({peer:'Client',amount:'123.45',ref:'Synthetic invoice'}))await find('input[name='+field+']').fill(value)
    await click('[data-bf=review]')
    await save('[data-bf=confirm]','/api/bos/finance-work')
    await click('[data-bf=queue]')
    for(const act of ['approve','paid']){
      await click('[data-action='+act+']')
      if(act==='paid')await find('input[name=ref]').fill('Paid externally')
      await click('[data-bf=review]')
      await save('[data-bf=confirm]','/api/bos/finance-work')
    }
    await tab('finance')
    await page.getByText('Office supplies updated',{exact:true}).first().waitFor()
    await tab('payables')
    await click('[data-ap-request]')
    const fill=async(field,value)=>find('[data-ap-form=submit] [name='+field+']').fill(value)
    for(const [field,value] of Object.entries({vendor:'Store',order:'PO-43',beneficiary:'Dummy',invoice:'INV-12',issued:day,received:day,invoiceAmount:'38',receipt:'GR-12',receivedAmount:'38'}))await fill(field,value)
    await save('[data-ap-submit=submit]','/api/team/payables')
    await find('[data-ap-stage=hold]').waitFor()
    await tab('reports')
    await click('[data-report-new]')
    await find('.atr-editor input[type=number]').first().fill('24')
    await save('.atr-editor button[type=submit]','/api/bos/finance-records')
    await click('[data-report-edit]')
    await find('.atr-editor input[type=number]').first().fill('31')
    await save('.atr-editor button[type=submit]','/api/bos/finance-records')
    await tab('flexcard')
    await find('[data-card-label] select').selectOption('media')
    await save('[data-card-label] button','/api/bos/finance-records')
    await tab('ledger')
    await click('[data-bf=journal]')
    await page.getByText(/123[.,]45/).first().waitFor()
    await tab('payables')
    await click('[data-ap-request]')
    await find('[data-ap-stage=hold]').waitFor()
    assert.equal(await find('[name=invoice]').inputValue(),'INV-12')
    await tab('reports')
    await click('[data-report-edit]')
    assert.equal(await find('.atr-editor input[type=number]').first().inputValue(),'31')
    await click('.atr-editor button[type=button]:last-child')
    await tab('flexcard')
    assert.equal(await find('[data-card-label] select').inputValue(),'media')
    assert.doesNotMatch(await page.locator('body').innerText(),/PRIVATE|99999/)
    assert.equal((await owner('/api/bos/finance')).balance.cash,98500)
    assert.ok(outbound.every(([m,p])=>m==='GET'&&p==='/api/v1/cards/cards/'))
    assert.deepEqual(issues,[])
  }catch(e){console.error(issues,(await page.locator('body').innerText()).slice(-540));throw e}
})
