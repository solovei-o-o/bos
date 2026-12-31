import * as T from 'three'
import {angle,colours,type Assembly,type Mount,type Shape} from './layout'
import {delta,pi,polar,random,type Parts,type XYZ} from './kit'
import {heart,coreBase} from './core'
import {planning,meeting,shelf,workbench,treasury,couch,plant} from './office'
import {pilot} from './pilot'
import {corridors} from './corridors'
import {workpieces} from './workpieces'

// One continuous map. Every station is a room in the same scene graph as
// the central crystal, its sockets, the crew and the active object.
const full:XYZ[]=[[0,0,0],[-5.65,0,-7.48],[5.65,0,-7.48],[12.15,0,0],
 [5.65,0,7.48],[-5.65,0,7.48],[-12.15,0,0]]
const blue='#28345b',base='#182043',rail='#738abf',white='#e1ecff',fog='#9cace0'
const front:XYZ=[0,0,0]

// Empty space really is empty. Navigation doesn't imply a relationship.
// Keep related sites near each other as role-specific modules disappear.
function coordinates(count:number):XYZ[]{
  if(count===1)return [[0,0,0]]
  if(count===2)return [[-3.85,0,1.3],[3.85,0,-1.3]]
  if(count===3)return [[0,0,2.4],[-5.1,0,-4.65],[5.1,0,-4.65]]
  if(count===4)return [[0,0,0],[-5.27,0,-6.31],[5.27,0,-6.31],[0,0,7.86]]
  if(count===5)return [[0,0,0],[-6.2,0,-6.54],[6.2,0,-6.54],[6.2,0,6.54],[-6.2,0,6.54]]
  if(count===6)return [[0,0,0],[-5.65,0,-7.48],[5.65,0,-7.48],[10.23,0,2.1],[0,0,8.35],[-10.23,0,2.1]]
  return full
}

// Cut-away walls, coloured light strips and the surrounding apron give
// recognizable silhouettes even when the labels are hidden during flight.
export function station(p:Parts,kind:Shape,c:string,n:number,liveClock=false){
  p.light([0,-1.23,0],10,9,c)
  p.soft([0,-.619,0],[5.41,.84,4.52],base,'metal')
  p.soft([0,-.502,0],[5.661,.112,4.708],c,'lamp')
  p.soft([0,-.286,0],[5.894,.322,4.936],blue,'metal')
  p.soft([0,-.13,0],[5.97,.216,5.015],rail,'metal')
  p.soft([0,-.024,0],[5.8,.11,4.84],'#cad4f2')
  p.soft([0,.034,-.204],[5.04,.061,3.69],c)
  p.soft([0,.071,-.141],[4.9,.038,3.489],white,'veil')
  for(const sign of [-1,1]){
    const x=sign*2.7
    p.soft([x,.282,-.374],[.144,.484,3.79],rail)
    p.soft([x,.741,-.39],[.071,.676,3.718],c,'glass')
    p.box([x,1.08,-.38],[.123,.042,3.8],white,'metal')
    p.box([x,.52,-.37],[.076,.042,3.794],c,'lamp')
    p.post([x,.777,1.491],.04,.7,blue)
    p.soft([sign*2.48,1.48,-2.14],[.226,2.939,.29],blue,'metal')
    p.soft([sign*2.48,1.557,-1.985],[.065,2.663,.033],c,'lamp')
    p.dot([sign*2.48,3.014,-2.14],.081,c,'lamp')
    plant(p.at([sign*2.18,.086,1.022]),sign>0?.59:.88,n%3)
    p.light([sign*1.787,-.273,2.496],1.13,.42,c,'shine',front)
    for(let i=0;i<7;i++)p.box([sign*(1.145+.191*i),-.279,2.486],[.092,.075,.026],i%3?rail:c,'lamp')
  }
  p.soft([0,1.411,-2.229],[4.87,2.622,.114],blue)
  p.soft([0,2.92,-2.17],[5.278,.184,.307],rail,'metal')
  p.box([0,2.822,-2.065],[4.74,.07,.092],c,'lamp')
  p.soft([0,.502,-2.014],[4.939,.968,.25],fog)
  const window=p.at([0,1.825,-2.154])
  for(let j=0;j<5;j++)window.box([0,-.737+j*.367,0],[4.66,.373,.046],['#827dc2','#746fb7','#6465a8','#525a99','#454f87'][j],'lamp')
  window.disk([n%2?1.31:-1.45,.341,.046],.28,.013,c,'lamp',[pi/2,0,0])
  const rng=random(n*773)
  for(let i=0;i<19;i++){
    const h=.318+rng()*.785,x=-2.209+.246*i
    window.box([x,-.866+h/2,.095],[.242,h,.123],i%2?'#37457e':'#33406b','lamp')
    for(let k=0;k<h/.167-1;k++)if(rng()>.47)window.box([x,-.741+k*.167,.16],[.09,.043,.018],rng()>.44?c:'#879cda','lamp')
  }
  for(const x of [-1.01,1.01])p.soft([x,1.889,-1.966],[.077,1.871,.07],blue)
  p.soft([0,.962,-1.926],[4.761,.094,.355],white)
  const desk=p.at([0,.102,-.16],0,1.066)
  if(kind==='tasks')planning(desk,true)
  else if(kind==='team')meeting(desk)
  else if(kind==='notes')shelf(desk)
  else if(kind==='sales'||kind==='links')couch(desk)
  else if(kind==='ledger')treasury(desk,c)
  else workbench(desk,kind,c)
  if(kind==='traffic'){
    const tower=p.at([1.98,.092,-.421])
    tower.soft([0,.77,0],[.556,1.55,.97],blue,'metal')
    for(let i=0;i<6;i++)tower.soft([0,.235+i*.212,.498],[.391,.079,.049],i%3?c:white,'lamp')
    tower.post([0,1.92,0],.024,.775,rail)
    tower.dot([0,2.387,0],.089,c,'lamp')
  }
  if(kind==='team'||kind==='access'){
    const seal=p.at([0,2,-1.84])
    seal.disk([0,0,0],.516,.109,base,'metal',[pi/2,0,0])
    seal.ring([0,0,.065],.51,.022,c,'lamp',front)
    for(let i=0;i<12;i++)seal.dot([.405*Math.sin(i*pi/6),.405*Math.cos(i*pi/6),.076],.021,white)
    if(liveClock)seal.dot([0,0,.094],.053,white,'metal')
    else{
      seal.rod([0,0,.083],[0,.301,.083],.029,c,'lamp')
      seal.rod([0,0,.083],[.203,.082,.083],.03,white,'lamp')
    }
  }
  p.light([0,-.247,2.5],3.02,.274,c,'shine',front)
  p.soft([0,-.244,2.492],[1.84,.069,.056],c,'lamp')
}

function skyline(p:Parts){
  const dice=random(43274)
  // Scenery lives below the working plane. The orbital line, windows and
  // stellar parallax give the camera depth without suggesting live activity.
  for(let j=0;j<3;j++)p.ring([0,-1.786-j*.23,0],12.94+j*.36,.012,j===1?'#494f89':'#242f5d')
  for(let j=0;j<124;j++){
    const a=angle*j/124
    p.at(polar(a,13.128,-1.87),-a).box([0,0,0],[j%5?.101:.281,.023,.042],j%10?'#464d81':'#a3afe7','lamp')
  }
  for(let i=0;i<43;i++){
    const a=dice()*angle,r=17.82+9.3*dice(),y=-5.4-dice()*6
    const island=p.at(polar(a,r,y),-a)
    const w=.41+dice()*2.13,h=2+dice()*5.28
    island.box([0,-h/2,0],[w,h,w*.79],'#151f40','lamp')
    island.box([0,.014,0],[w,.033,w*.79],'#242e54','lamp')
    island.box([0,-.16,0],[w+.036,.046,w*.8],'#343c72','lamp')
    for(let k=0;k<6;k++)if(dice()>.31)island.box([0,-.481-.24*k,0],[w+.011,.031,w*.8],k!==3?'#273364':'#534983','lamp')
  }
  for(let j=0;j<458;j++){
    const pos=polar(dice()*angle,3+dice()*24,-2.3+dice()*.7)
    const r=.011+dice()**4*.046
    p.part('seed',pos,[r,r,r],dice()>.63?'#8994d8':'#424e8a','lamp')
  }
}

export const campus:Assembly=(art,kinds)=>{
  art.far=true
  const sites=coordinates(kinds.length)
  const spots:Mount[]=sites.map((pt,i)=>({
    tip:delta(pt,[0,i===0?3.86:3.665,i===0?0:-.995]),
    center:delta(pt,[0,i===0?1.112:.91,0]),
    dock:delta(pt,[i===0?1.67:1.415,i===0?.146:.557,i===0?1.394:1.116]),
    footprint:i===0?2.31:2.775
  }))
  art.group(p=>{
    skyline(p)
    for(let i=1;i<sites.length;i++){
      const end=sites[i],c=colours[i]
      station(p.at(end,0,1,i),kinds[i],c,i)
    }
    const root=p.at(sites[0],0,1,0)
    coreBase(root.at([0,0,0],0,1.132))
    root.socket([.56,1.799,.927])
    root.ring([0,-.413,0],2.652,.057,'#af9eff')
    root.ring([0,-.419,0],2.791,.028,'#6789e6')
  })
  const crystal=heart(art),pet=pilot(art,spots,1.064,true)
  const animate=corridors(art,spots)
  const props=workpieces(art,spots,false,kinds.indexOf('tasks'))
  const key=new T.DirectionalLight(0xfff0df,2.31),fill=new T.DirectionalLight(0x9caaff,1.62)
  key.position.set(-7,17,10);fill.position.set(6,4,-8)
  key.castShadow=true;key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:.5,far:48})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.intensity=.68;key.shadow.bias=-.00045;key.shadow.normalBias=.027
  const beacon=new T.PointLight(0xa286ff,8,6)
  beacon.position.set(0,3.37,.66)
  art.scene.add(new T.HemisphereLight(0xfaf5ff,0xa2aafb,1.514),key,fill,beacon)
  art.onFree(()=>key.shadow.dispose())
  const bounds:XYZ[]=[]
  for(const site of sites)for(const x of [-3.02,3.02])for(const z of [-2.5,2.5])
    bounds.push(delta(site,[x,z<0?3.41:-1.05,z]))
  return {spots,bounds,at:.017,slope:.664,paint:(t,dt,id,still,yaw,pulse)=>{
    const clock=still?0:t
    crystal(clock,yaw,art.contact&&art.contact!=='approach'&&id===0?1:0)
    props(clock,dt,still,yaw,id)
    pet(clock,id,still,yaw,pulse)
    animate(clock,dt,id,still,pulse)
  }}
}
