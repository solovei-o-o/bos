import * as T from 'three'
import {type Art} from './kit'
import type {Mount} from './layout'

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
      p.part('cone',[sign*.348,.432,-.097],[.213,.496,.184],shell,'matte',[0,0,-sign*.4])
      p.part('cone',[sign*.357,.474,-.025],[.138,.362,.157],edge,'metal',[0,0,-sign*.42])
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
  group.scale.setScalar(scale)
  const position=new T.Vector3(...spots[0].dock),from=position.clone(),goal=position.clone()
  let selected=-1,start=0,duration=.1
  return (t:number,seat:number,still:boolean,angle:number)=>{
    if(seat!==selected){
      selected=seat;start=t
      from.copy(position);goal.set(...spots[seat].dock)
      duration=Math.min(1.3,.43+goal.distanceTo(from)*.109)
    }
    const u=still?1:Math.min(1,(t-start)/duration)
    const ease=u*u*(3-2*u),move=4*u*(1-u)
    position.lerpVectors(from,goal,ease)
    group.position.copy(position)
    flying.position.y=(still?.11:.115+.054*Math.sin(3.4*t))+move*.92
    flying.rotation.y=angle+(still?0:.135*Math.sin(1.5*t))
    flying.rotation.z=move*Math.sign(from.x-goal.x)*.158
    helmet.rotation.x=still?-.19:-.225+.055*Math.sin(2.1*t)
    helmet.rotation.z=still?0:Math.sin(1.81*t)*.067
    face.scale.y=still?1:Math.max(.121,Math.min(1,Math.abs((t%4.15)-3.96)*14))
    hands[0].rotation.z=-(.29+move*.85)
    const wave=still?0:Math.max(0,1-Math.abs((t-start-duration)-.56)/.74)
    hands[1].rotation.z=.29+move+.4*wave*Math.sin(t*18)+wave*2.15
  }
}
