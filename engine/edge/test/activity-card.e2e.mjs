import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {activityMarkup} from '../activity-view.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const now=Date.now()
const areas=['workspace','sales','plan','finance','traffic','dot']
const sample={status:'verified',at:now,scope:'team',minutes:60,total:36,participants:3,
  places:{dot:6,workspace:2,plan:9,finance:7,traffic:9,sales:3},kinds:{committed:19,navigation:8,declared:3,agent:6},
  recent:Array.from({length:12},(_,i)=>{
    const area=areas[5-i%6]
    return {area,at:now-22000*(i+1),kind:area==='dot'?'agent':i%3===2?'navigation':'committed'}
  })}
const save=async(p,n)=>{
  if(!process.env.BOS_EVIDENCE)return
  await mkdir(process.env.BOS_EVIDENCE,{recursive:true})
  await p.screenshot({path:join(process.env.BOS_EVIDENCE,n+'.png'),fullPage:true})
}
for(const engine of ['chromium','webkit'])test(engine+' · the bOS activity card renders an isolated ChatGPT response, filters and replays only logged events',async t=>{
  const b=await browsers[engine].launch(engine==='chromium'?{channel:'chrome',headless:true}:{headless:true})
  t.after(()=>b.close())
  const ctx=await b.newContext({locale:'uk-UA',colorScheme:'dark',viewport:{width:536,height:480}})
  const p=await ctx.newPage(),violations=[]
  p.on('pageerror',e=>violations.push(e.message))
  await ctx.route('**/*',r=>{violations.push('network access');return r.abort()})
  p.setDefaultTimeout(4500)
  await p.route('https://host.example.test/chat',r=>r.fulfill({contentType:'text/html',body:'<html><body style="margin:0"><iframe id="app" sandbox="allow-scripts" style="border:0;width:100%;height:100%"></iframe></body></html>'}))
  await p.goto('https://host.example.test/chat')
  await p.evaluate(({html,initial})=>{
    window.calls=[]
    const child=document.querySelector('iframe')
    addEventListener('message',e=>{
      if(e.source!==child.contentWindow||e.data?.jsonrpc!=='2.0')return
      const {id,method,params}=e.data
      const send=data=>child.contentWindow.postMessage({jsonrpc:'2.0',...data},'*')
      if(method==='ui/initialize'){
        send({id,result:{hostContext:{locale:'uk-UA'},hostCapabilities:{serverTools:{}}}})
        send({method:'ui/notifications/tool-result',params:{structuredContent:initial}})
      }else if(method==='tools/call'){
        window.calls.push(params)
        send({id,result:{structuredContent:{...initial,minutes:params.arguments.minutes,scope:'mine'}}})
      }else if(method==='ui/notifications/size-changed')child.style.height=params.height+'px'
    })
    child.srcdoc=html
  },{html:activityMarkup,initial:sample})
  const card=p.frameLocator('iframe')
  await card.locator('#content').waitFor()
  assert.equal(await card.locator('#heading').textContent(),'Робота команди')
  assert.equal(await card.locator('#total').textContent(),'36')
  assert.equal(await card.locator('#position').textContent(),'12 / 12')
  await save(p,engine+'-activity-uk')
  await card.locator('[data-area=dot]').click()
  assert.equal(await card.locator('#position').textContent(),'2 / 2')
  await card.locator('#play').click()
  assert.equal(await card.locator('#position').textContent(),'1 / 2')
  await card.locator('#interval').selectOption('15')
  await card.locator('h1',{hasText:'Моя робота'}).waitFor()
  assert.deepEqual(await p.evaluate(()=>window.calls),[{name:'bos_workspace_activity',arguments:{minutes:15}}])
  const send=(method,params)=>p.evaluate(({method,params})=>document.querySelector('iframe').contentWindow.postMessage({jsonrpc:'2.0',method,params},'*'),{method,params})
  await p.setViewportSize({width:324,height:685})
  await send('ui/notifications/host-context-changed',{locale:'he-IL'})
  await card.locator('html[dir=rtl]').waitFor()
  assert.ok(await card.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await save(p,engine+'-activity-rtl')
  await send('ui/notifications/tool-result',{structuredContent:{...sample,total:37}})
  await card.locator('#content').waitFor({state:'hidden'})
  await send('ui/notifications/host-context-changed',{locale:'en'})
  await send('ui/notifications/tool-result',{structuredContent:{status:'panel_required'}})
  await card.getByText('Open your private bOS workspace and retry.').waitFor()
  await send('ui/notifications/host-context-changed',{locale:'ru'})
  await send('ui/notifications/tool-result',{structuredContent:{...sample,at:sample.at+10,total:0,participants:0,
    places:Object.fromEntries(areas.map(a=>[a,0])),kinds:{navigation:0,committed:0,agent:0,declared:0},recent:[]}})
  await card.getByText('За этот период записей нет.').waitFor()
  await send('ui/resource-teardown',{})
  assert.deepEqual(violations,[])
})

for(const engine of ['chromium','webkit'])test(engine+' · the live card refreshes in place, pauses for replay and stops on lost access',async t=>{
  const b=await browsers[engine].launch(engine==='chromium'?{channel:'chrome',headless:true}:{headless:true})
  t.after(()=>b.close())
  const p=await b.newPage({locale:'en-US',viewport:{width:600,height:620}})
  p.setDefaultTimeout(10500)
  const violations=[]
  p.on('pageerror',e=>violations.push(e.message))
  p.on('request',()=>violations.push('network access'))
  await p.evaluate(s=>{
    window.calls=[];window.resolve=[]
    window.openai={locale:'en',toolOutput:{...s,at:Date.now()},callTool:(name,args)=>{
      window.calls.push({name,args})
      return new Promise(resolve=>window.resolve.push(resolve))
    }}
    let obscured=false
    Object.defineProperty(document,'hidden',{get:()=>obscured})
    window.visibility=value=>{obscured=!value;document.dispatchEvent(new Event('visibilitychange'))}
  },sample)
  await p.setContent(activityMarkup)
  await p.locator('#live[aria-pressed=true]').waitFor()
  await p.locator('[data-area=dot]').click()
  await p.waitForFunction(()=>window.calls.length===1)
  await p.evaluate(s=>window.resolve.shift()({...s,at:Date.now(),total:37,places:{...s.places,dot:7},kinds:{...s.kinds,agent:7}}),sample)
  await p.locator('#total',{hasText:'37'}).waitFor()
  assert.equal(await p.locator('[data-area=dot]').getAttribute('aria-pressed'),'true')
  await p.locator('#play').click()
  await p.locator('#live[aria-pressed=false]').waitFor()
  await p.waitForTimeout(6200)
  assert.deepEqual(await p.evaluate(()=>window.calls),[{name:'bos_workspace_activity',args:{minutes:60}}])
  await p.locator('#live').click()
  await p.waitForFunction(()=>window.calls.length===2)
  await p.evaluate(()=>window.visibility(false))
  await p.evaluate(()=>window.resolve.shift()({status:'panel_required'}))
  assert.equal(await p.locator('#total').textContent(),'37')
  await p.waitForTimeout(6200)
  assert.equal(await p.evaluate(()=>window.calls.length),2)
  await p.evaluate(()=>window.visibility(true))
  await p.waitForFunction(()=>window.calls.length===3)
  await p.evaluate(()=>window.resolve.shift()({status:'panel_required'}))
  await p.locator('#content').waitFor({state:'hidden'})
  await p.getByText('Open your private bOS workspace and retry.').waitFor()
  assert.equal(await p.locator('#live').isVisible(),false)
  // Replayed host state is not a new successful check after access was lost.
  await p.evaluate(s=>dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{toolOutput:s}}})),sample)
  assert.equal(await p.locator('#content').isVisible(),false)
  assert.equal(await p.locator('#live').isVisible(),false)
  assert.deepEqual(violations,[])
})
