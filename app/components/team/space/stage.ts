import * as T from 'three'
import {Art} from './kit'
import {satellites,type Orbit} from './crew'
import {office} from './office'
import {core} from './core'
import type {SceneName,Shape,World} from './layout'

export type Action='left'|'right'|'up'|'down'|'in'|'out'|'home'|'focus'|'guide'|'tilt'
export type Stage={
  control:(action:Action)=>void
  select:(id:number)=>void
  mission:(m:import('./pilot').Mission)=>void
  motion:(enabled:boolean)=>void
  crew:(list:Orbit[])=>void
  progress:(fraction:number)=>void
  release:(discard?:boolean)=>void
}
type Start={
  host:HTMLElement
  scene:SceneName
  shapes:Shape[]
  focus:number
  move:boolean
  pick:(id:number)=>void
  talk:()=>void
  partner:(i:number)=>void
  menu:(i:number,x:number,y:number)=>void
  broken:()=>void
  ready:()=>void
}
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(v,b))
type Label={el:HTMLElement;x:number;y:number;width:number;height:number;id:number}
const angles={left:-.34,right:.34,up:.124,down:-.124}

// Place focusable HTML pins over the scene. Tight views use the same accessible
// text and a compact icon. Read dimensions only after a resize or locale change.
function pins(host:HTMLElement,world:World,office:boolean){
  const labels=Array.from(host.querySelectorAll<HTMLElement>('[data-seat]')).map(el=>({
    el,x:0,y:0,width:0,height:0,id:Number(el.dataset.seat)
  }))
  const v=new T.Vector3()
  function measure(){
    for(const p of labels){p.width=p.el.offsetWidth;p.height=p.el.offsetHeight}
  }
  measure()
  const draw=(camera:T.Camera,width:number,height:number,seat:number,zoom:number)=>{
    const taken:Label[]=[]
    for(const p of labels){
      const focus=p.id===seat
      const tip=world.spots[p.id].tip
      const front=office&&p.id>0&&tip[2]*camera.matrixWorld.elements[10]>.19
      v.set(...tip)
      if(front)v.set(tip[0],-.24,tip[2]>0?4.674:-4.674)
      v.project(camera)
      const fits=Math.abs(v.x)<1.047&&Math.abs(v.y)<1.165
      const on=focus||zoom<=1.11||fits
      if(p.el.style.visibility!==(on?'visible':'hidden'))p.el.style.visibility=on?'visible':'hidden'
      if(!on)continue
      const margin=p.width*.5+5,offset=p.height*.5+4
      p.x=clamp((v.x+1)*width/2,margin,width-margin)
      const gap=front?p.height*.41:p.id===0&&office&&width<660?-p.height*.671:-p.height*.28
      p.y=clamp((1-v.y)*height/2+gap,offset,height-offset)
    }
    for(let i=-1;i<labels.length;i++){
      if(i===seat)continue
      const p=labels[i===-1?seat:i]
      if(!p||p.el.style.visibility!=='visible')continue
      const {width:w,height:h,x,y}=p
      const shifts=[[0,0],[0,-1],[0,1],[-.94,0],[.94,0],[0,-2],[0,2],[-1,1],[1,1],[-1,-1],[1,-1]]
      for(const [sx,sy] of shifts){
        const u=clamp(x+sx*(w+6),w*.5+4,width-w*.5-4)
        const q=clamp(y+sy*(h+6),h*.5+4,height-h*.5-4)
        if(!taken.some(o=>Math.abs(o.x-u)<(o.width+w)/2+4&&Math.abs(o.y-q)<(o.height+h)/2+4)){
          p.x=u;p.y=q;break
        }
      }
      taken.push(p)
      const transform='translate3d('+Math.round(p.x-w/2)+'px,'+Math.round(p.y-h/2)+'px,0)'
      if(p.el.style.transform!==transform)p.el.style.transform=transform
    }
  }
  return {measure,draw,labels}
}
// A burst of scene switches can exhaust WebKit's WebGL quota before it
// retires detached canvases. Keep at most one cleared surface for a handoff.
function createSurface(){
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true')
  const context=canvas.getContext('webgl2',{alpha:true,powerPreference:'low-power',antialias:true})
  if(!context)throw new Error('graphics')
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true})
  return {canvas,context,renderer}
}
type Surface=ReturnType<typeof createSurface>
let idle:{gpu:Surface;timer:number}|undefined
function destroySurface({context,renderer}:Surface){
  renderer.dispose()
  if(!context.isContextLost())context.getExtension('WEBGL_lose_context')?.loseContext()
}
function acquireSurface(){
  if(idle){
    const {gpu,timer}=idle
    idle=undefined
    window.clearTimeout(timer)
    if(!gpu.context.isContextLost())return gpu
    destroySurface(gpu)
  }
  return createSurface()
}
function retireSurface(gpu:Surface){
  const {canvas,context,renderer}=gpu
  if(idle||context.isContextLost()){destroySurface(gpu);return}
  renderer.renderLists.dispose()
  renderer.resetState()
  renderer.setDrawingBufferSize(1,1,1)
  renderer.clear()
  for(const attr of ['drag','zoom','orbit','calls','triangles'])delete canvas.dataset[attr]
  const timer=window.setTimeout(()=>{
    if(idle?.gpu!==gpu)return
    idle=undefined
    destroySurface(gpu)
  },3000)
  idle={gpu,timer}
}
export function mount(options:Start):Stage{
  const {host,scene,shapes,pick,broken,ready}=options
  const gpu=acquireSurface(),{canvas,renderer}=gpu
  const officeMode=scene==='workspace'
  const graph=new T.Scene(),art=new Art(graph)
  const stop=new AbortController(),signal=stop.signal
  const camera=new T.OrthographicCamera(-9,9,7,-7,.4,72)
  let timer=0,frame=0,dead=false,observer:ResizeObserver|undefined,inView:IntersectionObserver|undefined
  const release=(discard=false)=>{
    if(dead)return
    dead=true;stop.abort();cancelAnimationFrame(frame);clearTimeout(timer)
    observer?.disconnect();inView?.disconnect()
    canvas.remove();art.dispose();graph.clear()
    if(discard)destroySurface(gpu)
    else retireSurface(gpu)
  }
  try{
    const world=(officeMode?office:core)(art,shapes)
    const fleet=satellites(art,world,officeMode)
    const markers=pins(host,world,officeMode)
    const surface=host.closest<HTMLElement>('.b3')
    const caption=host.querySelector<HTMLElement>('[data-track-cursor]')
    const spot=new T.Vector3()
    const pointers=new Map<number,{x:number;y:number}>()
    const ray=new T.Raycaster(),cursor=new T.Vector2()
    const next=new T.Vector3(),move=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),center=new T.Vector3()
    const noMotion=matchMedia('(prefers-reduced-motion: reduce)')
    let moving=options.move,focus=options.focus
    let yaw=world.at,elevation=world.slope,zoom=1,wantYaw=yaw,wantSlope=elevation,wantZoom=zoom
    let width=0,height=0,started=false,t=0,was=0,screen=true,fresh=0,dirty=true,dragged=false,travel=0
    let target=new T.Vector3(...world.spots[focus].center)
    const fall=()=>{if(!dead){release(true);broken()}}
    const still=()=>!moving||noMotion.matches
    const sleeping=()=>!screen||document.hidden||dead||width<2||height<2
    function orient(){
      const pitch=Math.min(1.36,elevation+clamp((.92-width/height)*.52,0,.226))
      const sin=Math.sin(yaw),cos=Math.cos(yaw),v=Math.sin(pitch),e=Math.cos(pitch)
      right.set(cos,0,-sin);up.set(-sin*v,e,-cos*v)
      let left=Number.MAX_VALUE,top=-left,bottom=left,maxX=-left
      for(const q of world.bounds){
        const a=q[0]*cos-q[2]*sin,b=q[1]*e-(q[0]*sin+q[2]*cos)*v
        left=Math.min(left,a);maxX=Math.max(maxX,a)
        bottom=Math.min(bottom,b);top=Math.max(top,b)
      }
      const dy=officeMode?20:Math.min(41,height*.122),pad=width<570?9:22
      const scale=Math.max(.001,Math.min((width-2*pad)/(maxX-left),(height-dy-12)/(top-bottom))*zoom)
      const xf=width/(2*scale),yf=height/(2*scale)
      center.copy(right).multiplyScalar((left+maxX)/2)
        .addScaledVector(up,(bottom+top)*.5+(dy-12)/(scale*2))
        .lerp(target,clamp((zoom-1)*1.05,0,1))
      camera.left=-xf;camera.right=xf;camera.top=yf;camera.bottom=-yf
      camera.position.copy(center).add(move.set(sin*e,v,cos*e).multiplyScalar(28))
      camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld()
      markers.draw(camera,width,height,focus,zoom)
      canvas.dataset.zoom=zoom.toFixed(2)
      canvas.dataset.orbit=yaw.toFixed(3)
    }
    function request(){
      if(!frame&&!sleeping())frame=requestAnimationFrame(loop)
    }
    function wake(){
      dirty=true;fresh=performance.now();clearTimeout(timer);request()
    }
    function loop(now:number){
      frame=0
      if(sleeping())return
      const ms=was?now-was:0
      const animating=!(still()||now-fresh>60000)
      if(started&&!dirty&&ms<(width<580?40:32)-1.7){request();return}
      const dt=Math.min(.064,ms/1000)
      was=now
      const step=still()||pointers.size||!started?1:1-Math.exp(-(wantZoom===1.335?5:15)*dt)
      const ease=(a:number,b:number)=>Math.abs(b-a)<.001?b:a+(b-a)*step
      next.set(...world.spots[focus].center)
      const change=yaw!==wantYaw||elevation!==wantSlope||zoom!==wantZoom||target.distanceToSquared(next)>.00001
      yaw=ease(yaw,wantYaw);elevation=ease(elevation,wantSlope);zoom=ease(zoom,wantZoom)
      target.lerp(next,step)
      if(animating)t+=dt
      try{
        if(change||dirty||!started)orient()
        world.paint(t,dt,focus,still(),yaw,surface?.dataset.pulse)
        fleet.paint(t,still(),yaw)
        const active=fleet.current()
        if(caption&&active){
          spot.copy(active)
          spot.y+=1.05
          spot.project(camera)
          const pad=Math.min(width/2,84)
          const x=clamp((spot.x+1)*width/2,pad,width-pad)
          let y=clamp((1-spot.y)*height/2,32,height-16)
          // Keep the name clear of the projected desk label, even on a phone.
          const centerX=(spot.x+1)*width/2
          for(const marker of markers.labels){
            if(marker.id===focus&&Math.abs(marker.x-centerX)<marker.width/2+48&&Math.abs(marker.y-y+13)<marker.height/2+16){
              const above=marker.y-marker.height/2-6
              y=above>=32?above:marker.y+marker.height/2+34
              break
            }
          }
          caption.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-100%)'
        }
        renderer.render(graph,camera)
        if(!started){
          started=true
          canvas.dataset.calls=String(renderer.info.render.calls)
          canvas.dataset.triangles=String(renderer.info.render.triangles)
          ready()
        }
      }catch{fall();return}
      dirty=false
      if(animating||change)request()
      else if(officeMode)timer=window.setTimeout(request,60000-Date.now()%60000+10)
    }
    function resize(){
      if(dead)return
      const w=host.clientWidth,h=host.clientHeight
      const changed=w&&h&&(width!==w||height!==h)
      if(changed){
        width=w;height=h
        const scale=Math.min(devicePixelRatio||1,width<600?2.25:1.75,Math.sqrt(2770000/(width*height)))
        renderer.setDrawingBufferSize(width,height,scale)
        renderer.shadowMap.enabled=officeMode
        renderer.shadowMap.type=T.PCFShadowMap
        renderer.shadowMap.autoUpdate=false
        renderer.shadowMap.needsUpdate=officeMode
      }
      markers.measure();wake()
      // Resizing clears a WebGL drawing buffer. Redraw before the browser paints.
      if(changed&&!sleeping()){
        cancelAnimationFrame(frame);frame=0;loop(performance.now())
      }
    }
    function control(action:Action){
      if(action==='home'){wantYaw=world.at;wantSlope=world.slope;wantZoom=1}
      else if(action==='guide'){
        wantYaw=world.at;wantSlope=world.slope;wantZoom=1.335
      }
      else if(action==='tilt')wantSlope=wantSlope>.96?.334:wantSlope<.5?world.slope:1.111
      else if(action==='focus')wantZoom=wantZoom>1.64?1:2.045
      else if(action==='in'||action==='out')wantZoom=clamp(wantZoom*(action==='in'?1.209:1/1.209),.8,3.36)
      else if(action==='left'||action==='right')wantYaw+=angles[action]
      else wantSlope=clamp(wantSlope+angles[action],.19,1.318)
      wake()
    }
    function hit(x:number,y:number){
      const rect=canvas.getBoundingClientRect()
      cursor.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height)
      ray.setFromCamera(cursor,camera)
      if(art.copilot&&ray.intersectObject(art.copilot,true).some(hit=>{
        for(let node:T.Object3D|null=hit.object;node;node=node.parent)if(!node.visible)return false
        return true
      }))return -2
      const peer=fleet.hit(ray)
      if(peer>=0)return -3-peer
      const found=ray.intersectObjects(art.targets,false)
      for(const f of found){
        const id=f.object.userData.seats[f.instanceId!]
        if(id>=0)return id
      }
      return -1
    }
    const pinch=()=>{
      const [a,b]=pointers.values()
      return Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))
    }
    let hold=0,held=0
    const cancelHold=()=>{window.clearTimeout(hold);hold=0}
    signal.addEventListener('abort',cancelHold,{once:true})
    canvas.addEventListener('webglcontextlost',fall,{signal})
    canvas.addEventListener('contextmenu',ev=>{
      if(ev.shiftKey)return
      ev.preventDefault()
      cancelHold()
      if(held&&performance.now()-held<780)return
      const id=hit(ev.clientX,ev.clientY)
      if(id!==-1)options.menu(id,ev.clientX,ev.clientY)
      if(pointers.size)dragged=true
    },{signal})
    canvas.addEventListener('pointerdown',ev=>{
      if(ev.button!==0)return
      canvas.setPointerCapture(ev.pointerId)
      pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY})
      dragged=pointers.size>1;travel=0
      cancelHold()
      if(ev.pointerType==='touch'&&!dragged){
        const x=ev.clientX,y=ev.clientY
        hold=window.setTimeout(()=>{
          if(dragged||pointers.size!==1)return
          const id=hit(x,y)
          if(id===-1)return
          dragged=true;held=performance.now()
          options.menu(id,x,y)
        },550)
      }
      canvas.dataset.drag='1'
      wake()
    },{signal})
    canvas.addEventListener('pointermove',ev=>{
      const pt=pointers.get(ev.pointerId)
      if(!pt)return
      const dx=ev.clientX-pt.x,dy=ev.clientY-pt.y
      const two=pointers.size===2,old=two?pinch():1
      travel+=Math.hypot(dx,dy);pt.x=ev.clientX;pt.y=ev.clientY
      if(travel>(hold?9:4)){dragged=true;cancelHold()}
      if(!dragged)return
      if(two)wantZoom=clamp(wantZoom*pinch()/old,.8,3.36)
      else if(pointers.size===1){
        wantYaw-=dx*4/Math.max(380,width)
        wantSlope=clamp(wantSlope+dy*2/Math.max(360,height),.19,1.318)
      }
      wake()
    },{signal})
    function done(ev:PointerEvent){
      if(!pointers.delete(ev.pointerId))return
      cancelHold()
      if(!pointers.size)delete canvas.dataset.drag
      if(ev.type!=='pointerup'||dragged)return
      const id=hit(ev.clientX,ev.clientY)
      if(id<=-3)options.partner(-3-id)
      else if(id===-2)options.talk()
      else if(id>=0)pick(id)
    }
    for(const name of ['pointercancel','pointerup','lostpointercapture'] as const)canvas.addEventListener(name,done,{signal})
    canvas.addEventListener('dblclick',()=>{if(!dragged)control('focus')},{signal})
    canvas.addEventListener('wheel',ev=>{
      if(ev.ctrlKey||ev.metaKey)return
      if(!ev.deltaY||!ev.cancelable)return
      ev.preventDefault()
      wantZoom=clamp(wantZoom*Math.exp(-clamp(ev.deltaY*(ev.deltaMode?24:1),-220,220)*.0026),.8,3.36)
      wake()
    },{signal,passive:false})
    noMotion.addEventListener('change',wake,{signal})
    document.addEventListener('visibilitychange',()=>{
      was=0
      if(document.hidden){cancelAnimationFrame(frame);frame=0;clearTimeout(timer)}
      else wake()
    },{signal})
    host.insertBefore(canvas,host.firstChild)
    observer=new ResizeObserver(resize)
    observer.observe(host)
    for(const pin of markers.labels)observer.observe(pin.el)
    inView=new IntersectionObserver(([entry])=>{
      if(dead||!entry)return
      screen=entry.isIntersecting
      if(screen)wake()
    })
    inView.observe(host)
    resize()
    const pulseObserver=new MutationObserver(()=>wake())
    if(surface)pulseObserver.observe(surface,{attributes:true,attributeFilter:['data-pulse']})
    art.onFree(()=>pulseObserver.disconnect())
    return {control,mission:m=>{art.mission=m;wake()},progress:f=>{fleet.progress(f);wake()},crew:list=>{fleet.update(list);wake()},select:id=>{focus=id;wake()},motion:allowed=>{moving=allowed;wake()},release}
  }catch(e){release(true);throw e}
}
