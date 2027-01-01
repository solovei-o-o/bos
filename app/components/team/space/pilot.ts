import * as T from 'three'
import {type Art} from './kit'
import type {Mount} from './layout'
import {insignia} from './orbit/insignia'
import {field,fittings,skins} from './flight'
import {handling} from './handling'
export type {Mission} from './flight'

export type Expression=(art:Art,helmet:T.Group,flying:T.Group,light:string,spots:Mount[])=>
  (time:number,still:boolean,move:number,celebrate:boolean,yaw:number,phase?:string)=>void
export function pilot(art:Art,spots:Mount[],scale:number,office=false,express?:Expression){
  const group=new T.Group(),flying=new T.Group()
  art.scene.add(group);group.add(flying)
  art.copilot=flying
  const shell='#e0e6ff',ink='#172243',edge='#6c50bc',light='#64f7ff'
  art.group(p=>{
    p.shade(0,0,2.45,1.65)
    p.light([0,.022,0],1.9,1.24,'#518aef')
    p.ring([0,.039,0],.36,.013,'#93dfff')
  },group,true)
  art.group(p=>{
    // An actual, self-contained body. No photo, company identity, or user data.
    p.part(express?'polished':'bead',[0,.54,0],[.365,.39,.3],shell)
    p.part(express?'polished':'bead',[0,.55,.198],[.227,.219,.13],edge,'metal')
    p.soft([0,.58,.33],[.08,.23,.03],light,'lamp')
    p.soft([0,.58,.324],[.17,.073,.03],light,'lamp')
    p.ball([0,.235,0],[.235,.127,.24],edge,'metal')
    p.disk([0,.17,0],.204,.045,light,'lamp')
    p.disk([0,.77,0],.32,.125,ink)
  },flying,true)
  const helmet=art.group(p=>{
    const shape=express?'ceramic':'puff'
    p.part(shape,[0,0,0],[1.16,.91,.93],shell)
    p.part(shape,[0,-.029,.267],[1.115,.8,.58],edge,'metal')
    p.part(shape,[0,-.024,.313],[1.033,.724,.57],ink,'metal')
    if(express){
      // A recessed status strip and twin seams make the back legible too.
      p.soft([0,-.018,-.455],[.55,.238,.063],edge,'metal')
      p.soft([0,-.00,-.486],[.425,.125,.033],ink,'metal')
      for(let i=-1;i<=1;i++)p.box([i*.115,0,-.504],[.065,.033,.011],light,'lamp')
      for(let i=-2;i<=2;i++)p.soft([i*.081,.154,-.442],[.036,.051,.056],edge,'metal')
    }
    for(const sign of [-1,1]){
      p.ball([sign*.535,-.032,-.015],[.122,.229,.224],edge,'metal')
      p.ball([sign*.598,-.031,-.01],[.082,.153,.147],light,'lamp')
      if(express){
        p.disk([sign*.662,-.031,-.01],.093,.038,edge,'metal',[0,0,Math.PI/2])
        p.disk([sign*.684,-.031,-.01],.052,.012,shell,'metal',[0,0,Math.PI/2])
      }
      if(!express)p.soft([sign*.322,-.132,.595],[.089,.032,.011],'#ff9dba','lamp')
    }
    if(!express){
      p.rod([-.079,-.097,.607],[0,-.138,.607],.022,'#92f5ff','lamp')
      p.rod([0,-.138,.607],[.079,-.097,.607],.022,'#92f5ff','lamp')
    }
  },flying,true)
  helmet.position.y=1.159
  const expression=express?.(art,helmet,flying,light,spots)
  const face=express?undefined:art.group(p=>{
    for(const sign of [-1,1]){
      p.part('puff',[sign*.194,0,.607],[.104,.187,.034],light,'lamp')
      p.light([sign*.194,0,.634],.427,.45,'#3789bf','shine',[0,0,0])
    }
  },helmet,true)
  if(face)face.position.y=.031
  const hands=[-1,1].map(sign=>{
    const arm=art.group(p=>{
      p.ball([sign*.054,-.151,0],[.128,.209,.136],shell)
      p.ball([sign*.084,-.304,.001],[.108,.098,.108],edge)
    },flying,true)
    arm.position.set(sign*.361,.691,.042)
    return arm
  })
  const signal=art.group(p=>{
    for(const x of [-.22,0,.22])p.dot([x,0,0],.061,light,'lamp')
  },flying,true)
  const evolve=fittings(art,helmet,flying,shell,edge,light)
  const draw=field(art,spots,scale)
  // A tangible tool in front of the pilot for each kind of activity.
  const pad=art.group(p=>{
    p.soft([0,0,0],[.77,.44,.09],ink,'metal')
    for(let i=0;i<3;i++)p.box([-.05*i,.114-.104*i,.052],[.58-.1*i,.041,.016],light,'lamp')
  },flying,true)
  const mail=art.group(p=>{
    p.soft([0,0,0],[.73,.46,.085],'#ffdd8e','lamp')
    for(const s of [-1,1])p.rod([s*.303,.166,.061],[0,-.047,.062],.029,'#885134','matte')
  },flying,true)
  const status=art.group(p=>{
    p.ring([0,0,0],.257,.035,'#68f3bc','lamp',[0,0,0])
    p.rod([-.125,.018,0],[-.034,-.087,0],.033,'#68f3bc','lamp')
    p.rod([-.034,-.087,0],[.14,.11,0],.033,'#68f3bc','lamp')
  },flying,true)
  const lens=art.group(p=>{
    p.ring([0,0,0],.205,.039,light,'lamp',[0,0,0])
    p.rod([.138,-.145,0],[.333,-.35,0],.052,shell)
  },flying,true)
  const prompt=art.group(p=>{
    p.soft([0,.09,0],[.096,.31,.06],'#ffbd67','lamp')
    p.dot([0,-.159,0],.058,'#ffbd67','lamp')
  },flying,true)
  const workbench=art.group(p=>{
    p.ring([0,0,0],.52,.025,light,'lamp')
    for(let j=0;j<4;j++)p.dot([.53*Math.cos(Math.PI*.5*j),0,.53*Math.sin(Math.PI*.5*j)],.058,'#c7fcff','lamp')
  },flying,true)
  const wear=express?insignia(art,flying):undefined
  const dress=skins(group,[shell,light,edge])
  let touch:ReturnType<typeof handling>|undefined
  signal.position.y=1.84
  group.scale.setScalar(scale)
  const position=new T.Vector3(...spots[0].dock),from=position.clone(),goal=position.clone()
  let preview:Art['showcase']
  let selected=-1,start=0,duration=.1,arc=0,engaged=false,atObject=-1,lastPair=false,lastCount=0
  return (t:number,seat:number,still:boolean,angle:number,phase?:string)=>{
    const m=art.mission,level=m?.level??1
    const delivery=m?.destination!==undefined&&!!spots[m.destination]
    if(delivery)seat=m!.destination!
    const {age:rewardAge,rankUp}=art.award
    const browsing=art.showcase
    const engage=!!m?.interaction||!!browsing
    const piece=art.point?m?.pieces?.slot??-1:-1
    const pair=!!m?.pieces?.pair,count=m?.pieces?.list.length??0
    if(preview!==browsing||seat!==selected||engaged!==engage||atObject!==piece||lastPair!==pair||lastCount!==count&&piece>=0){
      lastPair=pair;lastCount=count
      selected=seat;start=t;engaged=engage;atObject=piece
      from.copy(position);goal.set(...spots[seat].dock)
      preview=browsing
      if(browsing)goal.copy(browsing.dock)
      else if(engage){
        if(art.point){
          const [x,,z]=spots[seat].center
          const side=art.point.x>x+.35?-1:1
          if(art.far&&seat===1)goal.set(x+side*(express?(pair?-2.054:2.021):pair?-1.855:1.713),.728,z+.883)
          else goal.set(art.point.x+side*.93,.739,z+1.197)
        }else if(office&&!art.far){
          const [x,,z]=spots[seat].center
          // Approach from the aisle and float above the furniture.
          const [dx,y,dz]=[[.76,.085,.19],[1.22,.58,.64],[1.54,.59,.63],
            [1.01,1.04,.97],[.75,.61,.89],[1.05,1.08,.94],[1.25,1.04,.83]][seat]
          goal.set(x+dx,y,z+dz)
        }else if(!art.far&&seat!==0){
          goal.x+=.43;goal.z+=.13;goal.y+=.21
        }
      }
      const distance=goal.distanceTo(from)
      const maxTime=browsing ? .54 : m?.shortFlight ? .58 : engage ? .83 : 1.55
      duration=distance<.001 ? .001 : Math.min(maxTime,(engage?.32:.42)+distance*(engage?.135:.124))
      arc=browsing?Math.min(.64,distance*.25):Math.min(art.far?3.2:2.12,distance*.39)
    }
    const thinking=phase==='thinking',acting=phase==='acting',checking=phase==='checking'
    const waiting=phase==='waiting'||phase==='error'
    const celebrating=!still&&rewardAge<1.6
    const done=phase==='finished'||phase==='answered'||celebrating
    const clock=still?0:t
    signal.visible=!delivery&&(thinking||phase==='queued')
    signal.position.y=1.97+.065*Math.sin(clock*4)
    signal.rotation.y=.46*Math.sin(clock*3)
    const work=acting&&!still?1:0
    if(still)start=t-duration-1
    const u=still?1:Math.min(1,(t-start)/duration)
    const ease=u*u*(3-2*u),move=4*u*(1-u)
    position.lerpVectors(from,goal,ease)
    group.position.copy(position)
    flying.position.y=.115+.054*Math.sin(3.4*clock)+move*arc/scale+(done&&!still?.10*Math.sin(t*5):0)
    evolve(m?.skin??'lynx',level,clock,move)
    dress(m?.color??'violet')
    wear?.(m?.badge)
    draw(t,still,m,from,goal,arc,u,t-start-duration,rewardAge,rankUp)
    pad.visible=!m?.artifact&&!delivery&&acting;mail.visible=!m?.artifact&&delivery
    pad.position.set(0,.5+.033*Math.sin(clock*5),.568)
    pad.rotation.x=-.37
    mail.position.set(0,.49+.061*Math.sin(clock*4),.518)
    mail.rotation.z=.115*Math.sin(clock*3)
    status.visible=!delivery&&done&&!acting&&!checking&&!waiting
    status.position.set(.695,1.58+.062*Math.cos(clock*4),.365)
    lens.visible=!delivery&&checking&&!engage
    lens.position.set(.36+.127*Math.sin(clock*3),1.08+.088*Math.cos(clock*4),.72)
    prompt.visible=!delivery&&waiting;prompt.position.set(.73,1.58+.091*Math.sin(clock*5),.17)
    workbench.visible=!!m?.focus||acting||checking||delivery||celebrating
    workbench.position.y=.14+(checking?.53*(1+Math.sin(clock*3.4)):0)
    workbench.rotation.y=clock*2
    workbench.scale.setScalar(1+move*.3)
    flying.rotation.x=move*.24+.05*Math.sin(clock*2.7)
    flying.rotation.y=angle+(still?0:.135*Math.sin(1.5*t))
    flying.rotation.z=move*Math.sign(from.x-goal.x)*.158
    helmet.rotation.x=still?-.19:(thinking?-.46:checking?.07:-.225)+.055*Math.sin(2.1*t)+work*.09*Math.sin(t*6)
    helmet.rotation.y=0
    helmet.rotation.z=(waiting?.25:0)+(still?0:Math.sin(1.81*t)*.067)
    if(face)face.scale.y=still?1:Math.max(.121,Math.min(1,Math.abs((t%4.15)-3.96)*14))
    hands[0].rotation.z=-(.29+move*.85+work*(.58+.28*Math.sin(9*t)))
    const wave=still?0:Math.max(0,1-Math.abs((t-start-duration)-.56)/.74)
    if(delivery||acting||m?.artifact)for(const arm of hands)arm.rotation.x=-1.05
    else{hands[0].rotation.x=0;hands[1].rotation.x=checking?-1.49:0}
    hands[1].rotation.z=.29+move+.4*wave*Math.sin(t*18)+wave*2.15+work*(.58-.28*Math.sin(9*t))+(waiting?1.57*(1-wave):0)
    if(celebrating){hands[0].rotation.z=-2.3;hands[1].rotation.z=2.3}
    else if(delivery){hands[0].rotation.z=-.22;hands[1].rotation.z=.22}
    if(engage&&!touch)touch=handling(art,flying,helmet,hands,scale,office)
    touch?.(m,seat,t,t-start-duration,still,angle,phase)
    if(art.contact==='approach')status.visible=prompt.visible=false
    if(art.hover===-2&&!engage&&!delivery&&!still){
      helmet.rotation.z+=.15
      hands[1].rotation.z=2.14+.29*Math.sin(t*12)
    }
    expression?.(clock,still,move,celebrating,angle,phase)
    if(browsing)helmet.rotation.x-=browsing.tilt*.69
  }
}
