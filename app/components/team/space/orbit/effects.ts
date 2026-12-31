import * as T from 'three'
import {ribbons} from './ribbons'
import {angle,type Mount} from '../layout'
import {random,type Art} from '../kit'
import {cueFor,palette,type Cue} from './operation'

// A bounded, reusable particle buffer for the whole world. No DOM, account
// fields or event text. Trails follow actual animated positions in world space.
const limit=320,streak=26
function luminous(art:Art){
  const vertices=new Float32Array(limit*3)
  const colour=new Float32Array(limit*4)
  const radius=new Float32Array(limit)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(vertices,3))
  geo.setAttribute('light',new T.BufferAttribute(colour,4))
  geo.setAttribute('diameter',new T.BufferAttribute(radius,1))
  const height={value:1}
  const ink=new T.ShaderMaterial({
    uniforms:{height},toneMapped:false,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      attribute vec4 light;
      attribute float diameter;
      uniform float height;
      varying vec4 rgb;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(height*projectionMatrix[1][1]*diameter*.5/max(.001,gl_Position.w),1.5,124.);
        rgb=light;
      }`,
    fragmentShader:`
      varying vec4 rgb;
      void main(){
        vec2 st=(gl_PointCoord-.5)*2.;
        float d=dot(st,st);
        float k=exp(-5.*d)*.4+exp(-43.*d)*.67+exp(-184.*d);
        gl_FragColor=vec4(rgb.rgb,rgb.a*k*(1.-smoothstep(.85,1.,d)));
      }`
  })
  const cloud=new T.Points(geo,ink)
  for(const attr of Object.values(geo.attributes))(attr as T.BufferAttribute).setUsage(T.DynamicDrawUsage)
  const size=new T.Vector2()
  cloud.onBeforeRender=renderer=>{height.value=renderer.getDrawingBufferSize(size).y}
  cloud.renderOrder=4;cloud.frustumCulled=false;art.scene.add(cloud)
  art.onFree(()=>{geo.dispose();ink.dispose()})
  let n=0
  function mote(x:number,y:number,z:number,r:number,c:T.Color,a:number){
    if(n===limit||a<.015||r<.018)return
    vertices[n*3]=x;vertices[n*3+1]=y;vertices[n*3+2]=z
    colour[n*4]=c.r;colour[n*4+1]=c.g;colour[n*4+2]=c.b;colour[n*4+3]=a
    radius[n++]=r
  }
  function submit(){
    cloud.visible=n>0
    geo.setDrawRange(0,n)
    for(const attr of Object.values(geo.attributes))attr.needsUpdate=true
    n=0
  }
  return {mote,submit}
}

const smooth=(t:number)=>t*t*(3-2*t)
const sat=(u:number)=>Math.max(0,Math.min(1,u))

export function effects(art:Art,spots:Mount[]){
  const {mote,submit}=luminous(art)
  const trail=Array.from({length:streak},()=>new T.Vector3())
  const paletteColour=(hex:string)=>new T.Color(hex).convertLinearToSRGB()
  const cyan=paletteColour('#6eeaff'),purple=paletteColour('#a586ff'),warm=paletteColour('#ffbd62')
  const tint=new T.Color(),origin=new T.Vector3(),target=new T.Vector3()
  const anchor=new T.Vector3(),local=new T.Vector3()
  const roll=random(7123)
  const seeds=Array.from({length:72},()=>({a:roll()*angle,f:roll(),r:roll(),d:.32+roll()*.8}))
  let last:Cue='rest',seat=-1,phaseAt=-10,launch=-10,hover=-1,age=-20
  const lightRails=ribbons(art)
  let started=false,history=0,flightTime=-1,hoverAt=-1
  // Tiny crystal fragments lift off only when a specific room is targeted.
  const path=new T.Object3D()
  const metal=new T.MeshBasicMaterial({toneMapped:false})
  const pieces=new T.InstancedMesh(art.select('seed'),metal,24)
  pieces.frustumCulled=false;pieces.instanceMatrix.setUsage(T.DynamicDrawUsage)
  for(let i=0;i<24;i++)pieces.setColorAt(i,cyan)
  art.scene.add(pieces)
  art.onFree(()=>{metal.dispose();pieces.dispose()})
  const pigment=new T.Color()
  function shard(x:number,y:number,z:number,r:number,c:string,turn:number){
    if(pieces.count>=24||r<.01)return
    path.position.set(x,y,z);path.scale.set(r*.74,r*1.72,r*.74)
    path.rotation.set(.327,turn,.27*Math.sin(turn));path.updateMatrix()
    pieces.setMatrixAt(pieces.count,path.matrix);pieces.setColorAt(pieces.count++,pigment.set(c))
  }

  return (t:number,dt:number,id:number,still:boolean,pulse?:string)=>{
    const m=art.mission
    const cue=cueFor(m,pulse)
    const thread=m?.interaction==='thread'
    const active=cue==='weave'||cue==='ponder'||cue==='scan'
    const confirmed=cue==='answer'||cue==='commit'
    const clock=still?0:t
    pieces.count=0
    tint.set(palette[cue]).convertLinearToSRGB()
    if(art.hover!==hover){hover=art.hover;hoverAt=t}
    if(seat!==id||cue!==last){
      // A late viewer sees the current state without replaying old rewards.
      phaseAt=started?t:-10
      seat=id;last=cue;age=0
    }else age+=dt
    const {age:rewardAge,rankUp}=art.award
    const p=art.copilot
    if(p)p.localToWorld(anchor.set(0,.15,-.021))
    if(p&&!still){
      if(art.contact==='approach')launch=t
      if(!started||t<flightTime||t-flightTime>.33||anchor.distanceToSquared(trail[0])>16){
        for(const v of trail)v.copy(anchor)
        history=1
      }else if(t-flightTime>=.012){
        for(let i=streak-1;i>0;i--)trail[i].copy(trail[i-1])
        trail[0].copy(anchor)
        history=Math.min(streak,history+1)
      }
      flightTime=t
      // An exhaust wake drawn from the actual body, also around a turn.
      if(t-launch<.45&&history>1){
        const scale=sat(1-(t-launch)*2.22)
        for(let i=1;i<history;i++){
          const f=1-i/history
          const v=trail[i],r=.73*f*scale
          for(let j=0;j<3;j++){
            local.lerpVectors(trail[i-1],v,j/3)
            mote(local.x,local.y,local.z,r,i>8?purple:cyan,.47*f)
          }
          mote(v.x+.16*Math.sin(i*1.9),v.y+.16*Math.cos(i),v.z,.36*f,purple,.63)
        }
      }
    }else{launch=phaseAt=-100;history=0;flightTime=-1}

    lightRails(trail,history,still?0:sat(1-(t-launch)*2.22),anchor,still||!rankUp?100:rewardAge,m?.level??1)
    const [x,,z]=spots[id].center
    origin.set(x,1.79,z)
    if(art.point)origin.copy(art.point)
    else if(id!==0&&art.sockets[id])origin.copy(art.sockets[id])
    const elapsed=clock-phaseAt
    if(!still&&art.contact==='approach')age=0
    if(!still&&age<1.37&&age>.04&&elapsed<3&&art.contact!=='approach'&&cue!=='rest'){
      const u=sat(age/1.37)
      const r=(.35+smooth(u)*(id===0?2.89:1.55))
      for(let j=0;j<28;j++){
        const a=angle*j/28-clock*.32
        mote(origin.x+Math.cos(a)*r,origin.y+(u-.6)*.36,origin.z+Math.sin(a)*r,.31,tint,.62*(1-u))
      }
    }
    if(id===0&&thread&&active){
      // Three distinct motions: gathering, assembly and a return scan.
      for(let j=0;j<48;j++){
        const s=seeds[j]
        const u=(s.f+clock*(cue==='weave'?.88:cue==='scan'?.59:.31))%1
        const a=(j%3)*angle/3+u*2.7+clock*1.43
        const r=cue==='ponder'?2.96-1.72*u:cue==='scan'?1.77:1.14+Math.sin(u*Math.PI)*.65
        const y=cue==='weave'?.43+u*2.9:cue==='scan'?1.94+1.24*Math.sin(clock*4.):.511+u*2.21
        const direction=cue==='weave'?s.a+clock*1.32:cue==='scan'?j*angle/48:a
        const px=Math.cos(direction)*r,pz=Math.sin(direction)*r
        const fade=cue==='scan'?.79:sat(Math.sin(u*Math.PI)*1.71)
        mote(px,y,pz,cue==='scan'?.367:.49,tint,fade*.57)
        if(cue==='weave'&&j%3===0)shard(px,y,pz,fade*.091,palette[cue],direction)
      }
    }else if(id===0&&(cue==='hold'||cue==='offer'||cue==='error')){
      for(let i=0;i<10;i++){
        const a=i/10*angle+clock*.33,r=1.75+.077*Math.sin(clock*2.6)
        const y=1.69+.66*Math.cos(2.51*clock)
        mote(Math.cos(a)*r,y,Math.sin(a)*r,.883,tint,.72)
      }
    }
    if(!still&&((confirmed||cue==='arrival')&&age<1.44&&elapsed<3&&art.contact!=='approach'||rewardAge<1.68)){
      const earned=rewardAge<1.68
      const u=sat(earned?rewardAge/1.68:age/1.44)
      for(let i=0;i<seeds.length;i++){
        const s=seeds[i],g=earned?anchor:origin
        const r=u*(.72+1.64*s.r)
        const a=s.a+u*.44,px=g.x+Math.cos(a)*r,pz=g.z+Math.sin(a)*r
        const y=g.y+(earned?.84:.32)+u*(3.46*s.d)-u*u*2.16
        const col=earned&&i%2===0?warm:tint
        mote(px,y,pz,s.d*.62*(1-u*.45),col,(1-u*u)*.85)
        if(i%4===0)shard(px,y,pz,(1-u)*.095,earned?'#ffcd79':palette[cue],a+u*7)
      }
    }
    if(hover>=0&&spots[hover]&&m?.detail===undefined){
      target.set(...spots[hover].center)
      for(let i=0;i<18;i++){
        const s=seeds[i]
        const tLocal=still?0:t-hoverAt
        const u=(s.f+tLocal*.53)%1
        const a=s.a+tLocal*.31,r=hover?3.121:2.912
        const px=target.x+r*Math.cos(a),pz=target.z+r*Math.sin(a)*.89
        const h=-.21+u*2.21
        const power=still?.35:Math.sin(u*Math.PI)*Math.min(1,tLocal*8)
        mote(px,h,pz,.52,cyan,power*.76)
      }
    }
    if(m?.detail===undefined){
      for(let j=0;j<44;j++){
        const s=seeds[j],a=s.a+clock*(.045+s.r*.021),r=3.+s.f*10.
        const h=-1.87+s.r*.41
        mote(Math.cos(a)*r,h,Math.sin(a)*r,.34*s.d,j%3?purple:cyan,(.48+.38*Math.cos(clock*s.d+s.a)))
      }
    }
    pieces.visible=pieces.count>0
    if(pieces.visible){pieces.instanceMatrix.needsUpdate=true;pieces.instanceColor!.needsUpdate=true}
    started=true
    submit()
  }
}
