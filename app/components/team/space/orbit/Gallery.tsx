import {useLayoutEffect,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react'
import {ArrowLeft,ArrowRight} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {ui} from '../../../i18n/interface'
import {words} from '../../../../lib/journey'
import {colours} from '../layout'
import {Angles,type Renderer} from './Hologram'
import type {Lens} from './projector'
import type {AppAim,Instrument} from './stations'
import type {Sound} from './acoustics'
import type {FastApps} from '../desk/directory'
import {AppPin} from '../desk/AppPins'
import {pier} from './bay'
import {tint} from './miniatures'
import './gallery.css'

const step=5
export function Gallery({stage,apps,seat,launch,sound,quick,aim}:{
  aim?:AppAim
  quick:FastApps
  stage:Renderer;apps:Instrument[];seat:number;launch:(app:Instrument)=>void;sound:(key:Sound,pan?:number)=>void
}){
  const w=words(useI18n().locale)
  // Only guide once. Arrow keys, the pointer and the camera remain the user's.
  const [initial]=useState(()=>aim?apps.findIndex(app=>app.page.id===aim.id):-1)
  const [offset,setOffset]=useState(initial<0?0:Math.floor(initial/step)*step)
  const [lens,angle]=useState<Lens>(aim?.lens??'front')
  const [active,focus]=useState<number|undefined>(initial<0?undefined:initial)
  const [selected,select]=useState(Math.max(0,initial))
  const pads=useRef<HTMLDivElement>(null)
  const group=useRef<ReturnType<typeof pier>|undefined>(undefined)
  const start=Math.min(offset,Math.floor((apps.length-1)/step)*step)
  const end=Math.min(start+step,apps.length)
  const rows=apps.slice(start,end)
  const pointed=apps[selected]??rows[0]!
  const key=rows.map(({page})=>page.id).join('/')
  const name=w('Застосунки кімнати','Приложения комнаты','Room apps','יישומים בחדר')
  const change=(next:Lens)=>{angle(next);sound('link')}
  useLayoutEffect(()=>{
    const api=stage.current,el=pads.current
    if(!el||!api?.exhibit)return
    const buttons=Array.from(el.querySelectorAll<HTMLButtonElement>('[data-work-app]'))
    const model=pier(seat,rows.map(o=>o.page.id),buttons,colours[seat]!)
    group.current=model
    api.exhibit(model.view)
    return ()=>{api.exhibit?.();model.dispose();group.current=undefined}
  },[key,seat,stage])
  useLayoutEffect(()=>{
    const model=group.current
    if(!model)return
    model.view.lens=lens
    model.focus(active===undefined?-1:active-start)
    stage.current?.exhibit?.(model.view)
  },[lens,key,stage,active,start])
  function choose(i:number){
    if(active!==i)sound('snap',((i-start)-(rows.length-1)/2)*.24)
    focus(i);select(i)
  }
  function jump(i:number){
    const target=(i+apps.length)%apps.length
    setOffset(Math.floor(target/step)*step);focus(target);select(target)
    requestAnimationFrame(()=>pads.current?.querySelectorAll<HTMLButtonElement>('[data-work-app]')[target%step]?.focus({preventScroll:true}))
    sound('dock')
  }
  function steer(e:KeyboardEvent){
    if(e.nativeEvent.isComposing||e.altKey||e.metaKey||e.ctrlKey)return
    const target=active??start
    if(e.key==='ArrowRight')jump(target+1)
    else if(e.key==='ArrowLeft')jump(target-1)
    else if(e.key==='Home')jump(0)
    else if(e.key==='End')jump(apps.length-1)
    else if(e.key==='PageUp')jump(start>0?start-step:Math.floor((apps.length-1)/step)*step)
    else if(e.key==='PageDown')jump(end%apps.length)
    else if(e.code==='KeyP'&&!e.repeat&&active!==undefined)quick.toggle(pointed.page.id)
    else if(e.code==='KeyV')change(lens==='front'?'orbit':lens==='orbit'?'above':'front')
    else return
    e.preventDefault()
  }
  // Focus the foreground only after the modal took focus. This makes the
  // arrows usable right away, without traversing all the navigation tabs.
  useLayoutEffect(()=>{
    const r=requestAnimationFrame(()=>{
      if(!pads.current?.contains(document.activeElement))pads.current?.focus({preventScroll:true})
    })
    return ()=>cancelAnimationFrame(r)
  },[seat])
  return <div className="orb-gallery" data-bay={seat} data-lens={lens} onKeyDown={steer} dir="ltr">
    <div className="orb-pier" ref={pads} tabIndex={-1} role="group" aria-label={active===undefined?name:name+' · '+ui(pointed.page.name)}>
      {rows.map((entry,i)=>{
        const at=i+start,id=entry.page.id,label=ui(entry.page.name)
        return <button type="button" key={id} dir="auto" style={{'--tone':tint(id)} as CSSProperties}
          data-work-app={id} data-pinned={['fixed','on'].includes(quick.status(id)??'')||undefined} data-selected={active===at||undefined} onPointerEnter={()=>choose(at)}
          onPointerLeave={e=>{
            if(document.activeElement===e.currentTarget)return
            const buttons=pads.current?.querySelectorAll('[data-work-app]')
            const slot=buttons?Array.from(buttons).indexOf(document.activeElement!):-1
            focus(slot<0?undefined:start+slot)
          }}
          onFocus={()=>choose(at)} onBlur={()=>focus(undefined)}
          onClick={()=>launch(entry)} title={label}><i data-app-hit aria-hidden/>{label}</button>
      })}
    </div>
    <footer className="orb-flight-bar">
      <Angles lens={lens} onChange={change}/>
      <AppPin app={pointed} quick={quick} label/>
      {apps.length>step&&<>
        <button type="button" data-bay-back onClick={()=>jump(start>0?start-step:Math.floor((apps.length-1)/step)*step)}
          aria-label={w('Попередні застосунки','Предыдущие приложения','Previous apps','יישומים קודמים')}><ArrowLeft/></button>
        <span aria-live="polite">{start+1}–{end} / {apps.length}</span>
        <button type="button" data-bay-next onClick={()=>jump(end%apps.length)}
          aria-label={w('Наступні застосунки','Следующие приложения','More apps','יישומים נוספים')}><ArrowRight/></button>
      </>}
    </footer>
  </div>
}
