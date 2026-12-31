import * as T from 'three'
import {Art,type Parts} from '../kit'
import type {Exhibit} from '../stage'
import {miniature,tint} from './miniatures'

const shell='#849adf',steel='#3e507c',night='#141937',milk='#deeaff',black='#0a0c29'
const ring=Math.PI*2
const tracks:Record<number,number[]>={
  1:[0],2:[-1,1],3:[-1.6,0,1.6],4:[-2,-.68,.68,2],5:[-2,-1,0,1,2]
}
function berth(i:number,n:number){
  const u=(tracks[n]??tracks[5]!)[i]!
  const x=2.516*u-.088*u**3,z=4.381-.613*u*u
  return {x,z,turn:Math.atan2(x,z)}
}
function chassis(p:Parts,c:string,turn:number){
  // Carbon underside, dual luminous rails and articulated docking braces.
  p.disk([0,-.418,0],.458,.166,night,'metal')
  p.disk([0,-.354,0],.645,.163,steel,'metal')
  p.disk([0,-.317,0],.752,.082,c,'lamp')
  p.disk([0,-.207,0],.879,.235,night,'metal')
  p.disk([0,-.069,0],.891,.093,shell,'metal')
  p.disk([0,-.011,0],.833,.048,black,'metal')
  p.ring([0,.021,0],.782,.013,c)
  p.ring([0,.024,0],.502,.018,c)
  p.disk([0,.034,0],.455,.029,steel)
  p.disk([0,.079,0],.413,.068,night,'metal')
  p.light([0,.123,0],1.335,1.335,c)
  p.light([0,-.518,0],3.7,3.8,c)
  for(let i=0;i<24;i++){
    const q=p.at([0,0,0],ring*i/24)
    q.box([0,.025,.661],[.051,.016,i%3?.079:.135],i%3?steel:milk,'lamp')
    if(i%4)continue
    q.soft([0,-.231,.821],[.213,.231,.182],steel,'metal')
    q.box([0,-.207,.913],[.131,.046,.023],c,'lamp')
    q.post([0,.014,.811],.031,.057,milk,'metal')
  }
  for(const s of [-1,1]){
    const q=p.at([0,0,0],turn)
    q.soft([s*.238,-.269,-1.152],[.193,.275,1.657],steel,'metal')
    q.soft([s*.238,-.118,-1.152],[.149,.054,1.666],night)
    q.box([s*.238,-.079,-1.152],[.071,.041,1.666],c,'lamp')
    q.rod([s*.231,-.41,-.353],[s*.231,-.253,-1.86],.074,shell,'metal')
    for(let i=0;i<4;i++)q.box([s*.238,-.081,-1.071-i*.208],[.162,.046,.043],milk,'lamp')
  }
}
function marker(p:Parts,c:string){
  p.ring([0,.051,0],.858,.028,c)
  p.ring([0,.181,0],.743,.015,milk)
  for(let i=0;i<8;i++){
    const q=p.at([0,0,0],i*ring/8)
    q.part('seed',[0,.292,.811],[.04,.111,.04],c,'lamp')
    q.light([0,.313,.78],.374,.55,c,'shine',[0,0,0])
  }
}

const slopeFor=(view:Exhibit['lens'])=>view==='above'?.806:view==='orbit'?.432:.244
export function pier(seat:number,apps:string[],buttons:HTMLButtonElement[],color:string){
  const set=new Art(new T.Scene())
  const root=new T.Group()
  const docks=apps.map((id,i)=>({...berth(i,apps.length),id,color:tint(id)}))
  set.group(p=>{
    for(const dock of docks)chassis(p.at([dock.x,0,dock.z]),dock.color,dock.turn)
    for(let i=1;i<docks.length;i++){
      const a=docks[i-1]!,b=docks[i]!
      for(const [height,r,c] of [[-.31,.058,steel],[-.186,.02,color]] as const){
        p.rod([a.x,height,a.z],[b.x,height,b.z],r,c,height<-.21?'metal':'lamp')
      }
    }
  },root,true)
  const halo=set.group(p=>marker(p,color),root,true)
  const objects=docks.map((d,i)=>{
    const body=set.group(p=>miniature(p,d.id,d.color),root,true)
    const button=buttons[i]!
    const point=new T.Vector3()
    const guide={dock:new T.Vector3(),socket:new T.Vector3(),tilt:0}
    return {...d,body,button,point,guide,elevation:0,xPos:0,yPos:0,radius:0,cx:0,cy:0,w:0,pin:0}
  })
  const right=new T.Vector3(),position=new T.Vector3(),probe=new T.Vector3()
  let focus=-1,elapsed=0
  const view:Exhibit={
    root,seat,lens:'front',
    draw:(camera,dt,t,still,w,h,unfold,pointing)=>{
      elapsed=still?1:Math.min(1,elapsed+dt*2.9)
      const intro=T.MathUtils.smootherstep(elapsed,0,.91)
      root.position.y=-.065-(1-unfold)*1.58
      halo.visible=focus!==-1
      right.setFromMatrixColumn(camera.matrixWorld,0)
      let front=0
      for(let i=0;i<objects.length;i++){
        const d=objects[i]!
        const current=focus===i
        // Only illuminate the control once the articulated hand has arrived.
        if(d.button.hasAttribute('data-pointing')!==(current&&pointing))d.button.toggleAttribute('data-pointing',current&&pointing)
        const rise=still?+current:T.MathUtils.damp(d.elevation,+current,14,dt)
        d.elevation=rise
        if(current){
          halo.rotation.y=still?0:t*.641
          halo.position.set(d.x,.032,d.z)
        }
        const emerge=still?1:T.MathUtils.smootherstep(elapsed,i*.071,.642+i*.071)
        const bob=still?0:Math.sin(2.256*t-i*1.619)*.044
        d.body.position.set(d.x,.428+.457*emerge+.236*rise+bob,d.z)
        d.guide.tilt=slopeFor(view.lens)
        d.guide.socket.y=root.position.y+d.body.position.y+.62
        d.body.scale.setScalar(Math.max(.001,emerge*(1.106+rise*.187)))
        const slope=-d.guide.tilt
        const facing=(view.lens==='orbit'?-.297:0)-d.x*.067
        d.body.rotation.order='YXZ'
        d.body.rotation.x=still?slope:T.MathUtils.damp(d.body.rotation.x,slope,8,dt)
        d.body.rotation.y=still?facing:T.MathUtils.damp(d.body.rotation.y,
          facing+.126*Math.sin(t*1.24+i*1.79)+.314*rise*Math.sin(2.77*t)+.846*(1-emerge),11,dt)
        d.point.copy(root.position)
        d.point.x+=d.x;d.point.z+=d.z;d.point.y-=.254
        d.point.project(camera)
        d.xPos=(d.point.x+1)*w/2
        d.yPos=(1-d.point.y)*h/2
        // Anchor the hit area to the 3D pedestal, not to the caption.
        // Sample a camera-facing radius at the actual depth. Using the
        // fixed middle of the object avoids a hover/leave feedback loop.
        position.set(d.x,.91,d.z).add(root.position)
        probe.copy(position).project(camera)
        d.cx=(probe.x+1)*w/2
        d.cy=(1-probe.y)*h/2
        probe.copy(position).addScaledVector(right,.85).project(camera)
        d.radius=Math.max(14,Math.abs((probe.x+1)*w/2-d.cx))
        front=Math.max(front,d.yPos+d.radius*(view.lens==='above'?1.04:.75))
      }
      // Resolve the labels as a row, moving the extremes outward when
      // perspective compresses the far side. The hit plane of each miniature
      // stays centred on the physical object, even for long localized names.
      const last=objects.length-1
      const cell=Math.floor(T.MathUtils.clamp((objects[last]!.xPos-objects[0]!.xPos)/Math.max(1,last),112,165))
      const half=cell/2+6
      const y=Math.round(T.MathUtils.clamp(front+12,148,h-(h<665?109:129)))
      const lead=T.MathUtils.clamp((objects[0]!.xPos+objects[last]!.xPos-last*cell)/2,half,w-half-last*cell)
      for(let i=last;i>=0;i--){
        const d=objects[i]!
        d.pin=Math.min(d.xPos,i===last?w-half:objects[i+1]!.pin-cell)
      }
      for(let i=0;i<objects.length;i++){
        const d=objects[i]!,button=d.button
        d.pin=Math.max(d.pin,i===0?lead:objects[i-1]!.pin+cell)
        const width=cell-6
        const x=d.pin
        const reach=Math.max(20,Math.min(d.radius*1.05,
          i?(d.cx-objects[i-1]!.cx)/2-1:w,
          i<last?(objects[i+1]!.cx-d.cx)/2-1:w))
        const dy=Math.max(0,y-d.yPos-d.radius*.56),dx=d.xPos-x
        const length=Math.hypot(dy,dx)
        const height=Math.min(y-d.cy-2,d.radius*1.73)
        const ok=unfold>.52&&intro>.36&&Math.abs(d.point.x)<1.02&&d.point.z<1
        button.style.opacity=ok?'1':'0'
        button.style.pointerEvents=ok?'auto':'none'
        button.style.setProperty('--beam-x',Math.round(d.cx-x)+'px')
        button.style.setProperty('--beam-y',Math.round(d.cy-y)+'px')
        button.style.setProperty('--beam-width',Math.round(reach*2)+'px')
        button.style.setProperty('--step-x',Math.atan2(dx,dy).toFixed(3)+'rad')
        button.style.setProperty('--step-y',length>20?Math.round(length)+'px':'0px')
        const cw=Math.round(width)
        if(d.w!==cw){button.style.width=cw+'px';d.w=cw}
        button.style.setProperty('--beam',Math.max(14,Math.round(height*2))+'px')
        button.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translateX(-50%)'
      }
    }
  }
  function select(i:number){
    focus=i
    const item=objects[i]
    view.guide=item?.guide
    if(!item)return
    const {dock,socket}=item.guide
    socket.set(root.position.x+item.x,1.67,root.position.z+item.z)
    // Stay on the inside of the arc, above and behind the actual app.
    // Label hit planes and the profile remain independent of camera motion.
    dock.copy(socket)
    dock.x+=item.x>0?-.92:.92
    dock.z-=1.12
    dock.y=1.47
    item.guide.tilt=slopeFor(view.lens)
  }
  return {view,focus:select,dispose:()=>set.dispose()}
}
