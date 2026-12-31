import {type ReactNode,type RefObject,useLayoutEffect,useRef} from 'react'
import {Box,PanelTop,Scan} from 'lucide-react'
import type {Stage} from '../stage'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Lens,Model} from './projector'
import './hologram.css'

export type Renderer=RefObject<Stage|undefined>
export function Angles({lens,onChange}:{lens:Lens;onChange:(next:Lens)=>void}){
  const w=words(useI18n().locale)
  const ref=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const dialog=ref.current?.closest<HTMLElement>('dialog,[data-thread-projection]')
    // Gallery keeps its own keyboard map and search field.
    if(!dialog||dialog.dataset.window==='apps')return
    const press=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.isComposing||e.repeat||e.code!=='KeyV')return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select,[role=textbox]')))return
      const next=lens==='front'?'orbit':lens==='orbit'?'above':'front'
      e.preventDefault()
      ref.current?.querySelector<HTMLButtonElement>('[data-perspective="'+next+'"]')?.click()
    }
    dialog.addEventListener('keydown',press)
    return ()=>dialog.removeEventListener('keydown',press)
  },[lens])
  return <div ref={ref} className="orb-perspective" role="group" aria-keyshortcuts="V" aria-label={w('Камера','Камера','Camera','מצלמה')} dir="ltr">
    {([
      ['front',PanelTop,w('Спереду','Спереди','Front','מבט מלפנים')],
      ['orbit',Box,w('Під кутом','Под углом','Orbit','בזווית')],
      ['above',Scan,w('Згори','Сверху','Overhead','מבט על')]
    ] as const).map(([id,Icon,label])=><button type="button" key={id} title={label+' · V'} aria-label={label} data-perspective={id}
      aria-pressed={id===lens} onClick={e=>{e.currentTarget.focus({preventScroll:true});onChange(id)}}><Icon aria-hidden/></button>)}
  </div>
}

export function Hologram({stage,model,children,dock}:{stage:Renderer;model:Model;children:ReactNode;dock?:()=>void}){
  const panel=useRef<HTMLDivElement>(null)
  const refresh=useRef<(()=>void)|undefined>(undefined)
  const live=useRef<Model>({...model})
  const orbit=model.kind==='portrait'||model.kind==='award'
  const signature=[model.kind,model.kind==='award'?model.focus:'',model.colors.join(','),model.enabled?.join(','),model.eligible?.join(',')].join('/')
  useLayoutEffect(()=>{
    const api=stage.current,el=panel.current
    if(!api?.projectModel||!el)return
    Object.assign(live.current,model)
    const display=api.projectModel(live.current,!!dock)
    // dock() paints synchronously, including in reduced-motion mode.
    // Bind targets before that first frame so controls and data appear together.
    const pins=Array.from(el.querySelectorAll<HTMLElement>('[data-orb-point]'))
    // A modal can paint before the canvas and during a source change. Until
    // the first projected position, every pin would occupy the origin.
    if(!orbit&&pins.length){
      el.setAttribute('aria-busy','true')
      for(const pin of pins)pin.style.visibility='hidden'
    }
    const guide=el.querySelector<HTMLElement>('[data-guide-stat]')??undefined
    // A card can also arrive asynchronously, inside an already open
    // dialog. Give the first scheduled frame usable bounds immediately.
    if(dock||el.closest('dialog[open]'))display.set(el.getBoundingClientRect(),pins,guide)
    const port=dock?api.dock?.(el,display.draw,dock):undefined
    if(dock&&!port){display.dispose();dock();return}
    const sync=()=>port?port.refresh():api.project(display.draw)
    refresh.current=sync
    function align(){
      if(!el||!el.isConnected||!api)return
      const {x,y,width,height}=el.getBoundingClientRect()
      display.set({x:Math.round(x),y:Math.round(y),width:Math.round(width),height:Math.round(height)},pins,guide)
      return true
    }
    function measure(){
      if(align())sync()
    }
    let pointer:number|undefined,sx=0,sy=0,ox=0,oy=0,ax=0,ay=0,moved=false
    const turn=(x:number,y:number)=>{
      ax=orbit?x:Math.min(.685,Math.max(-.49,x));ay=Math.min(.69,Math.max(-.5,y))
      display.rotate(ax,ay);sync()
    }
    const reset=()=>turn(0,0)
    const home=(e:Event)=>{if((e.target as Element)?.closest('[data-perspective]'))reset()}
    const hover=(e:PointerEvent)=>{
      if(pointer===e.pointerId){
        const dx=e.clientX-sx,dy=e.clientY-sy
        if(!moved&&Math.hypot(dx,dy)<4)return
        moved=true;el.dataset.drag='turn'
        turn(ox-dx*(orbit?6.6:2)/Math.max(164,el.clientWidth),oy+dy*1.72/Math.max(152,el.clientHeight))
      }else if(pointer===undefined&&!(e.target as Element).closest('button')){
        display.glance?.(e.clientX,e.clientY)
        el.dataset.drag=display.pick(e.clientX,e.clientY)?'select':'free'
      }
    }
    const away=()=>display.glance?.()
    const begin=(e:PointerEvent)=>{
      if(e.button||!e.isPrimary||pointer!==undefined||(e.target as Element).closest('button'))return
      away()
      pointer=e.pointerId;sx=e.clientX;sy=e.clientY;ox=ax;oy=ay;moved=false
      el.setPointerCapture(pointer)
    }
    const finish=(e:PointerEvent)=>{
      if(pointer!==e.pointerId)return
      pointer=undefined
      delete el.dataset.drag
      if(e.type==='pointerup'&&!moved){
        // A form expanding under an object re-centres the dialog without
        // resizing this viewport. A pointer can arrive before ResizeObserver.
        align()
        const item=display.pick(e.clientX,e.clientY)
        if(item){item.focus({preventScroll:true});item.click()}
      }
    }
    const observer=new ResizeObserver(measure)
    observer.observe(el)
    const dialog=el.closest('dialog,.orb-bench')
    if(dialog){observer.observe(dialog);dialog.addEventListener('scroll',measure);dialog.addEventListener('click',home,true)}
    el.addEventListener('pointerdown',begin)
    el.addEventListener('pointermove',hover)
    el.addEventListener('pointerleave',away)
    el.addEventListener('pointerup',finish)
    el.addEventListener('lostpointercapture',finish)
    el.addEventListener('pointercancel',finish)
    el.addEventListener('dblclick',reset)
    window.addEventListener('resize',measure)
    const raf=requestAnimationFrame(measure)
    return ()=>{
      cancelAnimationFrame(raf);observer.disconnect()
      window.removeEventListener('resize',measure)
      dialog?.removeEventListener('scroll',measure)
      dialog?.removeEventListener('click',home,true)
      el.removeEventListener('pointerdown',begin)
      el.removeEventListener('pointermove',hover)
      el.removeEventListener('pointerleave',away)
      el.removeEventListener('pointerup',finish)
      el.removeEventListener('lostpointercapture',finish)
      el.removeEventListener('pointercancel',finish)
      el.removeEventListener('dblclick',reset)
      el.removeAttribute('aria-busy')
      if(port)port.release()
      else api.project(undefined)
      display.dispose()
      refresh.current=undefined
    }
  },[stage,signature,dock])
  useLayoutEffect(()=>{
    Object.assign(live.current,model)
    refresh.current?.()
  },[stage,signature,model.focus,model.lens,model.look,model.pulse,model.ratios.join(',')])
  return <div className="orb-lab" ref={panel} data-graphic={model.kind} data-lens={model.lens} dir="ltr">{children}</div>
}
