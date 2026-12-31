import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,snap,bs,click,fits} from './service-browser.mjs'
test('Customer inbox is reachable in the team messenger and the same canonical CRM record opens without a new login',async t=>{
 const {staff,client,a,welcome,enter,issues}=await fixture(t)
 try{
   await welcome();await enter()
   const row=a.db.prepare('SELECT lead FROM bos_rooms').get()
   await staff.goto(a.origin+'/crm?view=chat')
   const link=bs(staff,'messenger-customers')
   await link.locator('em').waitFor()
   assert.equal(await link.locator('em').textContent(),'1')
   await snap(staff,'chat-list')
   await click(staff,'messenger-customers')
   await bs(staff,'quality').waitFor()
   await staff.locator('.bs-results b').first().waitFor()
   assert.match(await bs(staff,'quality').innerText(),/0 \/ 1/)
   await fits(staff);await snap(staff,'service-quality')
   await click(staff,'case')
   await bs(staff,'message').waitFor()
   await click(staff,'lead')
   await staff.waitForFunction(lead=>new URL(location.href).searchParams.get('lead')===lead,row.lead)
   await staff.locator('.ym.ya[data-page=leads]').waitFor()
   await staff.waitForFunction(()=>document.body.innerText.includes('Марта')||[...document.querySelectorAll('iframe')].some(el=>el.contentDocument?.body?.innerText?.includes('Марта')))
   await staff.waitForResponse(r=>r.url().endsWith('/api/bos/work')&&r.request().postDataJSON()?.event==='lead.open'&&r.ok(),{timeout:1200}).catch(()=>{})
   assert.ok(a.db.prepare("SELECT 1 FROM bos_work_events WHERE event='lead.open'").get())
   await snap(staff,'same-record')
   await click(staff,'customer-chat')
   await bs(staff,'message').waitFor()
   assert.equal(new URL(staff.url()).searchParams.get('case'),a.db.prepare('SELECT id FROM bos_rooms').get().id)
   assert.equal(a.db.prepare('SELECT count(*) n FROM bos_rooms').get().n,1)
   assert.deepEqual(issues,[])
 }catch(e){
   await snap(staff,'access-failure');await snap(client,'access-client')
   throw e
 }
})

test('The live team chat preserves each draft and delivers only the approved edit to the second browser', {timeout:62000},async t=>{
  const {staff:p,a,issues,page,member}=await fixture(t,{config:false})
  await p.goto(a.origin+'/crm?view=chat')
  const who=await member('buying_head','QAEditor')
  const peer=await page()
  await peer.goto(a.origin+'/crm')
  await peer.locator('input[name=login]').fill(who.credentials.email)
  await peer.locator('input[name=password]').fill(who.credentials.password)
  await peer.locator('.sign-in-submit').click()
  await peer.locator('.ym').waitFor()
  await peer.goto(a.origin+'/crm?view=chat')
  await peer.locator('button.im-contact').filter({hasText:'General'}).first().click()
  await peer.locator('.im-writer:visible textarea').waitFor()
  const messages=[]
  p.on('request',req=>{
    if(req.method()!=='POST'||!req.headers()['content-type']?.includes('json'))return
    const action=req.postDataJSON()
    if(action?.action==='send')messages.push(action.body)
  })
  const composer=p.locator('.im-writer:visible')
  const box=composer.locator('textarea')
  const select=async name=>{
    const row=p.locator('button.im-contact').filter({hasText:name}).first()
    await row.click()
    await box.waitFor()
  }
  await select('General')
  await box.fill('QA · Draft')
  const words='QA · Draft · שיחה · Не надсилати'
  await box.evaluate((el,v)=>{
    const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set
    set.call(el,v)
    el.setSelectionRange(6,10)
    // Native shortcuts may run before React dispatches the change. A
    // click on another control would first emit a blur/change in Chrome.
    el.form.requestSubmit()
  },words)
  const faces=composer.locator('button[aria-pressed]').first()
  await faces.click()
  await composer.locator('.im-faces').waitFor()
  assert.equal(await box.inputValue(),words)
  assert.deepEqual(await box.evaluate(el=>[el.selectionStart,el.selectionEnd]),[6,10])
  await faces.click()
  assert.deepEqual(messages,[])
  await box.evaluate((el,v)=>el.dispatchEvent(new InputEvent('input',{bubbles:true,data:v,inputType:'insertText'})),words)
  await composer.locator('.im-sync').waitFor()
  await select('Партнерства')
  assert.equal(await box.inputValue(),'')
  const other='QA · another room'
  await box.fill(other)
  await composer.locator('.im-sync').waitFor()
  await select('General')
  assert.equal(await box.inputValue(),words)
  const approved='QA · Reviewed in General'
  await box.fill(approved)
  // Deliver to the recipient, but hold the sender’s receipt. A conversation
  // refresh may show the approved text while its composer is still locked.
  const {promise:received,resolve:ack,reject:fail}=Promise.withResolvers()
  const {promise:ready,resolve:deliver}=Promise.withResolvers()
  await p.route('**/messages?room=*',async route=>{
    const req=route.request()
    if(req.method()!=='POST'||req.postDataJSON()?.action!=='send')return route.continue()
    try{
      const response=await route.fetch()
      ack(response.status())
      await ready
      await route.fulfill({response})
    }catch(error){fail(error)}
  })
  const contact=p.locator('.im-line[data-message] .ym-bubble').getByText(approved,{exact:true})
  try{
    await box.press('Control+Enter')
    assert.equal(await received,200)
    assert.equal(await box.inputValue(),approved)
    assert.equal(await box.isEditable(),false)
    await box.evaluate(el=>el.form.requestSubmit())
    assert.deepEqual(messages,[approved])
  }finally{deliver()}
  await contact.first().waitFor()
  assert.equal(await contact.count(),1)
  await composer.locator('textarea:not([readonly])').waitFor()
  assert.equal(await box.inputValue(),'')
  assert.deepEqual(messages,[approved])
  await select('Партнерства')
  assert.equal(await box.inputValue(),other)
  await select('General')
  assert.equal(await box.inputValue(),'')
  const incoming=peer.locator('.im-line[data-message] .ym-bubble')
  await incoming.getByText(approved,{exact:true}).first().waitFor({timeout:13000})
  assert.equal(await incoming.getByText(approved,{exact:true}).count(),1)
  for(const body of [words,other,'QA · Draft'])assert.equal(await incoming.getByText(body,{exact:true}).count(),0)
  assert.deepEqual(issues,[])
})
