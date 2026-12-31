import test from 'node:test'
import assert from 'node:assert/strict'
import {desktop} from './desktop-fixture.mjs'
import {snap} from './service-browser.mjs'

// Simulate browser registration, NOT a connected external agent. Everything
// behind the document binding runs against a fresh, real local HTTPS office.
async function register(t,role){
  const desk=await desktop(t,role,'apps')
  const {p,base}=desk
  let changes=0
  p.on('request',req=>{
    if(/\/(act|crew|crew-join|frontier|clients)$/.test(new URL(req.url()).pathname)&&req.postDataJSON()?.action)changes++
  })
  await p.addInitScript(()=>{
    window.inventory=new Map()
    const open=window.inventory
    window.registered=0
    Object.defineProperty(document,'modelContext',{configurable:true,value:{
      registerTool:async(tool,{signal})=>{
        await Promise.resolve()
        open.set(tool.name,tool)
        signal.addEventListener('abort',()=>{if(open.get(tool.name)===tool)open.delete(tool.name)})
      },
      waitForToolsUntil:async promise=>{await promise;window.registered=open.size}
    }})
  })
  await p.goto(base+'&desk=mcp')
  await p.waitForFunction(()=>window.registered===8)
  const call=(name,input={})=>p.evaluate(({name,input})=>window.inventory.get(name).execute(input),{name,input})
  const open=input=>call('bos_open_panel',input)
  return {...desk,changes:()=>changes,open,call}
}
test('Browser to desk to 3D with scoped panels and no implicit writes',{timeout:115000},async t=>{
  const {p,changes,call,open,issues}=await register(t,'owner')
  const catalog=await call('bos_web_catalog')
  assert.equal(catalog.apps.length,69)
  assert.ok(catalog.apps.find(a=>a.id==='calendar'))
  assert.ok(catalog.apps.every(a=>Object.keys(a).sort().join()==='area,id'))
  assert.equal(/@|https?:|example\.|cookie|Bearer|token/i.test(JSON.stringify(catalog)),false)
  assert.deepEqual(catalog.modules.flatMap(m=>m.apps).sort(),catalog.apps.map(a=>a.id).sort())
  assert.equal(catalog.workflows.length,26)
  assert.deepEqual(catalog.workflows.find(f=>f.id==='delegate').steps,['accessMap','agentHub','plan'])
  assert.deepEqual(catalog.workflows.find(f=>f.id==='trial').steps,['processStudio','erp','plan'])
  assert.deepEqual(new Set(catalog.workflows.flatMap(f=>f.steps)),new Set(catalog.apps.map(a=>a.id)))
  assert.deepEqual(catalog.workflows.find(f=>f.id==='campaign').steps,['campaigns','traffic','quality','adTasks'])
  for(const payload of [{panel:'thread',workflow:'daily'},{panel:'apps',workflow:'hidden'},{panel:'apps',workflow:'daily',app:'chat'}])
    await assert.rejects(open(payload))
  assert.deepEqual(await open({panel:'apps',workflow:'campaign'}),{visible:true,panel:'apps',workflow:'campaign',preview:true})
  await p.locator('[data-selected-flow=campaign]').waitFor()
  await p.locator('[data-flow-close]').click()
  const result=await call('bos_my_work')
  assert.equal(result.role,'owner')
  assert.equal(result.tasks.length,0)
  await p.locator('.wd-webtools summary').click()
  assert.equal(await p.locator('.wd-webtools code').count(),8)
  await snap(p,'webmcp')
  for(const payload of [{},{panel:'apps',url:'https://example.test'},{panel:'foo'},{panel:'thread',text:'Hi'},{panel:'apps',app:'../x'},{panel:'apps',app:'does-not-exist'},
    {panel:'mcp',client:'browser'},{panel:'dashboards',client:'hermes'},{panel:'thread',board:'dot'},{panel:'dashboards',board:'dot',channel:'meta'}])await assert.rejects(open(payload))
  for(const client of catalog.clients){
    assert.deepEqual(await open({panel:'mcp',client}),{panel:'mcp',client,visible:true})
    await p.locator('[data-setup-agent="'+client+'"]').waitFor()
  }
  assert.ok((await open({panel:'connectors'})).visible)
  assert.ok((await open({panel:'apps',app:'calendar'})).visible)
  assert.equal(await p.locator('.wd-row').count(),1)
  await open({panel:'thread',area:'traffic'})
  const input=p.locator('.wd-thread textarea')
  await input.fill('My draft may never be displaced')
  await assert.rejects(open({panel:'dashboards',board:'plan'}))
  assert.equal(await input.inputValue(),'My draft may never be displaced')
  await input.fill('')
  assert.equal(catalog.overview,true)
  assert.deepEqual(await open({panel:'dashboards',board:'overview'}),{panel:'dashboards',board:'overview',visible:true})
  await p.locator('[data-overview-row=plan] [data-entry="2"]').waitFor()
  await assert.rejects(call('bos_show_dashboard',{board:'overview'}))
  await open({panel:'dashboards',board:'traffic',channel:'google'})
  assert.equal((await call('bos_my_work',{view:'traffic',channel:'google'})).channel,'google')
  assert.ok((await call('bos_show_dashboard',{board:'plan',lens:'above'})).visible)
  await p.locator('[data-window=dashboard][open] [data-report=plan]').waitFor()
  await open({panel:'search'})
  await p.locator('.wd-query input').fill('Hidden input')
  await assert.rejects(open({panel:'connectors'}))
  await p.locator('.wd-query input').fill('')
  // A just-opened desk may still be recording its navigation when the user
  // signs out. Delay the real request and verify logout does not race it.
  let settled=false,afterNavigation=false
  const started=Promise.withResolvers()
  await p.route('**/api/bos/work',async route=>{
    const data=route.request().postDataJSON()
    if(data?.action==='record'&&data?.event==='planning.open'){
      started.resolve()
      await new Promise(resolve=>setTimeout(resolve,300))
    }
    await route.fallback()
  })
  p.on('response',response=>{
    if(response.url().endsWith('/api/bos/work')&&response.request().postDataJSON()?.event==='planning.open'&&response.ok())settled=true
    if(response.url().endsWith('/api/leadgen/auth/logout'))afterNavigation=settled
  })
  await call('bos_open_workspace_area',{area:'plan'})
  await p.locator('[data-list=plan]').waitFor()
  await Promise.race([started.promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('navigation not reported')),3000))])
  await open({panel:'apps'})
  assert.equal(changes(),0)
  await p.evaluate(()=>{window.savedTool=window.inventory.get('bos_web_catalog')})
  await p.locator('.wd-leave').click()
  await p.locator('input[name=login]').waitFor()
  await assert.rejects(p.evaluate(()=>window.savedTool.execute({})))
  assert.equal(afterNavigation,true)
  assert.deepEqual(issues,[])
})
test('Buyer browser tools hide other channels, owner connectors and inaccessible dashboards',{timeout:60000},async t=>{
  const {p,issues,open,call,changes}=await register(t,'buyer')
  const catalog=await call('bos_web_catalog')
  assert.deepEqual(catalog.channels,['meta'])
  assert.ok(!catalog.boards.includes('finance')&&!catalog.boards.includes('leads'))
  assert.ok(catalog.workflows.some(f=>f.id==='campaign'))
  assert.ok(!catalog.workflows.some(f=>f.id==='close'))
  await assert.rejects(open({panel:'apps',workflow:'close'}))
  const schema=await p.evaluate(()=>window.inventory.get('bos_my_work').inputSchema.properties)
  assert.deepEqual(schema.channel.enum,['meta'])
  assert.ok(!schema.view.enum.includes('finance')&&!schema.view.enum.includes('leads'))
  assert.ok(!schema.currency)
  for(const data of [{panel:'thread',area:'leads'},{panel:'dashboards',board:'finance'},
    {panel:'apps',app:'channels'},{panel:'dashboards',board:'traffic',channel:'google'}])await assert.rejects(open(data))
  await assert.rejects(call('bos_my_work',{view:'leads'}))
  await assert.rejects(call('bos_my_work',{view:'traffic',channel:'google'}))
  assert.equal((await call('bos_my_work',{view:'traffic'})).channel,'meta')
  await open({panel:'dashboards',board:'overview'})
  assert.equal(await p.locator('[data-overview-row=finance],[data-overview-row=leads]').count(),0)
  assert.deepEqual(await p.locator('[data-overview] option').evaluateAll(ns=>ns.map(n=>n.value)),['meta'])
  assert.ok((await open({panel:'connectors'})).visible)
  assert.equal(await p.locator('.wd-row').count(),4)
  assert.equal(changes(),0)
  assert.deepEqual(issues,[])
})

test('The browser agent can change a projection without access to the private composer',{timeout:85000},async t=>{
  const {p,call,open,issues,changes}=await register(t,'buyer')
  const project=input=>call('bos_show_dashboard',{board:'traffic',beside:true,...input})
  await assert.rejects(project({}))
  await open({panel:'thread',area:'traffic'})
  const draft='Private QA note 52409'
  const field=p.locator('.wd-thread textarea')
  await p.locator('[data-project-thread=traffic]').waitFor()
  await field.fill(draft)
  await assert.rejects(project({board:'finance'}))
  await assert.rejects(project({channel:'google'}))
  await assert.rejects(project({beside:'yes'}))
  await assert.rejects(project({board:'leads',channel:'google'}))
  await assert.rejects(project({text:'Send this instead'}))
  await assert.rejects(project({beside:false}))
  assert.equal(await p.locator('[data-thread-projection]').count(),0)
  for(const lens of ['orbit','above','front']){
    assert.deepEqual(await project({lens}),{visible:true,beside:true,board:'traffic',channel:'meta',lens})
    await p.locator('[data-thread-projection=traffic] [data-perspective='+lens+'][aria-pressed=true]').waitFor()
    assert.equal(await field.inputValue(),draft)
    assert.equal(await p.locator('canvas').count(),1)
  }
  assert.deepEqual(await project({board:'plan'}),{visible:true,beside:true,board:'plan',lens:'orbit'})
  assert.equal(await field.inputValue(),draft)
  await p.setViewportSize({width:860,height:850})
  assert.deepEqual(await project({board:'plan'}),{visible:true,beside:true,board:'plan',lens:'orbit'})
  assert.equal(await field.inputValue(),draft)
  await p.setViewportSize({width:819,height:850})
  await p.locator('[data-thread-projection]').waitFor({state:'detached'})
  await assert.rejects(project({}))
  assert.equal(await field.inputValue(),draft)
  assert.equal(changes(),0)
  assert.deepEqual(issues,[])
})

test('The guide can point to an exact shelf object without launching it or displacing the thread',{timeout:94000},async t=>{
  const {p,call,open,issues,changes}=await register(t,'buyer')
  const guide=input=>call('bos_show_room_apps',input)
  const {apps}=await call('bos_web_catalog')
  const later=apps.find((a,i)=>apps.slice(0,i).filter(v=>v.area===a.area).length>4)
  assert.ok(later)
  const lens='above'
  const {id:app,area}=later
  const notes='QA · keep this draft and this exact thread'
  const field=p.locator('.wd-thread textarea')
  const back=async()=>{
    assert.equal(await p.locator('[data-terminal-app]').count(),0)
    await p.keyboard.press('Escape')
    await field.waitFor()
    assert.equal(await field.inputValue(),notes)
    assert.equal(await p.locator('canvas:visible').count(),1)
  }
  await open({panel:'thread',area:'traffic'})
  await field.fill(notes)
  for(const payload of [{area:'leads',app:'leads'},{app,area:'invisible'},{area,app:app+'/x'},{app,area,lens:'sideways'},
    {area:'team',app:'calendar'},{area,app,action:'open'},{area,lens},{area,app:null},{area,app:[]}]){
    await assert.rejects(guide(payload))
  }
  assert.equal(await field.inputValue(),notes)
  assert.deepEqual(await guide({area,app,lens}),{area,app,visible:true,mode:'shelf',lens})
  await p.locator('[data-lens=above] [data-work-app="'+app+'"][data-pointing][data-selected]').waitFor()
  assert.equal(await p.locator('[data-work-app]:focus').count(),0)
  await snap(p,'shelf-guide')
  await back()
  await p.emulateMedia({reducedMotion:'reduce'})
  assert.deepEqual(await guide({area:'plan',app:'calendar'}),{area:'plan',app:'calendar',visible:true,mode:'shelf',lens:'front'})
  await back()
  await p.setViewportSize({width:560,height:651})
  assert.deepEqual(await guide({area,app}),{area,app,visible:true,mode:'list'})
  const hit=p.locator('[data-work-app="'+app+'"][data-guide]')
  await hit.waitFor()
  assert.ok(await hit.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}))
  await snap(p,'shelf-list')
  await p.keyboard.press('Escape')
  assert.equal(await field.inputValue(),notes)
  assert.equal(changes(),0)
  assert.deepEqual(issues,[])
})
