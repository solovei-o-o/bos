import * as T from 'three'
import type {Art,Parts,XYZ} from '../kit'
import {angle} from '../layout'
import {emblems,tone} from './emblems'
import type {Costume} from './fitting'
import {studio} from './studio'

const midnight='#11163b',steel='#41476e'
const face:XYZ=[Math.PI/2,0,0],flat:XYZ=[0,0,0]

// Use the pilot's actual constellation. Geometry lives for the lifetime of
// the current projection, with one instanced batch per finish and shape.
function engrave(p:Parts,id:number,ink:string){
  const path=emblems[id].map(([x,y]):XYZ=>[(x-16)*.048,(16-y)*.048,.164])
  const vertex=new Set<string>()
  path.forEach((v,i)=>{
    if(i>0){
      p.rod(path[i-1],v,.018,ink,'lamp')
      p.rod([path[i-1][0],path[i-1][1],.126],[v[0],v[1],.126],.037,'#1c2552','metal')
    }
    const key=v.join(',')
    if(vertex.has(key))return
    vertex.add(key)
    const r=i===0?.092:.063
    p.part('seed',v,[r,r,r],ink,'metal')
    const core:XYZ=[v[0],v[1],v[2]+.038]
    p.dot(core,r*.73,'#fffcf2','lamp')
    p.light(core,r*7,r*7,ink,'shine',flat)
    if(i===0){
      p.soft(core,[.022,.315,.026],'#fff4ea','lamp')
      p.soft(core,[.26,.022,.026],'#fff4ea','lamp')
    }
  })
}

function mint(p:Parts,id:number,ink:string,rim:string){
  // Turned edge, stepped bezel, enamel face and star-map pinholes.
  p.disk([0,0,0],1.004,.14,steel,'metal',face)
  p.ring([0,0,0],1,.035,rim,'metal',flat)
  for(const z of [-1,1]){
    p.disk([0,0,z*.086],.971,.034,rim,'metal',face)
    p.disk([0,0,z*.108],.888,.015,midnight,'matte',face)
    p.ring([0,0,z*.127],.947,.033,rim,'metal',flat)
    p.ring([0,0,z*.136],.875,.012,ink,'lamp',flat)
    p.ring([0,0,z*.119],.695,.006,'#767ec0','metal',flat)
  }
  for(let i=0;i<60;i++){
    const a=angle*i/60,x=Math.sin(a),y=Math.cos(a),big=i%5===0
    p.box([x*.998,y*.998,0],[.038,.052,.092],big?ink:rim,big?'lamp':'metal',[0,0,-a])
    p.box([x*.79,y*.79,.126],[big?.019:.01,big?.088:.035,.012],big?rim:steel,big?'lamp':'metal',[0,0,-a])
    if(big)p.dot([x*.79,y*.79,.16],.021,'#fff5cd','lamp')
  }
  engrave(p,id,ink)
  // Recessed orbital seal on the reverse side.
  const back=p.at([0,0,-.131],Math.PI)
  for(let i=0;i<3;i++)back.part('ring:0.025',[0,0,.017],[.583,.257,1],ink,'lamp',[0,0,i*angle/3])
  back.part('faceted',[0,0,.051],[.203,.203,.131],rim,'metal')
  back.dot([0,.565,.078],.048,'#fffde8','lamp')
}

export function award(art:Art,id:number){
  const ink=tone(id),rim=id>=9?'#ffcf80':'#d6dcff'
  const medal=art.group(p=>mint(p,id,ink,rim),art.scene,true)
  const orbit=art.group(p=>{
    p.ring([0,0,0],1.17,.007,ink,'lamp',flat)
    for(let i=0;i<3;i++){
      const a=i*angle/3,x=Math.sin(a),y=Math.cos(a)
      const point:XYZ=[x*1.17,y*1.17,0]
      p.part('seed',point,[.041,.083,.041],rim,'metal',[0,0,-a])
      p.light(point,.38,.38,ink,'shine',flat)
    }
  },art.scene,true)
  art.group(p=>{
    p.disk([0,-.142,0],1.49,.14,steel,'metal')
    p.disk([0,-.057,0],1.39,.03,ink,'lamp')
    p.disk([0,-.009,0],1.36,.063,midnight,'metal')
    for(let i=0;i<3;i++)p.ring([0,.031,0],.38+i*.255,.01,i===1?rim:ink)
    p.light([0,.041,0],3.24,2.1,ink)
    p.light([0,1.49,-.41],4.7,3.88,ink,'shine',flat)
    for(let i=0;i<36;i++){
      const a=i*angle/36
      p.at([0,.028,0],a).box([0,0,1.16],[.029,.025,i%3?.07:.206],i%3?steel:rim,'lamp')
    }
  })
  const glints=art.group(p=>{
    for(let i=0;i<42;i++){
      const a=i*angle/42,r=1.38+((i*37)%13)*.119,h=.024*(1+i%4)
      const point:XYZ=[Math.cos(a)*r,Math.sin(a)*r*.77,i%5*.18-.34]
      p.part('seed',point,[.013,h,.015],i%3?ink:rim,'lamp',[0,0,a+Math.PI/2])
      if(i%3===0)p.light(point,.24,.24,ink,'shine',flat)
    }
  },art.scene,true)
  const key=new T.DirectionalLight(rim,2.7)
  art.scene.add(key)
  studio(art).value.z=5000
  let first:number|undefined
  return (_look:Costume,time:number,still:boolean)=>{
    first??=time
    const age=still?10:Math.max(0,time-first)
    if(still)first=time-10
    const enter=Math.pow(1-Math.min(1,age/.95),3)
    const y=1.307+.045*Math.cos(time*2.39)-enter*.22
    medal.position.y=y
    medal.rotation.set(-.158+.048*Math.sin(time*1.66),enter*angle*.79+.21*Math.sin(time*1.17),-.038*Math.cos(time))
    orbit.position.y=y
    orbit.rotation.set(-.178,.22*Math.sin(time*1.15),time*.39)
    key.position.set(Math.sin(time*1.73)*3,1.3,1.91)
    glints.visible=age<1.53
    if(glints.visible){
      const pop=Math.min(1,age/1.53)
      glints.position.y=y
      glints.rotation.z=pop*.243
      glints.scale.setScalar(.52+1.12*(1-(1-pop)**3))
    }
  }
}
