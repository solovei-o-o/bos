import * as T from 'three'
import {localClients} from '../desk/route'
import {assistant} from './agent-models'
import {pedestal,type Model} from './projector'
import {turntable} from './turntable'

const {clamp,lerp}=T.MathUtils
// Four desks share geometry and material batches. The bodies, eyes, two
// arms and the grant/receipt rings have separate transforms within a batch.
// Selection animates a greeting. Only a fresh read lights the upward signal.
export function agentTable(model:Model){
  const {scene,art,pods,animate}=turntable(model)
  const rendering=art.group(p=>{
    localClients.forEach((key,i)=>{
      const x=pods[i].x,ink=model.colors[i]
      pedestal(p,x,0,1.121,ink)
      // Use a separate light for an active session. Available launch
      // kits are always physically present but have no active-session ring.
      const unit=p.at([0,0,0],0,1,i)
      assistant(unit,key,ink)
      const lamp=unit.moving(4)
      lamp.ring([0,.058,0],.832,.047,'#67ffbe')
      lamp.light([0,.037,0],2.08,2.08,'#48dfb8')
      const pulse=unit.moving(5)
      pulse.ring([0,0,0],1.091,.028,'#8efffd')
      for(let j=0;j<20;j++){
        const d=pulse.at([0,0,0],j*Math.PI/10)
        d.dot([0,.1*Math.sin(j),1.10],.038,j%2?'#ffffff':ink,'lamp')
      }
    })
  },scene,true)
  // Geometry is moved from a common origin every frame. Individual batches
  // occupy this small fixed turntable, outside the static instance bounds.
  const meshes=rendering.children as T.InstancedMesh[]
  for(const mesh of meshes)mesh.frustumCulled=false
  const movement=pods.map(()=>({height:0,size:0,turn:0,greet:10,flash:10}))
  const transforms=Array.from({length:6},()=>new T.Matrix4())
  const scratch=new T.Matrix4(),point=new T.Vector3()
  let lastPulse=model.pulse
  return animate(({dt,time,still,pitch,yaw,blend:f,hot,previous})=>{
    for(let i=0;i<pods.length;i++){
      const pod=movement[i],{x,volume}=pods[i]
      const on=model.focus===i,near=hot===i
      if(on&&previous!==i)pod.greet=0
      if(model.pulse!==lastPulse&&model.pulse===i)pod.flash=0
      pod.greet+=dt
      pod.flash+=dt
      const beat=still?0:Math.sin(time*1.874+i)*.047
      const wave=still?0:Math.sin(Math.min(pod.greet/.72,1)*Math.PI)
      const shine=still||pod.flash>1.1?0:Math.sin(pod.flash/1.1*Math.PI)
      pod.height=lerp(pod.height,(on?.765:near?.651:.516)+beat+.145*wave+.15*shine,f)
      pod.size=lerp(pod.size,on?1.12:near?1.03:.963,f)
      pod.turn=lerp(pod.turn,yaw-x*.056+(still?0:Math.sin(time*.728+i)*.059),f)
      const body=transforms[0].makeRotationY(pod.turn)
      body.multiply(scratch.makeRotationX(-pitch*.44+.23*wave))
      body.scale(point.setScalar(pod.size)).setPosition(x,pod.height,0)
      const blink=still?1:clamp(Math.abs((time+i*1.28)%4.5-2.56)*21,.12,1)
      transforms[1].makeScale(1,blink,1).setPosition(near?.026:0,.857*(1-blink),0).premultiply(body)
      for(let j=2;j<=3;j++){
        const sign=j===2?-1:1
        const lift=.085*beat+sign*(.19*shine+wave*(j===3?1.12:.17)+(near?.23:0))+(still?0:.062*Math.sin(time*2.7+i))
        transforms[j].makeTranslation(sign*.39,.19,0).multiply(scratch.makeRotationZ(lift))
          .multiply(scratch.makeTranslation(-sign*.39,-.19,0)).premultiply(body)
      }
      transforms[4].makeTranslation(x,model.ratios[i]>0?0:-1000,0)
      transforms[5].makeTranslation(x,shine?.113+pod.flash*2.39:-1000,0)
      for(const joint of art.joints[i])joint.mesh.setMatrixAt(joint.index,scratch.multiplyMatrices(transforms[joint.order],joint.base))
      volume.min.set(x-1.11,-.14,-.96)
      volume.max.set(x+1.11,pod.height+pod.size*1.594,.94)
    }
    for(const mesh of meshes)if(mesh.instanceMatrix.usage===T.DynamicDrawUsage)mesh.instanceMatrix.needsUpdate=true
    lastPulse=model.pulse
  })
}
