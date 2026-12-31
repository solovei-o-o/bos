import * as T from 'three'
import {Art,random,type Parts} from '../kit'
import type {Mount} from '../layout'
import type {Instrument} from '../stage'
import {pilot,type Mission} from '../pilot'
import {expression} from './expression'
import {miniature,tint} from './miniatures'
import {studio} from './studio'
import {palette,type Cue} from './operation'
import type {Phase} from '../Signal'

// Only a model selector, earned appearance, effect and viewpoint reach the
// renderer. Neither the record nor the person behind it belongs on the GPU.
export type BenchFrame={
  object:string
  cue:Cue
  pulse:number
  phase?:Phase
  look:Pick<Mission,'level'|'xp'|'color'|'skin'|'badge'>
  angle:number
  pitch:number
  zoom:number
  peek:boolean
}
const tau=2*Math.PI
const metal='#697bbe',ink='#121934',edge='#c1cfff',milk='#f3f5ff'
const ease=T.MathUtils.lerp
const smooth=(n:number)=>T.MathUtils.smoothstep(n,0,1)

function night(art:Art){
  // The planet and stars are original, analytic surfaces in the background
  // pass. No external textures, downloads or offscreen bloom passes.
  const material=new T.ShaderMaterial({
    uniforms:{aspect:{value:1},track:{value:0},ink:{value:new T.Color('#cab9ff')}},
    depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
    varying vec2 pt;
    void main(){pt=uv-.5;gl_Position=vec4(pt*2.,.999,1.);}
    `,
    fragmentShader:`
    varying vec2 pt;
    uniform float aspect,track;
    uniform vec3 ink;
    float hash(vec2 p){
      vec3 r=fract(p.xyx*vec3(.1031,.1030,.0973));
      r+=dot(r,r.yzx+33.33);
      return fract((r.x+r.y)*r.z);
    }
    void main(){
      vec2 uv=pt*vec2(aspect,1.);
      vec2 arc=uv-vec2(-.82+.14*track,-1.23);
      float rim=length(arc)-1.51;
      vec3 haze=vec3(.15,.31,.93)*.73+ink*.24;
      vec3 col=vec3(.035,.044,.112)+haze*.078;
      for(int i=0;i<2;i++){
        float f=float(i);
        vec2 st=(uv+vec2(track*(.028+f*.08),.31*f))*(19.+f*26.);
        vec2 p=floor(st);
        float h=hash(p);
        vec2 j=vec2(hash(p+1.),hash(p+8.));
        float r=length(fract(st)-(.09+.82*j));
        float s=max(fwidth(uv.y)*(19.+f*26.),.001);
        col+=mix(vec3(.29,.48,.85),ink,h)*step(.733,h)
            *(.13+.69*j.y)*(1.-smoothstep(.0,.018+s*1.14,r));
      }
      col=mix(col,vec3(.06,.099,.23)+.09*haze,1.-smoothstep(-.01,.0,rim));
      col+=haze*(.19*exp(-abs(rim)*6.)+.36*exp(-abs(rim)*46.));
      col+=vec3(.43,.88,1.)*.45*exp(-abs(rim)*330.);
      col+=ink*.26*exp(-6.*length(uv-vec2(-.09,-.036)));
      col*=1.-.44*smoothstep(.22,.74,length(pt));
      gl_FragColor=vec4(col,1.);
    }`})
  const plane=new T.Mesh(art.select('plane'),material)
  plane.frustumCulled=false;plane.renderOrder=-60
  art.scene.add(plane)
  art.onFree(()=>material.dispose())
  return material.uniforms
}
function platform(p:Parts,c:string){
  p.light([0,-.418,0],6.3,6.3,c)
  for(const [i,[r,y,h]] of [[1.14,-.342,.116],[1.37,-.246,.112],[1.49,-.165,.064],[1.52,-.082,.139],[1.43,.008,.062],[1.24,.043,.039]].entries()){
    const color=[ink,metal,c,ink,metal,ink][i]
    p.disk([0,y,0],r,h,color,i===2?'lamp':'metal')
  }
  p.ring([0,.058,0],1.372,.015,c)
  p.ring([0,.075,0],1.097,.009,edge)
  p.ring([0,.081,0],.913,.018,c)
  p.disk([0,.092,0],.806,.136,metal,'metal')
  p.disk([0,.152,0],.772,.083,ink)
  p.ring([0,.189,0],.656,.019,c)
  p.ring([0,.191,0],.522,.008,edge)
  p.light([0,.195,0],2.65,2.65,c)
  for(let i=0;i<84;i++){
    const q=p.at([0,0,0],tau*i/84)
    q.box([0,.071,1.305],[.029,.025,i%7?.057:.145],i%7?ink:milk,i%7?'matte':'lamp')
    if(i%7)continue
    q.soft([0,-.077,1.461],[.291,.159,.18],metal,'metal')
    q.box([0,-.074,1.556],[.162,.034,.018],c,'lamp')
    q.soft([0,-.26,1.267],[.207,.168,.267],ink,'metal')
    q.box([0,-.335,1.302],[.121,.026,.072],c,'lamp')
    q.box([0,.076,1.011],[.136,.032,.093],c,'lamp')
  }
  // Light gate behind the workpiece.
  p.ring([0,1.106,-.778],1.009,.035,metal,'metal',[0,0,0])
  p.ring([0,1.106,-.771],.961,.011,c,'lamp',[0,0,0])
  p.light([0,1.12,-.815],3.05,3.05,c,'shine',[0,0,0])
  for(const s of [-1,1]){
    p.rod([s*.888,.078,-.54],[s*.801,.706,-.773],.052,ink,'metal')
    p.rod([s*.888,.148,-.49],[s*.803,.594,-.673],.021,c,'lamp')
    p.soft([s*.866,.182,-.628],[.282,.278,.241],metal,'metal')
    p.dot([s*1.021,1.107,-.737],.059,milk,'lamp')
    p.light([s*1.021,1.107,-.681],.624,.624,c,'shine',[0,0,0])
  }
}
function flashes(art:Art){
  const spark=random(604),rays=art.group(p=>{
    for(let i=0;i<36;i++){
      const a=i/36*tau,x=Math.cos(a),z=Math.sin(a)
      const r=.735+.265*spark()
      const q=p.at([x*r,spark()*.484,z*r],-a)
      const c=[milk,'#ffb879','#80ffcd','#9ba5ff'][i%4]
      q.part('seed',[0,0,0],[.016,.031+spark()*.049,.013],c,'lamp',[0,0,-.643])
      if(i%3===0)q.light([0,0,0],.27,.291,c,'shine',[0,0,0])
    }
  },art.scene,true)
  const wave=art.group(p=>{
    p.ring([0,0,0],1,.011,'#a8ffe2')
    p.ring([0,-.06,0],.938,.017,'#9b93ff')
  },art.scene,true)
  return (age:number,still:boolean,landing:boolean)=>{
    const u=age/1.26
    wave.visible=!still&&landing&&u<.72
    rays.visible=!still&&landing&&u<1
    if(!rays.visible)return
    rays.position.y=.43+1.12*(4*u*(1-u))
    rays.scale.setScalar(.36+.92*Math.sin(u*Math.PI))
    rays.rotation.y=u*1.71
    wave.position.y=.206+.64*Math.sin(u*4.36)
    wave.scale.setScalar(.583+.937*Math.sin(u*4.36))
  }
}

export function workbench(initial:BenchFrame){
  let next=initial,object='',last=-1,since=0
  let angle=initial.angle,pitch=initial.pitch,zoom=initial.zoom
  const scene=new T.Scene(),art=new Art(scene),sky=night(art)
  art.award.update(initial.look.xp,false,0)
  const camera=new T.PerspectiveCamera(29,1,.1,36)
  const key=new T.DirectionalLight('#fff0ef',2.62)
  key.position.set(-5,7,5)
  const edgeLight=new T.DirectionalLight('#76bcff',2.87)
  edgeLight.position.set(6,1.3,-4)
  const spot=new T.PointLight('#d5acff',2.3,3.1)
  spot.position.set(-.42,.84,.17)
  scene.add(key,edgeLight,spot,new T.HemisphereLight('#f0edff','#b3caff',1.57))
  const tintColor=tint(initial.object)
  art.group(p=>platform(p,tintColor),scene,true)
  const beacon=art.group(p=>{
    for(let i=0;i<3;i++){
      const q=p.at([0,0,0],i*tau/3)
      q.part('seed',[0,0,.864],[.029,.078,.029],milk,'lamp',[.878,0,0])
      for(let j=1;j<=6;j++)q.at([0,0,0],-.077*j).dot([0,0,.864],.024-.0027*j,tintColor,'lamp')
    }
  },scene,true)
  const sweep=art.group(p=>{
    p.ring([0,0,0],.781,.011,'#80efff')
    p.ring([0,.064,0],.862,.006,milk)
    p.light([0,.001,0],1.89,1.822,'#44e8ff')
  },scene,true)
  const impact=flashes(art)
  const pilotAt=(x:number,y:number,z:number):Mount=>({
    tip:[x,y+1,z],center:[x,y+.6,z],dock:[x,y,z],footprint:.37
  })
  const actor=pilot(art,[pilotAt(.979,.199,.805),pilotAt(.833,.613,.515),pilotAt(.746,.105,.696),
    pilotAt(.894,.502,.866)],.398,true,expression)
  const beam=art.group(p=>{
    p.rod([0,0,0],[0,1,0],.011,'#82e5ff','lamp')
    p.rod([0,0,0],[0,1,0],.03,'#a0caff','glass')
    for(let i=0;i<5;i++)p.dot([0,i/5,0],.021,milk,'lamp')
  },scene,true)
  const dir=new T.Vector3(),hand=new T.Vector3(),up=new T.Vector3(0,1,0)
  const pointer=art.group(p=>{
    p.dot([0,0,0],.046,milk,'lamp')
    p.light([0,0,.022],.468,.461,'#78cfff','shine',[0,0,0])
  },scene,true)
  studio(art)
  let piece:{art:Art;node:T.Group}|undefined
  function mountProp(name:string){
    if(piece){scene.remove(piece.node);piece.art.dispose()}
    const item=new Art(new T.Scene())
    const node=item.group(p=>miniature(p,name,tint(name)),item.scene,true)
    studio(item)
    scene.add(node)
    piece={art:item,node}
    object=name
  }
  const pilotProjection=new T.Vector3(),centre=new T.Vector3()
  let objectTarget:HTMLButtonElement|undefined
  function locateObject(node:T.Group,width:number,height:number){
    if(!objectTarget)return
    centre.copy(node.position).project(camera)
    const x=Math.round((centre.x+1)*width*.5)
    const y=Math.round((1-centre.y)*height*.5)
    const size=Math.round(Math.max(48,Math.min(258,height*.61*camera.projectionMatrix.elements[5]/camera.position.distanceTo(node.position))))
    const css='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)'
    if(objectTarget.style.transform!==css)objectTarget.style.transform=css
    if(objectTarget.style.width!==size+'px')objectTarget.style.width=size+'px'
    objectTarget.style.visibility='visible'
  }
  let target:HTMLButtonElement|undefined,lastX=0,lastY=0,lastScale=0
  function locatePilot(width:number,height:number){
    if(!target||!art.copilot)return
    pilotProjection.set(0,1.02,0).applyMatrix4(art.copilot.matrixWorld).project(camera)
    const x=Math.round((pilotProjection.x+1)*width*.5)
    const y=Math.round((1-pilotProjection.y)*height*.5)
    const radius=Math.min(1.86,Math.max(1,Math.min(width,height)/330))
    if(x===lastX&&y===lastY&&radius===lastScale)return
    lastX=x;lastY=y;lastScale=radius
    target.style.visibility=x<0||y<0||x>width||y>height?'hidden':'visible'
    target.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+radius+')'
  }
  const draw:Instrument=(renderer,dt,t,still,width,height)=>{
    const {cue,phase,look}=next
    if(!piece||next.object!==object)mountProp(next.object)
    if(next.pulse!==last){last=next.pulse;since=t}
    const age=t-since,clock=still?0:t
    const inspecting=cue==='scan',working=cue==='weave',reward=cue==='commit'
    const settling=still?1:smooth(age/.56)
    const glow=palette[cue]
    const fraction=still?1:1-Math.exp(-11*dt)
    angle=ease(angle,next.angle,fraction)
    pitch=ease(pitch,next.pitch,fraction)
    zoom=ease(zoom,next.zoom,fraction)
    const theta=angle+.045*Math.sin(clock*.39)
    const ratio=width/height
    const size=Math.max(3.43+.64*Math.sin(pitch)+.24*Math.abs(Math.sin(angle)),3.744/ratio)
    const distance=size/(2*Math.tan(camera.fov*Math.PI/360)*zoom)
    if(ratio!==camera.aspect){camera.aspect=ratio;camera.updateProjectionMatrix()}
    camera.position.set(distance*Math.sin(theta)*Math.cos(pitch),.811+distance*Math.sin(pitch),distance*Math.cos(theta)*Math.cos(pitch))
    camera.lookAt(0,.811,0)
    sky.aspect.value=ratio;sky.track.value=Math.sin(theta)
    sky.ink.value.set(glow)
    spot.color.set(glow)
    spot.intensity=working?3.6:1.75+(1-settling)*2.87
    const model=piece!.node
    model.position.set(-.085,1.184+.04*Math.sin(clock*2.888)+.27*(1-settling),.018)
    model.rotation.set(-.061-.035*Math.cos(clock*1.752),.17*Math.sin(clock*.934)+theta*.632-(1-settling)*.734,.051*Math.cos(clock*2.05))
    model.scale.setScalar((next.peek?1.385:1.247)*(.782+.218*settling))
    beacon.position.y=.233;beacon.rotation.y=clock*(working?2.36:.517)
    sweep.visible=inspecting||working
    sweep.position.y=.383+1.257*(.5+.5*Math.cos(clock*4.282))
    impact(age,still,reward)
    const index=working?1:inspecting?2:reward||cue==='offer'||cue==='answer'?3:0
    art.award.tick(performance.now(),still)
    art.mission={...look,signals:[],focus:working,history:cue==='replay',replay:cue==='replay'}
    art.hover=next.peek?-2:-1
    actor(clock,index,still,theta-.324,phase)
    beam.visible=pointer.visible=working||inspecting
    if(beam.visible&&art.copilot){
      hand.set(-.492,.619,.354)
      art.copilot.localToWorld(hand)
      pointer.position.set(-.141+.303*Math.cos(clock*3.47),1.132+.325*Math.sin(clock*3.473),.298)
      dir.subVectors(pointer.position,hand)
      beam.position.copy(hand)
      beam.scale.y=dir.length()
      beam.quaternion.setFromUnitVectors(up,dir.normalize())
    }
    renderer.render(scene,camera)
    locateObject(model,width,height)
    locatePilot(width,height)
  }
  return {draw,anchor:(el:HTMLButtonElement|null,object:HTMLButtonElement|null)=>{
    target=el??undefined;objectTarget=object??undefined
  },update:(value:BenchFrame)=>{
    art.award.update(value.look.xp,value.cue!=='replay'&&!document.hidden,performance.now())
    next=value
  },release:()=>{piece?.art.dispose();piece=undefined;art.dispose()}}
}
