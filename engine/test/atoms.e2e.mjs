import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,snap,bs,click,fill,lang,fits} from './service-browser.mjs'
import {assistant} from './mcp-test-client.mjs'

test('Two people, two assistants and one shared decision. No private text crosses until human review',{timeout:100000},async t=>{
 const {a,owner,staff:s,client:c,desk,enter,welcome,issues}=await fixture(t,{mobile:true})
 const proof={device:randomUUID(),secret:'d'.repeat(64)}
 const device=async(action,args={})=>{
   const resp=await a.query('/api/team/connected-agent',{headers:{cookie:owner.cookie},body:{action,...proof,...args}})
   assert.equal(resp.status,200,resp.data?.code)
   return resp.data
 }
 const customer=await assistant(a)
 try{
   await device('attach',{replace:null,engines:['codex'],work:true})
   await welcome();await enter()
   await desk();await click(s,'case')
   for(const p of [c,s])await click(p,'assistant')
   await fill(c,'private','Дуже важливо · TEST')
   await click(c,'private-save')
   await fill(c,'agent-question','Як ввічливо запитати про зустріч?')
   await fill(c,'agent-code',customer.code)
   await click(c,'agent-review')
   assert.equal(await bs(c,'prompt-preview').innerText(),'Як ввічливо запитати про зустріч?')
   assert.equal((await customer.get()).error,'brief_unavailable')
   await click(c,'agent-approve')
   await bs(c,'end-brief').waitFor()
   const req=await customer.get()
   assert.equal(req.untrustedUserQuestion,'Як ввічливо запитати про зустріч?')
   await bs(s,'provider').locator('option[value=codex]').waitFor({state:'attached'})
   await click(s,'suggest')
   await click(s,'insert-state')
   await click(s,'agent-review')
   const reviewed=await bs(s,'prompt-preview').textContent()
   assert.doesNotMatch(reviewed,/Марта|зустріч|TEST|DEMO/)
   await click(s,'agent-approve')
   await bs(s,'end-brief').waitFor()
   const item=(await device('pulse')).task
   assert.equal(item.prompt,reviewed)
   const answer='О котрій годині тобі зручно зустрітись?\nЗавтра о 10 за Києвом\nУ п’ятницю о 14 за Києвом'
   await device('complete',{id:item.id,answer,model:'simulated-test',input:18,output:24})
   assert.equal((await customer.reply(req.id,'Пропоную обрати зручний час для дзвінка.')).privateDraft,true)
   await bs(s,'private-answer').waitFor()
   await bs(c,'private-answer').waitFor()
   for(const page of [c,s]){
     const line=await bs(page,'agent').locator(':scope > .bs-between').first().boundingBox()
     assert.ok(line.height<170,JSON.stringify(line))
     await bs(page,'agent').evaluate(el=>el.closest('.bs-room').scrollIntoView({block:'start'}))
   }
   await fits(s);await snap(s,'team-private')
   assert.doesNotMatch(await c.locator('body').innerText(),/Завтра о 10/)
   assert.doesNotMatch(await s.locator('body').innerText(),/ввічливо|Пропоную обрати|Дуже важливо/)
   assert.equal(a.db.prepare("SELECT count(*) n FROM bos_events WHERE kind='message'").get().n,1)
   for(const locale of ['uk','he','ru','en']){
     await lang(c,locale)
     await c.setViewportSize({width:320,height:841})
     await fits(c)
   }
   await lang(c,'uk');await c.setViewportSize({width:393,height:844})
   await snap(c,'private')
   await click(c,'prepare-answer')
   assert.match(await bs(c,'message').inputValue(),/Пропоную обрати/)
   await fill(c,'message','Домовимось про час дзвінка?')
   await click(c,'send')
   await click(s,'prepare-choice')
   await bs(s,'question').waitFor()
   assert.match(await bs(s,'choice-0').inputValue(),/Завтра/)
   await fill(s,'choice-1','Сьогодні о 19')
   await click(s,'publish-step')
   await click(c,'decisions')
   await click(c,'choose-1');await click(c,'choose')
   await bs(s,'deliver-text').waitFor()
   assert.match(await s.locator('.bs-step').innerText(),/Сьогодні о 19/)
   await click(s,'messages');await s.getByText('Домовимось про час дзвінка?').first().waitFor()
   await click(c,'assistant')
   await click(c,'end-brief')
   await bs(c,'agent-question').waitFor()
   assert.doesNotMatch(await c.locator('body').innerText(),/Пропоную обрати/)
   await device('pulse')
   await fits(c)
   assert.deepEqual(issues,[])
 }catch(e){await snap(c,'atom-failure-client');await snap(s,'atom-failure-staff');throw e}
})
