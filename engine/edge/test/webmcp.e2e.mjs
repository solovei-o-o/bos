import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {randomBytes} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {office} from './preview.mjs'
import {connect,response} from './dot-client.mjs'
import {definition} from '../dot-events.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const hostOnly='https://chatgpt.com/mcp-events/synthetic_callback_one'
async function capture(p,title){
  if(!process.env.BOS_EVIDENCE||p.isClosed())return
  await mkdir(process.env.BOS_EVIDENCE,{recursive:true})
  await p.screenshot({path:join(process.env.BOS_EVIDENCE,title+'.png'),animations:'disabled'})
}
const call=(p,name,input={})=>p.evaluate(({name,input})=>window.testTools.get(name).execute(input),{name,input})
const send=async(p,text)=>{
  await p.locator('.personal .compose textarea').fill(text)
  await p.locator('.personal .send').click()
  await p.waitForFunction(()=>document.querySelector('.personal .compose textarea')?.value==='')
}
for(const engine of ['chromium','webkit'])test(engine+' · the authenticated Dot chat and 3D share a signed queue and refresh a WebMCP reply without navigation',async t=>{
  const hits=[],issues=[]
  const lab=await office({dot:true,outboundService:async req=>{
    assert.equal(req.url,hostOnly)
    const msg=await req.json()
    if(msg.type==='verification')return Response.json({challenge:msg.challenge})
    hits.push(msg)
    return new Response(null,{status:202})
  }})
  t.after(lab.dispose)
  const rpc=await connect(lab,'owner')
  const s='whsec_'+randomBytes(32).toString('base64')
  const sub=await response(await rpc('events/subscribe',{name:definition.name,arguments:{},cursor:null,
    delivery:{mode:'webhook',url:hostOnly,secret:s}}))
  assert.ok(sub.result?.id)
  const b=await browsers[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
  const pages=[]
  t.after(async()=>{
    try{if(!t.passed)for(const [i,p] of pages.entries())await capture(p,engine+'-sync-error-'+i).catch(()=>{})}
    finally{await b.close()}
  })
  async function open(who,path,locale='en-US'){
    const ctx=await b.newContext({locale,viewport:{width:1290,height:840},reducedMotion:'reduce'})
    const p=await ctx.newPage()
    pages.push(p)
    p.setDefaultTimeout(10500)
    p.on('pageerror',err=>issues.push(err.message))
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(u.origin===lab.urls[who]||u.protocol==='blob:')return r.continue()
      issues.push('Unexpected request '+u.origin)
      return r.abort()
    })
    await p.addInitScript(()=>{
      window.testTools=new Map()
      Object.defineProperty(document,'modelContext',{configurable:true,value:{registerTool(tool,opts){
        window.testTools.set(tool.name,tool)
        opts.signal.addEventListener('abort',()=>{if(window.testTools.get(tool.name)===tool)window.testTools.delete(tool.name)})
      }}})
    })
    await p.goto(lab.urls[who]+path,{waitUntil:'domcontentloaded'})
    await p.waitForFunction(()=>window.testTools.has('bos_dot_inbox'))
    return p
  }
  const p=await open('owner','/crm?view=dot','uk-UA')
  await p.locator('.desk[data-route=dot]').waitFor()
  await p.locator('.bos-channel[data-state=live]').waitFor()
  const scene=await open('owner','/crm?view=space&mode=cloud')
  await scene.locator('[data-cloud=ready]').waitFor()
  const finance=await open('finance','/crm?view=dot','he-IL')
  await send(p,'/test')
  await p.locator('.bos-channel[open] section').waitFor()
  assert.equal((await lab.me('owner')).waiting,0)
  assert.equal(hits.length,0)
  await capture(p,engine+'-sync-check')
  await p.keyboard.press('Escape')
  const start=Date.now()
  await send(p,'Перевір, які завдання чекають рішення команди.')
  await Promise.all([p.locator('[data-signal=delivered]').waitFor(),scene.locator('[data-dot-count="1"]').waitFor()])
  const queued=Date.now()
  assert.equal(hits.length,1)
  assert.deepEqual(Object.keys(hits[0].data).sort(),['at','state'])
  assert.deepEqual((await call(finance,'bos_dot_inbox')).questions,[])
  assert.equal((await call(finance,'bos_workspace_activity')).scope,'mine')
  assert.equal((await call(p,'bos_workspace_activity')).scope,'team')
  await assert.rejects(call(p,'bos_workspace_activity',{minutes:16}))
  await assert.rejects(call(scene,'bos_open_workspace_area',{area:'disallowed'}))
  assert.deepEqual(await call(scene,'bos_open_workspace_area',{area:'dot'}),{area:'dot',visible:true})
  await capture(p,engine+'-sync-queued')
  const inbox=await call(scene,'bos_dot_inbox')
  assert.equal(inbox.questions.length,1)
  const id=inbox.questions[0].id
  assert.ok(!JSON.stringify(hits).includes(id))
  const reply={id,answer:'Готово. Перевір денний план перед стартом.',proposal:{title:'Звірити план',type:'task'}}
  await assert.rejects(call(finance,'bos_dot_reply',reply))
  await assert.rejects(call(scene,'bos_dot_reply',{...reply,approve:true}))
  assert.equal((await lab.me('owner')).waiting,1)
  const before=Date.now()
  const [delivered]=await Promise.all([
    call(scene,'bos_dot_reply',reply),p.locator('.answer').getByText(reply.answer).waitFor(),
    scene.locator('[data-receipt=review]').waitFor()
  ])
  const after=Date.now()
  assert.equal(delivered.delivered,true)
  assert.equal((await lab.me('owner')).waiting,0)
  assert.equal(hits.length,1)
  assert.deepEqual((await call(finance,'bos_dot_inbox')).questions,[])
  assert.equal((await call(scene,'bos_my_work')).tasks.length,0)
  assert.equal((await call(p,'bos_workspace_activity')).kinds.agent,1)
  assert.equal((await call(finance,'bos_workspace_activity')).kinds.agent,0)
  await capture(p,engine+'-sync-reply')
  await capture(scene,engine+'-sync-review')

  // Same seat, same WebGL context, view changes only. Do not send a second
  // request to open a report or return a private thread to the caller.
  const sceneCanvas=await scene.locator('.cw-scene canvas').elementHandle()
  await assert.rejects(call(scene,'bos_open_workspace_area',{area:'dot',lens:'admin'}))
  for(const lens of ['panorama','desk']){
    assert.deepEqual(await call(scene,'bos_open_workspace_area',{area:'plan',lens}),{area:'plan',lens,visible:true})
    assert.equal(await scene.locator('main[data-panorama]').count(),Number(lens==='panorama'))
  }
  await assert.rejects(call(scene,'bos_show_dashboard',{board:'plan',channel:'google'}))
  await assert.rejects(call(scene,'bos_show_dashboard',{board:'traffic',channel:'not-a-source'}))
  await assert.rejects(call(scene,'bos_show_dashboard',{board:'leads',lens:'side'}))
  await assert.rejects(call(scene,'bos_show_room_apps',{area:'dot',url:'https://example.org'}))
  for(const lens of ['front','above','orbit']){
    assert.deepEqual(await call(scene,'bos_show_dashboard',{board:'dot',lens}),{visible:true,board:'dot',lens})
    await scene.locator('[data-graphic=columns][data-lens='+lens+']').waitFor()
    await capture(scene,engine+'-view-'+lens)
  }
  assert.deepEqual(await call(scene,'bos_show_dashboard',{board:'traffic',channel:'google'}),
    {visible:true,board:'traffic',channel:'google',lens:'orbit'})
  await scene.locator('[data-net=google][aria-pressed=true]').waitFor()
  assert.deepEqual(await call(scene,'bos_show_room_thread',{area:'team'}),{area:'team',visible:true})
  const composer=scene.locator('[data-window=thread] textarea')
  await composer.fill('Draft in this room')
  await assert.rejects(call(scene,'bos_show_dashboard',{board:'plan'}))
  await assert.rejects(call(scene,'bos_open_workspace_area',{area:'plan'}))
  assert.equal(await composer.inputValue(),'Draft in this room')
  await scene.locator('[data-window-close]').click()
  await assert.rejects(call(scene,'bos_show_room_apps',{area:'team',app:'calendar'}))
  assert.deepEqual(await call(scene,'bos_show_room_apps',{area:'plan',app:'calendar',lens:'orbit'}),
    {area:'plan',app:'calendar',lens:'orbit',visible:true,mode:'shelf'})
  await scene.locator('[data-lens=orbit] [data-work-app=calendar][data-pointing]').waitFor()
  assert.equal(await scene.locator('[data-terminal-app]').count(),0)
  await scene.locator('[data-window-close]').click()
  assert.deepEqual(await call(scene,'bos_show_room_apps',{area:'plan'}),{area:'plan',visible:true})
  await scene.locator('[data-work-app=calendar]').waitFor()
  await scene.locator('[data-window-close]').click()
  assert.equal(await sceneCanvas.evaluate(c=>c===document.querySelector('.cw-scene canvas')),true)
  assert.equal((await lab.me('owner')).waiting,0)
  assert.equal(hits.length,1)
  await finance.setViewportSize({width:378,height:780})
  await send(finance,'/test')
  await finance.locator('.bos-channel[open] section').waitFor()
  await capture(finance,engine+'-sync-rtl')
  assert.ok(await finance.locator('.bos-channel[open] section').evaluate(n=>n.getBoundingClientRect().left>=0&&n.getBoundingClientRect().right<=innerWidth))
  assert.deepEqual(issues,[])
  t.diagnostic(JSON.stringify({queueAndReceiptMs:queued-start,replyAndReviewMs:after-before,transport:'local fixture, mock ChatGPT receiver'}))
})
