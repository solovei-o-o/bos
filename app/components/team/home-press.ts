import {useEffect,useRef,type PointerEvent} from 'react'

// A tap can start on a meeting while a much taller day plan is loading above
// it. Hold only the row sizes. The data, permissions and controls stay live.
// Never synthesize a click or retain an action after a row disappears.
export function useHomePress(){
  const active=useRef<AbortController|null>(null)
  useEffect(()=>()=>active.current?.abort(),[])
  return (event:PointerEvent<HTMLDivElement>)=>{
    if(!event.isPrimary||!(event.target instanceof Element))return
    const target=event.target.closest<HTMLElement>('.ym-home-grid>[data-home-widget]')
    const home=event.currentTarget
    if(!target||!home.contains(target))return
    active.current?.abort()
    const y=target.getBoundingClientRect().top
    const rows=Array.from(home.querySelectorAll<HTMLElement>(':scope>.ym-home-top,:scope>.ym-home-grid>[data-home-widget]'))
      .map(row=>({row,rect:row.getBoundingClientRect()})).filter(({rect})=>rect.bottom<=y)
    if(!rows.some(({row})=>row.querySelector('.ym-loading,[aria-busy=true]')))return
    const controller=new AbortController(),{signal}=controller
    active.current=controller
    for(const {row,rect} of rows)row.style.setProperty('--ym-held-size',rect.height+'px')
    const cancel=()=>controller.abort()
    const release=()=>{
      if(signal.aborted)return
      const before=target.getBoundingClientRect().top
      cancel()
      if(target.isConnected&&window.scrollY>0){
        // Browsers with scroll anchoring have already applied all or part of this delta.
        const delta=target.getBoundingClientRect().top-before
        if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'})
      }
    }
    let timer=window.setTimeout(cancel,6000)
    signal.addEventListener('abort',()=>{
      window.clearTimeout(timer)
      for(const {row} of rows)row.style.removeProperty('--ym-held-size')
      active.current=null
    },{once:true})
    const {pointerId}=event
    const options={signal,capture:true}
    window.addEventListener('blur',cancel,{signal})
    window.addEventListener('pointercancel',e=>{if(e.pointerId===pointerId)cancel()},options)
    window.addEventListener('pointerup',e=>{
      if(e.pointerId!==pointerId)return
      window.clearTimeout(timer)
      // WebKit can defer the click until after the physical pointer has lifted.
      timer=window.setTimeout(release,e.pointerType==='touch'?350:32)
      window.addEventListener('click',()=>queueMicrotask(release),{signal,once:true})
    },options)
  }
}
