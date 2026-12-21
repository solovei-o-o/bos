// Reusable primitives for the two local scenes. Each group submits a single
// instanced draw per geometry / finish, even when the colours and seats differ.
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

export type XYZ=[number,number,number]
export type Finish='matte'|'metal'|'lamp'|'glass'|'veil'|'shine'|'shade'
type Particle={matrix:T.Matrix4;colour:T.Color;slot:number}
type Batch={shape:T.BufferGeometry;finish:Finish;parts:Particle[]}
const zero:XYZ=[0,0,0]
const half=Math.PI/2
const mat=(p:XYZ,r:XYZ,s:XYZ)=>new T.Matrix4().compose(
  new T.Vector3(...p),new T.Quaternion().setFromEuler(new T.Euler(...r,'YXZ')),new T.Vector3(...s))
const byName:Record<string,()=>T.BufferGeometry>={
  box:()=>new T.BoxGeometry(),soft:()=>new RoundedBoxGeometry(1,1,1,1,.105),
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
  copilot?:T.Group
  mission?:import('./pilot').Mission
  private shapes=new Map<string,T.BufferGeometry>()
  private paints=new Map<Finish,T.Material>()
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
  private paint(f:Finish){
    const prev=this.paints.get(f)
    if(prev)return prev
    const shared={transparent:true,depthWrite:false}
    const m=f==='lamp'?new T.MeshBasicMaterial():
      f==='shine'||f==='shade'?new T.MeshBasicMaterial({...shared,map:this.masks,
        blending:f==='shine'?T.AdditiveBlending:T.NormalBlending,opacity:.64,toneMapped:false}):
      f==='glass'||f==='veil'?new T.MeshPhongMaterial({...shared,opacity:f==='glass'?.26:.55,
        shininess:52,specular:0xbdcaff}):
      new T.MeshStandardMaterial(f==='metal'?{roughness:.29,metalness:.38}:{roughness:.74,metalness:.025})
    this.paints.set(f,m)
    return m
  }
  group(draw:(p:Parts)=>void,parent:T.Object3D=this.scene,moving=false){
    const g=new T.Group(),items=new Map<string,Batch>()
    draw(new Parts(this,items))
    for(const {shape,parts,finish} of items.values()){
      const mesh=new T.InstancedMesh(shape,this.paint(finish),parts.length)
      const slots:number[]=[]
      for(let i=0;i<parts.length;i++){
        const {matrix,colour,slot}=parts[i]
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,colour);slots.push(slot)
      }
      mesh.userData.seats=slots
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
    this.paints.forEach(m=>m.dispose());this.shapes.forEach(g=>g.dispose())
    this.masks.dispose();this.scene.clear()
    this.targets.length=0;this.meshes.length=0;this.extra.length=0
    this.paints.clear();this.shapes.clear()
  }
}

export class Parts {
  constructor(private art:Art,private items:Map<string,Batch>,private transform=new T.Matrix4(),private seat=-1){}
  at(p:XYZ,yaw=0,scale=1,seat=this.seat){
    return new Parts(this.art,this.items,this.transform.clone().multiply(mat(p,[0,yaw,0],[scale,scale,scale])),seat)
  }
  private push(shape:string|T.BufferGeometry,local:T.Matrix4,colour:string,finish:Finish){
    const geometry=this.art.select(shape),key=finish+geometry.uuid
    let batch=this.items.get(key)
    if(!batch){batch={shape:geometry,finish,parts:[]};this.items.set(key,batch)}
    batch.parts.push({matrix:this.transform.clone().multiply(local),colour:new T.Color(colour),slot:this.seat})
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
