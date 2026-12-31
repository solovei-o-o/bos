import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {demo} from '../src/demo.mjs'
import {snap,bs,engine,click,fill,fits} from './service-browser.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
const product=require('playwright-core')[engine]
test('Mac rehearsal uses the two real views and private sessions, no company routes or sign-in',{timeout:100000},async t=>{
 const {status,close}=await demo('uk')
 t.after(close)
 const browser=await product.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
 t.after(()=>browser.close())
 const issues=[]
 const context=async guest=>{
  const ctx=await browser.newContext({viewport:{width:guest?428:578,height:715},ignoreHTTPSErrors:true,locale:'uk-UA'})
  const [name,value]=status[guest?'customer':'employee'].split(';')[0].split('=')
  await ctx.addCookies([{url:status.origin+'/',name,value,secure:true,httpOnly:true,sameSite:'Strict'}])
  const p=await ctx.newPage()
  p.setDefaultTimeout(8400)
  p.on('response',r=>{if(r.status()>=400)issues.push([r.status(),new URL(r.url()).pathname])})
  p.on('pageerror',e=>issues.push(e.message))
  p.on('request',r=>{if(new URL(r.url()).origin!==status.origin)issues.push('external')})
  await p.goto(status.origin+'/tour?lang=uk&role='+(guest?'guest':'employee')+'&room='+status.room)
  return p
 }
 const [s,c]=await Promise.all([context(false),context(true)])
 const state=(p,id)=>p.locator('[data-step="'+id+'"]').waitFor()
 try{
  for(const p of [s,c]){
   await state(p,'start')
   const css=await p.locator('link[rel=stylesheet]').evaluate(el=>({
     path:new URL(el.href).pathname,integrity:el.integrity,loaded:!!el.sheet?.cssRules?.length
   }))
   assert.equal(css.path,'/service.css')
   assert.match(css.integrity,/^sha384-[A-Za-z0-9+/]{64}$/)
   assert.ok(css.loaded,'Demo styles must load on both sides before a walkthrough')
   await fits(p)
   await snap(p,'scene-'+(p===s?'staff':'client'))
   const api=p.context().request
   for(const path of ['/app.css','/signin.css','/crm','/visit','/client','/api/leadgen/session','/api/bos/core']){
     assert.equal((await api.get(status.origin+path)).status(),404)
   }
   const post=async(path,action)=>(await api.post(status.origin+'/api/bos/'+path,{headers:{origin:status.origin},data:{action,room:status.room}})).status()
   assert.equal(await post('connectors','save'),404)
   assert.equal(await post(p===s?'clients':'client','brief'),404)
   assert.ok([401,403].includes(await post(p===s?'client':'clients','state')))
  }
  await click(s,'assistant')
  await fill(s,'private','DEMO · nobody else sees this')
  await click(s,'private-save')
  await click(s,'tour-action')
  assert.equal(await bs(s,'choice-1').inputValue(),'16:30')
  await fits(s)
  await click(s,'publish-step')
  await state(c,'proposed')
  await click(c,'tour-action')
  await click(c,'choose-1')
  await click(c,'choose')
  await state(s,'chosen')
  assert.equal(await s.getByRole('button',{name:'Вставити чернетку',exact:true}).count(),1)
  assert.equal(await s.getByRole('textbox',{name:'Що готово?',exact:true}).count(),1)
  await click(s,'scene-fill')
  assert.match(await bs(s,'deliver-text').inputValue(),/16:30/)
  await fits(s)
  await snap(s,'scene-plan')
  await click(s,'deliver')
  await state(c,'review')
  await click(c,'rate-5')
  await click(c,'approve')
  await state(s,'accepted')
  await click(c,'tour-action')
  assert.doesNotMatch(await c.locator('body').innerText(),/nobody else/)
  await fits(c)
  await snap(c,'scene-accepted')
  await click(c,'terminal')
  await bs(c,'units').waitFor()
  assert.equal(await bs(c,'books').locator('option:checked').innerText(),'Main · DEMO')
  await fits(c)
  assert.deepEqual(issues,[])
 }catch(e){
  console.log(issues)
  for(const p of [s,c])await snap(p,'scene-fail-'+(p===s?'staff':'client')).catch(()=>{})
  throw e
 }
})
