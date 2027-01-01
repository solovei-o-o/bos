import {useLayoutEffect,useRef,useState} from 'react'
import {Check,Boxes,Map,Orbit,SlidersHorizontal,Sparkles,Volume2,VolumeX,X} from 'lucide-react'
import {levelFor} from '../../../../lib/astra'
import type {useRoomSound} from './feedback'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import './orbit.css'

type Edition='orbit'|'classic'|'map'
const key='bos.cloud.appearance'
const skies=['cosmos','aurora','dawn'] as const
export type Sky=typeof skies[number]
export function initialSky():Sky{
  try{return skies.find(v=>v===localStorage.getItem('bos.cloud.sky'))??'cosmos'}catch{return 'cosmos'}
}

// Only the appearance choice is remembered, only on explicit selection.
// No channel, route, activity, organization or profile identifier is stored.
export function initialScene():Edition{
  const explicit=new URLSearchParams(location.search).get('scene')
  if(explicit==='classic'||explicit==='orbit'||explicit==='map')return explicit
  try{const saved=localStorage.getItem(key);if(saved==='classic'||saved==='map')return saved}catch{/* storage can be disabled */}
  return 'orbit'
}
export function rememberScene(next:Edition){
  try{localStorage.setItem(key,next)}catch{/* URL alone is enough */}
  const url=new URL(location.href)
  url.searchParams.set('scene',next)
  history.replaceState(history.state,'',url)
}

export function WorldSettings({view,motion,setMotion,onChange,xp,sound,sky,onSky,onClose}:{
  onClose?:()=>void
  sky:Sky;onSky:(style:Sky)=>void
  xp:number;sound:ReturnType<typeof useRoomSound>
  view:Edition;motion:boolean;setMotion:(v:boolean)=>void;onChange:(next:Edition)=>void
}){
  const w=words(useI18n().locale)
  const [expanded,show]=useState(false)
  const shown=!!onClose||expanded
  const dismiss=()=>onClose?onClose():show(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const title=w('Вигляд простору','Вид пространства','Scene settings','תצוגת המרחב')
  const level=w('Рівень','Уровень','Level','רמה')
  const lights=[w('Космос','Космос','Cosmos','חלל'),w('Сяйво','Сияние','Aurora','זוהר'),w('Світанок','Рассвет','Dawn','שחר')]
  const stats=levelFor(xp)
  const system=matchMedia('(prefers-reduced-motion: reduce)').matches
  const close=w('Закрити','Закрыть','Close','סגירה')
  const choices=[
    {id:'orbit',Icon:Orbit,text:'Orbit'},
    {id:'map',Icon:Map,text:w('Карта без WebGL','Карта без WebGL','Map without WebGL','מפה ללא WebGL')},
    {id:'classic',Icon:Boxes,text:w('Класика','Классика','Classic','קלאסי')}
  ] as const
  useLayoutEffect(()=>{
    const el=dialog.current
    if(!shown||!el)return
    el.showModal()
    el.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true})
    return ()=>el.close()
  },[shown])
  return <>
    {!onClose&&<button className="orbit-settings" type="button" aria-haspopup="dialog" aria-expanded={shown} aria-label={title} title={title} onClick={()=>show(true)}><SlidersHorizontal/></button>}
    {shown&&<dialog className="orbit-options" ref={dialog} aria-label={title} onKeyDown={e=>e.stopPropagation()}
      onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===e.currentTarget)dismiss()}}>
      <div>
        <header><strong>{title}</strong><button type="button" aria-label={close} onClick={()=>dismiss()}><X/></button></header>
        {view==='orbit'&&<div className="orbit-level">
          <div><Sparkles/><b>Dot · {level} {stats.level}</b><bdi dir="ltr">{stats.xp} / {stats.goal} XP</bdi></div>
          <progress aria-label={'Dot · '+level+' '+stats.level} value={stats.xp} max={stats.goal}/>
        </div>}
        {choices.map(({id,Icon,text})=><button type="button" key={id} data-edition-choice={id} aria-pressed={id===view} onClick={()=>{
          dismiss()
          if(view!==id)onChange(id)
        }}><Icon/>{text}{id===view&&<Check/>}</button>)}
        {view==='orbit'&&<div className="orbit-skies" role="group" aria-label={w('Небо','Небо','Sky','שמיים')}>
          {skies.map((style,i)=><button type="button" key={style} data-sky-choice={style} aria-pressed={style===sky}
            onClick={()=>{
              onSky(style)
              try{localStorage.setItem('bos.cloud.sky',style)}catch{/* preview remains in this tab */}
            }}><i/>{lights[i]}</button>)}
        </div>}
        <button className="orbit-motion" role="switch" aria-checked={motion&&!system} disabled={system} type="button" onClick={()=>setMotion(!motion)}>
          <Sparkles/>{w('Анімація','Анимация','Animation','הנפשה')}{system&&' · '+w('Система','Система','System','מערכת')}<i aria-hidden/>
        </button>
        {view==='orbit'&&<button className="orbit-motion" role="switch" aria-checked={sound.on} type="button" disabled={!sound.available} onClick={()=>void sound.toggle()}>
          {sound.on?<Volume2/>:<VolumeX/>}{sound.available?w('Звук у цій вкладці','Звук в этой вкладке','Sound in this tab','צליל בלשונית זו'):w('Звук недоступний','Звук недоступен','Sound unavailable','הצליל לא זמין')}<i aria-hidden/>
        </button>}
        {view==='orbit'&&sound.on&&<label className="orbit-gain">
          {w('Гучність','Громкость','Volume','עוצמה')}
          <input type="range" min="1" max="100" step="1" value={sound.volume} onChange={e=>sound.change(Number(e.currentTarget.value))}
            onPointerUp={()=>sound.cue('link')} onKeyUp={()=>sound.cue('link')}/>
          <bdi dir="ltr">{sound.volume}%</bdi></label>}
      </div>
    </dialog>}
  </>
}
