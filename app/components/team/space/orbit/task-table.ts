import * as T from 'three'
import type {Parts} from '../kit'
import {pedestal,type Model} from './projector'
import {chartGuide} from './chart-guide'
import {turntable} from './turntable'

const face:[number,number,number]=[Math.PI/2,0,0]
const snow='#f4f3ff',steel='#435683',dark='#172140'
const {lerp}=T.MathUtils

// A small launch pad, inspection seal and construction barrier. The shapes
// are action previews. No persistent or accepted status is painted here.
function launch(root:Parts){
  const p=root.moving(0)
  p.part('polished',[0,.97,0],[.354,.64,.354],snow)
  p.part('cup',[0,.395,0],[.234,.263,.234],steel,'metal')
  p.ring([0,.288,0],.204,.031,'#81faff')
  p.ring([0,1.396,0],.257,.027,steel,'metal')
  p.part('cone',[0,1.555,0],[.27,.334,.27],'#7164f3','metal')
  p.dot([0,1.717,0],.038,'#dbfaff','lamp')
  p.disk([0,1.042,.317],.192,.076,dark,'metal',face)
  p.disk([0,1.042,.353],.146,.035,'#2190d3','metal',face)
  p.ring([0,1.042,.377],.171,.026,'#646197','metal',face)
  p.dot([-.037,1.081,.392],.046,'#cfffff','lamp')
  for(const s of [-1,1]){
    p.part('puff',[.34*s,.59,0],[.196,.59,.22],'#8671fa','metal',[0,0,s*.479])
    p.dot([.449*s,.32,0],.064,'#78f6fe','lamp')
  }
  const fire=root.moving(1)
  fire.part('cone',[0,-.139,0],[.139,.374,.139],'#4abaed','lamp',[Math.PI,0,0])
  fire.part('cone',[0,-.055,0],[.101,.275,.154],'#c2fffd','lamp',[Math.PI,0,0])
  fire.light([0,-.054,0],1.28,1.33,'#52d9ff','shine',[0,0,0])
}
function seal(root:Parts){
  const p=root.moving(0)
  const coin=p.at([0,.87,0])
  coin.disk([0,0,0],.651,.208,'#369daa','metal',face)
  coin.ring([0,0,.088],.61,.062,'#9bffdd','metal',[0,0,0])
  coin.disk([0,0,.121],.534,.039,'#194960','metal',face)
  coin.disk([0,0,.146],.476,.039,'#258579','matte',face)
  coin.ring([0,0,.14],.51,.012,'#92ffec','lamp',[0,0,0])
  const tick=root.moving(1)
  tick.soft([-.194,-.062,.204],[.154,.379,.114],snow,'lamp',[0,0,.785])
  tick.soft([.113,.016,.204],[.157,.676,.114],snow,'lamp',[0,0,-.785])
  for(let i=0;i<20;i++){
    const a=2*Math.PI*i/20
    coin.soft([Math.cos(a)*.662,Math.sin(a)*.662,.046],[.063,.043,.10],'#baffdf','metal',[0,0,a])
  }
}
function barrier(root:Parts){
  const p=root.moving(0)
  for(const s of [-1,1]){
    p.soft([s*.505,.198,0],[.326,.105,.438],dark,'metal')
    p.post([s*.505,.652,0],.056,.912,steel,'metal')
    p.disk([s*.505,1.072,0],.121,.081,dark)
    p.disk([s*.505,1.187,0],.091,.169,'#ffb853','lamp')
    p.disk([s*.505,1.29,0],.082,.031,snow)
    root.moving(1).light([s*.505,.04,0],.822,.932,'#ff962e','shine',[0,0,0])
  }
  p.soft([0,.753,.06],[1.61,.469,.165],'#ed6424')
  p.soft([0,.753,.132],[1.568,.433,.049],'#ffa21d')
  for(let i=-2;i<=2;i++)p.box([i*.287,.751,.173],[.132,.406,.032],snow,'matte',[0,0,-.414])
  p.soft([0,.448,.06],[1.33,.092,.14],steel,'metal')
  p.box([0,.451,.133],[.797,.032,.01],'#ffee98','lamp')
}
const models=[launch,seal,barrier]

export function taskTable(model:Model){
  const {scene,camera,art,pods,animate}=turntable(model,3.54,model.colors.length===2?.355:.29)
  const assembly=art.group(p=>{
    pods.forEach((_,i)=>{
      const unit=p.at([0,0,0],0,1,i)
      pedestal(unit.moving(3),0,0,1.121,model.colors[i])
      models[model.ratios[i]](unit)
      const scan=unit.moving(2)
      scan.ring([0,0,0],.912,.024,'#beebff')
      scan.light([0,0,0],2.368,2.368,model.colors[i])
    })
  },scene,true).children as T.InstancedMesh[]
  const moving=assembly.filter(mesh=>mesh.instanceMatrix.usage===T.DynamicDrawUsage)
  for(const mesh of moving)mesh.frustumCulled=false
  const guide=chartGuide(art,camera,pods.map(pod=>pod.screen),.116)
  const motion=pods.map(()=>({rise:0,turn:0,age:10}))
  const transforms=Array.from({length:4},()=>new T.Matrix4())
  const tmp=new T.Matrix4(),scale=new T.Vector3()
  let target=-1
  return animate(({dt,time,still,pitch,yaw,blend,hot,previous})=>{
    target=hot<0?model.focus:hot
    for(let i=0;i<pods.length;i++){
      const move=motion[i],{x,volume}=pods[i],kind=model.ratios[i]
      const on=model.focus===i,hover=hot===i
      if(on&&previous!==i)move.age=0
      move.age+=dt
      const beat=still?0:Math.sin(time*2.7+i)
      const leap=still?0:Math.sin(Math.PI*Math.min(1,move.age/.64))
      const size=kind===2?1.062:1
      move.rise=lerp(move.rise,(on?.22:hover?.126:0)+leap*.232,blend)
      move.turn=lerp(move.turn,yaw-x*.042+(still?0:.144*Math.sin(time*.956+i)),blend)
      const height=(kind===0?.296:kind===1?.176:.041)+move.rise+.034*beat
      const rig=transforms[0].makeRotationY(move.turn)
      rig.multiply(tmp.makeRotationX(-pitch*(kind===2?.37:.627)))
      rig.multiply(tmp.makeRotationZ(kind===0?-.275+beat*.048+leap*.28:leap*(kind===1?.428:-.134)))
      rig.scale(scale.setScalar(size+move.rise*.37))
      rig.setPosition(x,height,0)
      const detail=transforms[1]
      if(kind===0)detail.makeScale(1,.644+(on?.511:.102)+beat*.171,1).setPosition(0,.27,0)
      if(kind===1)detail.makeScale(1+leap*.25,1+leap*.25,1).setPosition(0,.868,.01)
      if(kind===2)detail.makeScale(1+beat*.267,1+beat*.267,1).setPosition(0,1.203,.132)
      detail.premultiply(rig)
      transforms[2].makeTranslation(x,on&&model.pulse===i?(still?.61:.124+(time*1.521)%1.81):-100,0)
      transforms[3].makeTranslation(x,0,0)
      for(const joint of art.joints[i])joint.mesh.setMatrixAt(joint.index,tmp.multiplyMatrices(transforms[joint.order],joint.base))
      volume.min.set(x-1.11,-.14,-1.234)
      volume.max.set(x+1.11,height+1.85,.99)
    }
    for(const mesh of moving)mesh.instanceMatrix.needsUpdate=true
  },({dt,time,still},{width,height})=>{
    if(model.look)guide(model.look,undefined,target,width,height,dt,time,still)
  })
}
