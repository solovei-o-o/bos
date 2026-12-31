import * as T from 'three'
import {Art} from './kit'
import {satellites,type Orbit} from './crew'
import {office} from './office'
import {core} from './core'
import {campus} from './campus'
import {projectLinks} from './projection'
import type {Assembly,SceneName,Shape,World} from './layout'

export type Action='left'|'right'|'up'|'down'|'in'|'out'|'home'|'focus'|'guide'|'tilt'
export type Instrument=(renderer:T.WebGLRenderer,dt:number,t:number,still:boolean,width:number,height:number)=>void
// A room may deploy an extension inside its own physical coordinate system.
// The stage owns the only canvas, world camera and frame clock. The extension
// owns and releases its small geometry batch when the user leaves the room.
export type Exhibit={
  seat:number
  guide?:Art['showcase']
  root:T.Group
  lens:'front'|'orbit'|'above'
  draw:(camera:T.Camera,dt:number,t:number,still:boolean,width:number,height:number,unfold:number,pointing:boolean)=>void
}
// A terminal borrows the exact same canvas and clock. The parent world is
// then inert and receives no pointer events or render passes until return.
export type Viewport={refresh:()=>void;release:()=>void}
export type Stage={
  projectModel?:typeof import('./orbit/projector').instrument
  dock?:(port:HTMLElement,fn:Instrument,onError:()=>void)=>Viewport|undefined
  exhibit?:(bay?:Exhibit)=>void
  project:(fn?:Instrument)=>void
  control:(action:Action)=>void
  chase:(on:boolean)=>void
  frame:(id:number)=>void
  fit:()=>void
  select:(id:number)=>void
  mission:(m:import('./pilot').Mission)=>void
  motion:(enabled:boolean)=>void
  crew:(list:Orbit[])=>void
  progress:(fraction:number)=>void
  release:(discard?:boolean)=>void
}
type Start={
  host:HTMLElement
  scene:SceneName|'campus'
  /** Full Cloud only. The classic world and the two small views stay independent. */
  edition?:Assembly
  onChase?:(on:boolean)=>void
  piece?:(i:number)=>void
  shapes:Shape[]
  focus:number
  move:boolean
  pick:(id:number)=>void
  talk:()=>void
  partner:(i:number)=>void
  hover?:(i?:number)=>void
  menu:(i:number,x:number,y:number)=>void
  broken:()=>void
  ready:()=>void
}
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(v,b))
type Label={el:HTMLElement;x:number;y:number;width:number;height:number;id:number}
const angles={left:-.34,right:.34,up:.124,down:-.124}

// Place focusable HTML pins over the scene. Tight views use the same accessible
// text and a compact icon. Read dimensions only after a resize or locale change.
function pins(host:HTMLElement,world:World,office:boolean,campus:boolean){
  const labels=Array.from(host.querySelectorAll<HTMLElement>('[data-seat]')).map(el=>({
    el,x:0,y:0,width:0,height:0,id:Number(el.dataset.seat)
  }))
  const v=new T.Vector3()
  function measure(){
    let changed=false
    for(const p of labels){
      const w=p.el.offsetWidth,h=p.el.offsetHeight
      if(w!==p.width||h!==p.height)changed=true
      p.width=w;p.height=h
    }
    return changed
  }
  measure()
  const draw=(camera:T.Camera,width:number,height:number,seat:number,zoom:number)=>{
    const taken:Label[]=[]
    for(const p of labels){
      const focus=p.id===seat
      const tip=world.spots[p.id].tip
      const front=office&&p.id>0&&tip[2]*camera.matrixWorld.elements[10]>.19
      v.set(...tip)
      if(office&&host.classList.contains('cw-scene')&&p.id===0){
        // While Dot is away, keep the home shortcut on its empty dock.
        // The idle label would otherwise cover a handoff at the team table.
        if(seat===0)v.set(1.47,2.13,.14)
        else v.set(0,.35,.123)
      }
      if(front)v.set(tip[0],-.24,tip[2]>0?4.674:-4.674)
      v.project(camera)
      const fits=Math.abs(v.x)<1.047&&Math.abs(v.y)<1.165
      const on=campus&&host.hasAttribute('data-inside')?focus:focus||zoom<=1.11||fits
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
  canvas.removeAttribute('style')
  for(const attr of ['drag','zoom','orbit','calls','triangles','contact','hot','camera','piece','effect','chase','depth','dock'])delete canvas.dataset[attr]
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
  const unified=scene==='campus'
  const graph=new T.Scene(),art=new Art(graph)
  const stop=new AbortController(),signal=stop.signal
  const overhead=new T.OrthographicCamera(-9,9,7,-7,.4,72)
  const interior=options.edition?new T.PerspectiveCamera():undefined
  let camera:T.OrthographicCamera|T.PerspectiveCamera=overhead
  let instrument:Instrument|undefined
  let docked:{element:HTMLElement;draw:Instrument;clock:number;drop:()=>void;failed:()=>void}|undefined
  let gallery:Exhibit|undefined,spread=0,hall=0
  let depth=0
  let timer=0,frame=0,dead=false,observer:ResizeObserver|undefined,inView:IntersectionObserver|undefined
  const release=(discard=false)=>{
    if(dead)return
    dead=true;stop.abort();cancelAnimationFrame(frame);clearTimeout(timer)
    docked?.drop()
    observer?.disconnect();inView?.disconnect()
    canvas.remove();art.dispose();graph.clear()
    if(discard)destroySurface(gpu)
    else retireSurface(gpu)
  }
  try{
    const world=(options.edition??(unified?campus:officeMode?office:core))(art,shapes)
    const hover=art.group(p=>{
      p.ring([0,0,0],1,.019,'#cdedff','lamp')
      p.ring([0,0,0],1.062,.009,'#b1b8ff','lamp')
    },graph,true)
    hover.visible=false
    const fleet=satellites(art,world,officeMode||unified,!!options.edition)
    const markers=pins(host,world,officeMode,unified)
    let distant=false
    if(options.edition)art.onFree(()=>host.removeAttribute('data-distant'))
    const connections=unified?projectLinks(host,world):null
    const widgets=Array.from(host.querySelectorAll<HTMLButtonElement>('[data-piece-button]'))
    const pads=Array.from(host.querySelectorAll<HTMLButtonElement>('[data-console-pad]'))
    const focusPad=(index:number)=>pads.find(p=>Number(p.dataset.consolePad)===index)
    const direct=(id:number)=>{
      const el=focusPad(id-100)
      if(el&&!el.disabled&&!el.hidden&&el.style.visibility==='visible')el.click()
    }
    const connector=host.querySelector<SVGPathElement>('[data-lift]')
    const pairArrow=host.querySelector<SVGGElement>('[data-pair-arrow]')
    const pairShadow=host.querySelector<SVGPathElement>('[data-pair-shadow]')
    const pairLine=host.querySelector<SVGPathElement>('[data-pair-line]')
    const surface=host.closest<HTMLElement>('.b3')
    const backdrop=surface?.classList.contains('cloud-world')?surface:undefined
    const caption=host.querySelector<HTMLElement>('[data-track-cursor]')
    const tag=host.querySelector<HTMLElement>('[data-peer-caption]')
    const spot=new T.Vector3()
    const pointers=new Map<number,{x:number;y:number}>()
    const ray=new T.Raycaster(),cursor=new T.Vector2()
    const next=new T.Vector3(),move=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),center=new T.Vector3()
    const noMotion=matchMedia('(prefers-reduced-motion: reduce)')
    let moving=options.move,focus=options.focus
    let yaw=world.at,elevation=world.slope,zoom=1,wantYaw=yaw,wantSlope=elevation,wantZoom=zoom
    let manual=false,framed:number|undefined,hoverAt:{x:number;y:number}|undefined
    let width=0,height=0,started=false,t=0,was=0,screen=true,fresh=0,dirty=true,dragged=false,travel=0
    let leftInset=0,topInset=0,fullWidth=0,fullHeight=0
    const target=new T.Vector3(...world.spots[focus].center)
    const chasePoint=new T.Vector3()
    let chasing=false,intro=options.edition?1:0,entranceStart=0
    // Let the visitor opt into a close camera. The orbit button and F are
    // purely local view operations; they never start, stop or mark work done.
    function chase(on:boolean){
      if(!options.edition||chasing===on)return
      chasing=on
      intro=0
      manual=false;framed=undefined
      wantZoom=1;wantSlope=world.slope
      wantYaw=world.at+Math.round((yaw-world.at)/(2*Math.PI))*Math.PI*2
      if(on)canvas.dataset.chase='dot'
      else delete canvas.dataset.chase
      options.onChase?.(on)
      hoverAt=undefined;highlight(-1);wake()
    }
    const fall=()=>{if(!dead){release(true);broken()}}
    const still=()=>!moving||noMotion.matches
    const minZoom=()=>chasing?.61:interior?.485:.8
    // A full-screen module has its own live UI. The hidden planet can sleep
    // without losing the camera, shader cache or the latest flight.
    const sleeping=()=>document.hidden||dead||(docked?!docked.element.isConnected||!width||!height:
      !screen||width<2||height<2||started&&!!surface?.inert)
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
      const dy=officeMode?20:Math.min(41,height*.122),pad=width<570?9:options.edition?9:22
      const baseScale=Math.max(.001,Math.min((width-2*pad)/(maxX-left),(height-dy-12)/(top-bottom)))
      const closeSpan=focus===0?5.37:4.56
      const lens=Math.max(.001,Math.min((width-2*pad)/7.99,(height-11)/closeSpan))
      const ratio=clamp(4.36*width/height,2.4,2.87)
      const deskScale=depth?T.MathUtils.lerp(baseScale,lens/ratio,depth)*zoom:baseScale*zoom
      const lobbyScale=Math.max(.001,Math.min((width-12)/13.84,(height-19)/9.47))*zoom/ratio
      const scale=hall?T.MathUtils.lerp(deskScale,lobbyScale,hall):deskScale
      const xf=width/(2*scale),yf=height/(2*scale)
      center.copy(right).multiplyScalar((left+maxX)/2)
        .addScaledVector(up,(bottom+top)*.5+(dy-12)/(scale*2))
        .lerp(target,Math.max(spread,hall,clamp((zoom-1)*(unified?1.54:1.05),0,1)))
      // Dolly through the orbital plane without a lens cut. Maintain a
      // constant span at the focal point as the perspective strengthens.
      // On arrival, the near/far planes keep the opposite decks out of the
      // room, including during an orbit around the back of a workstation.
      let distance=28
      if(interior&&depth>.001){
        camera=interior
        distance=(9.7+5*spread+9*hall)/depth
        const span=4.52+2.28*spread+4.74*hall+33*Math.pow(1-depth,1.5)
        interior.near=Math.max(.31,distance-span)
        interior.far=distance+span
        interior.aspect=width/height
        interior.fov=T.MathUtils.radToDeg(2*Math.atan(yf/distance))
        interior.clearViewOffset()
        canvas.dataset.depth=depth.toFixed(2)
      }else{
        camera=overhead
        overhead.left=-xf;overhead.right=xf;overhead.top=yf;overhead.bottom=-yf
        if(canvas.dataset.depth)delete canvas.dataset.depth
      }
      camera.position.copy(center).add(move.set(sin*e,v,cos*e).multiplyScalar(distance))
      camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld()
      const compact=zoom<.78&&width<1220&&!host.hasAttribute('data-inside')
      if(options.edition&&compact!==distant){
        distant=compact
        host.toggleAttribute('data-distant',compact)
        markers.measure()
      }
      markers.draw(camera,width,height,framed??focus,zoom)
      if(camera===overhead)connections?.(overhead,width,height,markers.labels)
      // Compose and place labels inside the usable area first. Extend the
      // orthographic frustum behind the HUD rather than cutting the world
      // at a drawer edge. Hit testing uses this same full-size frustum.
      if(backdrop){
        if(camera===overhead){
          overhead.left-=leftInset/scale
          overhead.right+=(fullWidth-width-leftInset)/scale
          overhead.top+=topInset/scale
          overhead.bottom-=(fullHeight-height-topInset)/scale
          overhead.updateProjectionMatrix()
        }else interior?.setViewOffset(width,height,-leftInset,-topInset,fullWidth,fullHeight)
      }
      canvas.dataset.zoom=zoom.toFixed(2)
      canvas.dataset.orbit=yaw.toFixed(3)
    }
    let trail='',bond=''
    function panels(dt:number){
      if(!world.deck)return
      const points=world.deck(depth,focus,dt,still(),t,!gallery&&art.mission?.detail===focus&&pads.some(p=>!p.hidden)&&width>=400&&height>168,hall)
      const show=depth>.78&&width>=400&&height>168&&points.length>0&&art.mission?.detail===focus
      let inReach=0,appPads=0
      for(const pad of pads){
        const index=Number(pad.dataset.consolePad)
        const point=points[index]
        if(!show||!point||!Number.isFinite(point.x)||pad.hidden){
          if(pad.style.visibility!=='hidden')pad.style.visibility='hidden'
          continue
        }
        spot.copy(point).project(camera)
        let x=(spot.x+1)*fullWidth/2-leftInset,y=(1-spot.y)*fullHeight/2-topInset
        if(index<2){
          // Keyboard and pointer exits remain reachable in tight frames.
          const inset=Math.min(32,width*.062)
          if(x<inset||x>width-inset||y<46||y>height-34||Math.cos(yaw-world.at)<.918){
            x=index===0?inset:width-inset;y=height*.51
          }
        }
        const lens=hall>.46&&index>=3
        const reach=lens&&width>=630&&height>=380?71:18
        const valid=x>=reach&&x<=width-reach&&y>=22&&y<=height-15
        if(lens&&valid)inReach++
        if(valid&&(index===3||index===4))appPads++
        const state=valid?'visible':'hidden'
        if(pad.style.visibility!==state)pad.style.visibility=state
        if(!valid)continue
        const transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-50%)'
        if(pad.style.transform!==transform)pad.style.transform=transform
      }
      // Only remove the floating duplicates while all three physical
      // launchers are clickable (rotation and zoom can move one out of view).
      // In a split desk the thread is already open. The two remaining
      // launchers can be removed as soon as both physical controls fit.
      if(host.hasAttribute('data-app-pads')!==(appPads===2))host.toggleAttribute('data-app-pads',appPads===2)
      if(host.hasAttribute('data-platforms')!==(inReach===3))host.toggleAttribute('data-platforms',inReach===3)
    }
    function overlay(){
      const selected=art.mission?.pieces
      const inside=art.mission?.detail!==undefined
      let ax=0,ay=0,bx=0,by=0
      for(let i=0;i<widgets.length;i++){
        const el=widgets[i],part=art.pieces[i]
        if(!inside||!part?.body.visible||!selected){
          if(el.style.visibility!=='hidden')el.style.visibility='hidden'
          continue
        }
        const onBoard=selected?.seat!==undefined&&shapes[selected.seat]==='tasks'
        const held=selected.pair&&i===selected.slot&&Number.isFinite(art.held.x)
        if(selected.pair&&i<2){
          spot.copy(held?art.held:part.point).project(camera)
          const x=Math.round((spot.x+1)*fullWidth/2-leftInset)
          const y=Math.round((1-spot.y)*fullHeight/2-topInset)
          if(i===0){ax=x;ay=y}else{bx=x;by=y}
        }
        spot.copy(held?art.held:part.point)
        if(held){spot.x+=.323;spot.y-=.31;spot.z+=.14}
        else if(onBoard){spot.x-=.314;spot.y+=.323;spot.z+=.12}
        else spot.y-=.53
        spot.project(camera)
        const x=(spot.x+1)*fullWidth/2-leftInset,y=(1-spot.y)*fullHeight/2-topInset
        const on=x>3&&x<width-3&&y>0&&y<height+10
        el.style.visibility=on?'visible':'hidden'
        if(!on)continue
        const transform='translate3d('+Math.round(x)+'px,'+Math.round(Math.min(height-11,y+(onBoard?0:9)))+'px,0) translate(-50%,-50%)'
        if(el.style.transform!==transform)el.style.transform=transform
      }
      if(pairLine){
        // A -> B. Both the stroke and arrow track the physical objects,
        // including a clipboard lifted from the board by Dot.
        const dx=bx-ax,dy=by-ay,d=Math.hypot(dx,dy)
        const ok=selected?.pair&&inside&&d>30&&ax>0&&bx>0&&ax<width&&bx<width&&ay>0&&by>0&&ay<height&&by<height
        const mx=(ax+bx)/2,my=(ay+by)/2
        const curve=Math.min(70,d*.45)/(d||1)
        const cx=Math.round(mx-dy*curve),cy=Math.round(my+dx*curve)
        const path=ok?'M'+ax+' '+ay+' Q'+cx+' '+cy+' '+bx+' '+by:''
        if(path!==bond){
          pairLine.setAttribute('d',path);pairShadow?.setAttribute('d',path);bond=path
          pairArrow?.setAttribute('visibility',path?'visible':'hidden')
          if(path)pairArrow?.setAttribute('transform','translate('+Math.round((mx+cx)/2)+' '+Math.round((my+cy)/2)+') rotate('+Math.round(Math.atan2(dy,dx)*180/Math.PI)+')')
        }
      }
      const picked=art.point?selected?.slot:undefined
      if(picked!==undefined&&canvas.dataset.piece!==String(picked))canvas.dataset.piece=String(picked)
      if(picked===undefined&&canvas.dataset.piece)delete canvas.dataset.piece
      if(!connector)return
      const point=inside&&hall<.36&&(Number.isFinite(art.held.x)?art.held:focus===2&&art.recipient?art.recipient:art.point??art.sockets[focus])
      let line=''
      if(point){
        spot.copy(point);spot.project(camera)
        const x=Math.round((spot.x+1)*fullWidth/2-leftInset)
        const y=Math.round((1-spot.y)*fullHeight/2-topInset)
        if(x>0&&x<width&&y>0&&y<height){
          const end=Math.round(width/2),mid=Math.round(y+(height-y)*.77)
          line='M'+x+' '+(y+18)+' C'+x+' '+mid+' '+end+' '+mid+' '+end+' '+(height+23)
        }
      }
      if(trail!==line){trail=line;connector.setAttribute('d',line)}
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
      if(docked){
        const device=docked
        const quiet=still()
        const age=now-fresh,resting=age>3100
        // Fast camera travel and selection feedback use the display clock.
        // Settle to 30 Hz, then 10 Hz. Reduced motion only redraws on demand.
        const cadence=resting?95:age<1050?14.8:30
        if(!dirty&&ms<cadence){request();return}
        was=now
        const dt=quiet?0:Math.min(ms/1000,resting?.125:.067)
        device.clock+=dt
        dirty=false
        try{
          device.draw(renderer,dt,device.clock,quiet,width,height)
          if(canvas.dataset.dock!=='ready')canvas.dataset.dock='ready'
        }catch{
          device.drop()
          device.failed()
          return
        }
        if(!quiet&&now-fresh<60000){
          if(resting)timer=window.setTimeout(request,99)
          else request()
        }
        return
      }
      const orbit=!!options.edition
      const animating=!(still()||now-fresh>60000)
      // Keep direct gestures, incoming work and flight at full frame rate.
      // A settled desk with nothing running only needs occasional idle frames.
      const op=art.mission?.interaction
      const idle=unified&&now-fresh>3000&&!pointers.size&&
        (!op||op==='queued'||op==='inspect'||op==='report'||op==='compose'||op==='review'||op==='verified'||
          orbit&&op==='thread'&&art.mission?.thread!=='acting'&&art.mission?.thread!=='thinking')
      // Motion is synchronized to the display during a flight, orbit or input.
      // An idle map intentionally has a much lower power budget.
      const cadence=orbit?(width<500?30:16):width<580?40:32
      if(started&&!dirty&&ms<cadence-1.7){request();return}
      const dt=Math.min(art.mission?.shortFlight||idle ? .125 : .064,ms/1000)
      was=now
      const auto=!manual&&art.mission?.camera
      const close=auto==='desk'
      const chasePilot=chasing&&!art.mission?.replay&&art.mission?.camera!=='follow'&&art.mission?.detail===undefined&&art.copilot
      const follow=(auto||chasePilot)&&!still()
      const lastZoom=zoom
      const deck=orbit&&art.mission?.camera==='desk'&&art.mission.detail===focus
      const bay=deck&&gallery?.seat===focus?gallery:undefined
      const wide=deck&&!bay&&art.mission?.wideRoom
      const read=deck&&!bay&&!wide&&auto&&art.mission?.readingDesk
      const portrait=read&&(art.mission?.pieces?.slot??-1)>=0
      // The forward rail projects wider than a board in perspective. A full
      // shelf still needs both edge objects in frame, even when Dot holds #1.
      const wideRail=portrait&&focus!==1&&(art.mission?.pieces?.list.length??0)>=4
      const ratio=clamp(4.36*width/height,2.4,2.87)
      // Scale from the actual usable area. A short landscape window cannot
      // rely on the same fit as a narrow Codex split panel.
      const fitBay=(bay?.lens==='above'?3.88:bay?.lens==='orbit'?3.57:3.64)
      const lowBay=bay?1-T.MathUtils.smoothstep(fullHeight,512,825):0
      const zoomTo=bay?ratio*Math.min(.643,fitBay*(focus===0?5.37:4.56)/29)*(1-lowBay*.125):
        chasePilot?Math.min(5.5,clamp(3.55*width/height,2.57,3.54)*wantZoom):
        read?clamp(4.36*width/height,2.4,2.87)*(wideRail?1.112:portrait?1.226:1.034):
        auto?(unified?(close?clamp(4.36*width/height,2.4,2.87):1.89):close?(officeMode?2.16:2.37):officeMode?1.54:1.62):wantZoom
      const lookTo=bay?bay.lens==='above'?1.10:bay.lens==='orbit'?.64:.455:wide&&auto?.538:chasePilot?clamp(wantSlope-.23,.22,1.22):auto&&!officeMode?(deck?(focus===0?.493:read?.238:.328):unified?.56:.475):wantSlope
      const step=still()||pointers.size||!started?1:1-Math.exp(-(follow?6.75:wantZoom===1.335?5:15)*dt)
      const ease=(a:number,b:number)=>Math.abs(b-a)<.001?b:a+(b-a)*step
      const before=spread,prevHall=hall
      hall=ease(hall,wide?T.MathUtils.smoothstep(zoomTo,1.56,2.4):0)
      spread=ease(spread,bay?1:0)
      next.set(...world.spots[framed??focus].center)
      if(bay){
        next.y+=focus===0?-.44:-.36
        next.z+=1.46+lowBay*.25+(bay.lens==='above'?.48:bay.lens==='orbit'?.183:0)
      }else if(wide){
        next.y-=focus===0?.353:.113
        next.z+=1.439
      }else if(!chasePilot&&auto){
        next.x+=unified?0:officeMode?.19:.39
        next.y+=deck?(focus===0?.34:portrait?.441:read?.194:.105):unified?.22:officeMode?.38:.12
        next.z+=unified?.191:officeMode?.28:.12
      }
      let change=prevHall!==hall||before!==spread||yaw!==wantYaw||elevation!==lookTo||zoom!==zoomTo
      if(still()||auto||pointers.size||!screen)intro=0
      if(intro){
        if(!entranceStart)entranceStart=now
        intro=Math.pow(Math.max(0,1-(now-entranceStart)/1060),3)
        yaw=wantYaw-.154*intro;elevation=lookTo+.126*intro;zoom=zoomTo-.112*intro
      }else{
        yaw=ease(yaw,wantYaw);elevation=ease(elevation,lookTo);zoom=ease(zoom,zoomTo)
      }
      if(animating)t+=dt
      try{
        if(backdrop)fleet.paint(t,still(),yaw,wide?focus:bay?.seat)
        art.showcase=art.mission?.destination===undefined&&!art.mission?.replay?bay?.guide:undefined
        art.award.tick(now,still())
        world.paint(t,dt,focus,still(),yaw,surface?.dataset.pulse)
        if(chasePilot){
          // Sample the current pose, including for a single reduced-motion
          // frame. Slight lead towards the room keeps the prop in view.
          chasePilot.getWorldPosition(chasePoint)
          chasePoint.y+=orbit?.76:1.17
          next.lerp(chasePoint,art.contact==='approach'?1:.71)
        }else if(orbit&&follow&&!bay&&art.contact==='approach'&&art.copilot){
          // Keep the courier and the destination together during a long
          // flight. Only tighten the framing as the pilot reaches the desk.
          art.copilot.getWorldPosition(chasePoint)
          chasePoint.y+=.76
          const reach=next.distanceTo(chasePoint)
          const lead=clamp((reach-1.64)/4.21,0,1)
          const weight=lead*lead*(3-2*lead)
          // A short trip to an adjacent room can have a taller arc
          // than a long one when projected against the top of the window.
          const lift=T.MathUtils.smoothstep(chasePoint.y-next.y,1.44,2.88)
          next.lerp(chasePoint,weight*.87)
          next.y+=(chasePoint.y-next.y)*lift
          zoom=ease(lastZoom,zoomTo+(Math.min(zoomTo,1.59)-zoomTo)*Math.max(weight,lift))
          change=true
        }
        if(portrait&&art.point){
          next.x+=clamp((art.point.x-next.x)*(wideRail?.045:.18),-.34,.34)
          next.z+=.199
        }
        if(orbit){
          const landing=still()||!follow||bay?1:1-T.MathUtils.smoothstep(target.distanceTo(spot.set(...world.spots[focus].center)),1.11,4.76)
          // Give the chase camera the same sight line as a visitor at the
          // workbench. Open the aperture on take-off so the courier isn't
          // clipped before reaching the next room.
          const chase=chasePilot&&art.contact!=='approach'?T.MathUtils.smoothstep(zoom,1.3,2.38):0
          const d=bay?1:deck?Math.min(1,Math.max(0,(zoom-1.42)*1.13))*landing:chase
          const after=still()||pointers.size?d:ease(depth,d)
          change=change||depth!==after
          depth=after
        }
        change=change||target.distanceToSquared(next)>.00001
        const traveling=orbit&&follow&&art.contact==='approach'
        target.lerp(next,(traveling||chasePilot)&&step<1?1-Math.exp(-15*dt):step)
        if(change||dirty||!started)orient()
        if(unified)overlay()
        if(world.deck)panels(dt)
        if(!backdrop)fleet.paint(t,still(),yaw)
        if(hoverAt){
          const {x,y}=hoverAt;hoverAt=undefined
          graph.updateMatrixWorld()
          highlight(hit(x,y))
        }
        hover.visible=art.hover>=0&&art.hover<world.spots.length&&art.hover!==focus
        if(hover.visible){
          const spot=world.spots[art.hover]
          hover.position.set(spot.center[0],officeMode?.075:.112,spot.center[2])
          hover.scale.setScalar(spot.footprint*(unified?1.157:officeMode?.93:1.01))
        }
        if(art.contact!==canvas.dataset.contact){
          if(art.contact)canvas.dataset.contact=art.contact
          else delete canvas.dataset.contact
        }
        if(art.mission?.camera!==canvas.dataset.camera){
          if(art.mission?.camera)canvas.dataset.camera=art.mission.camera
          else delete canvas.dataset.camera
        }
        if(tag&&art.hover<=-3){
          const point=fleet.point(-3-art.hover)
          if(point){
            spot.copy(point);spot.y+=.67;spot.project(camera)
            const x=clamp((spot.x+1)*fullWidth/2,80,fullWidth-80)-leftInset
            const y=clamp((1-spot.y)*fullHeight/2-7,37,fullHeight-8)-topInset
            tag.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-100%)'
          }
        }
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
        if(gallery){
          gallery.root.visible=!!bay
          if(bay)bay.draw(camera,dt,t,still(),fullWidth,fullHeight,spread,
            !!art.showcase&&!!art.contact&&art.contact!=='approach')
        }
        renderer.render(graph,camera)
        if(instrument)instrument(renderer,dt,t,still(),fullWidth,fullHeight)
        if(!started){
          started=true
          canvas.dataset.calls=String(renderer.info.render.calls)
          canvas.dataset.triangles=String(renderer.info.render.triangles)
          ready()
        }
      }catch{fall();return}
      dirty=false
      if(animating&&idle&&!change)timer=window.setTimeout(request,orbit?61:71)
      else if(animating||change)request()
      else if(officeMode)timer=window.setTimeout(request,60000-Date.now()%60000+10)
    }
    function resize(){
      if(dead)return
      if(docked){
        const w=docked.element.clientWidth,h=docked.element.clientHeight
        if(width===w&&height===h)return
        width=w;height=h
        if(!w||!h)return
        renderer.setDrawingBufferSize(w,h,Math.min(devicePixelRatio||1,2.25,Math.sqrt(1540000/(w*h))))
        renderer.shadowMap.enabled=false
        was=0;wake()
        cancelAnimationFrame(frame);frame=0;loop(performance.now())
        return
      }
      const w=host.clientWidth,h=host.clientHeight
      const fw=backdrop?.clientWidth??w,fh=backdrop?.clientHeight??h
      const x=backdrop?host.offsetLeft:0,y=backdrop?host.offsetTop:0
      const changed=w&&h&&(width!==w||height!==h||fw!==fullWidth||fh!==fullHeight||leftInset!==x||topInset!==y)
      if(changed){
        width=w;height=h
        fullWidth=fw;fullHeight=fh;leftInset=x;topInset=y
        if(backdrop){
          Object.assign(canvas.style,{left:-x+'px',top:-y+'px',width:fw+'px',height:fh+'px'})
        }
        const scale=Math.min(devicePixelRatio||1,fw<600?2.25:1.75,Math.sqrt(2770000/(fw*fh)))
        renderer.setDrawingBufferSize(fw,fh,scale)
        renderer.shadowMap.enabled=officeMode||unified
        renderer.shadowMap.type=T.PCFShadowMap
        renderer.shadowMap.autoUpdate=false
        renderer.shadowMap.needsUpdate=officeMode||unified
      }
      const adjusted=markers.measure()
      wake()
      // Resizing clears a WebGL drawing buffer. Redraw before the browser paints.
      if((changed||adjusted)&&!sleeping()){
        cancelAnimationFrame(frame);frame=0;loop(performance.now())
      }
    }
    function control(action:Action){
      intro=0
      if(action==='home')chase(false)
      if(!manual&&art.mission?.camera==='desk'&&interior){
        wantZoom=zoom;wantSlope=elevation
      }
      manual=true
      if(action==='home'){framed=undefined;wantYaw=world.at;wantSlope=world.slope;wantZoom=1;manual=art.mission?.detail===undefined}
      else if(action==='guide'){
        wantYaw=world.at;wantSlope=world.slope;wantZoom=1.335
      }
      else if(action==='tilt')wantSlope=wantSlope>.96?.334:wantSlope<.5?world.slope:1.111
      else if(action==='focus')wantZoom=wantZoom>1.64?1:2.045
      else if(action==='in'||action==='out')wantZoom=clamp((unified&&!chasing?zoom:wantZoom)*(action==='in'?1.209:1/1.209),minZoom(),chasing?1.56:unified?6:3.36)
      else if(action==='left'||action==='right')wantYaw+=angles[action]
      else wantSlope=clamp(wantSlope+angles[action],.19,1.318)
      wake()
    }
    function hit(x:number,y:number){
      const rect=canvas.getBoundingClientRect()
      cursor.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height)
      ray.setFromCamera(cursor,camera)
      const forward=ray.ray.direction.dot(move.setFromMatrixColumn(camera.matrixWorld,2))
      ray.near=camera===interior?camera.near/-forward:0
      ray.far=camera===interior?camera.far/-forward:Infinity
      for(const [i,piece] of art.pieces.entries())if(piece.body.visible&&ray.intersectObject(piece.body,true).some(hit=>{
        for(let node:T.Object3D|null=hit.object;node;node=node.parent)if(!node.visible)return false
        return true
      }))return -10-i
      if(art.copilot&&ray.intersectObject(art.copilot,true).some(hit=>{
        for(let node:T.Object3D|null=hit.object;node;node=node.parent)if(!node.visible)return false
        return true
      }))return -2
      const peer=fleet.hit(ray)
      if(peer>=0)return -3-peer
      const found=ray.intersectObjects(art.targets,false)
      for(const f of found){
        let visible=true
        for(let parent=f.object as T.Object3D|null;parent;parent=parent.parent)if(!parent.visible){visible=false;break}
        if(!visible)continue
        const id=f.object.userData.seats[f.instanceId!]
        if(id>=100){
          const pad=focusPad(id-100)
          if(depth>.78&&pad&&!pad.hidden&&pad.style.visibility==='visible')return id
          continue
        }
        if(depth>.72&&id!==focus)continue
        if(id>=0)return id
      }
      return -1
    }
    function highlight(id:number){
      if(id===art.hover)return
      if(options.edition)wake()
      art.hover=id
      for(const pad of pads)pad.toggleAttribute('data-pointed',Number(pad.dataset.consolePad)===id-100)
      if(options.edition){
        for(const button of widgets)button.toggleAttribute('data-pointed',Number(button.dataset.pieceButton)===-10-id)
        if(art.mission?.detail!==undefined&&backdrop)for(const row of backdrop.querySelectorAll<HTMLElement>('[data-orbit-slot]'))
          row.toggleAttribute('data-linked',Number(row.dataset.orbitSlot)===-10-id)
      }
      art.hoveredPiece=id<=-10?-10-id:-1
      options.hover?.(id<=-3&&id>-10?-3-id:undefined)
      if(id===-1)delete canvas.dataset.hot
      else canvas.dataset.hot=String(id)
      for(const pin of markers.labels)pin.el.toggleAttribute('data-pointed',pin.id===id||id===-2&&pin.id===0||id<-2&&id>-10&&pin.id===2)
    }
    // A row, a hot spot and the actual mesh all address the same local slot.
    // Never use the hover value to select a recipient or submit a change.
    if(backdrop&&interior){
      const slot=(target:EventTarget|null)=>target instanceof Element?
        target.closest<HTMLElement>('[data-orbit-slot],[data-piece-button]'):null
      const point=(target:EventTarget|null)=>{
        const node=slot(target)
        if(!node||!backdrop.contains(node)||node.matches(':disabled')||!art.mission?.pieces||shapes[focus]==='ledger')return
        const i=Number(node.dataset.orbitSlot??node.dataset.pieceButton)
        if(!Number.isInteger(i)||i<0||i>=art.mission.pieces.list.length)return
        hoverAt=undefined;highlight(-10-i);request()
      }
      const leave=(target:EventTarget|null,next:EventTarget|null)=>{
        if(!slot(target)||slot(target)===slot(next)||art.hover>-10)return
        highlight(-1);request()
      }
      backdrop.addEventListener('pointerover',e=>point(e.target),{signal})
      backdrop.addEventListener('pointerout',e=>leave(e.target,e.relatedTarget),{signal})
      backdrop.addEventListener('focusin',e=>{if(e.target instanceof HTMLElement&&e.target.matches(':focus-visible'))point(e.target)},{signal})
      backdrop.addEventListener('focusout',e=>leave(e.target,e.relatedTarget),{signal})
    }
    const pinch=()=>{
      const [a,b]=pointers.values()
      return Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))
    }
    let hold=0,held=0
    let pressed: {slot:number;token:symbol}|undefined
    const cancelHold=()=>{window.clearTimeout(hold);hold=0}
    signal.addEventListener('abort',cancelHold,{once:true})
    canvas.addEventListener('webglcontextlost',fall,{signal})
    canvas.addEventListener('contextmenu',ev=>{
      if(ev.shiftKey)return
      ev.preventDefault()
      cancelHold()
      if(held&&performance.now()-held<780)return
      const id=hit(ev.clientX,ev.clientY)
      if(id>=100)return
      if(id!==-1)options.menu(id,ev.clientX,ev.clientY)
      if(pointers.size)dragged=true
    },{signal})
    canvas.addEventListener('pointerdown',ev=>{
      if(ev.button!==0)return
      intro=0
      pressed=undefined
      if(interior&&pointers.size===0){
        const slot=-3-hit(ev.clientX,ev.clientY)
        const token=slot>=0&&slot<6?fleet.token(slot):undefined
        if(token)pressed={slot,token}
      }
      hoverAt=undefined;highlight(-1)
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
      if(!pt){
        if(!pointers.size&&ev.pointerType==='mouse'&&surface?.matches('.cloud-world,.mini')){
          hoverAt={x:ev.clientX,y:ev.clientY};request()
        }
        return
      }
      const dx=ev.clientX-pt.x,dy=ev.clientY-pt.y
      const two=pointers.size===2,old=two?pinch():1
      travel+=Math.hypot(dx,dy);pt.x=ev.clientX;pt.y=ev.clientY
      if(travel>(hold?9:4)){dragged=true;cancelHold()}
      if(!dragged)return
      if(!chasing&&!manual&&art.mission?.camera){manual=true;wantZoom=zoom;if(interior)wantSlope=elevation}
      if(two)wantZoom=clamp(wantZoom*pinch()/old,minZoom(),interior?chasing?1.56:6:3.36)
      else if(pointers.size===1){
        wantYaw-=dx*4/Math.max(380,width)
        wantSlope=clamp(wantSlope+dy*2/Math.max(360,height),.19,1.318)
      }
      wake()
    },{signal})
    canvas.addEventListener('pointerleave',()=>{hoverAt=undefined;highlight(-1);request()},{signal})
    for(const pad of pads){
      pad.addEventListener('pointerenter',()=>{hoverAt=undefined;highlight(100+Number(pad.dataset.consolePad));request()},{signal})
      pad.addEventListener('pointerleave',()=>{highlight(-1);request()},{signal})
    }
    if(surface?.matches('.cloud-world,.mini'))for(const pin of markers.labels){
      pin.el.addEventListener('pointerenter',()=>{hoverAt=undefined;highlight(pin.id);request()},{signal})
      pin.el.addEventListener('pointerleave',()=>{highlight(-1);request()},{signal})
    }
    function done(ev:PointerEvent){
      if(!pointers.delete(ev.pointerId))return
      cancelHold()
      if(!pointers.size)delete canvas.dataset.drag
      if(ev.type!=='pointerup'||dragged)return
      // Capture the elected colleague on press, before the greeting settles.
      // A reordered team cannot redirect a press to a new recipient.
      if(pressed){
        if(fleet.token(pressed.slot)===pressed.token)options.partner(pressed.slot)
        pressed=undefined
        return
      }
      const id=hit(ev.clientX,ev.clientY)
      if(id>=100)direct(id)
      else if(id<=-10)options.piece?.(-10-id)
      else if(id<=-3)options.partner(-3-id)
      else if(id===-2)options.talk()
      else if(id>=0)pick(id)
    }
    for(const name of ['pointercancel','pointerup','lostpointercapture'] as const)canvas.addEventListener(name,done,{signal})
    canvas.addEventListener('dblclick',()=>{if(!dragged)control('focus')},{signal})
    canvas.addEventListener('wheel',ev=>{
      if(ev.ctrlKey||ev.metaKey)return
      if(!ev.deltaY||!ev.cancelable)return
      ev.preventDefault()
      intro=0
      if(!chasing&&!manual&&art.mission?.camera){manual=true;wantZoom=zoom;if(interior)wantSlope=elevation}
      wantZoom=clamp(wantZoom*Math.exp(-clamp(ev.deltaY*(ev.deltaMode?24:1),-220,220)*.0026),minZoom(),chasing?1.56:unified?6:3.36)
      wake()
    },{signal,passive:false})
    noMotion.addEventListener('change',wake,{signal})
    document.addEventListener('visibilitychange',()=>{
      was=0
      if(document.hidden){art.award.stop();cancelAnimationFrame(frame);frame=0;clearTimeout(timer)}
      else wake()
    },{signal})
    host.insertBefore(canvas,host.firstChild)
    observer=new ResizeObserver(resize)
    observer.observe(host)
    if(backdrop)observer.observe(backdrop)
    for(const pin of markers.labels)observer.observe(pin.el)
    inView=new IntersectionObserver(entries=>{
      // A quick search → thread → gallery can leave and re-enter the
      // viewport within one delivery. The earlier edge is already stale.
      const entry=entries.at(-1)
      if(dead||!entry)return
      screen=entry.isIntersecting
      if(screen)wake()
    })
    inView.observe(host)
    resize()
    const pulseObserver=new MutationObserver(()=>wake())
    if(surface)pulseObserver.observe(surface,{attributes:true,attributeFilter:['data-pulse','inert']})
    art.onFree(()=>pulseObserver.disconnect())
    return {control,chase,fit:resize,dock:options.edition?(element,draw,failed)=>{
      if(dead||docked||!element.isConnected)return
      const drop=()=>{
        if(docked?.element!==element)return
        docked=undefined
        observer?.unobserve(element)
        cancelAnimationFrame(frame);frame=0;clearTimeout(timer);was=0
        if(dead)return
        canvas.removeAttribute('style')
        delete canvas.dataset.dock
        host.insertBefore(canvas,host.firstChild)
        width=height=0
        resize()
      }
      docked={element,draw,failed,clock:0,drop}
      canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none'
      element.appendChild(canvas)
      observer?.observe(element)
      width=height=0;resize()
      return {refresh:()=>{if(docked?.element===element)wake()},release:drop}
    }:undefined,exhibit:options.edition?bay=>{
      if(dead)return
      if(gallery&&gallery!==bay)graph.remove(gallery.root)
      gallery=bay
      const at=world.at+(bay?.lens==='orbit'?-.209:0)
      wantYaw=at+Math.round((yaw-at)/(2*Math.PI))*Math.PI*2
      if(bay&&world.spots[bay.seat]){
        bay.root.position.set(...world.spots[bay.seat].center)
        bay.root.position.y-=bay.seat===0?1.237:.997
        if(!bay.root.parent)graph.add(bay.root)
        intro=0;framed=undefined;manual=false
      }
      hoverAt=undefined;highlight(-1);wake()
    }:undefined,project:fn=>{if(!dead){instrument=fn;wake()}},frame:id=>{
      if(!world.spots[id])return
      intro=0;chase(false)
      manual=true;framed=id;wantZoom=2.35;wake()
    },mission:m=>{
      if(unified&&(m.detail!==art.mission?.detail||m.wideRoom!==art.mission?.wideRoom||interior&&manual&&m.camera==='desk'&&m.readingDesk!==art.mission?.readingDesk)){
        manual=false;framed=undefined;wantZoom=1;wantSlope=world.slope
        wantYaw=world.at+Math.round((yaw-world.at)/(2*Math.PI))*Math.PI*2
        hoverAt=undefined;highlight(-1)
      }
      if(m.camera&&(framed!==undefined||!art.mission?.camera)){framed=undefined;manual=false;wantZoom=1}
      if(!m.camera&&art.mission?.camera)manual=false
      if(m.camera!==art.mission?.camera){hoverAt=undefined;highlight(-1)}
      art.award.update(m.xp,!m.replay&&!m.history&&!still()&&!sleeping(),performance.now())
      art.mission=m;wake()
    },progress:f=>{fleet.progress(f);wake()},crew:list=>{fleet.update(list);wake()},select:id=>{focus=id;wake()},motion:allowed=>{moving=allowed;wake()},release}
  }catch(e){release(true);throw e}
}
