import {useMemo,type CSSProperties} from 'react'
import {levelFor} from '../../../../lib/astra'
import type {Snapshot} from '../cloud'
import {Hologram,type Renderer} from './Hologram'
import type {Lens} from './projector'
import {tones,type useBoard} from './board-data'

// One projection for the full dashboard and the lens next to an open app.
// Only normalized heights, cosmetic choices and the selected index reach WebGL.
export function Columns({stage,model,pointer,lens,choose,dock,progress,ask,label}:{
  progress:Snapshot['plan']['progress'];ask?:()=>void;label:string
  stage:Renderer;model:ReturnType<typeof useBoard>;pointer:number;lens:Lens;choose:(i:number)=>void;dock?:()=>void
}){
  const {rows,ceiling,format}=model
  const {look,xp}=progress
  const costume=useMemo(()=>({skin:look.skin,color:look.color,badge:look.badge,level:levelFor(xp).level,wave:0}),
    [look.skin,look.color,look.badge,xp])
  return <Hologram stage={stage} dock={dock} model={{kind:'columns',look:costume,colors:tones.slice(0,rows.length),ratios:rows.map(a=>a.amount/ceiling),focus:pointer,lens}}>
    {rows.map(({name,amount},i)=><button type="button" key={i} style={{'--tone':tones[i]} as CSSProperties}
      aria-label={name+' · '+format(amount)} data-orb-point data-column={i} aria-pressed={i===pointer}
      onClick={()=>choose(i)}><bdi>{format(amount)}</bdi></button>)}
    <button type="button" className="orb-chart-assistant" data-guide-stat={pointer} disabled={!ask} aria-label={label} title={label} onClick={ask}/>
  </Hologram>
}
