import * as T from 'three'
import {pilot} from '../pilot'
import type {Art} from '../kit'
import type {Costume} from './fitting'
import {expression} from './expression'

// Camera-space coordinates keep the articulated pilot in the same frustum as
// the instrument. Neither the pilot nor its light trail ever masks a value.
const slots=[[1,-.28],[-1,-.28],[1,.21],[-1,.21],[0,-1.09],[1,-.94],[-1,-.94],[0,1.12]]
const clamp=T.MathUtils.clamp
export function chartGuide(art:Art,camera:T.PerspectiveCamera,pins:T.Vector2[],clearance=0){
  const layer=new T.Group(),body=new T.Group()
  const at=art.scene.children.length
  const visit=pilot(art,[{tip:[0,2,0],center:[0,1,0],dock:[0,0,0],footprint:.4}],1,true,expression)
  // Keep the whole rig, including expression shaders, under the same animated
  // parent. All its geometry is owned and released by the projector's Art.
  body.add(...art.scene.children.slice(at))
  layer.add(body);camera.add(layer);art.scene.add(camera)
  // Two draw calls for the entire trail regardless of particle count.
  const length=11
  const trail=art.group(p=>{
    for(let i=0;i<length;i++){
      p.part('seed',[0,0,0],[1,1,1],i%3?'#ac96ff':'#8cfff9','lamp')
      p.light([0,0,0],1,1,i%3?'#9685ff':'#4ee6fc','shine',[0,0,0])
    }
  },layer,true)
  const batches=trail.children as T.InstancedMesh[],matrix=new T.Matrix4()
  for(const mesh of batches){
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }
  const pos=new T.Vector2(),from=pos.clone(),dest=pos.clone(),candidate=pos.clone()
  let mark=-2,elapsed=0,span=.43,initialized=false,slot=-1
  const depth=6
  const snap:T.Vector2=new T.Vector2()
  function place(t:number,v:T.Vector2){
    const ease=t*t*(3-2*t)
    const lift=4*t*(1-t)*Math.min(49,from.distanceTo(dest)*.17,Math.max(0,Math.min(from.y,dest.y)-36))
    v.lerpVectors(from,dest,ease);v.y-=lift
  }
  return (look:Costume,control:HTMLElement|undefined,focus:number,width:number,height:number,dt:number,time:number,still:boolean)=>{
    if(width<220||height<128){
      layer.visible=false
      if(control)delete control.dataset.ready
      return
    }
    const scale=clamp(Math.min(width*.066,height*.079),17,36)
    const gap=scale+10
    const px=depth*2*Math.tan(camera.fov*Math.PI/360)/height
    layer.scale.setScalar(px);layer.position.set(-width*.5*px,height*.5*px,-depth)
    const point=pins[focus]??snap.set(width*.5,height*.22)
    const side=point.x<width*.5?1:-1
    let best=-1,score=Infinity
    for(let i=0;i<slots.length;i++){
      const [x,y]=slots[i]
      const ax=clamp(point.x+x*side*(gap+34+height*clearance),gap,width-gap)
      const ay=clamp(point.y+y*(gap+33),scale*1.52,height-scale*1.38)
      if(pins.some(pin=>Math.abs(pin.x-ax)<gap+26&&Math.abs(pin.y-ay)<scale*1.39+20))continue
      const cost=i*.34+(focus===mark&&i===slot?-2:0)+Math.abs(ay-point.y)/180
      if(cost<score){candidate.set(ax,ay);score=cost;best=i}
    }
    if(best<0){
      layer.visible=false;initialized=false
      if(control)delete control.dataset.ready
      return
    }
    layer.visible=true
    const fresh=!initialized||still
    if(fresh||focus!==mark||slot!==best||dest.distanceTo(candidate)>width*.38){
      elapsed=0;mark=focus;slot=best
      from.copy(fresh?candidate:pos)
      span=clamp(from.distanceTo(candidate)/740,.32,.71)
      initialized=true
    }
    elapsed=fresh?span+1:elapsed+dt
    dest.copy(candidate)
    const u=Math.min(1,elapsed/span)
    place(u,pos)
    const sideToFocus=clamp((point.x-pos.x)/90,-1,1)
    const travel=4*u*(1-u),hand=still?0:Math.sin(time*2.7)*1.6
    body.scale.setScalar(scale)
    body.position.set(pos.x,-pos.y-scale*1.08+hand,0)
    body.rotation.set(-.204-.11*travel,0,-.31*travel*Math.sign(dest.x-from.x))
    art.mission={skin:look.skin,color:look.color,badge:look.badge,level:look.level,signals:[],focus:false}
    art.hover=control?.matches(':hover,:focus-visible')?-2:-1
    visit(still?0:time,0,still,sideToFocus*.48,elapsed<span+.72&&!still?'checking':undefined)
    let count=0
    if(!still&&elapsed<span+length*.021)for(let i=0;i<length;i++){
      const part=(elapsed-i*.021)/span
      if(part<=0||part>=1)continue
      place(part,candidate)
      const glow=Math.sin(Math.PI*part)*(1-i/length)*3.25
      const y=-candidate.y-scale*.48+Math.sin(part*13+i*.36)*5
      for(const mesh of batches){
        const r=(mesh.geometry===art.select('seed')?.75:6)*glow
        mesh.setMatrixAt(count,matrix.makeScale(r,r,r).setPosition(candidate.x,y,-3))
      }
      count++
    }
    for(const mesh of batches){
      mesh.count=count
      if(count)mesh.instanceMatrix.needsUpdate=true
    }
    if(!control)return
    const size=Math.ceil(Math.max(38,scale*2.18))
    const transform='translate3d('+pos.x.toFixed(1)+'px,'+pos.y.toFixed(1)+'px,0) translate(-50%,-50%)'
    if(control.style.transform!==transform)control.style.transform=transform
    if(control.style.width!==size+'px')control.style.width=control.style.height=size+'px'
    const ready=u>=1
    if(ready!==!!control.dataset.ready){
      if(ready)control.dataset.ready='true'
      else delete control.dataset.ready
    }
  }
}
