import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,snap,bs,fill,click,lang,fits,engine} from './service-browser.mjs'
test('Local simulation within the client conversation and staff desktop respects separate portfolios',{timeout:141000},async t=>{
 const {a,staff:s,client:c,welcome,enter,issues}=await fixture(t,{mobile:true})
 try{
   await s.goto(a.origin+'/crm?view=trading')
   await bs(s,'first-book').waitFor()
   await fits(s)
   await welcome();await enter()
   await click(c,'terminal')
   await bs(c,'units').waitFor()
   assert.equal(await bs(c,'books').locator('option:checked').innerText(),'Main · DEMO')
   await bs(c,'books').selectOption({label:'Virtual · DEMO'})
   await bs(c,'units').waitFor()
   assert.equal(a.db.prepare("SELECT cash FROM bos_practice_books WHERE label LIKE 'Virtual%'").get().cash,1000000)
   const scenario=async p=>{
     await click(c,'settings');await click(c,'settings-scenario')
     await fill(c,'scenario-price',String(p))
     await bs(c,'scenario-allow').check()
     await click(c,'save-book')
     await c.waitForFunction(p=>document.querySelector('.bt-price b')?.textContent?.startsWith(String(p)),p)
   }
   await scenario(100)
   await fill(c,'units','10')
   await click(c,'preview-trade')
   await fits(c);await snap(c,'ticket')
   await click(c,'confirm-trade')
   await bs(c,'units').waitFor()
   await scenario(110)
   await click(c,'tab-portfolio')
   await bs(c,'sell-position').waitFor()
   await fits(c);await snap(c,'portfolio')
   await click(c,'sell-position')
   await fill(c,'units','10');await click(c,'preview-trade')
   await click(c,'confirm-trade');await bs(c,'units').waitFor()
   assert.equal(a.db.prepare("SELECT cash FROM bos_practice_books WHERE label LIKE 'Virtual%'").get().cash,1010000)
   await click(c,'tab-ledger')
   await c.locator('.bt-post').nth(2).waitFor()
   await fits(c);await snap(c,'ledger')
   await click(c,'tab-terminal');await click(c,'watch')
   await click(c,'chart-type')
   await fill(c,'find-symbol','EURUSD')
   await c.locator('[data-symbol=EURUSD]').click()
   await c.locator('.bt-chart h3').getByText('EURUSD').waitFor()
   assert.equal(await bs(c,'find-symbol').inputValue(),'EURUSD')
   assert.match(await bs(c,'chart-type').innerText(),/Свічки/)
   for(const l of ['uk','ru','en','he']){
     await lang(c,l)
     for(const width of [320,390,620,768]){
       await c.setViewportSize({width,height:890});await fits(c)
       if(width===390)await snap(c,'market-'+l)
     }
   }
   await click(c,'messages');await bs(c,'message').waitFor()
   await click(s,'first-book');await fill(s,'book-label','Forma · DEMO')
   await click(s,'save-book');await bs(s,'units').waitFor()
   assert.doesNotMatch(await s.locator('.bt').innerText(),/Virtual · DEMO/)
   await fits(s);await snap(s,'terminal')
   await click(s,'preview-trade');await click(s,'confirm-trade')
   await click(s,'tab-portfolio');await bs(s,'sell-position').waitFor()
   await fits(s);await click(s,'tab-ledger');await s.locator('.bt-post').nth(1).waitFor()
   const [dl]=await Promise.all([s.waitForEvent('download'),click(s,'export-ledger')])
   assert.ok(dl.suggestedFilename().endsWith('2.csv'))
   assert.deepEqual(issues,[])
 }catch(e){
   await snap(s,'trade-fail-staff');await snap(c,'trade-fail-client')
   throw e
 }
})
