import * as T from 'three'
import {angle,colours,type Assembly,type Mount,type Shape} from '../layout'
import {delta,polar,type Art,type Parts,type XYZ} from '../kit'
import {coreBase} from '../core'
import {station} from '../campus'
import {pilot} from '../pilot'
import {corridors} from '../corridors'
import {workpieces} from '../workpieces'
import {sky} from './sky'
import {crystal,port} from './crystal'
import {expression} from './expression'
import {effects} from './effects'
import {beacons} from './beacons'
import {transit} from './transit'
import {draftingBoard,studio} from './studio'
import {panorama} from './panorama'
import {boardwalk} from './boardwalk'
import {atrium} from './atrium'
import {skyline} from './skyline'

// Larger spaces between the decks leave the silhouettes, hand-offs and
// controls legible when the right pane is close to square. Slot zero is Dot.
function berths(count:number):XYZ[]{
  if(count===1)return [[0,0,0]]
  if(count===2)return [[-3.85,0,1.3],[3.85,0,-1.3]]
  if(count===3)return [[0,0,2.4],[-5.1,0,-4.65],[5.1,0,-4.65]]
  if(count===4)return [[0,0,0],[-5.27,0,-6.31],[5.27,0,-6.31],[0,0,7.86]]
  if(count===5)return [[0,0,0],[-5.27,0,-6.31],[5.27,0,-6.31],[5.27,0,6.31],[-5.27,0,6.31]]
  if(count===6)return [[0,0,0],[-4.09,0,-7.22],[4.09,0,-7.22],[8.65,0,1.36],[0,0,8.34],[-8.65,0,1.36]]
  return [[0,0,0],[-4.14,0,-7.58],[4.14,0,-7.58],[9.77,0,0],[4.14,0,7.58],[-4.14,0,7.58],[-9.77,0,0]]
}

function nacelles(p:Parts,c:string,kind:Shape){
  const hull='#212758'
  p.soft([0,-1.053,0],[4.717,.232,3.892],hull,'metal')
  p.soft([0,-1.163,0],[4.32,.061,3.556],c,'lamp')
  p.light([0,-1.877,0],8,6.6,c)
  for(const s of [-1,1]){
    for(const z of [-1.6,1.58]){
      const pod=p.at([s*2.174,-.921,z],.41)
      pod.part('hex',[0,-.099,0],[.508,.563,.508],hull,'metal')
      pod.part('hex',[0,-.351,0],[.457,.113,.457],c,'lamp')
      pod.part('hex',[0,-.482,0],[.383,.171,.383],hull,'metal')
      pod.part('hex',[0,-.619,0],[.258,.084,.258],c,'lamp')
      pod.light([0,-.649,.171],1.28,1.338,c,'shine',[0,0,0])
    }
    const post=p.at([s*2.157,0,2.289])
    post.soft([0,-.328,.088],[.32,.34,.248],hull,'metal')
    post.soft([0,-.29,.226],[.19,.17,.036],c,'lamp')
    post.light([0,-.29,.252],.95,.774,c,'shine',[0,0,0])
  }
  if(kind==='ledger')return
  // Each room has a distinct skyline and a physical communication beacon.
  const side=kind==='traffic'||kind==='team'?1:-1
  const corner=p.at([side*2.51,2.649,-2.14])
  corner.disk([0,.319,0],.166,.109,'#acbaf9','metal')
  corner.post([0,.664,0],.037,.632,'#929eed','metal')
  corner.dot([0,.99,0],.081,c,'lamp')
  corner.light([0,.99,0],.861,.861,c,'shine',[0,0,0])
}

function dials(p:Parts,span:number){
  // Decorative navigation dials never imply a working connection.
  for(const [r,h,w,c] of [[1,-2,.013,'#42528e'],[1.024,-2.14,.011,'#6d78bb'],[1.05,-2.44,.012,'#273b75']] as const)
    p.ring([0,h,0],span*r,w,c)
  for(let i=0;i<180;i++){
    const a=angle*i/180
    p.at(polar(a,span*1.013,-2),-a).box([0,0,0],[i%5?.122:.263,.028,i%5?.036:.062],i%10?'#414d89':'#addffe','lamp')
  }
}

// Use the same device time as the activity log. No per-frame date formatting
// and no extra timer when a backgrounded scene is asleep.
function timepiece(art:Art,place:XYZ,c:string){
  const hand=(length:number,r:number,color:string,z:number)=>{
    const obj=art.group(p=>p.rod([0,-.045,0],[0,length,0],r,color,'lamp'),art.scene,true)
    obj.position.set(...delta(place,[0,2,-1.757+z]))
    return obj
  }
  const hour=hand(.223,.033,'#f3edff',0),minute=hand(.335,.027,c,.022),second=hand(.369,.012,'#ffb680',.044)
  let prev=-1
  return (still:boolean)=>{
    second.visible=!still
    const now=Math.floor(Date.now()/1000)
    if(now===prev)return
    prev=now
    const device=new Date(now*1000)
    const s=device.getSeconds(),m=device.getMinutes()+s/60
    hour.rotation.z=-(device.getHours()+m/60)*angle/12
    minute.rotation.z=-m*angle/60
    second.rotation.z=-s*angle/60
  }
}

export const orbit:Assembly=(art,kinds)=>{
  art.far=true
  const sites=berths(kinds.length)
  const spots:Mount[]=sites.map((pt,i)=>({
    tip:delta(pt,[0,i===0?4.305:3.72,i===0?0:-1.177]),
    center:delta(pt,[0,i===0?1.237:.997,0]),
    dock:delta(pt,[i===0?1.928:i===1?1.949:i===2?1.655:1.469,i===0?.178:i===1?.481:.557,i===0?1.898:i===1?1.456:1.116]),
    footprint:i===0?2.846:2.775
  }))
  const heaven=sky(art)
  const crew=kinds.findIndex(k=>k==='team'||k==='access')
  const clockwork=crew>0?timepiece(art,sites[crew],colours[crew]):undefined
  const signal=transit(art)
  art.group(p=>dials(p,kinds.length===5?8.79:kinds.length===6?9.25:10.23))
  art.group(p=>{
    for(let i=1;i<sites.length;i++){
      const end=sites[i],c=colours[i],room=p.at(end,0,1,i)
      station(room,kinds[i],c,i,i===crew)
      if(kinds[i]==='tasks')draftingBoard(room,c)
      nacelles(room,c,kinds[i])
    }
    const root=p.at(sites[0],0,1,0)
    coreBase(root.at([0,0,0],0,1.318))
    port(root)
    root.socket([.67,1.84,1.181])
  })
  // Keep the architecture and targets at their physical scale. The smaller
  // pilot can carry a document past the front rail without covering a portal.
  const prism=crystal(art),pet=pilot(art,spots,.76,true,expression)
  const animate=corridors(art,spots)
  const props=workpieces(art,spots,true,kinds.indexOf('tasks'))
  const feedback=effects(art,spots)
  const light=beacons(art,spots)
  const district=skyline(art)
  let board:ReturnType<typeof boardwalk>|undefined
  const empty:T.Vector3[]=[]
  let balconies:ReturnType<typeof atrium>|undefined
  const origin=new T.Vector3()
  const circle=studio(art)
  const vista=panorama(art,kinds,sites,circle)
  const deck=(depth:number,seat:number,dt:number,still:boolean,t:number,controls:boolean,hall:number)=>{
    const [x,,z]=sites[seat]
    district(still?0:t,depth)
    circle.value.set(x,z,depth>.45?(4.61+76*(1-depth)**3)**2:5000)
    if(!board&&controls&&depth>.15)board=boardwalk(art,sites,kinds)
    const opening=controls?T.MathUtils.smoothstep(depth,.74,1)*hall:0
    const points=board?board(controls?depth:0,seat,dt,still,t,opening):empty
    if(opening>.001&&!balconies)balconies=atrium(art)
    const bar=balconies?.(seat,origin.set(...sites[seat]),opening,still?0:t,dt,still)
    if(bar&&opening>.44&&points.length){
      points[3].copy(bar.buttonG)
      points[4].copy(bar.buttonD)
      points[5].copy(bar.buttonT)
    }
    return points
  }
  const key=new T.DirectionalLight(0xffe6d9,2.22),fill=new T.DirectionalLight(0x9caaff,1.87)
  key.position.set(-7,17,10);fill.position.set(6,4,-8)
  key.castShadow=true;key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:.5,far:48})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.intensity=.71;key.shadow.bias=-.00045;key.shadow.normalBias=.027
  const beacon=new T.PointLight(0xa286ff,10,7)
  beacon.position.set(0,3.37,.66)
  art.scene.add(new T.HemisphereLight(0xfffaff,0x939bf8,1.412),key,fill,beacon)
  art.onFree(()=>key.shadow.dispose())
  const sun=key.color.clone(),echo=fill.color.clone()
  const rosy=new T.Color('#ffb07d'),water=new T.Color('#64ffcd')
  const bounds:XYZ[]=[]
  for(const site of sites)for(const x of [-3.02,3.02])for(const z of [-2.5,2.5])
    bounds.push(delta(site,[x,z<0?3.55:-1.361,z]))
  return {spots,bounds,deck,at:.018,slope:.764,paint:(t,dt,id,still,yaw,pulse)=>{
    const clock=still?0:t
    const tint=heaven(clock,dt,still)
    vista(clock,tint)
    clockwork?.(still)
    signal(clock,still)
    key.color.copy(sun).lerp(rosy,tint.y*.78)
    fill.color.copy(echo).lerp(water,tint.x*.79)
    // The custom crystal shader is not an instanced studio material. Apply
    // the same room cutaway so the core cannot eclipse the front arcade.
    const {x,y,z}=circle.value
    prism(clock,yaw,dt,still,pulse,x*x+y*y<=z)
    props(clock,dt,still,yaw,id)
    pet(clock,id,still,yaw,pulse)
    animate(clock,dt,id,still,pulse)
    feedback(clock,dt,id,still,pulse)
    light(clock,dt,id,still)
  }}
}
