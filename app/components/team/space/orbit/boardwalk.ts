import * as T from 'three'
import {colours,type Shape} from '../layout'
import type {Art,Parts,XYZ} from '../kit'

const alloy='#6779a9',ink='#1b224d',base='#343f70',silver='#d5e0ff',ice='#a3d8ff'
const action:Partial<Record<Shape,XYZ>>={
  nucleus:[-1.89,1.34,.34],tasks:[-.799,.901,.971],team:[0,2,-1.7],
  traffic:[-.872,1.398,.076],sales:[-.63,.965,.705],notes:[-.418,1.398,.872]
}

function consoleWing(p:Parts,s:number){
  const q=p.at([0,0,0],-s*.165,1,s<0?100:101)
  // Retractable docking platform with a split hydraulic strut, guide lights,
  // clear footwell and floating dial. All three are local view controls.
  q.soft([0,-.415,0],[1.27,.316,2.4],ink,'metal')
  q.soft([0,-.329,0],[1.284,.049,2.41],ice,'lamp')
  q.soft([0,-.165,0],[1.394,.292,2.535],alloy,'metal')
  q.soft([0,-.098,0],[1.42,.156,2.528],silver)
  q.soft([0,-.012,0],[1.206,.024,2.316],base)
  for(const z of [-.78,.78]){
    q.soft([-s*.682,-.21,z],[.62,.212,.314],alloy,'metal')
    q.box([-s*.657,-.123,z],[.63,.036,.092],ice,'lamp')
  }
  for(const side of [-1,1]){
    const x=side*.516
    q.rod([x,.061,-.62],[x*1.04,.866,-.36],.059,alloy,'metal')
    q.rod([x,.101,.792],[x*1.04,.866,-.36],.034,silver,'metal')
    q.dot([x*1.04,.866,-.36],.084,ice,'lamp')
    for(let i=0;i<4;i++)q.box([x,.022,.533+i*.137],[.067,.03,.065],i===0?ice:alloy,'lamp')
  }
  q.disk([0,.081,.017],.486,.149,ink,'metal')
  q.disk([0,.171,.017],.398,.041,alloy,'metal')
  q.ring([0,.215,.017],.343,.021,ice,'lamp')
  q.light([0,.238,.017],1.22,1.22,ice)
  q.soft([0,1.156,-.715],[.328,2.121,.13],base,'metal')
  q.soft([0,1.157,-.645],[.072,2.226,.07],ice,'lamp')
  q.dot([0,2.321,-.715],.09,silver,'metal')
  q.light([0,2.321,-.611],.74,.65,ice,'shine',[0,0,0])
  q.light([0,-.699,.095],2,4.36,alloy)
}

function dial(p:Parts){
  const front:XYZ=[Math.PI/2,0,0]
  p.disk([0,0,-.04],.596,.145,ink,'metal',front)
  p.disk([0,0,.048],.534,.057,base,'metal',front)
  p.disk([0,0,.117],.493,.114,ink,'lamp',front)
  p.ring([0,0,.126],.501,.023,ice,'lamp',[0,0,0])
  p.light([0,.02,.24],1.777,1.777,'#6c73b8','shine',[0,0,0])
  for(let i=0;i<28;i++){
    const a=2*Math.PI*i/28
    p.box([.565*Math.cos(a),.565*Math.sin(a),.052],[i%7?.041:.107,.023,.02],i%7?alloy:silver,'lamp',[0,0,a])
  }
}

function stylus(p:Parts){
  const q=p.at([0,0,0],-.07,1,102)
  q.soft([0,0,0],[.647,.122,.434],ink,'metal')
  q.soft([0,.056,0],[.619,.058,.413],silver,'metal')
  q.soft([.027,.085,0],[.493,.013,.326],ice,'lamp')
  q.dot([-.261,.091,0],.024,silver,'lamp')
  q.rod([.357,.141,.15],[.157,.143,-.247],.031,base,'metal')
  q.light([0,.112,0],.778,.621,ice)
}

function terminal(p:Parts,s=1){
  const q=p.at([0,0,0],s*.13,1,s===1?103:104)
  // Low-profile glass projector set into the near edge of the platform.
  q.soft([0,-.076,0],[.96,.171,.46],ink,'metal')
  q.soft([0,.019,0],[.915,.068,.451],silver,'metal')
  q.box([0,.055,0],[.77,.018,.232],base)
  q.box([0,.067,.036],[.58,.02,.067],ice,'lamp')
  q.light([0,.071,.036],.87,.355,ice)
  q.light([0,.246,.01],.618,.634,ice,'shine',[0,0,0])
  for(const s of [-1,1]){
    q.rod([s*.206,.079,.023],[s*.283,.509,.017],.009,ice,'lamp')
    q.dot([s*.286,.536,.017],.018,ice,'lamp')
  }
}

function illuminated(group:T.Group){
  const values:{mesh:T.InstancedMesh;ids:number[]}[]=[]
  const v=new T.Color(),ref=new T.Color(ice)
  group.traverse(mesh=>{
    if(!(mesh instanceof T.InstancedMesh)||!mesh.instanceColor)return
    const ids:number[]=[]
    for(let i=0;i<mesh.count;i++){
      mesh.getColorAt(i,v)
      if(Math.abs(v.r-ref.r)+Math.abs(v.g-ref.g)+Math.abs(v.b-ref.b)<.0001)ids.push(i)
    }
    if(ids.length)values.push({mesh,ids})
  })
  let last=''
  return (c:string)=>{
    if(c===last)return
    last=c;v.set(c)
    for(const {mesh,ids} of values){
      for(const i of ids)mesh.setColorAt(i,v)
      mesh.instanceColor!.needsUpdate=true
    }
  }
}

export function boardwalk(art:Art,sites:XYZ[],kinds:Shape[]){
  const wings=[-1,1].map((s,i)=>{
    const wing=art.group(p=>consoleWing(p,s),art.scene,true)
    const port=art.group(p=>dial(p.at([0,0,0],0,1,100+i)),wing,true)
    wing.visible=false
    return {wing,port,s,h:0,tint:illuminated(wing)}
  })
  const pad=art.group(stylus,art.scene,true)
  const colour=illuminated(pad)
  pad.visible=false
  const hub=art.group(terminal,art.scene,true)
  const chart=art.group(p=>terminal(p,-1),art.scene,true)
  const accent=illuminated(chart)
  const edge=illuminated(hub)
  hub.visible=chart.visible=false
  const probes=Array.from({length:6},()=>new T.Vector3())
  const empty:T.Vector3[]=[]
  const center=new T.Vector3()
  let prev=-1
  return (depth:number,seat:number,dt:number,still:boolean,t:number,hall:number)=>{
    const visible=depth>.37&&art.mission?.detail===seat
    if(!visible){
      if(prev!==-1){
        for(const x of wings)x.wing.visible=false
        pad.visible=false;hub.visible=chart.visible=false;prev=-1
      }
      return empty
    }
    center.set(...sites[seat])
    const span=T.MathUtils.smoothstep(depth,.37,.998)
    const clock=still?0:t
    const marker=action[kinds[seat]]
    const swapped=seat!==prev
    prev=seat
    for(let i=0;i<wings.length;i++){
      const a=wings[i],{wing,port,s}=a
      wing.visible=true
      const hot=art.hover===100+i?1:0
      a.h=still||swapped?hot:T.MathUtils.damp(a.h,hot,15,dt)
      const other=(seat+s+sites.length)%sites.length
      a.tint(colours[other])
      wing.position.set(s*(3.627+.59*(1-span)),-2.445*(1-span),-.44).add(center)
      wing.rotation.z=-s*.84*(1-span)
      wing.scale.setScalar(.29+.71*span)
      port.position.set(0,1.249+.147*a.h+.044*Math.sin(clock*1.54+i),-.056+a.h*.177)
      port.rotation.set(-.158,-s*.309,.088*Math.sin(clock*.672+i*1.81))
      port.scale.setScalar(1+.108*a.h)
      port.localToWorld(probes[i].set(0,0,.194))
    }
    pad.visible=!!marker&&kinds[seat]!=='team'
    probes[2].setScalar(NaN)
    if(marker){
      const on=art.hover===102
      colour(on?'#ffffff':colours[seat])
      pad.position.set(...marker).add(center)
      pad.position.y-=.162+.066*(1-span)
      pad.rotation.set(-.055,-.122,.016)
      pad.scale.setScalar((on?1.09:1)*span)
      probes[2].set(...marker).add(center)
      if(pad.visible)probes[2].y+=.279
    }
    const lit=art.hover===103
    hub.visible=hall<.44
    edge(lit?'#ffffff':colours[seat])
    hub.position.set(-1.59,-.15*(1-span)+.013,1.881).add(center)
    hub.scale.setScalar((lit?1.1:1)*span)
    probes[3].copy(hub.position)
    probes[3].y+=.379+.017*Math.sin(clock*1.74)
    const picking=art.hover===104
    chart.visible=hall<.44
    accent(picking?'#ffffff':colours[seat])
    // Keep the projection clear of the right-hand pilot and held records.
    chart.position.set(.9,-.15*(1-span)+.013,2.053).add(center)
    chart.scale.setScalar((picking?1.1:1)*span)
    probes[4].copy(chart.position)
    probes[4].y+=.379+.017*Math.sin(clock*1.74+.569)
    probes[5].setScalar(NaN)
    return probes
  }
}
