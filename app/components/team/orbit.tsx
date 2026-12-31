'use client'
import {useContext,useEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,ChevronRight,Compass,Crosshair,LockKeyhole,
  MessageCircle,Minimize2,Move,Orbit,Route,Sparkles,X} from 'lucide-react'
import {fraction,place,type Point} from '../../lib/orbit-layout'
import {groupLabels,groups,type Page} from '../../lib/team-navigation'
import {WorkspacePages} from './panel'
import {serverSeat} from '../../lib/server-seat'
import {type Stop} from '../../lib/orbit'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {talkPath,useAstra} from './companion'
import {useFeedback} from './feedback'
import {useGuide} from './guide-context'
import {Panel} from './guide'
import {Pilot} from './pilot'
import {dimensions,pilotSize,usePosition,viewport,type Origin} from './orbit-position'
import {at,itinerary} from './orbit-route'
import {useTravel} from './orbit-travel'
import {useSettings} from '../display/device-store'
import './orbit.css'

type Position={fixed?:Point;folded?:boolean}
function readPosition(encoded:string|null):Position{
  try{
    const p=JSON.parse(encoded??'null')
    const valid=(n:unknown)=>typeof n==='number'&&n>=0&&n<=1
    return {folded:p?.folded===true,fixed:valid(p?.fixed?.x)&&valid(p?.fixed?.y)?p.fixed:undefined}
  }catch{return {}}
}
const corners=[['orLeft',ArrowLeft,0,.56],['orTop',ArrowUp,.5,0],['orBottom',ArrowDown,.5,1],['orRight',ArrowRight,1,.56]] as const
const names=()=>({
  tools:t('orDesk'),overview:t('dayPlan'),next:t('orNext'),plan:t('orCreate'),finance:t('orExpense'),calendar:t('orMeeting'),
  chat:ui('Чат'),profile:ui('Мій профіль'),tour:t('orTour'),tree:t('powers'),arena:t('sprintRank'),talk:t('orChat'),
})
type Props={url:URL;open:(href:string)=>true|undefined;rtl:boolean;hidden:boolean}
type Menu='home'|'move'|'choose'|'tools'
function Tools({go,back}:{go:(id:string)=>void;back:()=>void}){
  const pages=useContext(WorkspacePages)
  const [filter,search]=useState('')
  const matches=(p:Page)=>filter.trim().toLocaleLowerCase().split(/\s+/).every(token=>
    [ui(p.name),ui(groupLabels[p.group]),p.name,p.tags].join(' ').toLocaleLowerCase().includes(token))
  const available=pages.filter(p=>!p.contextual&&!['overview','calendar','finance','chat'].includes(p.id)&&matches(p))
  return <>
    <button type="button" onClick={back}><ArrowLeft size={16}/>{t('back')}</button>
    <input type="search" value={filter} aria-label={t('orDeskFind')} placeholder={t('orDeskFind')} onChange={e=>search(e.target.value)}/>
    {!available.length&&<p>{t('orMissing')}</p>}
    {groups.map(group=>{
      const entries=available.filter(p=>p.group===group)
      return entries.length>0&&<div key={group} className="or-group">
        <small>{ui(groupLabels[group])}</small>
        {entries.map(p=><button type="button" key={p.id} data-or-tool={p.id} onClick={()=>go(p.id)}><ChevronRight size={15}/>{ui(p.name)}</button>)}
      </div>
    })}
  </>
}
export function RoamingPilot({url,open,rtl,hidden}:Props){
  const {query:{data}}=useAstra()
  const pages=useContext(WorkspacePages)
  const {guide:g,celebrate}=useGuide()
  const {cue,device}=useFeedback()
  const settings=useSettings()
  const [pos,set]=useState(()=>readPosition(settings.get('orbit')))
  const [menu,show]=useState<Menu>()
  const [origin,anchor]=useState<Origin>()
  const [drift,wander]=useState(0)
  const [moving,dragging]=useState(false)
  const [intro,meet]=useState(false)
  const ref=useRef<HTMLDivElement>(null)
  const previous=useRef<{x:number;y:number;grab:Point;id:number;last?:Point}|undefined>(undefined)
  const drag=useRef(false)
  const preference=(p:Position)=>{
    set(p)
    void settings.save('orbit',JSON.stringify(p))
  }
  const {trip,abort,start,active,advance}=useTravel(url,open,()=>{
    show(undefined)
    if(pos.folded)preference({...pos,folded:false})
  })
  const target=active?.aim.element
  const host=active?.host
  const folded=!!pos.folded&&!active
  const panel=!!menu||!!active
  const initial=!!g&&!g.setup&&!g.revision
  const state=usePosition(ref,target,pos.fixed,!!host,menu?origin:undefined,rtl,drift,!!data&&(initial||drift===0)&&!folded,url.href,!!data)
  const quiet=g?.preferences.voice==='silent'
  const allowed=device.motion&&!quiet&&!pos.fixed&&!folded&&!trip&&!menu&&!intro&&!hidden&&!initial
  useEffect(()=>{
    if(!allowed)return
    const timer=setInterval(()=>{
      if(document.hidden||!document.hasFocus()||previous.current||matchMedia('(prefers-reduced-motion: reduce)').matches||
        document.querySelector('dialog[open],[aria-modal=true],.or-fly:hover,.or-fly:focus-within')||
        document.activeElement?.matches('input,textarea,select,[contenteditable=true]'))return
      wander(d=>d+1+Math.floor(Math.random()*2))
    },32000)
    return ()=>clearInterval(timer)
  },[allowed,url.href])
  useEffect(()=>{
    if(!menu&&!trip)return
    const click=(e:globalThis.PointerEvent)=>{if(menu&&!ref.current?.contains(e.target as Node))show(undefined)}
    const key=(e:globalThis.KeyboardEvent)=>{
      if(e.key!=='Escape'||e.defaultPrevented)return
      e.preventDefault()
      if(menu)show(undefined)
      else if(trip)abort()
      ref.current?.querySelector('button')?.focus({preventScroll:true})
    }
    window.addEventListener('pointerdown',click,true)
    window.addEventListener('keydown',key,true)
    return ()=>{window.removeEventListener('pointerdown',click,true);window.removeEventListener('keydown',key,true)}
  },[menu,trip,abort])
  function move(fixed?:Point){
    preference({fixed});show(undefined);cue('tap')
  }
  function down(e:PointerEvent<HTMLButtonElement>){
    if(e.button!==0||!e.isPrimary||active||!ref.current)return
    const r=e.currentTarget.getBoundingClientRect()
    const grab={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}
    previous.current={x:e.clientX,y:e.clientY,grab,id:e.pointerId}
    drag.current=false
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function locationFor(e:PointerEvent<HTMLButtonElement>,grab:Point){
    // Preserve the grab point as the large portrait becomes a small pilot.
    const root=ref.current
    const size=root?.dataset.perch==='true'?pilotSize(root,'free'):dimensions(e.currentTarget)
    return fraction({x:e.clientX-size.w*grab.x,y:e.clientY-size.h*grab.y},viewport(),size)
  }
  function follow(e:PointerEvent<HTMLButtonElement>){
    const old=previous.current
    if(!old||!ref.current||old.id!==e.pointerId)return
    const dx=e.clientX-old.x,dy=e.clientY-old.y
    if(!drag.current&&Math.hypot(dx,dy)<6)return
    drag.current=true
    dragging(true);show(undefined)
    old.last=locationFor(e,old.grab)
    set({fixed:old.last,folded:pos.folded})
  }
  function finish(e:PointerEvent<HTMLButtonElement>){
    const old=previous.current
    if(!old||old.id!==e.pointerId)return
    previous.current=undefined;dragging(false)
    // Pointer-up can precede React's last coalesced pointer-move update.
    // Capture loss has no usable coordinates. Keep the last real sample.
    if(drag.current)preference({fixed:e.type==='pointerup'?locationFor(e,old.grab):old.last,folded:pos.folded})
  }
  function arrows(e:KeyboardEvent<HTMLButtonElement>){
    if(serverSeat&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')){
      e.preventDefault()
      if(!menu)tap(true,e.currentTarget,true)
      return
    }
    if(!e.key.startsWith('Arrow')||active||!ref.current)return
    e.preventDefault()
    const delta=e.shiftKey?80:24,rect=viewport(),size=dimensions(ref.current)
    const p=pos.fixed?place(pos.fixed,rect,size):{x:state.x,y:state.y}
    if(e.key==='ArrowLeft')p.x-=delta
    if(e.key==='ArrowRight')p.x+=delta
    if(e.key==='ArrowUp')p.y-=delta
    if(e.key==='ArrowDown')p.y+=delta
    move(fraction(p,rect,size))
  }
  function tap(keyboard:boolean,pet:HTMLButtonElement,context=false){
    if(!keyboard&&drag.current){drag.current=false;return}
    if(folded){preference({...pos,folded:false});return}
    if(active){active.aim.element.scrollIntoView({block:'center',inline:'nearest'});return}
    if(serverSeat&&!context&&!menu){jump('talk');return}
    if(!menu){
      const r=pet.getBoundingClientRect()
      anchor({x:r.left+r.width/2,y:r.top+r.height/2,perch:state.perch})
    }
    cue('menu')
    show(menu?undefined:'home')
  }
  function jump(stop:Stop){
    if(stop==='talk'){
      if(open(talkPath)){
        show(undefined)
        abort()
        requestAnimationFrame(()=>document.querySelector<HTMLTextAreaElement>('.aj-compose textarea')?.focus())
      }
    }else start({stop})
  }
  function here(){
    const workspace=ref.current?.closest<HTMLElement>('.ym.ya')
    const page=pages.find(p=>p.id===workspace?.dataset.page)
    if(!page||!workspace)return
    if(workspace.querySelector('.aj[data-pane=tree]'))return start({stop:'tree',local:true})
    if(workspace.querySelector('.aj[data-pane=talk]'))return start({stop:'talk',local:true})
    const stops=['overview','plan','calendar','finance','chat','profile','arena'] as const
    const stop=stops.find(id=>id===page.id)
    if(stop)return start({stop,section:page.id,local:true})
    start({stop:'tools',section:page.id,local:true})
  }
  function menuButton(to:Stop,Icon:typeof Compass=ChevronRight){
    return <button type="button" key={to} data-fly={to} onClick={()=>jump(to)}>
      <Icon size={16}/><span>{names()[to]}</span>{to==='talk'&&<LockKeyhole size={13}/>}</button>
  }
  const section=active?.trip.section&&pages.find(p=>p.id===active.trip.section)
  const text=active?(section?ui(section.name):active.trip.sectionTitle??names()[at(active.trip)]):data?.pilot.name
  const hint=folded?t('orRestore'):active?t('orHere'):serverSeat&&!menu?t('orChat'):t('orPilotMenu')
  const title=menu==='tools'?t('orDesk'):menu==='move'?t('orFly'):menu==='choose'?t('orFind'):text
  const current=active?.trip.index
  const pilot=data&&<div ref={ref} className="or-fly" hidden={hidden||intro} data-aim={!!active}
    data-menu={!!menu} data-folded={folded} data-drag={moving} data-perch={!!state.perch} data-seat={!!state.small}
    data-ready={!!state.ready} data-above={!!state.above} data-left={!!state.left} data-quiet={quiet}
    style={{transform:`translate3d(${state.x}px,${state.y}px,0)`}}>
    <button type="button" className="or-pet" aria-label={hint+' · '+data.pilot.name}
      title={active||folded?hint:serverSeat?hint+' · '+t('orPilotMenu')+' (⇧ F10) · '+t('orDrag'):t('orDrag')} aria-expanded={panel}
      onContextMenu={e=>{
        if(!serverSeat)return
        e.preventDefault()
        e.stopPropagation()
        if(!menu)tap(true,e.currentTarget,true)
      }}
      onClick={e=>tap(e.detail===0,e.currentTarget)} onPointerDown={down} onPointerMove={follow}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onKeyDown={arrows}>
      {folded?<Sparkles size={17}/>:<Pilot pilot={data.pilot} badge={data.badge} level={data.progress.level}
        alive={!quiet&&device.motion} joy={celebrate||!!menu||initial&&state.perch} sad={g?.gentle&&!menu&&!active}/>}
      {!folded&&!state.perch&&<i/>}
    </button>
    {panel&&<section key={menu??"hint"} className="or-note" aria-label={t('orHere')}>
      <div className="or-caption">
        {current!==undefined&&<span dir="ltr">{current+1}/{itinerary.length}</span>}
        <b dir="auto">{title}</b>
        <button type="button" aria-label={active?t('orFinish'):ui('Закрити')} onClick={()=>{show(undefined);abort()}}><X size={16}/></button>
      </div>
      {active?<div className="or-guide">
        <p role="status" key={active.aim.tip}>{t(active.aim.tip)}</p>
        <div>
          {current!==undefined&&current>0&&<button type="button" onClick={()=>start(active.trip,current-1)} aria-label={t('back')}><ArrowLeft size={15}/></button>}
          {active.trip.fromChat&&!host&&at(active.trip)!=='talk'&&current===undefined&&
            <button type="button" onClick={()=>jump('talk')} aria-label={t('orBack')} title={t('orBack')}><MessageCircle size={15}/></button>}
          <button className="or-next" type="button" onClick={advance}>
            {active.aim.advance?t(active.aim.advance==='create'?'orForm':active.aim.advance==='reveal'?'orReveal':'orFollow'):ui('Готово')}<ChevronRight size={15}/></button>
        </div>
      </div>:menu==='home'?<div className="or-options">
        {menuButton('talk',MessageCircle)}
        {menuButton('next',Crosshair)}
        <button type="button" data-here="" onClick={here}><Compass size={16}/>{t('orContext')}</button>
        {g&&<button type="button" onClick={()=>{show(undefined);meet(true)}}><Sparkles size={16}/>{t(!g.setup?'orResume':'orMyGuide')}</button>}
        {menuButton('tour',Route)}
        <button type="button" onClick={()=>show('choose')}><Compass size={16}/>{t('orFollowMe')}</button>
        <footer>
          <button type="button" onClick={()=>show('move')}><Move size={15}/>{t('orFly')}</button>
          <button type="button" title={t('orDock')} aria-label={t('orDock')} onClick={()=>{show(undefined);preference({...pos,folded:true})}}><Minimize2 size={16}/></button>
        </footer>
      </div>:menu==='tools'?<div className="or-options or-catalog">
        <Tools back={()=>show('choose')} go={section=>start({stop:'tools',section})}/>
      </div>:<div className="or-options">
        {menu==='move'?<>
          <p>{t('orMoveHint')}</p>
          <div className="or-edges" dir="ltr">
            {corners.map(([name,Icon,x,y])=><button type="button" key={name} aria-label={t(name)} title={t(name)} onClick={()=>move({x,y})}><Icon size={18}/></button>)}
          </div>
          {pos.fixed?<button type="button" onClick={()=>move()}><Orbit size={17}/>{t('orRoam')}</button>:
            <button type="button" onClick={()=>{
              const box=ref.current?.querySelector('button')?.getBoundingClientRect()
              if(!box)return
              move(fraction({x:box.left,y:box.top},viewport(),{w:box.width,h:box.height}))
            }}><Crosshair size={17}/>{t('orRest')}</button>}
        </>:null}
        {menu==='choose'&&<button type="button" data-fly="tools" onClick={()=>show('tools')}><Compass size={15}/>{t('orDesk')}</button>}
        {menu==='choose'&&(['plan','calendar','finance','chat','profile','tree','arena'] as const).map(item=>menuButton(item))}
        <button type="button" onClick={()=>show('home')}><ArrowLeft size={16}/>{t('back')}</button>
      </div>}
    </section>}
  </div>
  return <>
    {host?createPortal(pilot,host):pilot}
    {intro&&g&&<Panel page="main" g={g} close={()=>meet(false)}/>}
  </>
}
