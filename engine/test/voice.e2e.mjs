import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,snap,engine,bs,click,fits} from './service-browser.mjs'
test('Local support call, voice then video on actual isolated RTC peers with synthetic media', {timeout:134000,skip:engine!=='chromium'},async t=>{
 const {a,staff:s,client:c,welcome,enter,desk,issues}=await fixture(t,{mobile:false})
 try{
   await welcome();await enter();await desk()
   await click(s,'case')
   await bs(s,'message').waitFor()
   await click(s,'audio')
   await click(c,'accept-call')
   const connected=async(p,kind)=>{
     await p.locator('[data-bs="live-call"][data-phase="live"]').waitFor({timeout:20000})
     await p.waitForFunction(kind=>{
       const m=document.querySelector('[data-bs=remote]')
       return !!m?.srcObject?.active&&m.srcObject.getAudioTracks().some(t=>t.readyState==='live')&&
         m.currentTime>0&&!m.paused&&(kind==='audio'||m.srcObject.getVideoTracks().length===1&&m.videoWidth>0)
     },kind,{timeout:15000})
   }
   await connected(s,'audio');await connected(c,'audio')
   await click(c,'mic')
   await c.locator('[data-bs=mic][aria-pressed=true]').waitFor()
   await snap(s,'voice')
   await click(s,'end-call')
   await bs(c,'live-call').waitFor({state:'hidden'})
   await s.goto(a.origin+'/crm?view=plan')
   await s.locator('.ym.ya[data-page=plan]').waitFor()
   await click(c,'video')
   await bs(s,'ring-open').waitFor({timeout:18000})
   await snap(s,'incoming')
   await click(s,'ring-open')
   await click(s,'accept-call')
   await connected(c,'video');await connected(s,'video')
   await click(s,'guide');await click(c,'accept-guide')
   await click(s,'point-documents')
   await c.locator('.bs-highlight[data-guide=documents]').waitFor()
   await snap(c,'video');await fits(c)
   await click(c,'follow')
   await bs(c,'upload').waitFor()
   await click(c,'end-guide')
   await click(c,'end-call')
   await bs(s,'live-call').waitFor({state:'hidden'})
   assert.equal(a.db.prepare("SELECT count(*) n FROM bos_events WHERE kind='callConnected'").get().n,2)
   assert.deepEqual(issues,[])
 }catch(e){
   await snap(c,'rtc-fail-client');await snap(s,'rtc-fail-staff')
   console.log(a.db.prepare("SELECT kind FROM bos_events").all().map(e=>e.kind))
   throw e
 }
})
