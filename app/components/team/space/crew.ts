import * as T from 'three'
import type {World} from './layout'
import type {Art} from './kit'

type WorkKind='agent'|'committed'|'navigation'|'declared'
export type Orbit={signal?:{seq:number;kind:WorkKind};slot:number;color:string;active:boolean;highlight:boolean;send:number[];route?:{from:number;lane:number;live?:symbol}}

// Six satellites, four draw calls including the moving handoffs. A slot only
// identifies a local button, never an account, task or message on the GPU.
export function satellites(art:Art,world:World,office:boolean,orbit=false){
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
  const shell=batch(new T.SphereGeometry(1,14,9),lit,orbit?9:5)
  const badge=batch(new T.TorusGeometry(1,.088,5,22),glow,1)
  const eyes=batch(new T.SphereGeometry(1,9,6),glow,orbit?7:3)
  const satellites=6,cap=6*7*14
  const pulse=batch(new T.SphereGeometry(1,6,4),glow,cap/6,false)
  const batches=[shell,badge,eyes,pulse]
  const points=Array.from({length:satellites+1},()=>new T.Vector3())
  const flight=new T.Vector3(),trail=new T.Vector3()
  const origin=new T.Vector3(),goal=new T.Vector3()
  type Move={seat:number;since:number;from:T.Vector3;last:T.Vector3;lastSeq?:number;flare?:number}
  const movements=new Map<symbol,Move>()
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
  function part(mesh:T.InstancedMesh,x:number,y:number,z:number,w:number,h:number,d:number,color:string|T.Color,rot=0,tilt=0){
    const next=mesh.count++
    piece.position.set(x,y,z)
    piece.scale.set(w,h,d)
    piece.rotation.set(rot,0,tilt)
    piece.updateMatrix()
    mesh.setMatrixAt(next,out.multiplyMatrices(m,piece.matrix))
    mesh.setColorAt(next,tint.set(color))
  }
  // A single, bounded signal per real source event. The existing instanced
  // particles also draw the receipt and wave, so adding a person adds no
  // draw calls. Nothing is sent to another avatar by inference.
  const source=new T.Vector3(),desk=new T.Vector3(),spark=new T.Vector3()
  function illuminate(point:T.Vector3,size:number,colour:string){
    if(pulse.count>=cap||size<=.001)return
    m.makeScale(size,size,size).setPosition(point)
    pulse.setMatrixAt(pulse.count,m)
    pulse.setColorAt(pulse.count++,tint.set(colour))
  }
  function mark(kind:WorkKind,u:number,at:T.Vector3,slot:number,color:string){
    const [x,y,z]=world.spots[slot].center
    source.copy(at);source.y+=.04
    desk.set(x,y+(slot===0?1.13:.69),z+.14)
    const tone=kind==='committed'?'#86ffce':kind==='agent'?'#d8c1ff':kind==='declared'?'#ffcc7c':color
    const travel=Math.min(1,u/.62)
    const arrival=Math.max(0,(u-.48)/.52)
    if(u<.77){
      const step=kind==='declared'?2:1
      for(let j=0;j<=16;j+=step){
        const p=travel-j*.024
        if(p<0)break
        const d=kind==='navigation'?1-p:p
        spark.lerpVectors(source,desk,d)
        spark.y+=Math.sin(Math.PI*d)*(.75+(kind==='agent'?.22:0))
        const size=(j===0?.077:.042)*(1-j/19)*Math.min(1,(.77-u)*7)
        illuminate(spark,size,j===0?'#ffffff':tone)
        if(kind==='agent'){
          spark.lerpVectors(desk,source,p);spark.y+=Math.sin(Math.PI*p)*.42
          illuminate(spark,size*.88,j?'#8de6ff':'#ffffff')
        }
      }
    }
    const lift=Math.sin(arrival*Math.PI)
    if(lift>.001)for(let k=0;k<24;k++){
      const radius=.12+arrival*(kind==='declared'?.48:.89)
      spark.copy(kind==='navigation'?source:desk)
      spark.x+=Math.cos(k*Math.PI/12)*radius
      spark.z+=Math.sin(k*Math.PI/12)*radius
      spark.y-=.14*arrival
      illuminate(spark,lift*.043,tone)
    }
  }
  // A fixed stride (9 shell, 7 luminous, 1 ring) keeps each visitor's hit
  // geometry aligned with its local lane. Styles have no role or rank meaning.
  const wave=new Float32Array(6)
  let previous=0
  function avatar(i:number,lane:number,time:number,still:boolean,work:number,travel:number){
    const {color,highlight}=crew[i]
    const greet=wave[i]
    const happy=Math.max(greet,work)
    const close=Math.min(1,.17+Math.abs((time+lane*.86)%4.8-2.7)*12)
    const blink=still?1:close
    const bob=still?0:Math.sin(time*5.2+lane)*.026
    const waveHand=still?0:Math.sin(time*12.6)
    const shellColor=lane%2?color:'#d6e0ff'
    const trim=lane%2?'#e7ebff':color
    part(shell,0,-.243,-.028,.187,.171,.171,shellColor)
    part(shell,0,.054,0,.369,.332,.298,trim)
    part(shell,0,.04,.161,.334,.271,.199,'#101228')
    for(const side of [-1,1]){
      const near=side>0
      const lift=near?Math.max(greet*(.94+.06*waveHand),highlight?.72:0,work):work*.37
      const tilt=(.36+.2*travel+.86*lift)*side
      part(shell,side*(.258+.128*lift),-.192+.361*lift+bob,.078+.15*work,.074,.114,.072,trim,.21,tilt)
      part(shell,.136*side,-.382-.025*travel+side*bob,-.038-.069*travel,.079,.077,.111,'#8293c8')
      const head=lane%3
      if(head===0)part(shell,.348*side,.066,.005,.073,.136,.123,shellColor)
      else if(head===1)part(shell,.223*side,.287,-.061,.072,.149,.079,shellColor,.06,-side*.61)
      else part(shell,.344*side,.134,-.091,.108,.103,.071,shellColor,.2,-side*.5)
      part(eyes,.127*side,.073+.022*happy,.35,.036,(.071-.046*happy)*blink,.026,'#b4fcff',0,-.21*side*happy)
      part(eyes,.192*side,-.022,.32,.034,.014+.005*greet,.018,'#ffa6c8')
    }
    part(eyes,0,-.051,.353,.033,.011+.013*happy,.013,'#c7fcff')
    part(eyes,0,-.26,.136,.053,.041,.028,color)
    part(eyes,0,-.4,-.062,.062+travel*.016,.037+travel*.099,.066,travel>.05?'#b8faff':color)
    const radius=.198+work*.144+greet*.055
    part(badge,0,.507+work*.068+bob,0,radius,radius,radius,highlight||work>.45?'#fffbd8':color,Math.PI*.5-.151,.07)
  }
  function paint(t:number,still:boolean,angle:number,exhibit?:number){
    const dt=Math.max(0,Math.min(.1,t-previous))
    previous=t
    if(!crew.length&&!shell.count)return
    for(const mesh of batches)mesh.count=0
    if(art.copilot)art.copilot.getWorldPosition(points[6]).y+=.84
    for(let i=0;i<crew.length;i++){
      const {slot,color,highlight,active}=crew[i]
      const [x,y,z]=world.spots[slot].center
      const phase=still?0:Math.sin((active?3:1.9)*t+slot)
      const at=points[i]
      let work=0,travel=0,steer=0
      const offset=slot===2?1.17:slot===5?1.24:(slot%2===0?-.99:.92)
      at.set(x+(office?offset:-.88),y+(office?.72:.56)+phase*.079+(highlight?.26:0),
        z+(office?(z>0?-.49:.77):.78))
      const route=crew[i].route
      if(route?.live){
        // Anchor relative to the group, leaving the object and Dot clear.
        // Only move between desks when the permitted presence actually changes.
        const row=Math.floor(route.lane/3)
        const col=route.lane%3
        goal.set(x+(col-1)*(office?.86:.97)+(row?.26:0)-(office?.38:.66),
          y+(office?.75:.18)+row*.85+phase*(still?0:.056),z+(office?1.54:1.55))
        let move=movements.get(route.live)
        if(!move){
          move={seat:slot,since:t-2,from:goal.clone(),last:goal.clone()}
          movements.set(route.live,move)
        }
        if(move.seat!==slot){move.from.copy(move.last);move.since=t;move.seat=slot}
        const u=still?1:Math.min(1,(t-move.since)/1.22)
        origin.copy(move.from)
        if(orbit&&u<1){
          travel=Math.sin(u*Math.PI)
          steer=travel*Math.tanh((origin.x-goal.x)*.35)
        }
        at.copy(arc(u*u*(3-2*u)))
        move.last.copy(at)
        const signal=crew[i].signal
        if(!signal||still)move.flare=undefined
        else if(signal.seq!==move.lastSeq){
          move.lastSeq=signal.seq
          move.flare=Math.max(t,move.since+1.12)
        }
        if(signal&&move.flare!==undefined){
          const v=(t-move.flare)/1.62
          if(v>=0&&v<1){work=Math.sin(v*Math.PI);mark(signal.kind,v,at,slot,color)}
          if(v>=1)move.flare=undefined
        }
        if(highlight&&slot===2)art.recipient=at
        if(u<1)for(let k=1;k<=12&&pulse.count<cap;k++){
          const v=u-.015*k
          if(v<0)break
          const r=.052*(1-k/13)*(1-u)
          m.makeScale(r,r,r).setPosition(arc(v*v*(3-2*v)))
          pulse.setMatrixAt(pulse.count,m);pulse.setColorAt(pulse.count++,tint.set(color))
        }
      }else if(route){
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
      // Preserve one instance index per coworker, and the original movement
      // along the shared path. Adjacent rooms are clipped in the app viewer.
      if(exhibit!==undefined&&slot!==exhibit)body.position.y-=100
      const bank=route&&highlight&&route.from!==slot?Math.sin(progress*Math.PI)*Math.sign(origin.x-goal.x):0
      body.rotation.set(-.14+.24*work,angle-.28*bank+work*.32,(highlight?phase*.11:phase*.049)+.23*bank)
      body.scale.setScalar((route?.live?(office?.87:.93):office?1:1.19)*(highlight?1.18:1))
      if(orbit){
        const lane=route?.lane??i
        // Greeting is purely local. The desk, handoff and action cue still
        // come from the live route or from the currently frozen event.
        const over=art.hover===-3-i
        wave[i]+=((over?1:0)-wave[i])*(still?1:1-Math.exp(-12*dt))
        body.position.y+=wave[i]*.139
        body.rotation.x+=.088*travel-.12-.042*wave[i]
        body.rotation.y+=.36*steer+.08*Math.sin(t*.83+lane)
        body.rotation.z+=.37*steer+.104*wave[i]
        body.scale.multiplyScalar(1.075+.126*wave[i])
        body.updateMatrix();m.copy(body.matrix)
        avatar(i,lane,t,still,work,travel)
        continue
      }
      body.updateMatrix();m.copy(body.matrix)
      part(shell,0,-.25,-.03,.17,.177,.16,color)
      part(shell,0,.03,0,.384,.327,.29,color)
      part(shell,0,.026,.152,.345,.265,.197,'#141930')
      for(const side of [-1,1]){
        part(shell,.37*side,-.108+(highlight&&side>0?.19+phase*.09:0)+work*(side>0?.32:.13),0,.066,.132,.083,'#e1e8ff')
        part(eyes,.133*side,.045,.342,.038,still?.072:.07*Math.min(1,.15+Math.abs((t+i*2)%5-3.15)*13),.032,'#a5fcff')
      }
      part(eyes,0,-.395,.038,.088,.04,.088,color)
      part(badge,0,.467+work*.068,0,.243+.096*work,.243+.096*work,.243+.096*work,work>.5?'#ffffff':highlight?'#fff6bf':color,Math.PI*.5)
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
  const capsule=new T.Sphere(new T.Vector3(),.36)
  const contact=new T.Vector3()
  return {paint,point:(i:number)=>crew[i]?points[i]:undefined,current:()=>crew[0]?.route?points[0]:undefined,
    token:(i:number)=>crew[i]?.route?.live,
    progress:(value:number)=>{progress=Math.min(1,Math.max(0,value))},update:(next:Orbit[])=>{
      art.recipient=undefined
      if(orbit)for(let i=0;i<6;i++)if(crew[i]?.route?.live!==next[i]?.route?.live||!next[i])wave[i]=0
      crew=next.slice(0,6)
      for(const token of movements.keys())if(!crew.some(p=>p.route?.live===token))movements.delete(token)
    },hit:(ray:T.Raycaster)=>{
    if(!crew.length)return -1
    const found=ray.intersectObjects(hits,false)[0]
    if(found)return Math.floor(found.instanceId!/found.object.userData.parts)
    if(!orbit)return -1
    // Keep a continuous hit surface between the visor, halo and body as
    // a colleague waves. The volume stays within the avatar's own lane.
    let best=ray.far,which=-1
    for(let i=0;i<crew.length;i++){
      for(const lift of [-.156,.116,.346]){
        capsule.center.copy(points[i])
        capsule.center.y+=lift
        if(!ray.ray.intersectSphere(capsule,contact))continue
        const distance=contact.distanceTo(ray.ray.origin)
        if(distance<ray.near||distance>=best)continue
        best=distance;which=i
      }
    }
    return which
  }}
}
