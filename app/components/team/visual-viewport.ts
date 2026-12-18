'use client'
import {useLayoutEffect,useRef,type PointerEvent} from 'react'
import './visual-viewport.css'

// On WebKit, blur can move the send button out from under the pointer
// before pointerup. Preserve textarea focus and let the normal click submit.
export function keepComposerFocus(e:PointerEvent<HTMLFormElement>){
  if(!e.isPrimary||e.button!==0||!(e.target instanceof Element)||!e.target.closest('button'))return
  const form=e.currentTarget,field=form.ownerDocument.activeElement
  if(field instanceof HTMLTextAreaElement&&field.form===form&&form.closest('[data-keyboard]'))e.preventDefault()
}

// Safari first shrinks the visual viewport, then pans it to the caret. The
// second move can deliver only a scroll event. On some phones innerHeight
// shrinks too. Retain the unoccluded height for this device orientation.
export function useConversationViewport(inline:boolean){
  const root=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const v=window.visualViewport,el=root.current
    if(!el||!v)return
    let frame=0,baseline=0,width=0
    let timers:number[]=[]
    const clear=()=>{
      for(const k of ['--ym-view-height','--ym-view-top','--ym-before-chat'])el.style.removeProperty(k)
      for(const k of ['data-keyboard','data-writing-home','data-short-chat','data-writing-space'])el.removeAttribute(k)
    }
    const measure=()=>{
      frame=0
      if(!v.height||!v.width||v.width>960||Math.abs(v.scale-1)>.02){clear();return}
      const height=Math.floor(v.height)
      const layout=Math.max(innerHeight,document.documentElement.clientHeight)
      const focus=document.activeElement
      const home=focus?.closest<HTMLElement>('.ym-home-agent')
      const spatial=!!focus?.closest('.b3-console')
      const input=focus?.matches('input,textarea,[contenteditable=true],iframe.ma-garage-frame')
      const panel=el.querySelector('dialog.ym-messenger-window[open]')
      const writing=!!input&&(!!home||!!panel||inline||spatial)
      if(Math.abs(v.width-width)>32)baseline=0
      width=v.width
      if(!writing||!baseline)baseline=Math.max(layout,height)
      else baseline=Math.max(baseline,layout,height)
      const loss=Math.max(layout,baseline)-height
      const raised=loss>100||writing&&loss>32&&v.offsetTop>40
      const pinnedHome=!panel&&(!!home||raised&&el.hasAttribute('data-writing-home'))
      const pinnedSpace=!panel&&(spatial||raised&&el.hasAttribute('data-writing-space'))
      if(!inline&&!panel&&!pinnedHome&&!pinnedSpace){clear();return}
      const top=raised?Math.max(0,Math.round(v.offsetTop)):0
      if(raised&&pinnedHome&&home&&!el.hasAttribute('data-writing-home'))
        el.style.setProperty('--ym-before-chat',home.offsetHeight+'px')
      if(!raised||!pinnedHome)el.style.removeProperty('--ym-before-chat')
      el.style.setProperty('--ym-view-height',height+'px')
      el.style.setProperty('--ym-view-top',top+'px')
      el.toggleAttribute('data-keyboard',raised)
      el.toggleAttribute('data-short-chat',raised&&height<370)
      el.toggleAttribute('data-writing-home',raised&&pinnedHome)
      el.toggleAttribute('data-writing-space',raised&&pinnedSpace)
    }
    const queue=()=>{if(!frame)frame=requestAnimationFrame(measure)}
    // Safari may finish moving the viewport after focusin/focusout and
    // report its last bounds one frame after the final resize notification.
    const settle=()=>{
      queue()
      timers.forEach(window.clearTimeout)
      timers=[90,320,620].map(ms=>window.setTimeout(queue,ms))
    }
    measure()
    const watch=new AbortController(),options={passive:true,signal:watch.signal}
    for(const event of ['resize','scroll','scrollend'])v.addEventListener(event,queue,options)
    for(const event of ['resize','pageshow','orientationchange'])window.addEventListener(event,settle,options)
    for(const event of ['focusin','focusout'])el.addEventListener(event,settle,options)
    el.addEventListener('close',settle,{...options,capture:true})
    return ()=>{
      watch.abort()
      cancelAnimationFrame(frame)
      timers.forEach(window.clearTimeout)
      clear()
    }
  },[inline])
  return root
}
