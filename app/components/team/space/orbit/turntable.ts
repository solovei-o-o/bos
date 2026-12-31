import * as T from 'three'
import {Art} from '../kit'
import type {Instrument} from '../stage'
import {glass,placePin,projectionFrame,type Frame,type Model} from './projector'

const {clamp,lerp}=T.MathUtils
type Tick={time:number;dt:number;still:boolean;pitch:number;yaw:number;blend:number;hot:number;previous:number}
type Animate=(tick:Tick)=>void

// A single projection owns the camera, picking and accessible labels. World
// shapes never store a task id, a grant, a message or an employee's name.
export function turntable(model:Model,step=2.86,spread=0){
  const count=model.colors.length
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(20,1,.1,80)
  const art=new Art(scene),paint=projectionFrame(scene,camera)
  glass(art,true)
  const light=new T.DirectionalLight('#fff4f3',2.45)
  light.position.set(-4,7,5)
  scene.add(light,new T.HemisphereLight('#f0edff','#b3caff',1.8))
  const pods=Array.from({length:count},(_,i)=>({
    x:(i-(count-1)/2)*step,volume:new T.Box3(),screen:new T.Vector2()
  }))
  const ring=art.group(p=>{
    p.ring([0,.029,0],1.162,.018,'#e1ebff')
    for(let i=0;i<3;i++){
      const n=p.at([0,0,0],i*Math.PI*2/3)
      n.part('seed',[0,.058,1.165],[.076,.105,.076],'#fafcff','lamp')
      n.light([0,.078,1.165],.718,.718,'#b2f6ff')
    }
  },scene,true)
  const point=new T.Vector3(),where=new T.Vector3()
  let bounds:Frame|undefined,pins:HTMLElement[]=[]
  const set=(box:Frame,controls:HTMLElement[])=>{bounds=box;pins=controls}
  let pitch=.35,yaw=0,ox=0,oy=0,hot=-1,previous=Number.NaN
  const rotate=(x:number,y:number)=>{ox=x;oy=y}
  const ray=new T.Raycaster(),ndc=new T.Vector2()
  function pick(u:number,v:number){
    if(!bounds||bounds.width<2||bounds.height<2)return
    ndc.set((u-bounds.x)*2/bounds.width-1,1-(v-bounds.y)*2/bounds.height)
    ray.setFromCamera(ndc,camera)
    let id=-1,near=Infinity
    for(let i=0;i<pods.length;i++){
      if(!ray.ray.intersectBox(pods[i].volume,where))continue
      const d=where.distanceToSquared(ray.ray.origin)
      if(d<near){id=i;near=d}
    }
    return pins[id]
  }
  function glance(x?:number,y?:number){
    const button=x===undefined||y===undefined?undefined:pick(x,y)
    hot=button?pins.indexOf(button):-1
  }
  const tick:Tick={dt:0,time:0,still:true,pitch,yaw,blend:1,hot,previous}
  let motion:Animate|undefined,overlay:Animate|undefined
  const draw:Instrument=(renderer,dt,time,still,_w,h)=>{
    if(!bounds||bounds.width<2||bounds.height<2)return
    const {width,height}=bounds
    const aspect=width/height
    const f=still||Number.isNaN(previous)?1:1-Math.exp(-dt*9.7)
    const above=model.lens==='above'
    pitch=lerp(pitch,clamp((above?.87:model.lens==='front'?.073:.353)+oy,.046,1.048),f)
    yaw=lerp(yaw,clamp((model.lens==='orbit'?-.174:0)+ox,-.244,.244),f)
    const span=Math.max(above?5.27:4.69,(step*count+.478)/aspect)
    // Wide, shallow windows need horizontal breathing room even at a
    // high camera angle. Distribute the actual objects, not just captions.
    const d=Math.max(18,span*1.86,spread?span*aspect*1.22:0)
    if(spread){
      const distance=Math.max(step,span*aspect*spread)
      for(let i=0;i<count;i++)pods[i].x=(i-(count-1)/2)*distance
    }
    camera.position.set(Math.sin(yaw)*Math.cos(pitch)*d,Math.sin(pitch)*d+.87,Math.cos(yaw)*Math.cos(pitch)*d)
    camera.lookAt(0,.87,0)
    camera.aspect=aspect
    camera.far=d+35
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(span/(2*d)))
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const active=pods[model.focus]
    ring.visible=!!active
    if(active)ring.position.x=active.x
    ring.rotation.y=still?0:time*1.05
    tick.dt=dt;tick.time=time;tick.still=still;tick.blend=f
    tick.pitch=pitch;tick.yaw=yaw;tick.hot=hot;tick.previous=previous
    motion?.(tick)
    for(let i=0;i<count;i++){
      const {x,screen}=pods[i]
      point.set(x,.98,0).project(camera)
      screen.set((point.x+1)*width*.5,(1-point.y)*height*.5)
      const pin=pins[i]
      if(!pin)continue
      point.set(x,0,0).project(camera)
      const center=(point.x+1)*width*.5
      const y=clamp((1-point.y)*height*.5+(above?.98:.692)*height/span+(spread?9:0),28,height-24)
      const css='translate3d('+center.toFixed(1)+'px,'+y.toFixed(1)+'px,0) translate(-50%,-50%)'
      placePin(pin,css)
    }
    overlay?.(tick)
    previous=model.focus
    paint(renderer,bounds,h)
  }
  function animate(move:Animate,finish?:(tick:Tick,bounds:Frame)=>void){
    motion=move
    if(finish)overlay=tick=>{if(bounds)finish(tick,bounds)}
    return {draw,set,rotate,pick,glance,dispose:()=>art.dispose()}
  }
  return {scene,art,pods,camera,animate}
}
