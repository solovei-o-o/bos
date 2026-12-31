import {strict as assert} from 'node:assert'
import {fixture,engine} from './service-browser.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import {stats} from './workload.mjs'
const jobs=[]
try{
 const {staff:p,issues}=await fixture({after:fn=>jobs.push(fn)})
 const requestCount=()=>p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/assets/stage-')).length)
 assert.equal(await requestCount(),0)
 await p.evaluate(()=>{
  const gl=WebGL2RenderingContext.prototype,clear=gl.clear
  window.paintStats={last:0,frames:0,created:0,lost:0}
  gl.clear=function(...args){
   if(this.canvas.closest('.b3')&&this.getParameter(this.FRAMEBUFFER_BINDING)===null){
    if(!this.canvas.hasAttribute('data-qa-count')){
      window.paintStats.created++
      this.canvas.setAttribute('data-qa-count','yes')
      this.canvas.addEventListener('webglcontextlost',()=>window.paintStats.lost++)
    }
    window.paintStats.last=performance.now()
    window.paintStats.frames++
   }
   return clear.apply(this,args)
  }
 })
 const frames=()=>p.evaluate(()=>window.paintStats.frames)
 const ready=async name=>{
   await p.locator('.b3[data-scene="'+name+'"][data-view=visible] canvas[data-calls]').waitFor({timeout:16000})
   const snap=await p.evaluate(()=>{
     const c=document.querySelector('.b3 canvas')
     return {calls:+c.dataset.calls,width:c.width,height:c.height,triangles:+c.dataset.triangles,
       count:document.querySelectorAll('.b3 canvas').length,contexts:window.paintStats.created,lost:window.paintStats.lost}
   })
   assert.equal(snap.count,1)
   assert.ok(snap.calls>0&&snap.calls<90)
   assert.ok(snap.triangles>10000&&snap.triangles<220000)
   return snap
 }
 const begin=performance.now()
 await p.locator('[data-bos=workspace-3d]').click()
 const cold=await ready('workspace')
 const initial=Math.round(performance.now()-begin)
 console.log(JSON.stringify({engine,cold,initial,reference:'first click to canvas and named draw counters'}))
 const power=async name=>{
   const before=await frames(),start=performance.now()
   await delay(5000)
   const measured=await frames(),elapsed=performance.now()-start
   const fps=Math.round((measured-before)*10000/elapsed)/10
   console.log(JSON.stringify({engine,name,frames:measured-before,fps,seconds:5}))
   assert.ok(fps>=3&&fps<=34)
   await delay(57800)
   const later=await frames()
   await delay(7200)
   const quiet=await frames()-later
   // A stopped office clock may repaint once on a new wall minute.
   console.log(JSON.stringify({engine,name,quiet,windowMs:7200,afterMs:62800}))
   assert.ok(quiet<=(name==='workspace'?1:0))
   const base=await frames()
   await p.locator('[data-cam=left]').click()
   await p.waitForFunction(b=>window.paintStats.frames>b+4,base,{timeout:3800})
   await p.locator('[data-cam=home]').click()
 }
 await power('workspace')
 await p.locator('[data-choose=core]').click()
 console.log(JSON.stringify({engine,second:await ready('core')}))
 await power('core')
 const times=[]
 for(let i=0;i<16;i++){
   const next=i%2?'core':'workspace',at=performance.now()
   if(i===4)await p.setViewportSize({width:393,height:835})
   if(i===10)await p.setViewportSize({width:1280,height:800})
   await p.locator('[data-choose="'+next+'"]').click()
   await ready(next)
   times.push(performance.now()-at)
 }
 assert.equal(await requestCount(),1)
 await p.emulateMedia({reducedMotion:'reduce'})
 await delay(1000)
 const low=await frames()
 await delay(1500)
 assert.equal(await frames(),low)
 const state=await p.evaluate(()=>({created:window.paintStats.created,lost:window.paintStats.lost,canvas:document.querySelectorAll('.b3 canvas').length,live:document.querySelector('.b3 canvas')?.isConnected}))
 console.log(JSON.stringify({engine,switching:stats(times),...state,sceneLoads:await requestCount(),reducedMotionFrames:0}))
 assert.equal(state.created,1)
 assert.equal(state.lost,0)
 assert.equal(state.canvas,1)
 assert.ok(state.live)
 assert.deepEqual(issues,[])
}finally{while(jobs.length)await jobs.pop()()}
