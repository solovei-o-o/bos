import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,engine,snap} from './service-browser.mjs'

const choose=(p,scene)=>p.locator('.b3 [data-choose="'+scene+'"]').click()
const select=(p,to)=>p.locator('.b3 [data-dest="'+to+'"]').click()
const act=(p,to)=>p.locator('.b3 [data-action="'+to+'"]').click()
const control=(p,name)=>p.locator('[data-cam="'+name+'"]').click()
const close=async p=>{
  for(let i=0;i<3&&await p.locator('dialog[open]').count();i++)await p.keyboard.press('Escape')
}
const focus=(p,to)=>p.locator('.b3-description[data-focus="'+to+'"]').waitFor()
const observe=async p=>p.evaluate(()=>{
  const gl=WebGL2RenderingContext.prototype,clear=gl.clear
  window.__pictures=0
  const surfaces=new WeakSet()
  window.__surfaces=0
  gl.clear=function(...args){
    if(this.canvas.closest('.b3')&&this.getParameter(this.FRAMEBUFFER_BINDING)===null){
      if(!surfaces.has(this)){surfaces.add(this);window.__surfaces++}
      window.__pictures++
    }
    return clear.apply(this,args)
  }
})
const fit=async p=>{
  await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))))
  const result=await p.evaluate(()=>{
    const b=document.querySelector('.b3'),r=b.getBoundingClientRect()
    const problem=[]
    if(document.documentElement.scrollWidth>innerWidth+1)problem.push('page width')
    const pins=[]
    for(const n of b.querySelectorAll('.b3-stage button, .b3-inspector button,.b3-tools button,.b3-tabs button,.b3-camera button')){
      const a=n.getBoundingClientRect()
      if(!a.width||getComputedStyle(n).visibility==='hidden')continue
      if(a.width<27||a.height<27||a.left<r.left-1||a.right>r.right+1||a.bottom>r.bottom+1)
        problem.push([n.outerHTML.slice(0,60),a.left,a.top,a.right,a.bottom,r.width,r.height])
      if(n.hasAttribute('data-seat')){
        if(pins.some(x=>Math.min(x.right,a.right)-Math.max(x.left,a.left)>2&&Math.min(x.bottom,a.bottom)-Math.max(x.top,a.top)>2))problem.push(['overlap',n.dataset.dest])
        pins.push(a)
      }
    }
    if(pins.length!==7)problem.push('pin count '+pins.length)
    return problem
  })
  assert.deepEqual(result,[])
}
const ready=async(p,scene)=>{
  const zone=p.locator('.b3[data-scene="'+scene+'"]')
  await zone.locator('canvas[data-calls],.b3-list').first().waitFor({timeout:16000})
  await p.waitForFunction(()=>document.querySelector('.b3')?.dataset.view!=='opening')
  const data=await zone.evaluate(el=>({view:el.dataset.view,scene:el.dataset.scene,
    dims:[el.clientWidth,el.clientHeight],...el.querySelector('canvas')?.dataset}))
  console.log(JSON.stringify(data))
  assert.equal(data.view,'visible')
  assert.ok(Number(data.triangles)>3000&&Number(data.triangles)<219000&&Number(data.calls)<86)
  assert.equal(await zone.locator('[data-seat]').count(),7)
  await fit(p)
}
const enter=async(p,a,member)=>{
  await p.goto(a.origin+'/crm')
  await p.locator('input[name=login]').fill(member.credentials.email)
  await p.locator('input[name=password]').fill(member.credentials.password)
  await p.locator('.sign-in-submit').click()
  await p.locator('[data-page=overview] .ym-page-heading').waitFor()
  await close(p)
}
const language=async(p,lang)=>{
  await p.locator('.ya-locale select').first().selectOption(lang)
  await p.locator('html[lang="'+lang+'"]').waitFor({state:'attached'})
}
const graph=p=>p.locator('.b3 canvas')
test('Repeated switches reuse the graphics context and release the final surface after leaving 3D',{timeout:105000},async t=>{
  const {staff:p,issues}=await fixture(t)
  await observe(p)
  await p.locator('[data-bos=workspace-3d]').click()
  const surface=p.locator('.b3 canvas[data-calls]')
  await surface.waitFor()
  await p.evaluate(()=>{
    const canvas=document.querySelector('.b3 canvas')
    window.__lost=0
    canvas.addEventListener('webglcontextlost',()=>window.__lost++)
  })
  for(let i=0;i<24;i++){
    if(i===8)await p.setViewportSize({width:393,height:835})
    if(i===16)await p.setViewportSize({width:1384,height:928})
    const scene=i%2?'workspace':'core'
    await choose(p,scene)
    await p.locator('.b3[data-scene="'+scene+'"][data-view=visible] canvas[data-calls]').waitFor()
    assert.equal(await surface.count(),1)
    const vertices=Number(await surface.getAttribute('data-triangles'))
    assert.ok(scene==='core'?vertices>3000&&vertices<100000:vertices>100000)
  }
  assert.equal(await p.evaluate(()=>window.__surfaces),1)
  assert.equal(await p.evaluate(()=>window.__lost),0)
  await control(p,'list')
  await p.locator('.b3-list').waitFor()
  await p.waitForFunction(()=>window.__lost===1,undefined,{timeout:12000})
  assert.equal(await surface.count(),0)
  assert.deepEqual(issues,[])
})

test('Core and Workspace share real navigation. Rendering is lazy, bounded, pausable and recoverable',{timeout:125000},async t=>{
  const {staff:p,issues}=await fixture(t)
  try{
    const stages=()=>p.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.includes('/assets/stage-')).length)
    assert.equal(await stages(),0)
    await observe(p)
    const start=Date.now()
    await p.locator('[data-bos=workspace-3d]').click()
    await ready(p,'workspace')
    console.log('First paint and layout, ms',Date.now()-start)
    await snap(p,'office')
    const watch=()=>p.evaluate(()=>window.__pictures)
    const before=await watch()
    await p.waitForTimeout(1280)
    const fps=((await watch())-before)/1.28
    console.log('App renders / s',fps)
    assert.ok(fps>0&&fps<62)
    await control(p,'motion')
    await p.waitForTimeout(250)
    // The stopped office still updates its real wall clock on a minute boundary.
    // Sample animation strictly between ticks so it must draw exactly zero frames.
    await p.waitForFunction(()=>Date.now()%60000>150&&Date.now()%60000<59200)
    const at=await watch()
    await p.waitForTimeout(230)
    assert.equal(await watch(),at)
    await control(p,'motion')
    assert.equal(await stages(),1)
    await act(p,'guide')
    await focus(p,'overview')
    await p.locator('[data-step="1"]').click()
    await focus(p,'plan')
    await p.locator('[data-end=tour]').click()
    await focus(p,'assistant')
    const stage=p.locator('.b3-stage')
    await stage.focus()
    await p.keyboard.press(']')
    await focus(p,'plan')
    await p.keyboard.press('ArrowRight')
    await p.waitForFunction(()=>Number(document.querySelector('.b3 canvas').dataset.orbit)>.77)
    await p.keyboard.press('=')
    await p.waitForFunction(()=>Number(document.querySelector('.b3 canvas').dataset.zoom)>1.15)
    await p.keyboard.press('Home')
    await p.waitForFunction(()=>document.querySelector('.b3 canvas').dataset.orbit==='0.492')
    const r=await graph(p).boundingBox()
    await select(p,'assistant')
    await p.locator('.ym-messenger-window[open]').waitFor()
    await close(p)
    await p.locator('.ym-messenger-window[open]').waitFor({state:'hidden'})
    // Select the task board via raycast without using its HTML label.
    await p.mouse.click(r.x+.404*r.width,r.y+.319*r.height)
    await focus(p,'plan')
    await control(p,'tilt')
    await p.waitForTimeout(445)
    await control(p,'home')
    await p.waitForTimeout(474)
    await p.mouse.move(r.x+r.width*.16,r.y+52)
    await p.mouse.down()
    await p.mouse.move(r.x+r.width*.58,r.y+136,{steps:18})
    await p.mouse.up()
    await focus(p,'plan')
    await p.waitForFunction(()=>Number(document.querySelector('.b3 canvas').dataset.orbit)<0)
    await control(p,'home')
    await p.waitForFunction(()=>document.querySelector('.b3 canvas').dataset.orbit==='0.492')
    await control(p,'expand')
    await p.locator('.b3[data-expanded]').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('.b3:not([data-expanded])').waitFor()
    await fit(p)
    await snap(p,'tasks')
    await select(p,'calendar')
    await focus(p,'calendar')
    const originalCanvas=await graph(p).elementHandle()
    await act(p,'calendar')
    await p.locator('[data-page=calendar][data-docked]').waitFor()
    assert.equal(await graph(p).count(),1)
    assert.equal(await originalCanvas.evaluate(c=>c.isConnected),true)
    await snap(p,'dock')
    await p.goBack()
    await ready(p,'workspace')
    await choose(p,'core')
    await ready(p,'core')
    await snap(p,'core')
    await select(p,'service')
    await focus(p,'service')
    await p.waitForTimeout(1450)
    await snap(p,'crm')
    await p.setViewportSize({width:393,height:844})
    await fit(p)
    await snap(p,'core-sm')
    await act(p,'service')
    await p.locator('[data-bs=staff]').waitFor()
    await p.setViewportSize({width:1280,height:880})
    await p.locator('[data-bos=suite]:visible').click()
    await p.locator('[data-bos=core-3d]').click()
    await ready(p,'core')
    await select(p,'connect')
    await act(p,'suite')
    await p.locator('.bc-pane [data-connector]').first().waitFor()
    assert.ok(await p.locator('[data-connector=google]').evaluate(b=>b.getBoundingClientRect().top>25&&b.getBoundingClientRect().top<innerHeight))
    await p.locator('[data-bos=core-3d]').click()
    await ready(p,'core')
    await choose(p,'workspace')
    await ready(p,'workspace')
    await select(p,'plan')
    await act(p,'ask')
    await p.locator('.ym-messenger-window[open] .aj-compose,.ym-messenger-window[open] .aj-thread,.ym-messenger-window[open] .or-first').first().waitFor()
    await snap(p,'map-chat')
    await close(p)
    await graph(p).evaluate(canvas=>canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await p.locator('.b3-list [data-row=calendar]').click()
    await focus(p,'calendar')
    assert.equal(await graph(p).count(),0)
    await control(p,'list')
    await ready(p,'workspace')
    await control(p,'list')
    await p.locator('[data-row=plan]').click()
    await act(p,'plan')
    await p.locator('.ym[data-page=plan]').waitFor()
    assert.deepEqual(issues,[])
  }catch(e){await snap(p,'3d-fail');throw e}
})

test('Finance on a touch screen sees only its own stations and actions. Reduced motion, RTL, no GPU',{timeout:115000},async t=>{
  const {a,client:p,member,issues}=await fixture(t,{mobile:true,config:false})
  try{
    const finance=await member('finance','FinanceSpace')
    const result=await a.query('/api/bos/core?space',{headers:{cookie:finance.cookie}})
    for(const prop of ['counts','configured','activity','configs'])assert.equal(result.data[prop],undefined)
    assert.equal(result.status,200)
    assert.equal(result.data.owner,false)
    await p.emulateMedia({reducedMotion:'reduce'})
    await enter(p,a,finance)
    await p.locator('[data-bos=workspace-3d]').tap()
    await ready(p,'workspace')
    await snap(p,'office-sm')
    await p.locator('[data-action=guide]').tap()
    await focus(p,'overview')
    await p.locator('[data-end=tour]').tap()
    await focus(p,'assistant')
    assert.equal(await p.locator('[data-cam=motion]').count(),0)
    await p.locator('[data-dest=finance]').tap()
    await focus(p,'finance')
    await p.locator('[data-cam=focus]').tap()
    await p.waitForFunction(()=>Number(document.querySelector('.b3 canvas').dataset.zoom)>1.9)
    await control(p,'home')
    await p.waitForFunction(()=>Number(document.querySelector('.b3 canvas').dataset.zoom)===1)
    await fit(p)
    await choose(p,'core')
    await ready(p,'core')
    for(const [width,lang] of [[320,'he'],[375,'ru'],[430,'en'],[390,'uk']]){
      await language(p,lang)
      await p.setViewportSize({width,height:Math.max(658,width*2)})
      await fit(p)
      assert.equal(await p.locator('.b3 [data-dest=traffic],.b3 [data-dest=trading],.b3 [data-dest=service]').count(),0)
      await p.locator('.b3 [data-dest=profile]').tap()
      await focus(p,'profile')
      assert.equal(await p.locator('.b3 [data-action=rights],.b3 [data-action=accounts]').count(),0)
      if(lang==='he')await snap(p,'hebrew')
    }
    await control(p,'close')
    await p.locator('[data-bos=core-3d]').waitFor()
    await p.evaluate(()=>{
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(kind,...args){
        if(kind==='webgl2')return null
        return get.call(this,kind,...args)
      }
    })
    await p.locator('[data-bos=core-3d]').tap()
    await p.locator('[data-row=finance]').tap()
    await snap(p,'2d')
    assert.equal(await p.locator('.b3 [data-action="finance-ledger"]').count(),1)
    await act(p,'finance-ledger')
    await p.locator('[data-page=finance] .bosfin-forecast').waitFor()
    await p.goBack()
    await p.locator('[data-row=finance]').tap()
    await act(p,'finance')
    await p.locator('[data-page=finance]').waitFor()
    assert.equal(await p.locator('.bosfin-forecast').count(),0)
    assert.deepEqual(issues,[])
  }catch(e){await snap(p,'3d-touch-fail');throw e}
})
