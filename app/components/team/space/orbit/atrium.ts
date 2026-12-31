import * as T from 'three'
import {Art,type Parts,type XYZ} from '../kit'

const alloy='#6e83bb',dark='#172247',lining='#4c5899',shell='#c1d6fe',glass='#92f8fc'
const purple='#ada1ff',cyan='#75f4e3'
const nodes=['#87bdff','#83eed9','#ffba89','#d4afff','#ff95bc']
const radius=4.51,front=2.91

// All three wings exist only in the panoramic lens. Keep their kit separate
// from the campus cutaway. This way the portals cannot expose other rooms
// even when the camera moves past the usual outer wall.
function dock(p:Parts,s:number){
  const tone=s===1?cyan:purple
  const pad=p.at([s*radius,-.071,front],-s*.24,1,s<0?105:104)
  pad.disk([0,-.674,0],.77,.27,dark,'metal')
  pad.disk([0,-.491,0],1.109,.32,lining,'metal')
  pad.disk([0,-.365,0],1.184,.053,tone,'lamp')
  pad.disk([0,-.266,0],1.311,.16,dark,'metal')
  pad.disk([0,-.131,0],1.469,.179,shell,'metal')
  pad.disk([0,-.026,0],1.329,.056,alloy)
  pad.disk([0,.021,0],1.207,.065,dark)
  pad.disk([0,.069,0],.969,.069,lining,'metal')
  pad.disk([0,.126,0],.849,.07,dark,'metal')
  pad.ring([0,.168,0],.746,.015,tone,'lamp')
  pad.ring([0,-.066,0],1.448,.029,tone,'lamp')
  pad.light([0,.172,.074],2.116,2.1,tone)
  pad.light([0,-.821,0],4.3,4.3,tone)
  for(let i=0;i<48;i++){
    const a=2*Math.PI*i/48
    pad.at([0,.062,0],a).box([0,0,1.10],[.054,.015,i%4?.064:.118],i%4?alloy:tone,'lamp')
  }
  // Slim sensor array surrounds the projector. Faces along local -Z.
  for(let i=-6;i<=6;i++){
    const rot=i*.202
    const h=.42+.258*(1+Math.cos(i*.58))
    const rib=pad.at([0,0,0],rot)
    rib.soft([0,h/2,-1.272],[.23,h,.123],alloy,'metal')
    rib.box([0,h,-1.274],[.199,.045,.099],tone,'lamp')
    rib.box([0,h*.48,-1.204],[.031,h*.574,.043],dark)
  }
  for(const k of [-1,1]){
    pad.post([k*.944,.149,.158],.054,.185,alloy,'metal')
    pad.dot([k*.944,.241,.158],.061,tone,'lamp')
    pad.light([k*.944,.259,.166],.417,.431,tone,'shine',[0,0,0])
  }
}

function elevator(p:Parts){
  const q=p.at([0,-.238,4.267],0,1,103)
  q.soft([0,-.39,-1.318],[1.73,.411,1.67],lining,'metal')
  for(let i=0;i<4;i++){
    q.soft([0,.086-i*.07,-2.129+i*.254],[1.731,.168,.313],shell,'metal')
    q.box([0,.117-i*.07,-1.971+i*.254],[1.239,.041,.018],glass,'lamp')
  }
  for(const s of [-1,1]){
    q.rod([s*.784,-.228,-.675],[s*.784,-.25,-2.393],.092,dark,'metal')
    q.rod([s*.824,.237,-1.08],[s*.824,.468,-2.203],.042,alloy,'metal')
    q.rod([s*.824,.237,-1.08],[s*.824,-.136,-1.08],.04,alloy,'metal')
    q.dot([s*.824,.237,-1.08],.054,'#ffe9c2','lamp')
    q.rod([s*.824,.465,-2.19],[s*.818,.039,-2.203],.04,alloy,'metal')
  }
  q.part('hex',[0,-.411,0],[1,.289,1],dark,'metal')
  q.part('hex',[0,-.294,0],[1.203,.048,1.203],glass,'lamp')
  q.part('hex',[0,-.194,0],[1.268,.161,1.268],lining,'metal')
  q.part('hex',[0,-.073,0],[1.228,.114,1.228],shell,'metal')
  q.disk([0,.006,0],.968,.048,dark)
  q.disk([0,.038,0],.724,.071,alloy,'metal')
  q.ring([0,.075,0],.813,.016,glass)
  q.ring([0,.105,0],.59,.015,purple)
  q.disk([0,.071,0],.502,.109,dark)
  q.light([0,.188,0],1.733,1.733,glass)
  q.light([0,-.538,0],4.7,4.7,lining)
}
function arcade(p:Parts){
  elevator(p)
  for(const s of [-1,1]){
    dock(p,s)
    const walk=p.at([s*2.827,-.2,2.454],-s*.283)
    walk.soft([0,-.057,0],[2.67,.315,1.24],dark,'metal')
    walk.soft([0,.084,0],[2.68,.084,1.242],glass,'glass')
    for(let i=-4;i<5;i++){
      walk.soft([i*.275,.108,0],[.255,.097,1.065],i%2===0?alloy:lining,'metal')
      walk.box([i*.275,.164,0],[.061,.012,.118],glass,'lamp')
    }
    for(const k of [-1,1]){
      walk.rod([-1.26,.158,k*.569],[1.26,.158,k*.569],.021,glass,'lamp')
      walk.box([0,-.127,k*.618],[2.147,.088,.079],alloy,'metal')
      for(let j=0;j<4;j++)walk.box([(j-1.5)*.622,-.132,k*.661],[.247,.044,.035],k<0?shell:glass,'lamp')
    }
    // Suspended viewing hall. Distinct inlay but no decorative data points.
    const rib=p.at([s*5.74,-.45,.137])
    rib.rod([0,0,0],[0,2.704,-.57],.117,alloy,'metal')
    rib.rod([0,0,0],[-s*1.801,-.038,.052],.14,lining,'metal')
    rib.rod([0,0,0],[-s*.81,-.011,2.311],.088,alloy,'metal')
    rib.rod([-s*.096,.595,-.002],[-s*.096,2.67,-.481],.025,glass,'lamp')
    rib.rod([0,2.704,-.57],[-s*1.03,3.713,-1.706],.097,alloy,'metal')
    rib.rod([0,2.607,-.458],[-s*1.03,3.617,-1.594],.038,glass,'lamp')
    rib.dot([0,2.704,-.57],.129,shell,'lamp')
    rib.light([0,2.704,-.426],1.124,1.124,glass,'shine',[0,0,0])
    const corner=p.at([s*4.667,3.214,-1.57])
    corner.rod([0,0,0],[-s*2.09,.231,-.43],.099,lining,'metal')
    corner.rod([0,-.075,.042],[-s*2.09,.148,-.393],.026,glass,'lamp')
    corner.soft([0,0,0],[.469,.264,.436],shell,'metal')
    for(let i=0;i<3;i++)corner.box([s*(i-1)*.121,.001,.227],[.054,.116,.048],lining,'metal')
    // Stepped glass balustrade wraps around the distant side.
    corner.rod([-s*2.09,.231,-.43],[-s*2.09,-.675,-.43],.069,alloy,'metal')
    corner.soft([-s*2.09,.231,-.43],[.238,.22,.21],glass,'lamp')
    for(let i=0;i<8;i++){
      const anchor=p.at([s*(3.28+.3*i),0,-1.938+.033*i*i],s*.06*i)
      anchor.box([0,.79,0],[.348,2.534,.076],i>5?alloy:glass,'glass')
      anchor.box([0,2.04,.023],[.299,.054,.077],shell,'lamp')
    }
  }
}

function textBubbles(p:Parts){
  const q=p.at([0,0,0],.13,1,105)
  q.soft([.147,.301,-.155],[1.356,.778,.183],lining,'metal')
  q.soft([.147,.301,-.078],[1.275,.718,.099],purple,'lamp')
  q.box([.552,-.066,-.078],[.247,.247,.089],purple,'lamp',[0,0,.79])
  q.soft([-.13,-.048,.141],[1.44,.835,.229],dark,'metal')
  q.box([-.551,-.421,.14],[.334,.334,.155],dark,'metal',[0,0,.79])
  q.soft([-.13,-.048,.235],[1.286,.702,.131],shell)
  for(let i=-1;i<=1;i++)q.dot([-.13+i*.327,-.056,.306],.079,lining,'metal')
  q.light([0,.051,-.6],3.24,2.85,purple,'shine',[0,0,0])
}

export function atrium(art:Art){
  const kit=new Art(new T.Scene())
  const root=kit.group(arcade,art.scene,true)
  const store=kit.group(p=>{
    const q=p.at([0,0,0],0,1,103)
    for(let i=0;i<3;i++){
      const box=q.at([(i-1)*.398,.01,0],0,1,103)
      box.soft([0,.023,0],[.315,.331,.324],i===1?lining:alloy,'metal')
      box.soft([0,.04,.019],[.31,.298,.311],nodes[2-i])
      box.soft([0,.046,.183],[.172,.153,.032],shell,'lamp')
      box.soft([0,.371,0],[.312,.317,.32],nodes[i+2])
      box.box([0,.374,.156],[.189,.071,.032],lining,'metal')
      box.soft([0,.718,0],[.316,.314,.322],i===1?shell:nodes[i])
      box.dot([0,.718,.146],.06,lining,'metal')
    }
    q.light([0,.34,-.279],2.352,2.092,glass,'shine',[0,0,0])
  },root,true)
  const bubble=kit.group(textBubbles,root,true)
  const bars=kit.group(p=>{
    const q=p.at([0,0,0],0,1,104)
    for(let i=0;i<5;i++)q.soft([0,0,0],[1,1,1],nodes[i],'lamp')
  },root,true).children[0] as T.InstancedMesh
  const pad=kit.group(p=>{
    const q=p.at([0,0,0],0,1,104)
    q.ring([0,0,.13],.509,.033,cyan,'lamp',[0,0,0])
    q.dot([0,0,.139],.077,cyan,'lamp')
    q.light([0,0,.04],2.38,2.39,cyan,'shine',[0,0,0])
  },root,true)
  bars.frustumCulled=false
  bars.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const dummy=new T.Matrix4(),sizes=[0,0,0,0,0]
  art.targets.push(...kit.targets)
  art.onFree(()=>kit.dispose())
  // No data in mesh metadata. Store only normalized magnitudes, never
  // synthesize a chart for an unavailable source or a zero-valued series.
  const buttonG=new T.Vector3()
  const buttonT=new T.Vector3(),buttonD=new T.Vector3()
  let previous=-1,hot=0,display=0,storeFocus=0
  return (seat:number,center:T.Vector3,steps:number,t:number,dt:number,still:boolean)=>{
    root.visible=steps>.001
    if(!root.visible){previous=-1;return}
    const changed=previous!==seat
    previous=seat
    const hover=art.hover===105?1:0
    hot=still||changed?hover:T.MathUtils.damp(hot,hover,12,dt)
    root.position.copy(center);root.position.y-=2*(1-steps)
    root.scale.set(1,steps,1)
    const lift=art.hover===103?1:0
    storeFocus=still||changed?lift:T.MathUtils.damp(storeFocus,lift,12,dt)
    store.position.set(.023,.257+.10*storeFocus+.064*Math.sin(t*1.168),4.261)
    store.rotation.set(-.096,-.31+.12*Math.sin(t*.711),.067*Math.sin(t*.793))
    store.scale.setScalar(.97+.08*storeFocus)
    bubble.position.set(-radius,.998+.121*hot+.085*Math.sin(1.59*t),front)
    bubble.rotation.set(-.164+.041*Math.sin(1.129*t),.211+.144*Math.sin(t*.796),.049*Math.sin(.925*t))
    bubble.scale.setScalar(1+hot*.103)
    const values=art.mission?.columns
    const length=values?.length??0
    bars.visible=length>0
    bars.count=length
    if(still||changed)display=art.hover===104?.124:0
    else display=T.MathUtils.damp(display,art.hover===104?.124:0,13,dt)
    bars.position.set(radius,.176+display,front)
    bars.rotation.y=-.208+.078*Math.sin(t*.835)
    let alter=changed
    for(let i=0;i<5;i++){
      const target=values?.[i]??0
      const next=changed||still||Math.abs(sizes[i]-target)<.0005?target:T.MathUtils.damp(sizes[i],target,14,dt)
      if(sizes[i]!==next)alter=true
      sizes[i]=next
    }
    if(alter||length!==bars.userData.displayed){
      bars.userData.displayed=length
      for(let i=0;i<length;i++){
        const height=sizes[i]*1.614
        const w=1.712/length
        bars.setMatrixAt(i,dummy.makeScale(w*.727,Math.max(.039,height),.446).setPosition((i-(length-1)/2)*w,.5*height,0))
      }
      bars.instanceMatrix.needsUpdate=true
      bars.boundingSphere=null
    }
    pad.visible=length===0
    pad.position.set(radius,1+display,front)
    pad.rotation.set(-.337,-.239,t*.134)
    root.localToWorld(buttonG.set(0,.154,5.388))
    root.localToWorld(buttonT.set(-radius,.349,front+1.178))
    root.localToWorld(buttonD.set(radius,.349,front+1.178))
    return {buttonT,buttonD,buttonG}
  }
}
