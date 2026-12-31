// Reusable primitives for the two local scenes. Each group submits a single
// instanced draw per geometry / finish, even when the colours and seats differ.
import * as T from 'three'
import {AwardClock} from './earned'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

export type XYZ=[number,number,number]
export type Finish='matte'|'metal'|'lamp'|'glass'|'veil'|'shine'|'shade'
type Particle={matrix:T.Matrix4;colour:T.Color;slot:number;joint?:number}
export type Joint={mesh:T.InstancedMesh;index:number;base:T.Matrix4;order:number}
type Batch={shape:T.BufferGeometry;finish:Finish;parts:Particle[]}
const zero:XYZ=[0,0,0]
const half=Math.PI/2
const mat=(p:XYZ,r:XYZ,s:XYZ)=>new T.Matrix4().compose(
  new T.Vector3(...p),new T.Quaternion().setFromEuler(new T.Euler(...r,'YXZ')),new T.Vector3(...s))
const byName:Record<string,()=>T.BufferGeometry>={
  box:()=>new T.BoxGeometry(),soft:()=>new RoundedBoxGeometry(1,1,1,1,.105),
  ceramic:()=>new RoundedBoxGeometry(1,1,1,5,.31),
  polished:()=>new T.SphereGeometry(1,32,20),
  puff:()=>new RoundedBoxGeometry(1,1,1,2,.31),
  bead:()=>new T.SphereGeometry(1,16,10),dot:()=>new T.SphereGeometry(1,8,6),
  leaf:()=>new T.SphereGeometry(1,9,6),bud:()=>new T.CylinderGeometry(1,1,1,20),
  faceted:()=>new T.DodecahedronGeometry(1),seed:()=>new T.IcosahedronGeometry(1),
  disk:()=>new T.CylinderGeometry(1,1,1,48),post:()=>new T.CylinderGeometry(1,1,1,8),
  hex:()=>new T.CylinderGeometry(1,1,1,6),cup:()=>new T.CylinderGeometry(1,.77,1,20),
  cone:()=>new T.ConeGeometry(1,1,14),plane:()=>new T.PlaneGeometry(1,1)
}
function gradient(){
  const size=96,data=new Uint8Array(size*size*4)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const dx=(i+.5)/size*2-1,dy=(j+.5)/size*2-1,falloff=Math.max(0,1-dx*dx-dy*dy)
    const at=4*(j*size+i)
    data[at]=data[at+1]=data[at+2]=255
    data[at+3]=Math.round(255*falloff**3)
  }
  const map=new T.DataTexture(data,size,size)
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearFilter;map.needsUpdate=true
  return map
}
export class Art {
  // Only short-lived, numeric slots are used for hit testing. The associated
  // text and record references stay in the authenticated React view.
  held=new T.Vector3(NaN,NaN,NaN)
  pieces:{body:T.Group;point:T.Vector3;model?:T.Group}[]=[]
  point?:T.Vector3
  hoveredPiece=-1
  gaze?:T.Vector2
  far=false
  copilot?:T.Group
  // A transient 3D focus target with no app title, URL or record.
  showcase?:{dock:T.Vector3;socket:T.Vector3;tilt:number}
  readonly joints:Joint[][]=[]
  readonly sockets:T.Vector3[]=[]
  recipient?:T.Vector3
  contact?:'approach'|'touch'|'lift'|'place'|'hold'
  hover=-1
  mission?:import('./pilot').Mission
  readonly award=new AwardClock()
  private shapes=new Map<string,T.BufferGeometry>()
  private paints=new Map<Finish,T.Material>()
  private flights=new Map<Finish,T.Material>()
  private masks=gradient()
  private meshes:T.InstancedMesh[]=[]
  readonly targets:T.InstancedMesh[]=[]
  private extra:Array<()=>void>=[]
  constructor(readonly scene:T.Scene){}
  select(shape:string|T.BufferGeometry){
    if(typeof shape!=='string'){
      this.shapes.set(shape.uuid,shape)
      return shape
    }
    const existing=this.shapes.get(shape)
    if(existing)return existing
    const fresh=shape.startsWith('ring:')?new T.TorusGeometry(1,Number(shape.slice(5)),6,Number(shape.slice(5))<.01?92:Number(shape.slice(5))<.14?54:24):byName[shape]()
    this.shapes.set(shape,fresh)
    return fresh
  }
  private paint(f:Finish,flight=false){
    const bank=flight?this.flights:this.paints
    const prev=bank.get(f)
    if(prev)return prev
    const shared={transparent:true,depthWrite:false}
    const m=f==='lamp'?new T.MeshBasicMaterial():
      f==='shine'||f==='shade'?new T.MeshBasicMaterial({...shared,map:this.masks,
        blending:f==='shine'?T.AdditiveBlending:T.NormalBlending,opacity:.64,toneMapped:false}):
      f==='glass'||f==='veil'?new T.MeshPhongMaterial({...shared,opacity:f==='glass'?.26:.55,
        shininess:52,specular:0xbdcaff}):
      new T.MeshStandardMaterial(f==='metal'?{roughness:.29,metalness:.38}:{roughness:.74,metalness:.025})
    if(flight)m.userData.airborne=true
    bank.set(f,m)
    return m
  }
  group(draw:(p:Parts)=>void,parent:T.Object3D=this.scene,moving=false){
    const items=new Map<string,Batch>()
    draw(new Parts(this,items))
    return this.assemble(items,parent,moving)
  }
  // Opaque fixtures that move out of sight with one wall share the room's
  // instance buffers. Only a suffix is hidden. No copies, slot changes or
  // per-frame attribute uploads. Translucent parts retain their own sorting.
  cutaway(room:(p:Parts)=>void,wall:(p:Parts)=>void){
    const floor=new Map<string,Batch>(),back=new Map<string,Batch>()
    room(new Parts(this,floor))
    wall(new Parts(this,back))
    const limits=new Map<Batch,number>()
    for(const [key,batch] of back){
      const base=floor.get(key)
      if(!base||this.paint(batch.finish).transparent)continue
      limits.set(base,base.parts.length)
      base.parts.push(...batch.parts)
      back.delete(key)
    }
    const clips:Array<(on:boolean)=>void>=[]
    this.assemble(floor,this.scene,false,(batch,mesh)=>{
      const count=limits.get(batch)
      if(count===undefined)return
      const full=mesh.count
      mesh.computeBoundingSphere()
      clips.push(on=>{mesh.count=on?full:count})
    })
    const outside=this.assemble(back,this.scene,false)
    return {outside,toggle:(visible:boolean)=>{
      if(outside.visible===visible)return
      outside.visible=visible
      for(const show of clips)show(visible)
    }}
  }
  private assemble(items:Map<string,Batch>,parent:T.Object3D,moving:boolean,clip?:(batch:Batch,mesh:T.InstancedMesh)=>void){
    const g=new T.Group()
    // Architecture can be hidden behind a cut plane. The guide crosses it
    // while airborne, so its body and visor must share the same visibility.
    // Reuse a material per finish, including late-bound held objects.
    let flight=false
    const carrier=this.far&&this.copilot?.parent
    if(carrier){
      for(let node:T.Object3D|null=parent;node;node=node.parent){
        if(node===carrier){flight=true;break}
      }
    }
    for(const batch of items.values()){
      const {shape,parts,finish}=batch
      const mesh=new T.InstancedMesh(shape,this.paint(finish,flight),parts.length)
      const slots:number[]=[]
      for(let i=0;i<parts.length;i++){
        const {matrix,colour,slot,joint}=parts[i]
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,colour);slots.push(slot)
        if(joint!==undefined&&slot>=0){
          const partsHere=this.joints[slot]??=[]
          partsHere.push({mesh,index:i,base:matrix,order:joint})
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        }
      }
      mesh.userData.seats=slots
      clip?.(batch,mesh)
      // Cache a conservative world bound once per articulated batch.
      // The furthest animated joint travels less than one scene unit.
      // Precise ray tests still use the current per-instance matrix.
      if(parts.some(part=>part.joint!==undefined)){
        mesh.computeBoundingSphere()
        if(mesh.boundingSphere)mesh.boundingSphere.radius+=1
      }
      mesh.castShadow=!moving&&(finish==='matte'||finish==='metal')
      mesh.receiveShadow=finish==='matte'||finish==='metal'
      if(finish==='shade')mesh.renderOrder=1
      if(finish==='shine')mesh.renderOrder=2
      else if(finish!=='shade'&&slots.some(v=>v>=0))this.targets.push(mesh)
      g.add(mesh)
      this.meshes.push(mesh)
    }
    parent.add(g)
    return g
  }
  onFree(release:()=>void){this.extra.push(release)}
  dispose(){
    this.extra.forEach(f=>f());this.meshes.forEach(m=>m.dispose())
    this.flights.forEach(m=>m.dispose());this.flights.clear()
    this.paints.forEach(m=>m.dispose());this.shapes.forEach(g=>g.dispose())
    this.masks.dispose();this.scene.clear()
    this.targets.length=0;this.meshes.length=0;this.extra.length=0
    this.joints.length=0;this.sockets.length=0;this.pieces.length=0
    this.paints.clear();this.shapes.clear()
  }
}

export class Parts {
  constructor(private art:Art,private items:Map<string,Batch>,private transform=new T.Matrix4(),private seat=-1,private joint?:number){}
  at(p:XYZ,yaw=0,scale=1,seat=this.seat){
    return new Parts(this.art,this.items,this.transform.clone().multiply(mat(p,[0,yaw,0],[scale,scale,scale])),seat,this.joint)
  }
  // Keep the actual mesh in its original batch. A joint selects a small set
  // of instances to animate, and a socket stays in the model's coordinates.
  moving(order:number){
    return new Parts(this.art,this.items,this.transform,this.seat,order)
  }
  socket(point:XYZ){
    if(this.seat>=0)this.art.sockets[this.seat]=new T.Vector3(...point).applyMatrix4(this.transform)
  }
  private push(shape:string|T.BufferGeometry,local:T.Matrix4,colour:string,finish:Finish){
    const geometry=this.art.select(shape),key=finish+geometry.uuid
    let batch=this.items.get(key)
    if(!batch){batch={shape:geometry,finish,parts:[]};this.items.set(key,batch)}
    batch.parts.push({matrix:this.transform.clone().multiply(local),colour:new T.Color(colour),slot:this.seat,joint:this.joint})
  }
  part(shape:string|T.BufferGeometry,p:XYZ,s:XYZ,c:string,f:Finish='matte',r:XYZ=zero){
    this.push(shape,mat(p,r,s),c,f)
  }
  box(p:XYZ,s:XYZ,c:string,f:Finish='matte',r:XYZ=zero){this.part('box',p,s,c,f,r)}
  soft(p:XYZ,s:XYZ,c:string,f:Finish='matte',r:XYZ=zero){this.part('soft',p,s,c,f,r)}
  ball(p:XYZ,s:XYZ,c:string,f:Finish='matte',r:XYZ=zero){this.part('bead',p,s,c,f,r)}
  dot(p:XYZ,r:number,c:string,f:Finish='matte'){this.part('dot',p,[r,r,r],c,f)}
  disk(p:XYZ,r:number,h:number,c:string,f:Finish='matte',rot:XYZ=zero){
    this.part(r>.41?'disk':'bud',p,[r,h,r],c,f,rot)
  }
  post(p:XYZ,r:number,h:number,c:string,f:Finish='matte'){this.part('post',p,[r,h,r],c,f)}
  rod(a:XYZ,b:XYZ,r:number,c:string,f:Finish='matte'){
    const start=new T.Vector3(...a),v=new T.Vector3(...b).sub(start)
    const length=v.length()
    if(length<.000001)return
    const center=start.addScaledVector(v,.5),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize())
    this.push('post',new T.Matrix4().compose(center,q,new T.Vector3(r,length,r)),c,f)
  }
  ring(p:XYZ,r:number,w:number,c:string,f:Finish='lamp',rot:XYZ=[half,0,0]){
    this.part('ring:'+(w/r).toFixed(3),p,[r,r,r],c,f,rot)
  }
  light(p:XYZ,w:number,h:number,c:string,f:'shine'|'shade'='shine',rot:XYZ=[-half,0,0]){
    this.part('plane',p,[w,h,1],c,f,rot)
  }
  shade(x:number,z:number,w:number,h:number,y=.014){this.light([x,y,z],w,h,'#170f31','shade')}
}
export const pi=Math.PI
export const polar=(a:number,r:number,y:number):XYZ=>[Math.cos(a)*r,y,Math.sin(a)*r]
export const delta=(p:XYZ,q:XYZ):XYZ=>[p[0]+q[0],p[1]+q[1],p[2]+q[2]]
export const random=(seed:number)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
