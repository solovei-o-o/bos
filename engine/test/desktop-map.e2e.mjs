import test from 'node:test'
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {fixture,snap} from './service-browser.mjs'
import {desktop} from './desktop-fixture.mjs'

const mapURL='/crm?view=space&mode=cloud&scene=map'
const room=id=>'[data-map-room="'+id+'"]'
const desk=id=>'[data-destination="'+id+'"]'
async function check(p){
  const obstructed=await p.locator('.om-room').evaluateAll(nodes=>nodes.filter(el=>{
    const {x,y,width,height}=el.getBoundingClientRect()
    const hit=document.elementFromPoint(x+width/2,y+height/2)
    return x<-1||x+width>innerWidth+1||y<0||y+height>innerHeight+1||!el.contains(hit)
  }).map(e=>e.dataset.mapRoom))
  assert.deepEqual(obstructed,[])
}
test('WebGL-free office shows the real map and a usable, scoped room. Save without a canvas and recover gracefully.',{timeout:80000},async t=>{
  const {a,owner,staff:p,issues}=await fixture(t,{config:false})
  const request=async title=>{
    const result=await a.query('/api/bos/desk/act',{headers:{cookie:owner.cookie},body:{
      action:'task',title,priority:'normal',due:'2031-02-13',op:randomUUID()}})
    assert.equal(result.status,200)
  }
  await request('TEST launch review')
  await p.setViewportSize({width:1536,height:1024})
  await p.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.toLowerCase().includes('webgl')&&!window.gpuSupported?null:Reflect.apply(original,this,[type,...args])
    }
  })
  const writes=[]
  p.on('request',req=>{
    if(req.method()==='POST'&&new URL(req.url()).pathname==='/api/bos/desk/act')writes.push(req.postDataJSON().action)
  })
  await p.goto(a.origin+'/crm?view=space&mode=cloud&scene=orbit&desk=thread')
  const box=p.locator('.wd-thread textarea')
  await p.locator('[data-map-retry]').waitFor()
  await check(p)
  assert.equal(await p.locator('.om-room').count(),7)
  assert.equal(await p.locator('[data-map-link]').count(),1)
  assert.equal(await p.locator('[data-map-edge=mine] bdi').textContent(),'1')
  await p.locator(room('plan')).click()
  await p.locator('[data-room-link=plan][aria-current]').waitFor()
  const draft='TEST confidential unsent'
  await box.fill(draft)
  await p.locator(room('team')).click()
  await p.locator('[data-room-link=team][aria-current]').waitFor()
  assert.equal(await box.inputValue(),'')
  await p.locator(room('plan')).click()
  await p.waitForFunction(()=>document.querySelector('.wd-thread textarea')?.value==='TEST confidential unsent')
  await p.locator('[data-start-next]').click()
  await p.locator('[data-window=task]').waitFor()
  await p.locator('[data-stage=active]').click()
  await p.locator('[data-commit=active]').click()
  await p.locator('[data-receipt=active]').waitFor()
  assert.equal(await box.inputValue(),draft)
  await p.locator('[data-map-open=dashboards]').click()
  await p.locator('[data-report-table=plan]').waitFor()
  assert.equal(await p.locator('[data-project]').count(),0)
  await p.locator('[data-metric="1"]').click()
  await p.locator('[data-drill=plan]').click()
  await p.locator('.cw-lens').getByText('TEST launch review',{exact:false}).first().waitFor()
  await snap(p,'map-lens')
  await check(p)
  await p.keyboard.press('Escape')
  await p.locator('.cw-lens').waitFor({state:'hidden'})
  await p.locator('[data-map-open=apps]').click()
  await p.locator('[data-item=calendar]').click()
  await p.locator('[data-terminal=calendar]').waitFor()
  await p.locator('[data-terminal-close]').click()
  await p.locator('[data-room-link=plan]').click()
  assert.equal(await box.inputValue(),draft)
  assert.deepEqual(writes,[])
  await snap(p,'map-fallback')
  await p.evaluate(()=>{window.gpuSupported=true})
  await p.locator('[data-map-retry]').click()
  await p.locator('[data-cloud=ready]:not([data-map]) canvas').first().waitFor()
  assert.equal(await box.inputValue(),draft)
  assert.equal(await p.locator('canvas').count(),1)
  assert.equal(await p.locator('.orbit-map').count(),0)
  assert.deepEqual(issues,[])
})

test('Power saving map respects role, explicit selection and accessible navigation on narrow and wide laptops',{timeout:90000},async t=>{
  const {p,a,issues}=await desktop(t,'buyer','apps')
  await p.addInitScript(()=>{
    window.gpuRequests=0
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(type.toLowerCase().includes('webgl'))window.gpuRequests++
      return Reflect.apply(original,this,[type,...args])
    }
  })
  await p.goto(a.origin+mapURL)
  await p.locator(room('traffic')).waitFor()
  assert.deepEqual(await p.locator('.om-room').evaluateAll(nodes=>nodes.map(el=>el.dataset.mapRoom)),['dot','plan','team','traffic','expenses','standards'])
  assert.equal(await p.locator('[data-map-retry]').count(),0)
  assert.equal(await p.locator('[data-map-link]').count(),0)
  for(const [width,height] of [[1536,1024],[1366,768],[1180,720],[870,590],[640,485],[390,740],[1920,1080]]){
    await p.setViewportSize({width,height})
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    await check(p)
  }
  assert.equal(await p.evaluate(()=>window.gpuRequests),0)
  await p.locator(room('traffic')).press('Enter')
  await p.locator('.cw-lens').waitFor()
  await p.keyboard.press('Escape')
  await p.waitForFunction(()=>document.activeElement?.dataset.mapRoom==='traffic')
  await p.keyboard.press('Control+k')
  await p.locator('[data-webdesk=search]').waitFor()
  await p.locator(desk('dashboards')).click()
  await p.locator('[data-report-table=traffic]').waitFor()
  await p.locator('[data-return-world]').click()
  await p.locator('.orbit-settings').click()
  await p.locator('[data-edition-choice=orbit]').click()
  await p.locator('[data-cloud=ready]:not([data-map]) canvas').first().waitFor()
  await p.locator('.orbit-settings').click()
  await p.locator('[data-edition-choice=map]').click()
  await p.locator(room('traffic')).waitFor()
  await p.goto(a.origin+'/crm?view=space&mode=cloud')
  await p.locator(room('traffic')).waitFor()
  assert.equal(await p.evaluate(()=>window.gpuRequests),0)
  assert.deepEqual(issues,[])
})

test('Loss of the graphics device never locks a real dashboard, its selected metric or an underlying thread',{timeout:65000},async t=>{
  const {p,issues}=await desktop(t,'owner','thread')
  const box=p.locator('.wd-thread textarea')
  const draft='TEST words held during graphics recovery'
  await box.fill(draft)
  await p.locator('[data-cloud=ready]').waitFor()
  await p.locator(desk('dashboards')).click()
  await p.locator('[data-metric="2"]').click()
  await p.locator('[data-project=plan]').click()
  await p.locator('[data-window=dashboard] [data-metric="2"][aria-pressed=true]').waitFor()
  await p.locator('.cw-scene canvas').evaluate(el=>el.dispatchEvent(new Event('webglcontextlost',{cancelable:true})))
  await p.locator('.cloud-world[data-map]').waitFor({state:'attached'})
  await p.locator('[data-window=dashboard] [data-metric="1"]').click()
  await p.keyboard.press('Escape')
  await p.locator('[data-report-table=plan] [data-metric="1"][aria-pressed=true]').waitFor()
  await p.locator('[data-room-link=dot]').click()
  await p.locator('[data-map-retry]').waitFor()
  assert.equal(await box.inputValue(),draft)
  await p.locator('[data-map-retry]').click()
  await p.locator('[data-cloud=ready]:not([data-map]) canvas').first().waitFor()
  assert.equal(await box.inputValue(),draft)
  assert.deepEqual(issues,[])
})

test('The web desk defers the engine and keeps a usable map and draft when the 3D download fails',{timeout:65000},async t=>{
  const {a,staff:p,issues}=await fixture(t,{config:false})
  const base=a.origin+'/crm?view=space&mode=cloud&scene='
  const files=[],writes=[]
  p.on('request',req=>{
    const path=new URL(req.url()).pathname
    if(/\/assets\/(?:stage|kit|mount-campus)-.+\.js$/.test(path))files.push(path)
    if(req.method()==='POST'&&path==='/api/bos/desk/act')writes.push(req.method())
  })
  for(const [scene,page,check] of [['map','thread','.om-room'],['orbit','dashboards','[data-report-table]'],
    ['orbit','connectors','[data-item=codex]']]){
    await p.goto(base+scene+'&desk='+page)
    await p.locator(check).first().waitFor()
    assert.equal(await p.locator('canvas').count(),0)
    assert.deepEqual(files,[])
  }
  let unblock,denied=0
  const lost=new Promise(resolve=>{unblock=resolve})
  await p.route('**/assets/stage-*.js',async route=>{
    await lost
    if(denied<3){denied++;await route.abort('connectionreset')}
    else await route.continue()
  })
  const note='QA · final draft'
  const box=p.locator('.wd-thread textarea')
  try{
    await p.locator('[data-room-link=dot]').click()
    await box.fill(note)
    assert.equal(await p.locator('canvas').count(),0)
  }finally{unblock()}
  await p.locator('[data-map-retry]').waitFor()
  assert.equal(denied,3)
  await check(p)
  assert.equal(await box.inputValue(),note)
  await p.locator('[data-map-retry]').click()
  await p.locator('[data-cloud=ready]:not([data-map]) canvas').first().waitFor()
  assert.equal(await box.inputValue(),note)
  assert.equal(await p.locator('canvas').count(),1)
  assert.deepEqual(writes,[])
  assert.deepEqual(issues,[])
})

test('Loading the room alongside a thread never takes the first keystroke or moves the caret',{timeout:65000},async t=>{
  const {p,issues}=await desktop(t,'buyer','apps')
  const box=p.locator('.wd-thread textarea')
  let resume
  const pause=new Promise(done=>{resume=done})
  const request=p.waitForRequest('**/assets/stage-*.js')
  await p.route('**/assets/stage-*.js',async route=>{
    await pause
    await route.continue()
  })
  try{
    await p.locator(desk('thread')).click()
    await request
    await box.fill('QA об’єкт')
    await box.evaluate(el=>{
      el.setSelectionRange(3,3)
      el.addEventListener('blur',()=>el.setAttribute('data-lost-caret','yes'))
    })
    assert.equal(await box.evaluate(el=>document.activeElement===el),true)
    assert.equal(await p.locator('.cw-lens').count(),0)
  }finally{resume()}
  await p.locator('.cw-lens[open] [data-fold]').waitFor({state:'attached'})
  assert.deepEqual(await box.evaluate(el=>[document.activeElement===el,el.dataset.lostCaret??'',el.selectionStart]),[true,'',3])
  await p.keyboard.type('3D ')
  assert.equal(await box.inputValue(),'QA 3D об’єкт')
  assert.deepEqual(issues,[])
})
