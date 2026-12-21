import * as T from 'three'
import {type Art} from './kit'
import type {Mount} from './layout'
import {field,fittings,skins} from './flight'
export type {Mission} from './flight'

export function pilot(art:Art,spots:Mount[],scale:number){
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
    p.ball([0,.54,0],[.365,.39,.3],shell)
    p.ball([0,.55,.198],[.227,.219,.13],edge,'metal')
    p.soft([0,.58,.33],[.08,.23,.03],light,'lamp')
    p.soft([0,.58,.324],[.17,.073,.03],light,'lamp')
    p.ball([0,.235,0],[.235,.127,.24],edge,'metal')
    p.disk([0,.17,0],.204,.045,light,'lamp')
    p.disk([0,.77,0],.32,.125,ink)
  },flying,true)
  const helmet=art.group(p=>{
    p.part('puff',[0,0,0],[1.16,.91,.93],shell)
    p.part('puff',[0,-.029,.267],[1.115,.8,.58],edge,'metal')
    p.part('puff',[0,-.024,.313],[1.033,.724,.57],ink,'metal')
    for(const sign of [-1,1]){
      p.ball([sign*.535,-.032,-.015],[.122,.229,.224],edge,'metal')
      p.ball([sign*.598,-.031,-.01],[.082,.153,.147],light,'lamp')
      p.soft([sign*.322,-.132,.595],[.089,.032,.011],'#ff9dba','lamp')
    }
    p.rod([-.079,-.097,.607],[0,-.138,.607],.022,'#92f5ff','lamp')
    p.rod([0,-.138,.607],[.079,-.097,.607],.022,'#92f5ff','lamp')
  },flying,true)
  helmet.position.y=1.159
  const face=art.group(p=>{
    for(const sign of [-1,1]){
      p.part('puff',[sign*.194,0,.607],[.104,.187,.034],light,'lamp')
      p.light([sign*.194,0,.634],.427,.45,'#3789bf','shine',[0,0,0])
    }
  },helmet,true)
  face.position.y=.031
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
  const dress=skins(group,[shell,light,edge])
  let xp:number|undefined,lastLevel=0,reward=-100,rankUp=false
  signal.position.y=1.84
  group.scale.setScalar(scale)
  const position=new T.Vector3(...spots[0].dock),from=position.clone(),goal=position.clone()
  let selected=-1,start=0,duration=.1,arc=0
  return (t:number,seat:number,still:boolean,angle:number,phase?:string)=>{
    const m=art.mission,level=m?.level??1
    const delivery=m?.destination!==undefined&&!!spots[m.destination]
    if(delivery)seat=m!.destination!
    if(m?.xp!==undefined){
      if(xp!==undefined&&m.xp>xp){reward=t;rankUp=level>lastLevel}
      xp=m.xp;lastLevel=level
    }
    if(seat!==selected){
      selected=seat;start=t
      from.copy(position);goal.set(...spots[seat].dock)
      const distance=goal.distanceTo(from)
      duration=Math.min(1.55,.42+distance*.124)
      arc=Math.min(2.12, distance*.39)
    }
    const thinking=phase==='thinking',acting=phase==='acting',checking=phase==='checking'
    const waiting=phase==='waiting'||phase==='error'
    const celebrating=!still&&t-reward<1.6
    const done=phase==='finished'||phase==='answered'||celebrating
    const clock=still?0:t
    signal.visible=!delivery&&(thinking||phase==='queued')
    signal.position.y=1.97+.065*Math.sin(clock*4)
    signal.rotation.y=.46*Math.sin(clock*3)
    const work=acting&&!still?1:0
    if(still){start=t-duration-1;reward=-100}
    const u=still?1:Math.min(1,(t-start)/duration)
    const ease=u*u*(3-2*u),move=4*u*(1-u)
    position.lerpVectors(from,goal,ease)
    group.position.copy(position)
    flying.position.y=.115+.054*Math.sin(3.4*clock)+move*arc/scale+(done&&!still?.10*Math.sin(t*5):0)
    evolve(m?.skin??'lynx',level,clock,move)
    dress(m?.color??'violet')
    draw(t,still,m,from,goal,arc,u,t-start-duration,t-reward,rankUp)
    pad.visible=!delivery&&acting;mail.visible=delivery
    pad.position.set(0,.5+.033*Math.sin(clock*5),.568)
    pad.rotation.x=-.37
    mail.position.set(0,.49+.061*Math.sin(clock*4),.518)
    mail.rotation.z=.115*Math.sin(clock*3)
    status.visible=!delivery&&done&&!acting&&!checking&&!waiting
    status.position.set(.695,1.58+.062*Math.cos(clock*4),.365)
    lens.visible=!delivery&&checking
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
    helmet.rotation.z=(waiting?.25:0)+(still?0:Math.sin(1.81*t)*.067)
    face.scale.y=still?1:Math.max(.121,Math.min(1,Math.abs((t%4.15)-3.96)*14))
    hands[0].rotation.z=-(.29+move*.85+work*(.58+.28*Math.sin(9*t)))
    const wave=still?0:Math.max(0,1-Math.abs((t-start-duration)-.56)/.74)
    if(delivery||acting)for(const arm of hands)arm.rotation.x=-1.05
    else{hands[0].rotation.x=0;hands[1].rotation.x=checking?-1.49:0}
    hands[1].rotation.z=.29+move+.4*wave*Math.sin(t*18)+wave*2.15+work*(.58-.28*Math.sin(9*t))+(waiting?1.57*(1-wave):0)
    if(celebrating){hands[0].rotation.z=-2.3;hands[1].rotation.z=2.3}
    else if(delivery){hands[0].rotation.z=-.22;hands[1].rotation.z=.22}
  }
}
