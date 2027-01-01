import * as T from 'three'
import {equipment,type Artifact,type Interaction} from './artifacts'
import type {Art,Joint} from './kit'
import type {Mission} from './flight'
import {colours} from './layout'

const ease=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t)
// A joint is an instance in the real desk, not a second copy of the object.
// Restore its exact rest pose on interrupt, handoff, error or reduced motion.
function mechanisms(art:Art,office:boolean){
  let active:Joint[]|undefined
  const pose=new T.Matrix4(),accent=new T.Color(),original=new T.Color()
  const tints=new Map<Joint,T.Color>()
  const reset=()=>{
    if(!active)return
    for(const joint of active){
      const {mesh,index,base}=joint
      mesh.setMatrixAt(index,base);mesh.instanceMatrix.needsUpdate=true
      mesh.setColorAt(index,tints.get(joint)!);mesh.instanceColor!.needsUpdate=true
    }
    active=undefined
  }
  return (seat:number,kind:Artifact|undefined,s:number,power:number,colour:string)=>{
    const joints=art.joints[seat]
    if(active!==joints||!power)reset()
    if(!joints||!power)return
    active=joints
    accent.set(colour)
    for(const joint of joints){
      const {mesh,index,base,order}=joint
      if(!tints.has(joint)){mesh.getColorAt(index,original);tints.set(joint,original.clone())}
      const wave=power*(.52+.48*Math.sin(s*7-order*1.35))
      const a=pose.copy(base).elements
      if(office){
        if(kind==='task'){a[14]+=.22*wave;a[13]+=.06*wave}
        else if(kind==='book')a[14]+=.27*wave
        else if(kind==='lead'||kind==='reply'){a[13]+=.42*wave;pose.multiply(tilt.makeRotationX(-.83*wave))}
        else if(kind==='message')a[13]+=.083*wave
        else a[14]+=.031*wave
      }else if(kind==='chart'){
        const scale=.58+.42*wave+.42*(1-power)
        a[5]*=scale;a[13]=.086+(a[13]-.086)*scale
      }else if(kind==='cost')a[13]+=.286*wave
      else if(kind==='task'){a[14]+=.11*wave;a[0]*=1+.18*wave;a[5]*=1+.23*wave}
      else if(kind==='book'){a[12]+=(1-order)*.33*power;a[13]+=.226*wave;a[14]+=.12*wave}
      else a[13]+=.2*wave
      mesh.setMatrixAt(index,pose);mesh.instanceMatrix.needsUpdate=true
      mesh.setColorAt(index,original.copy(tints.get(joint)!).lerp(accent,.54*wave))
      mesh.instanceColor!.needsUpdate=true
    }
  }
}
const tilt=new T.Matrix4()
const shade=(mode:Interaction,phase?:string)=>mode==='error'||phase==='stopped'?'#ff8b89':
  mode==='review'||phase==='waiting'||mode==='queued'?'#ffd17f':
  mode==='verified'||mode==='confirmed'||mode==='report'||mode==='arrived'?'#66ffcd':'#88dfff'

// Everything below is driven by coarse operations. No text, user identifier,
// amount, participant names, prompt or hidden computation enters the scene.
export function handling(art:Art,body:T.Group,head:T.Group,arms:T.Group[],scale:number,office:boolean){
  const cargo=new T.Group()
  art.scene.add(cargo)
  const tool=equipment(art,cargo)
  const animate=mechanisms(art,office)
  const target=new T.Vector3(),hand=new T.Vector3(),other=new T.Vector3(),mid=new T.Vector3()
  const wrist=new T.Vector3(),path=new T.Vector3(),n=new T.Object3D()
  const light=new T.MeshBasicMaterial({toneMapped:false})
  const ray=new T.InstancedMesh(art.select('dot'),light,26)
  ray.instanceMatrix.setUsage(T.DynamicDrawUsage);ray.frustumCulled=false
  art.scene.add(ray)
  art.onFree(()=>{ray.dispose();light.dispose()})
  const guide=art.group(p=>{
    for(const dx of [-1,1])for(const dy of [-1,1]){
      p.box([dx*.44,dy*.4,0],[.18,.035,.043],'#e1fbff','lamp')
      p.box([dx*.512,dy*.325,0],[.036,.18,.043],'#c1f3ff','lamp')
    }
  },art.scene,true)
  const scan=art.group(p=>{
    p.soft([0,0,0],[.92,.036,.053],'#b4ffff','lamp')
    p.light([0,0,0],1.65,.53,'#4eabff','shine',[0,0,0])
  },guide,true)
  const contact=art.group(p=>{
    p.ring([0,0,0],.17,.029,'#fff5dc','lamp',[0,0,0])
    p.dot([0,0,0],.071,'#ffffef','lamp')
    p.light([0,0,0],.97,.97,'#79e5ff','shine',[0,0,0])
  },art.scene,true)
  const hue=new T.Color(),flash=new T.Color()
  let prevSeat=-1,prevPiece=-1,previous:Interaction|undefined,previousKind:Artifact|undefined,previousPhase:string|undefined,at=0
  return (m:Mission|undefined,seat:number,t:number,land:number,still:boolean,yaw:number,phase?:string)=>{
    const preview=art.showcase
    const mode=preview?'inspect':m?.interaction,thread=mode==='thread'
    const piece=!preview&&art.point?m?.pieces?.slot??-1:-1
    const kind=preview?undefined:thread?(phase==='finished'?'reply':phase==='checking'?'book':undefined):m?.artifact
    const sending=kind==='message'&&!!art.recipient&&(mode==='compose'||mode==='submit'||mode==='confirmed')
    const receiving=kind==='message'&&!!art.recipient&&mode==='arrived'
    const socket=preview?.socket??(sending||receiving?art.recipient:art.point??art.sockets[seat])
    guide.visible=cargo.visible=contact.visible=ray.visible=false
    art.contact=undefined;art.held.setScalar(NaN)
    if(!mode||!socket){
      previous=undefined;animate(-1,undefined,0,0,'#ffffff')
      return
    }
    if(prevSeat!==seat||prevPiece!==piece||previous!==mode||kind!==previousKind||thread&&previousPhase!==phase){
      prevSeat=seat;prevPiece=piece;previous=mode;previousKind=kind;previousPhase=phase;at=t
    }
    const age=still?1:Math.max(0,Math.min(t-at,land))
    const airborne=!still&&land<0
    const error=!preview&&(mode==='error'||phase==='stopped')
    const push=mode==='confirmed'
    const parked=thread&&phase==='waiting'||mode==='queued'||mode==='review'
    const wait=!!preview||parked||mode==='submit'||mode==='fetch'||mode==='compose'||thread&&(phase==='acting'||phase==='thinking')
    const progress=still?1:ease((age-.16)/.68)
    const power=airborne||error?0:still?.52:ease(age/.14)*(parked?.4:wait?.72+.28*Math.cos(age*3):1-ease((age-.72)/.55))
    const color=shade(mode,phase)
    animate(seat,kind,age,preview||parked||piece>=0?0:power,color)
    if(airborne){art.contact='approach';return}
    const reach=still?.74:.38+.62*power
    body.getWorldPosition(mid)
    const side=(mid.x-socket.x)*Math.cos(yaw)-(mid.z-socket.z)*Math.sin(yaw)>0?-1:1
    // Keep the face visible in a three-quarter view. The arm nearest the
    // object reaches out. Tilt the head up at a board, down at a table.
    body.rotation.y+=side*reach*.52
    body.rotation.z+=side*reach*.078
    head.rotation.x+=T.MathUtils.clamp((mid.y+scale-socket.y)*.28,-.33,.3)*reach
    head.rotation.y=side*.19*reach
    if(thread&&phase==='thinking')head.rotation.z+=.14*Math.sin(age*3)
    for(let i=0;i<2;i++){
      const sign=i===0?-1:1
      const out=sign===side&&!error?reach:0
      arms[i].rotation.set(-1.11-out*.43,0,sign*(.27+out*1.05))
      if(thread&&phase==='acting'&&!still)arms[i].rotation.x+=.37*Math.sin(age*11+i*3)
      if(parked&&sign!==side)arms[i].rotation.set(-.33,0,sign*1.95)
    }
    // Derive both ends from the current articulated pose after turning.
    arms[0].localToWorld(hand.set(-.084,-.304,.001))
    arms[1].localToWorld(other.set(.084,-.304,.001))
    wrist.copy(side<0?hand:other)
    hand.lerp(other,.5).lerp(wrist,.52)
    hand.x+=Math.sin(yaw)*.57*scale;hand.z+=Math.cos(yaw)*.57*scale
    hand.y+=scale*.06
    if(art.far)hand.y-=.151
    target.copy(socket)
    if(sending||receiving)target.y+=.51
    else if(kind==='cost'&&!office)target.y+=.21*power
    else if(kind==='lead'||kind==='message')target.y+=.14*power
    else if(kind==='task'&&office)target.z+=.18*power
    const hovering=wait||error
    const delivery=push?progress:hovering?(sending?.04:.23):1-progress
    art.contact=hovering||progress===1?'hold':progress===0?'touch':push?'place':'lift'
    const item=art.pieces[piece]
    if(item?.model&&!sending&&!receiving&&!push&&!error){
      // Lift this exact model away from its berth. The number remains on
      // the berth so the record can be picked again after a refresh.
      const u=ease((age-.05)/.62)
      const pos=item.model.position
      pos.lerp(path.copy(hand).sub(item.body.position),u)
      pos.y+=Math.sin(u*Math.PI)*.34
      item.model.rotation.y+=.19*u
      // Project the tether from the record as it moves. Keep the berth
      // fixed so the number and hit test remain stable.
      art.held.copy(item.body.position).add(pos)
    }else if(kind&&!(art.far&&!sending&&!push&&(m?.pieces&&seat===m.pieces.seat||mode==='queued'||mode==='inspect'&&!m?.pieces)&&
      (mode==='queued'||mode==='inspect'||mode==='report'))){
      tool(kind,mode==='verified')
      cargo.visible=true
      cargo.position.lerpVectors(hand,target,delivery)
      // Bank the item round the visor, preserving the contact points at
      // the desk and the hand even when the user has rotated the camera.
      const arc=Math.sin(delivery*Math.PI)*scale
      cargo.position.y+=arc*.38
      cargo.position.x+=arc*(side*.46*Math.cos(yaw)+.22*Math.sin(yaw))
      cargo.position.z+=arc*(.22*Math.cos(yaw)-side*.46*Math.sin(yaw))
      const turn=kind==='cost'&&!still?.36*Math.sin(t*3)+progress*Math.PI*2:0
      cargo.rotation.set(-.29,yaw+turn,still?0:.05*Math.sin(t*3),'YXZ')
      // Only a confirmed submission seats the object at a desk. Never
      // imply that a pending expense request was paid or approved.
      const size=push?1-.97*ease((age-.67)/.34):.88+.24*power
      cargo.scale.setScalar(scale*size)
      if(size<.08)cargo.visible=false
    }
    if(error)return
    guide.position.copy(target)
    guide.rotation.set(-.19,yaw,0,'YXZ')
    guide.scale.setScalar((office?.89:1.04)*(.79+.21*power))
    guide.visible=!preview&&piece<0&&(still||power>.01||wait)
    scan.visible=!parked&&!sending&&!receiving&&!push
    scan.position.y=still?0:.328*Math.cos(age*6)
    if(!power&&!still)return
    contact.visible=piece<0;contact.position.copy(target);contact.rotation.y=yaw
    contact.scale.setScalar(.23+.91*power)
    ray.visible=true;ray.count=0
    hue.set(color);flash.set(colours[seat])
    for(let i=0;i<25;i++){
      const u=(i+1)/26
      const outward=push||thread&&phase==='acting'
      const sparkle=still||parked||mode==='compose'?0:Math.max(0,1-7*Math.abs((age*1.43)%1-(outward?u:1-u)))
      path.lerpVectors(wrist,target,u)
      path.y+=.21*Math.sin(Math.PI*u)
      n.position.copy(path);n.scale.setScalar((.021+.042*sparkle)*power)
      n.updateMatrix()
      ray.setMatrixAt(i,n.matrix);ray.setColorAt(i,sparkle>.3?hue:flash);ray.count++
    }
    ray.instanceMatrix.needsUpdate=true;ray.instanceColor!.needsUpdate=true
  }
}
