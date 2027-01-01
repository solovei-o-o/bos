import * as T from 'three'
import {type Assembly,type Mount,type Shape,colours,platforms,angle} from './layout'
import {type Art,type Parts,type XYZ,delta,pi,polar,random} from './kit'
import {pilot} from './pilot'

const steel='#6175a6',outer='#344266',undercarriage='#171e3a',pearl='#e6edff',ice='#98d7ff'
const face:XYZ=[0,0,0]
function island(p:Parts,c:string){
  p.light([0,-.594,0],4.92,4.927,c)
  p.disk([0,-.418,0],1.064,.243,undercarriage,'metal')
  p.disk([0,-.3,0],1.176,.077,c,'lamp')
  p.disk([0,-.166,0],1.354,.228,outer,'metal')
  p.disk([0,-.065,0],1.323,.075,steel,'metal')
  p.disk([0,-.022,0],1.215,.063,undercarriage)
  p.ring([0,.025,0],1.163,.026,c)
  p.disk([0,.018,0],1.09,.071,outer,'metal')
  p.light([0,.064,0],2.94,2.93,c)
  for(let k=0;k<24;k++){
    const a=angle*k/24,u=p.at(polar(a,1.302,-.101),-a)
    u.box([0,0,0],[.118,.098,.041],k%6?undercarriage:c,k%6?'metal':'lamp')
  }
}
function glyph(s:Parts,shape:Shape,c:string){
  const p=s.at([0,.086,0])
  p.socket([0,.81,.41])
  if(shape==='traffic'||shape==='trading'){
    p.socket([.43,1.15,.45])
    const trades=shape==='trading'
    const h=trades?[.66,.35,.84,.6,1.054]:[.36,.666,.498,.98,1.281]
    for(let i=0;i<h.length;i++){
      const x=(i-2)*.319
      const v=h[i],col=i%2?trades?'#fc92af':ice:c
      if(trades){
        p.post([x,v+.046,0],.024,.856,col,'lamp')
        p.soft([x,v+.023,0],[.196,.478,.199],col)
      }else{
        p.moving(i).soft([x,v/2,0],[.255,v,.384],i%2?steel:c,'metal')
        p.moving(i).soft([x,v,0],[.246,.053,.345],col,'lamp')
      }
    }
    const pts:XYZ[]=[[-.823,.324,.433],[-.329,.919,.433],[.061,.658,.433],[.728,1.282,.433]]
    for(let i=0;i<pts.length;i++){
      p.dot(pts[i],.058,pearl,'lamp')
      if(i!==0)p.rod(pts[i-1],pts[i],.029,pearl,'lamp')
    }
  }else if(shape==='tasks'){
    p.socket([.16,.753,.2])
    p.soft([0,.77,0],[1.18,1.51,.205],c)
    p.soft([0,.76,.119],[1,1.28,.062],pearl)
    p.soft([0,1.43,.166],[.52,.184,.076],steel,'metal')
    for(let i=0;i<3;i++){
      const y=1.09-i*.337
      p.moving(i).box([.154,y,.162],[.49,.067,.028],outer)
      if(i===2)p.ring([-.295,y,.171],.081,.022,steel,'metal',face)
      else{
        p.rod([-.403,y,.176],[-.322,y-.077,.176],.03,outer)
        p.rod([-.322,y-.077,.176],[-.186,y+.098,.176],.03,outer)
      }
    }
  }else if(shape==='team'){
    for(const i of [-1,1,0]){
      const person=p.at([i*.51,.084,i?-.18:.214],0,i?.75:1)
      person.ball([0,.226,0],[.425,.31,.324],i===0?c:steel)
      person.ball([0,.777,0],[.31,.31,.3],i===0?pearl:c)
    }
    p.socket([.22,1.4,.046])
    p.moving(0).soft([.22,1.384,-.116],[.864,.336,.192],c)
    for(const x of [.02,.22,.42])p.moving(0).dot([x,1.385,.004],.044,outer)
  }else if(shape==='office'){
    for(const [x,z,w,h] of [[-.494,-.15,.6,1.03],[.089,-.31,.634,1.521],[.563,.074,.471,.91],[-.157,.393,.798,.51]]){
      p.soft([x,h/2,z],[w,h,.537],steel,'metal')
      p.soft([x,h,z],[w,.078,.552],c,'lamp')
      for(let j=.18;j<h-.098;j+=.222){
        p.box([x,j,z+.276],[w*.786,.082,.013],j<.73?ice:c,'lamp')
        p.box([x+w*.5+.006,j,z],[.012,.076,.335],c,'lamp')
      }
    }
  }else if(shape==='links'){
    const pts:XYZ[]=[[-.68,.722,-.034],[.659,.475,.142],[.216,1.358,-.013],[-.272,.186,.24],[.024,.762,-.331]]
    pts.forEach((pt,i)=>{
      if(i<4){
        p.rod(pt,pts[4],.048,pearl,'lamp')
        p.rod(pt,pts[(i+2)%4],.023,c,'lamp')
      }
      p.moving(i).dot(pt,i===4?.283:.174,i===4?ice:c)
      p.moving(i).dot(pt,i===4?.306:.208,c,'glass')
    })
  }else if(shape==='sales'){
    // Client and adviser facing each other, with a shared message.
    for(const sign of [-1,1]){
      const b=p.at([sign*.441,.067,0],-sign*.426,.874)
      b.ball([0,.154,0],[.415,.27,.371],sign===1?c:ice)
      b.ball([0,.647,0],[.293,.301,.253],pearl)
      b.ring([0,.661,.022],.311,.054,c,'metal',face)
    }
    p.socket([0,1.37,-.065])
    p.moving(0).part('puff',[0,1.368,-.217],[1.037,.444,.225],c)
    for(let k=-1;k<2;k++)p.moving(0).dot([k*.218,1.373,-.103],.063,undercarriage)
    p.moving(0).part('cone',[.211,1.132,-.153],[.139,.246,.068],c,'matte',[pi,0,.45])
  }else if(shape==='access'){
    p.ring([0,.947,0],.414,.109,pearl,'metal',face)
    p.soft([0,.499,.035],[1.27,.939,.688],c)
    p.disk([0,.583,.387],.155,.069,outer,'metal',[pi/2,0,0])
    p.soft([0,.401,.391],[.122,.287,.079],outer)
    p.moving(0).dot([0,.59,.441],.057,pearl,'lamp')
  }else if(shape==='ledger'){
    p.socket([.417,.96,.263])
    let order=0
    for(const [x,z,n] of [[-.425,.069,4],[.029,-.356,8],[.417,.263,6]]){
      const top=p.moving(order++)
      for(let j=0;j<n;j++)(j===n-1?top:p).disk([x,.086+j*.156,z],.362,.141,c,'metal')
      top.ring([x,.157+(n-1)*.156,z],.283,.023,pearl)
    }
  }else{
    for(let i=0;i<3;i++){
      const b=p.moving(i).at([.184-i*.183,.562-i*.154,-.167+i*.219])
      b.soft([0,.33,0],[1.048,1.304,.188],i===2?c:i===1?steel:pearl)
      for(let j=0;j<3;j++)b.box([-.09,.039+.279*j,.114],[.455+.109*j,.066,.036],outer)
    }
  }
}
export function coreBase(p:Parts){
  p.disk([0,-.619,0],1.879,.359,undercarriage,'metal')
  p.disk([0,-.422,0],2.057,.079,'#886eee','lamp')
  p.disk([0,-.244,0],2.239,.313,outer,'metal')
  p.disk([0,-.069,0],2.034,.105,steel,'metal')
  p.disk([0,.005,0],1.966,.079,undercarriage)
  p.ring([0,.073,0],1.916,.026,'#8d84df')
  p.ring([0,.08,0],1.523,.032,'#d5baff')
  p.ring([0,.108,0],1.241,.027,ice)
  p.disk([0,.133,0],1.028,.168,steel,'metal')
  p.disk([0,.212,0],.89,.102,'#a69dff','lamp')
  p.disk([0,.299,0],.842,.077,outer,'metal')
  p.light([0,.365,0],4.296,4.296,'#866bff')
  for(let i=0;i<60;i++){
    const a=i*angle/60
    p.at(polar(a,1.727,.071),-a).box([0,0,0],[i%5?.11:.227,.024,.043],i%5?steel:ice,'lamp')
    if(i%3===0)p.at(polar(a,2.087,-.153),-a).soft([0,0,0],[.335,.313,.252],steel,'metal')
  }
}
function lines(p:Parts,spoke:XYZ,col:string){
  const v=new T.Vector3(...spoke),end=v.length(),a=Math.atan2(-v.z,v.x),k=p.at([0,-.386,0],a)
  k.soft([end/2,0,0],[end,.171,.463],outer,'metal')
  for(const side of [-1,1])k.box([end/2,.117,.16*side],[end,.026,.027],col,'lamp')
  for(let i=0;i<10;i++){
    const x=2.196+i*(end-3.522)/10
    k.box([x,.114,0],[.068,.023,.198],i%3===0?ice:steel,'lamp')
  }
}
export const core:Assembly=(art,kinds)=>{
  const spots:Mount[]=platforms.map((pt,i)=>({
    tip:delta(pt,[0,i===0?3.56:2.188,0]),
    center:delta(pt,[0,i===0?1.189:.696,0]),
    dock:delta(pt,[i===0?1.346:.824,.098,i===0?1.049:.623]),footprint:i===0?2.124:1.35
  }))
  const r=random(43274)
  art.group(p=>{
    coreBase(p.at([0,0,0],0,1,0))
    p.at([0,0,0],0,1,0).socket([.43,1.72,.87])
    p.ring([0,-.874,0],4.426,.011,'#4c4c99')
    p.ring([0,-.974,0],7.46,.011,'#444776')
    p.ring([0,-.974,0],7.682,.009,'#28365f')
    for(let i=1;i<platforms.length;i++){
      const aux=p.at(platforms[i],0,1,i)
      lines(p,platforms[i],colours[i]);island(aux,colours[i])
      glyph(aux.at([0,0,0],i>=4?.307:-.31),kinds[i],colours[i])
    }
    for(let j=0;j<132;j++){
      const a=j/132*angle,v=p.at(polar(a,7.539,-.954),-a)
      v.box([0,0,0],[j%3?.038:.158,.018,.033],j%11?'#51578a':'#9d93d9','lamp')
    }
    for(let j=0;j<237;j++){
      const pos=polar(r()*angle,3.1+r()*11.25,-1.46+r()*2.3)
      p.dot(pos,.009+r()**3*.026,r()>.67?'#8292e6':'#505c9a','lamp')
    }
  })
  const shine=heart(art)
  const live=art.group(p=>{
    p.ring([0,0,0],1.327,.023,pearl)
    p.ring([0,0,0],1.431,.011,ice)
    p.light([0,.018,0],4.587,4.587,'#806eeb')
  },art.scene,true)
  const pulses=art.group(p=>{
    for(let i=1;i<platforms.length;i++){
      const [x,,z]=platforms[i]
      p.dot([x,-.216,z],.097,colours[i],'lamp')
      p.light([x,-.208,z],.867,.867,colours[i])
    }
  },art.scene,true)
  const pet=pilot(art,spots,.638)
  const key=new T.DirectionalLight(0xfff5e4,2.569),fill=new T.DirectionalLight(0x809fff,2.6)
  key.position.set(-4,7,5);fill.position.set(5,2,-3)
  const sun=new T.PointLight(0xbd8dff,9.6,7)
  sun.position.set(0,3.538,.229)
  art.scene.add(new T.HemisphereLight(0xedf5ff,0xbda0fc,1.089),key,fill,sun)
  const bounds:XYZ[]=[]
  for(let k=0;k<18;k++)bounds.push(polar(k*angle/18,7.759,-.857))
  for(const station of spots)bounds.push(station.tip)
  return {spots,bounds,at:.017,slope:.578,paint:(t,_dt,index,still,yaw,pulse)=>{
    const power=art.contact&&art.contact!=='approach'&&index===0?1:0
    shine(t,yaw,power)
    live.position.set(...platforms[index]);live.position.y=.137
    live.scale.setScalar((index===0?1.589:1)+.027*Math.cos(t*2.199))
    const f=.422+((t*.5+.117)%1)*.324
    pulses.scale.set(f,1,f)
    pet(t,index,still,yaw,pulse)
  }}
}

export function heart(art:Art){
  const crystal=art.group(q=>{
    const p=q.at([0,0,0],0,1,0)
    p.part('seed',[0,0,0],[.933,1.019,.933],'#9076ef','metal')
    p.part('seed',[0,0,0],[1.047,1.154,1.047],'#9ebaff','glass')
    const seed=new T.IcosahedronGeometry(1),edge=new T.EdgesGeometry(seed)
    seed.dispose()
    const coords=edge.attributes.position
    const vertex=(i:number):XYZ=>[1.064*coords.getX(i),1.174*coords.getY(i),1.064*coords.getZ(i)]
    for(let k=0;k<coords.count;k+=2){
      p.rod(vertex(k),vertex(k+1),.017,'#cabffa','lamp')
      p.dot(vertex(k),.041,pearl,'lamp')
    }
    edge.dispose()
  },art.scene,true)
  const orbits=art.group(p=>{
    p.ring([0,0,0],1.369,.029,'#86ebff','lamp',[1.073,0,.04])
    p.ring([0,0,0],1.587,.021,'#fbd9ff','lamp',[1.97,.82,0])
    p.ring([0,0,0],1.658,.01,'#a489f4','lamp',[1.983,.82,0])
    p.dot([1.367,0,0],.106,pearl,'lamp')
    p.dot([-1.369,0,0],.056,ice,'lamp')
  },art.scene,true)
  const halo=art.group(p=>{
    p.light([0,0,0],6.736,6.736,'#6159d8','shine',[0,0,0])
    p.ball([0,0,0],[1.13,1.185,1.13],'#8c6cff','glass')
  },art.scene,true)
  return (t:number,yaw:number,power:number)=>{
    const a=1.763+.107*Math.sin(t*1.559)
    const beat=power*(.5+.5*Math.sin(t*6))
    crystal.scale.setScalar(1+.052*beat)
    orbits.scale.setScalar(1+.112*beat)
    halo.scale.setScalar(1+.21*beat)
    orbits.position.y=crystal.position.y=halo.position.y=a
    crystal.rotation.set(.18+.193*Math.sin(t*.437),t*.309,.127)
    halo.rotation.y=yaw
    orbits.rotation.y=-.732-t*.373
  }
}
