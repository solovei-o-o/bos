import * as T from 'three'
import {paint,type Companion} from '../../../lib/astra'
import type {Art} from './kit'
import type {Mount} from './layout'

export type Mission={skin?:Companion['skin'];color?:Companion['color'];level?:number;xp?:number;badge?:number|null;
  pieces?:{seat:number;list:import('./artifacts').Artifact[];slot:number;pair?:boolean};detail?:number;
  thread?:import('./Signal').Phase;history?:boolean;readingDesk?:boolean;wideRoom?:boolean;columns?:readonly number[];queued?:number;taskCount?:number;beacons?:number[];sky?:'cosmos'|'aurora'|'dawn';
  signals:number[];destination?:number;focus:boolean;shortFlight?:boolean;artifact?:import('./artifacts').Artifact;
  interaction?:import('./artifacts').Interaction;camera?:'follow'|'desk';replay?:boolean}
const tau=2*Math.PI

// Repaint only the companion's instances. The scene and its hit targets survive
// a style edit, changing rank and every inbox refresh.
export function skins(root:T.Group,base:string[]){
  const slots:{mesh:T.InstancedMesh;index:number;swatch:number}[]=[]
  const color=new T.Color()
  root.traverse(m=>{
    if(!(m instanceof T.InstancedMesh)||!m.instanceColor)return
    for(let index=0;index<m.count;index++){
      m.getColorAt(index,color)
      const swatch=base.indexOf('#'+color.getHexString())
      if(swatch!==-1)slots.push({mesh:m,index,swatch})
    }
  })
  let last=''
  return (key:Companion['color'])=>{
    if(last===key)return
    last=key
    for(const {mesh,index,swatch} of slots){
      mesh.setColorAt(index,color.set(paint[key][swatch]))
      mesh.instanceColor!.needsUpdate=true
    }
  }
}

export function fittings(art:Art,head:T.Group,body:T.Group,shell:string,edge:string,glow:string){
  const ears=art.group(p=>{
    for(const s of [-1,1]){
      p.part('cone',[s*.348,.432,-.097],[.213,.496,.184],shell,'matte',[0,0,-s*.4])
      p.part('cone',[s*.357,.474,-.025],[.138,.362,.157],edge,'metal',[0,0,-s*.42])
    }
  },head,true)
  const halo=art.group(p=>{
    p.ring([0,.58,0],.46,.025,glow,'lamp',[1.48,0,.2])
    p.dot([.45,.62,0],.07,'#ffecac','lamp')
  },head,true)
  const fins=art.group(p=>{
    for(const s of [-1,1])for(let i=0;i<2;i++)
      p.part('seed',[s*(.65+i*.04),.2-i*.13,0],[.28,.086,.099],i?glow:shell,i?'lamp':'metal',[0,0,s*(.94-i*.31)])
  },head,true)
  const wings=[-1,1].map(s=>{
    const wing=art.group(p=>{
      for(let i=0;i<3;i++){
        p.part('seed',[s*.39,.3-i*.19,-i*.04],[.61-i*.07,.117,.11],i===1?glow:shell,i===1?'lamp':'metal',[0,0,s*(.7-i*.26)])
      }
    },body,true)
    wing.position.set(.21*s,.57,-.19)
    return wing
  })
  const crest=art.group(p=>{
    p.disk([0,.475,.13],.213,.1,'#ffbc5f','metal')
    for(let i=-1;i<=1;i++)p.part('cone',[i*.165,.565,.165],[.086,i?.19:.31,.093],'#ffe490','lamp',[0,0,-i*.52])
  },head,true)
  const stars=art.group(p=>{
    for(let i=0;i<3;i++)p.part('seed',[.89*Math.cos(tau*i/3),.65+i*.29,.83*Math.sin(tau*i/3)],[.044,.085,.044],'#ffecaa','lamp')
  },body,true)
  return (skin:Companion['skin'],lv:number,t:number,move:number)=>{
    ears.visible=skin==='lynx';halo.visible=skin==='orbit';fins.visible=skin==='nova'
    halo.rotation.y=t*1.6
    wings.forEach((g,i)=>{
      g.visible=lv>=3
      g.rotation.y=(i?1:-1)*(.51+Math.sin(7*t)*.28+move*.57)
      g.rotation.z=(i?1:-1)*(.14*Math.cos(4*t)+.21*move)
    })
    stars.visible=lv>=2;stars.rotation.y=t*1.78
    crest.visible=lv>=4
  }
}

// Signal lamps and flight particles use two draws independent of inbox size.
// All positions are in world units. Nothing here receives a user or task id.
export function field(art:Art,spots:Mount[],scale:number){
  const material=new T.MeshBasicMaterial({toneMapped:false})
  const prism=new T.InstancedMesh(art.select('seed'),material,spots.length*4+32)
  const rings=new T.InstancedMesh(art.select('ring:0.034'),material,spots.length+1)
  prism.frustumCulled=rings.frustumCulled=false
  for(const mesh of [prism,rings]){
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0
    art.scene.add(mesh)
  }
  art.onFree(()=>{prism.dispose();rings.dispose();material.dispose()})
  const model=new T.Object3D(),hue=new T.Color()
  function place(mesh:T.InstancedMesh,tint:string,x:number,y:number,z:number,r:number,t:number,ratio=1){
    const i=mesh.count++
    model.position.set(x,y,z);model.scale.set(r,r*ratio,r)
    model.rotation.set(mesh===rings?Math.PI*.5:0,mesh===rings?0:t,t*.44)
    model.updateMatrix()
    mesh.setMatrixAt(i,model.matrix);mesh.setColorAt(i,hue.set(tint))
  }
  const segment=new T.Vector3()
  return (t:number,still:boolean,state:Mission|undefined,from:T.Vector3,goal:T.Vector3,arc:number,
    u:number,land:number,delta:number,leveled:boolean)=>{
    prism.count=rings.count=0
    const clock=still?0:t
    spots.forEach(({dock:[x,y,z]},i)=>{
      if(art.far&&state?.detail!==undefined)return
      const power=state?.signals[i]
      if(!power)return
      const color=power===2?'#ff8b67':'#75ffe3'
      const offset=clock*2.35+i
      const size=scale*(.73+.08*Math.sin(offset))
      place(rings,color,x,y+.05,z,size,0)
      for(let j=0;j<4;j++)place(prism,color,x+size*Math.cos(j*tau/4+offset),y+.08+scale*.17*Math.abs(Math.sin(offset)),z+size*Math.sin(j*tau/4+offset),.068*scale,offset,2)
    })
    const accent=paint[state?.color??'violet'][1]
    if(!still&&u<1)for(let j=0;j<15;j++){
      const v=u-.017*j
      if(v<0)break
      const lift=4*v*(1-v)
      segment.lerpVectors(from,goal,v*v*(3-2*v))
      const trail=Math.min(1,(1-u)*7)
      place(prism,j%2?accent:'#fff7db',segment.x+.09*Math.sin(j*3),segment.y+arc*lift+scale*.29,
        segment.z+.09*Math.cos(j*2.5),scale*(1-j/15)*.115*trail,clock*3+j)
    }
    if(!still&&land>=0&&land<.58)place(rings,accent,goal.x,goal.y+.05,goal.z,scale*(.31+land*1.34),0)
    if(!still&&delta>=0&&delta<1.6){
      const k=delta/1.6
      for(let j=0;j<16;j++){
        const angle=j*tau/16+k*3.1,r=scale*(.15+1.25*Math.sin(k*Math.PI))
        place(prism,leveled&&j%2?'#ffcf76':accent,goal.x+r*Math.cos(angle),
          goal.y+scale*(.32+k*1.88+j%3*.19),goal.z+r*Math.sin(angle),scale*(1-k)*.13,clock*3+j,1.66)
      }
    }
    for(const mesh of [prism,rings]){
      mesh.visible=mesh.count>0
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true}
    }
  }
}
