import * as T from 'three'
import type {World} from './layout'
import type {Art} from './kit'

export type Orbit={slot:number;color:string;active:boolean;highlight:boolean;send:number[];route?:{from:number;lane:number}}

// Six satellites, four draw calls including the moving handoffs. A slot only
// identifies a local button, never an account, task or message on the GPU.
export function satellites(art:Art,world:World,office:boolean){
  const hits:T.InstancedMesh[]=[]
  const lit=new T.MeshStandardMaterial({roughness:.44,metalness:.12})
  const glow=new T.MeshBasicMaterial()
  const m=new T.Matrix4(),out=new T.Matrix4(),body=new T.Object3D(),piece=new T.Object3D()
  const tint=new T.Color()
  art.onFree(()=>{lit.dispose();glow.dispose()})
  function batch(geo:T.BufferGeometry,material:T.Material,parts:number,selectable=true){
    const mesh=new T.InstancedMesh(geo,material,6*parts)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count=0
    mesh.frustumCulled=false
    mesh.userData.parts=parts
    for(let i=0;i<6*parts;i++)mesh.setColorAt(i,tint.set('#ffffff'))
    art.scene.add(mesh)
    art.onFree(()=>{mesh.dispose();geo.dispose()})
    if(selectable)hits.push(mesh)
    return mesh
  }
  const shell=batch(new T.SphereGeometry(1,14,9),lit,5)
  const badge=batch(new T.TorusGeometry(1,.088,5,22),glow,1)
  const eyes=batch(new T.SphereGeometry(1,9,6),glow,3)
  const satellites=6,cap=6*7*14
  const pulse=batch(new T.SphereGeometry(1,6,4),glow,cap/6,false)
  const batches=[shell,badge,eyes,pulse]
  const points=Array.from({length:satellites+1},()=>new T.Vector3())
  const flight=new T.Vector3(),trail=new T.Vector3()
  const origin=new T.Vector3(),goal=new T.Vector3()
  let crew:Orbit[]=[],progress=1
  function anchor(out:T.Vector3,slot:number,lane:number){
    const [x,y,z]=world.spots[slot].center
    return out.set(x+(office?(slot===0?-1.22:slot===2?-1:slot===3?.88:.9):-.95)+.74*((lane+1)%3-1),
      y+(office?1.12:.85)+.64*Math.floor(lane/3),z+(office?(slot===0?-.22:z>0?.52:.77):.78))
  }
  function arc(u:number){
    flight.lerpVectors(origin,goal,u)
    flight.y+=Math.sin(u*Math.PI)*Math.min(2.5,.46+.23*origin.distanceTo(goal))
    return flight
  }
  function part(mesh:T.InstancedMesh,x:number,y:number,z:number,w:number,h:number,d:number,color:string|T.Color,rot=0){
    const next=mesh.count++
    piece.position.set(x,y,z)
    piece.scale.set(w,h,d)
    piece.rotation.set(rot,0,0)
    piece.updateMatrix()
    mesh.setMatrixAt(next,out.multiplyMatrices(m,piece.matrix))
    mesh.setColorAt(next,tint.set(color))
  }
  function paint(t:number,still:boolean,angle:number){
    if(!crew.length&&!shell.count)return
    for(const mesh of batches)mesh.count=0
    if(art.copilot)art.copilot.getWorldPosition(points[6]).y+=.84
    for(let i=0;i<crew.length;i++){
      const {slot,color,highlight,active}=crew[i]
      const [x,y,z]=world.spots[slot].center
      const phase=still?0:Math.sin((active?3:1.9)*t+slot)
      const at=points[i]
      const offset=slot===2?1.17:slot===5?1.24:(slot%2===0?-.99:.92)
      at.set(x+(office?offset:-.88),y+(office?.72:.56)+phase*.079+(highlight?.26:0),
        z+(office?(z>0?-.49:.77):.78))
      const route=crew[i].route
      if(route){
        anchor(goal,slot,route.lane)
        anchor(origin,route.from,0)
        if(highlight&&route.from!==slot){
          // The dotted route remains visible when paused or scrubbed.
          for(let k=1;k<=25;k++){
            const u=k/26
            // Light travels with the active handoff. No new draw calls.
            const energy=Math.max(0,1-Math.abs(u-progress)*6)
            const radius=.027+.04*energy
            m.makeScale(radius,radius,radius).setPosition(arc(u))
            pulse.setMatrixAt(pulse.count,m)
            pulse.setColorAt(pulse.count++,tint.set(u>progress?'#a4aadb':color))
          }
          const u=progress*progress*(3-2*progress)
          at.copy(arc(u))
        }else at.copy(goal)
        if(highlight){
          // An arrival wave also makes consecutive actions at one desk
          // distinct. The playback clock freezes when paused or scrubbed.
          const arrival=route.from===slot?progress:Math.max(0,(progress-.67)/.33)
          const strength=Math.sin(Math.PI*arrival)
          if(strength>.001){
            const r=.21+arrival*.81
            at.y+=.13*strength
            for(let k=0;k<28&&pulse.count<cap;k++){
              const theta=k*Math.PI/14
              const scale=.039*strength
              trail.set(goal.x+Math.cos(theta)*r,goal.y-.45,goal.z+Math.sin(theta)*r)
              m.makeScale(scale,scale,scale).setPosition(trail)
              pulse.setMatrixAt(pulse.count,m)
              pulse.setColorAt(pulse.count++,tint.set(k%4?color:'#ffffff'))
            }
          }
        }
      }
      body.position.copy(at)
      const bank=route&&highlight&&route.from!==slot?Math.sin(progress*Math.PI)*Math.sign(origin.x-goal.x):0
      body.rotation.set(-.14,angle-.28*bank,(highlight?phase*.11:phase*.049)+.23*bank)
      body.scale.setScalar((office?1:1.19)*(highlight?1.23:1))
      body.updateMatrix();m.copy(body.matrix)
      part(shell,0,-.25,-.03,.17,.177,.16,color)
      part(shell,0,.03,0,.384,.327,.29,color)
      part(shell,0,.026,.152,.345,.265,.197,'#141930')
      for(const side of [-1,1]){
        part(shell,.37*side,-.108+(highlight&&side>0?.19+phase*.09:0),0,.066,.132,.083,'#e1e8ff')
        part(eyes,.133*side,.045,.342,.038,still?.072:.07*Math.min(1,.15+Math.abs((t+i*2)%5-3.15)*13),.032,'#a5fcff')
      }
      part(eyes,0,-.395,.038,.088,.04,.088,color)
      part(badge,0,.467,0,.243,.243,.243,highlight?'#fff6bf':color,Math.PI*.5)
    }
    for(let i=0;i<crew.length;i++){
      for(const target of crew[i].send){
        if(target===i||target<0||target>=crew.length&&target!==6)continue
        for(let k=0;k<14&&pulse.count<cap;k++){
          const u=(k+1)/15
          const wave=still?0:Math.max(0,1-13*Math.abs((t*.49)%1-u))
          flight.lerpVectors(points[i],points[target],u)
          flight.y+=Math.sin(Math.PI*u)*1.09
          m.makeScale(.019+wave*.055,.019+wave*.055,.019+wave*.055)
          m.setPosition(flight)
          pulse.setMatrixAt(pulse.count,m)
          pulse.setColorAt(pulse.count++,tint.set(wave>.26?'#fffbd8':crew[i].color))
        }
      }
    }
    for(const mesh of batches){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor!.needsUpdate=true
      mesh.boundingSphere=null
    }
  }
  return {paint,current:()=>crew[0]?.route?points[0]:undefined,
    progress:(value:number)=>{progress=Math.min(1,Math.max(0,value))},update:(next:Orbit[])=>{crew=next.slice(0,6)},hit:(ray:T.Raycaster)=>{
    if(!crew.length)return -1
    const found=ray.intersectObjects(hits,false)[0]
    return found?Math.floor(found.instanceId!/found.object.userData.parts):-1
  }}
}
