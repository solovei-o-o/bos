import * as T from 'three'
import type {Art} from '../kit'
import {emblems,tone} from './emblems'

// Two fixed buffers, updated only on a server-confirmed equip.
export function insignia(art:Art,body:T.Group){
  const mount=art.group(p=>{
    p.ball([0,0,-.015],[.204,.204,.039],'#1b1745','metal')
    p.ring([0,0,.005],.189,.015,'#fff0bb','lamp',[0,0,0])
  },body,true)
  const shape=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(24*3),3)
  shape.setAttribute('position',position)
  const mat=new T.LineBasicMaterial()
  const ink=new T.PointsMaterial({size:.033,sizeAttenuation:true})
  const wire=new T.Line(shape,mat),pins=new T.Points(shape,ink)
  pins.frustumCulled=wire.frustumCulled=false
  mount.add(wire,pins)
  mount.position.set(0,.565,.398)
  mount.rotation.x=-.19
  mount.visible=false
  art.onFree(()=>{mat.dispose();ink.dispose();shape.dispose()})
  let last:number|null|undefined
  return (id:number|null|undefined)=>{
    if(last===id)return
    last=id
    const dots=id===null||id===undefined?undefined:emblems[id]
    mount.visible=!!dots
    if(!dots)return
    dots.forEach(([x,y],i)=>position.setXYZ(i,(x-16)*.0091,(16-y)*.0091,.037))
    position.needsUpdate=true
    shape.setDrawRange(0,dots.length)
    mat.color.set(tone(id!));ink.color.set('#fffafa')
  }
}
