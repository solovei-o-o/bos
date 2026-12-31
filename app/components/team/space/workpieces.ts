import * as T from 'three'
import {icons,type Artifact} from './artifacts'
import type {Art} from './kit'
import {shelfSize,type Mount} from './layout'

// The same physical design is used in the pilot's hand and on each table.
// Keep exactly one row in the accessible field of view, even on a large inbox.
export function workpieces(art:Art,spots:Mount[],closeUp=false,taskSeat=1){
  const slots=Array.from({length:shelfSize},()=>{
    const body=new T.Group()
    art.scene.add(body)
    body.visible=false
    const light=art.group(p=>{
      p.disk([0,0,0],.474,.102,'#34385e','metal')
      p.ring([0,.058,0],.419,.023,'#9b95e2')
      p.light([0,.066,0],1.22,1.22,'#6474e2')
    },body,true)
    const beacon=art.group(p=>{
      p.ring([0,.105,0],.47,.024,'#a8fff7')
      p.ring([0,.144,0],.399,.011,'#f1ffff')
      if(closeUp){
        // The item travels with Dot. Leave a low-luminance index in its
        // empty cradle, legible at desk distance on a light task board.
        p.disk([0,.091,0],.381,.013,'#233753','lamp')
        for(let i=0;i<8;i++){
          const a=Math.PI*i/4
          p.box([.319*Math.sin(a),.108,.319*Math.cos(a)],[.031,.016,i%2?.046:.097],'#91f7eb','lamp',[0,a,0])
        }
        p.light([0,.14,0],.69,.69,'#224051')
      }else p.light([0,.14,0],.89,.89,'#6dcadf')
    },body,true)
    const point=new T.Vector3()
    const shapes=new Map<Artifact,T.Group>()
    const slot={body,light,beacon,point,shapes,current:undefined as Artifact|undefined,
      model:undefined as T.Group|undefined,heat:0}
    art.pieces.push(slot)
    return slot
  })
  const desk=spots[taskSeat]??spots[0],boardX=desk.center[0],boardZ=desk.center[2]
  const board=art.group(p=>{
    const b=p.at([boardX,.102,boardZ-.16],0,1.066,1).at([-.025,0,-.406],.099)
    for(let i=0;i<12;i++){
      const card=b.at([(i%4-1.5)*.696,2.13-Math.floor(i/4)*.437,.152])
      card.soft([0,0,0],[.618,.342,.065],['#ffb378','#728dde','#4bacad','#af85e8'][i%4])
      card.box([-.05,.054,.047],[.403,.03,.013],'#f4fcff')
      card.box([-.084,-.064,.047],[.303,.03,.013],'#f4fcff')
    }
  },art.scene,true)
  // A folder is a distinct grouped representation. Never display one
  // loose task card in place of a large board.
  const folder=art.group(p=>{
    const b=p.at([boardX,.102,boardZ-.16],0,1.066,1).at([-.025,0,-.406],.099)
    b.soft([0,1.61,.12],[1.49,.89,.074],'#946035')
    b.soft([-.408,2.067,.12],[.67,.2,.073],'#d99058')
    b.box([0,1.655,.17],[1.361,.788,.069],'#fff4d7')
    b.soft([0,1.535,.25],[1.513,.754,.139],'#ffb873','matte',[-.145,0,0])
    b.box([0,1.556,.344],[.661,.143,.024],'#fff5db','lamp')
  },art.scene,true)
  return (time:number,dt:number,still:boolean,yaw:number,seat:number)=>{
    const selection=art.mission?.pieces
    const [x,,z]=spots[seat].center
    const count=selection?.seat===seat?Math.min(selection.list.length,shelfSize):0
    const onBoard=seat===taskSeat&&count>0
    const tasks=art.mission?.taskCount??0
    const atBoard=selection?.seat===taskSeat&&seat===taskSeat
    const n=atBoard||tasks>12?0:tasks
    folder.visible=!atBoard&&tasks>12
    for(const mesh of board.children)if(mesh instanceof T.InstancedMesh){
      mesh.count=n*(mesh.userData.seats.length/12)
      // The visible prefix grows as tasks arrive. Recompute the bound for
      // ray casts on new rows, including a board that started out empty.
      if(mesh.userData.visible!==n){
        mesh.userData.visible=n;mesh.boundingSphere=null
      }
    }
    board.visible=n>0
    art.point=undefined
    for(let i=0;i<slots.length;i++){
      const s=slots[i],show=i<count
      s.body.visible=show
      if(!show){s.heat=0;continue}
      const kind=selection!.list[i]
      const picked=i===selection!.slot
      if(s.current!==kind){
        if(s.model)s.model.visible=false
        let model=s.shapes.get(kind)
        if(!model){model=art.group(icons[kind],s.body,true);s.shapes.set(kind,model)}
        s.current=kind;s.model=model;model.visible=true
      }
      const heat=picked?1:i===art.hoveredPiece?.56:0
      s.heat=still?heat:T.MathUtils.damp(s.heat,heat,12,dt)
      const u=i-(count-1)*.5
      s.light.visible=!onBoard
      if(onBoard){
        const col=(i%3-(Math.min(3,count-(i>=3?3:0))-1)*.5)*(selection?.pair?1.683:1)
        s.body.position.set(x+col*1.064,1.92+(count<4?0:i<3?.413:-.389),z-.332-col*.106)
      }else s.body.position.set(x+u*1.12,.155,z+2.42-.081*u*u)
      const lift=onBoard?0:.51+s.heat*.247+(still?0:.026*Math.sin(time*2.52+i*.72))
      s.model!.position.set(0,lift,.018)
      s.model!.scale.setScalar((onBoard?.791:.87)+.17*s.heat)
      s.model!.rotation.set(onBoard?0:-.286,onBoard?.099:yaw,still||onBoard?0:.04*Math.sin(time*1.6+i),'YXZ')
      s.beacon.rotation.x=onBoard?Math.PI/2:0
      s.beacon.visible=heat>0;s.beacon.scale.setScalar(.92+.18*s.heat)
      s.point.copy(s.body.position).add(s.model!.position)
      if(picked)art.point=s.point
    }
  }
}
