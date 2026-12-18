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
