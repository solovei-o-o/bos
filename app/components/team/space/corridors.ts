import * as T from 'three'
import {angle,colours,type Mount} from './layout'
import type {Art} from './kit'

// Action routes are conditional on an observed phase. The counter on the
// hub counts unanswered questions. It is independent of the desktop phase.
export function corridors(art:Art,spots:Mount[]){
  const ink=new T.MeshBasicMaterial({toneMapped:false})
  function batch(kind:string,n:number){
    const mesh=new T.InstancedMesh(art.select(kind),ink,n)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.count=0
    art.scene.add(mesh)
    art.onFree(()=>mesh.dispose())
    return mesh
  }
  const rings=batch('ring:0.018',8),light=batch('seed',84),plates=batch('box',36)
  const batches=[rings,light,plates]
  art.onFree(()=>ink.dispose())
  const shape=new T.Object3D(),colour=new T.Color(),end=new T.Vector3(),v=new T.Vector3()
  function place(mesh:T.InstancedMesh,c:string,x:number,y:number,z:number,r:number,h=r,d=r,turn=0){
    const i=mesh.count++
    shape.position.set(x,y,z);shape.scale.set(r,h,d)
    shape.rotation.set(mesh===rings?Math.PI*.5:0,turn,0,'YXZ')
    shape.updateMatrix();mesh.setMatrixAt(i,shape.matrix)
    mesh.setColorAt(i,colour.set(c))
  }
  let elapsed=0,previous='',lastSeat=-1
  const from=new T.Vector3(),to=new T.Vector3()
  return (t:number,dt:number,id:number,still:boolean,pulse?:string)=>{
    for(const mesh of batches)mesh.count=0
    const m=art.mission,mode=m?.interaction
    const token=[id,mode,pulse,m?.pieces?.slot,m?.artifact,m?.replay].join('.')
    if(token!==previous){
      if(lastSeat!==id){
        from.set(...spots[lastSeat<0?0:lastSeat].center)
        to.set(...spots[id].center)
        lastSeat=id
      }else from.copy(to)
      previous=token;elapsed=0
    }
    elapsed+=dt
    const [x,,z]=spots[id].center
    const success=mode==='confirmed'||mode==='verified'||mode==='report'||mode==='arrived'
    const failed=mode==='error'||pulse==='stopped'
    const held=mode==='queued'||mode==='review'||pulse==='waiting'||mode==='compose'
    const processing=mode==='submit'||mode==='fetch'||mode==='thread'&&(pulse==='acting'||pulse==='thinking')
    const color=failed?'#ff8b89':held?'#ffd17f':success?'#67f5c4':colours[id]
    if(mode||m?.detail!==undefined){
      if(id===0)place(rings,color,x,.112,z,2.407)
      else for(const sign of [-1,1])for(const side of [-1,1]){
        place(plates,color,x+sign*2.479,.064,z+side*2.295,.672,.032,.066)
        place(plates,color,x+sign*2.812,.064,z+side*2.043,.074,.032,.568)
      }
    }
    if(!still&&elapsed<1&&from.distanceToSquared(to)>1){
      for(let i=0;i<18;i++){
        const u=Math.min(1,Math.max(0,elapsed*1.14-i*.014))
        v.lerpVectors(from,to,u)
        const r=Math.sin(pi*u)*.063*(1-i/19)
        place(light,color,v.x,1+v.y+3.1*Math.sin(pi*u),v.z,r,r,r,t)
      }
    }
    // A real delivery or receipt emits one wave. A tentative send, live
    // input, permission prompt, and a replay never produce success sparks.
    const socket=art.point??art.sockets[id]
    if(socket&&mode&&(!still||held||failed)){
      end.copy(socket)
      const burst=success&&!m?.replay
      if(held||failed||processing){
        const radius=.56+(still?0:.043*Math.sin(t*4))
        for(let i=0;i<9;i++){
          const a=angle*i/9+(held||failed||still?0:-2.3*t)
          place(light,color,end.x+radius*Math.cos(a),end.y-.12+.08*Math.sin(a),end.z+radius*Math.sin(a),.037,.066,.037,a)
        }
      }else if(burst&&elapsed<1.53){
        const u=elapsed/1.53
        place(rings,color,end.x,end.y-.23+u*.36,end.z,.42+u*.66)
        for(let j=0;j<19;j++){
          const a=j*2.39996,r=.091*(1-u),b=(.4+.68*u)*(1-.16*(j%3))
          place(light,j%3?color:'#e4ffff',end.x+b*Math.cos(a),end.y+(.83+.215*(j%4))*Math.sin(u*2.55),end.z+b*Math.sin(a),r,r*1.34,r,t+j)
        }
      }
    }
    // A thread can be active while the user is in another room. Its own
    // beacon on the hub remains visible independently of the object in hand.
    const thread=m?.thread
    const charging=thread==='acting'||thread==='thinking'||thread==='checking'
    if(charging||thread==='waiting'||thread==='stopped'||thread==='finished'){
      const c=charging?'#86eaff':thread==='waiting'?'#ffcc7e':thread==='finished'?'#87ffd4':'#ff8585'
      for(let j=0;j<10;j++){
        const a=j*angle/10+(charging&&!still?t*1.45:0)
        place(light,c,1.862*Math.cos(a),1.23+.455*Math.sin(a*2),1.862*Math.sin(a),.067,.106,.067,t)
      }
    }
    const waiting=m?.pieces?.seat===0&&id===0?0:m?.queued??0
    if(waiting>5){
      // One inbox for the entire backlog. Its exact count is on the hub.
      place(plates,'#dc834a',-1.566,.513,1.217,.897,.531,.632,-.25)
      place(plates,'#fff0c8',-1.566,.824,1.217,.781,.137,.512,-.25)
      place(plates,'#ffb573',-1.566,.916,1.217,.924,.121,.687,-.25)
      place(plates,'#fff0c8',-1.651,.589,1.543,.38,.129,.034,-.25)
    }else for(let j=0;j<waiting;j++){
      const y=.364+j*.157
      place(plates,'#f8bc79',-1.566,y,1.217,.675,.123,.518,-.25)
      place(plates,'#fff3c8',-1.566,y+.062,1.217,.599,.043,.436,-.25)
    }
    for(const mesh of batches){
      mesh.visible=mesh.count>0
      if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true}
    }
  }
}
const pi=Math.PI
