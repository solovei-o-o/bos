import * as T from 'three'
import {paint,type Companion} from '../../../../lib/astra'
import type {Art} from '../kit'
import {angle} from '../layout'
import {pilot} from '../pilot'
import {expression} from './expression'
import {studio} from './studio'

// A turntable for the same articulated model and the same earned equipment
// as the pilot in the room. No XP changes or user text reach the renderer.
export type Costume=Pick<Companion,'skin'|'color'>&{level:number;badge?:number|null;wave:number}
export function fitting(art:Art){
  const companion=pilot(art,[{tip:[0,2.4,0],center:[0,1.1,0],dock:[0,0,0],footprint:1}],1,true,expression)
  const base=art.group(p=>{
    p.disk([0,-.209,0],1.61,.156,'#3b4780','metal')
    p.disk([0,-.114,0],1.53,.031,'#89fff1','lamp')
    p.disk([0,-.077,0],1.52,.053,'#191e48','metal')
    p.disk([0,-.052,0],1.212,.052,'#303b66')
    p.light([0,-.292,0],5.4,5.25,'#736be3')
    for(let i=0;i<64;i++){
      const q=p.at([0,-.039,0],i*angle/64)
      q.box([0,0,1.354],[.016,.008,i%4?.058:.152],i%4?'#5d6eae':'#ccdeff','lamp')
      if(i%8===0){
        q.soft([0,-.123,1.557],[.28,.116,.15],'#151a3b','metal')
        q.box([0,-.111,1.641],[.161,.04,.021],'#a2e8ff','lamp')
      }
    }
  },art.scene,true)
  const marker=art.group(p=>{
    for(const dir of [-1,1]){
      const arm=p.at([1.116*dir,1.07,0],0,1)
      arm.part('seed',[0,0,0],[.056,.109,.056],'#e9ecff','lamp')
      arm.light([0,0,0],.552,.553,'#98bef9','shine',[0,0,0])
    }
  },art.scene,true)
  const light=new T.PointLight(0xeeccff,4.6,4)
  art.scene.add(light)
  const rim=new T.DirectionalLight('#9ff5ff',2.24)
  rim.position.set(6,1,-7)
  art.scene.add(rim)
  const radius=studio(art)
  radius.value.z=5000
  let ago=0,gesture=0
  return (look:Costume,clock:number,still:boolean)=>{
    if(look.wave!==gesture){gesture=look.wave;ago=clock}
    const wave=!!gesture&&!still&&clock-ago<1.138
    art.hover=wave?-2:-1
    art.mission={skin:look.skin,color:look.color,level:look.level,badge:look.badge,focus:false,signals:[]}
    base.rotation.y=clock*.109
    light.position.set(-1.32,1.271,-.34)
    light.color.set(paint[look.color][1])
    marker.position.y=.077*Math.cos(clock*3.176)
    marker.rotation.y=clock*.822
    companion(clock,0,still,-.122)
  }
}
