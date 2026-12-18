'use client'
import {useLayoutEffect,useState,type RefObject} from 'react'
import {beside,clamp,extent,place,within,type Point,type Rect,type Size} from '../../lib/orbit-layout'

export function viewport(modal=false):Rect{
  const v=window.visualViewport
  const x=v?.offsetLeft??0,y=v?.offsetTop??0
  const width=v?.width??document.documentElement.clientWidth,h=v?.height??innerHeight
  const bar=modal?0:document.querySelector('.ym-bottom')?.getBoundingClientRect().height??0
  const top=modal?0:document.querySelector('.ym-top')?.getBoundingClientRect().bottom??0
  const gap=width<375?6:12
  return {left:x+gap,top:y+gap+Math.max(0,Math.min(top,h/4)),right:x+width-gap,bottom:y+h-gap-bar}
}
export function dimensions(el:HTMLElement):Size{return {w:el.offsetWidth,h:el.offsetHeight}}
// The resting portrait, compact header and moving character have different
// diameters. Use the destination size on the first frame so a quick press
// cannot capture the portrait while its centre is still being corrected.
export function pilotSize(root:HTMLElement,mode:'home'|'seat'|'free'):Size{
  const side=Number.parseFloat(getComputedStyle(root).getPropertyValue('--or-'+mode))
  return side>0?{w:side,h:side}:dimensions(root)
}
const hits=(p:Point,s:Size)=>[[.5,.5],[.18,.18],[.82,.18],[.18,.82],[.82,.82]]
  .some(([x,y])=>document.elementsFromPoint(p.x+s.w*x,p.y+s.h*y)
    .some(el=>!el.closest('.or-fly')&&el.closest('button,a,input,label,summary,select,textarea,[role=button],[contenteditable],.ym-compose,.aj-compose,.aj-bubble,.aj-advice,.ym-bubble,.or-hello,.ym-bottom,.ym-top,.bc-identity,.bc-line,.bc-config,.ym-page-heading h1,.bp-details,.bp-campaign,.buyer-stat-grid,.buyer-score-table,.yf-banners,.ym-goal-body,.ym-stats,.yw-chart header,.yw-chart strong,.yw-chart-list,.yw-histogram,.yw-gantt-inner,.yw-workload td,.bosfin,.bosfin-pulse-row,.ym-table td')))
const defaultPoint=(area:Rect,size:Size,rtl:boolean,drift:number,writing:boolean)=>{
  const y=writing?.08:[1,.26,.62,.85][drift%4]
  const positions=[y,.35,.7,.1,.93,.5,0,1].map(y=>place({x:rtl?0:1,y},area,size))
  const preferred=positions.find(p=>!hits(p,size))
  if(preferred)return preferred
  // Both sides are candidates on narrow screens. A full-height form on
  // the dominant edge should not bury the confirmation or its label.
  const other=positions.map(p=>({...p,x:rtl?area.right-size.w:area.left}))
  return other.find(p=>!hits(p,size))??positions[0]
}
export type Origin=Point&{perch?:boolean}
type Position=Origin&{small?:boolean;ready?:boolean;above?:boolean;left?:boolean}
export function usePosition(ref:RefObject<HTMLDivElement|null>,target:HTMLElement|undefined,manually:Point|undefined,
  modal:boolean,origin:Origin|undefined,rtl:boolean,drift:number,perch:boolean,href:string,available:boolean){
  const [pos,set]=useState<Position>({x:0,y:0})
  useLayoutEffect(()=>{
    const root=ref.current
    if(!root||!available)return
    let frame=0
    const track=()=>{
      if(!frame)frame=requestAnimationFrame(move)
    }
    function move(){
      frame=0
      if(!root||!root.isConnected)return
      const area=viewport(modal)
      const limit=Math.max(85,Math.floor(extent(area).h))+'px'
      if(root.style.getPropertyValue('--or-room')!==limit)root.style.setProperty('--or-room',limit)
      const size=dimensions(root)
      let p:Position
      const bounds=target?.getBoundingClientRect()
      const hello=document.querySelector('.aj[data-pane=talk] .aj-hello .aj-pilot')
      const visible=hello?.closest('.aj-scroll')?.getBoundingClientRect()
      const face=hello?.getBoundingClientRect()
      const room=document.querySelector('.ym-page-heading .visitor-seat,.im-heading .im-seat')
      const chat=document.querySelector('.ym-conversations .im-assistant')
      const heading=chat?.closest('nav')?.querySelector('.im-list-top')?.getBoundingClientRect()
      const tile=chat?.getBoundingClientRect()
      const inside=!!tile?.width&&tile.top>=(heading?.bottom??area.top)&&tile.bottom<area.bottom
      const bot=Array.from(document.querySelectorAll('.bt-telegram .or-seat')).find(s=>s.getBoundingClientRect().width>0)
      const activeChat=bot??(inside?chat:room)
      const anchor=face&&visible&&face.top>=visible.top&&face.bottom<=visible.bottom?hello:
        document.querySelector('.aj[data-pane=talk] .or-seat')??activeChat??(perch?document.querySelector('.ax-ribbon-pilot>.ax-pilot'):null)
      // Keep the idle pilot out of account balances and approval controls,
      // including RTL layouts. Direct dragging and guided actions take priority.
      const ledger=!origin&&!manually&&!target&&!modal?
        document.querySelector('.ym-top .or-ledger-seat')?.getBoundingClientRect():undefined
      const atLedger=!!ledger?.width&&ledger.top>=0&&ledger.bottom<=area.bottom
      const seat=atLedger||!!anchor?.matches('.or-seat,.im-assistant')
      const pilot=!origin&&!manually&&!target?anchor?.getBoundingClientRect():null
      const writer=['chat','journey','mail','visitors'].includes(new URL(href).searchParams.get('view')??'')
      if(bounds&&target?.isConnected){
        const form=target.closest('dialog')?.getBoundingClientRect()
        const row=target.closest('.ym-pair')?.getBoundingClientRect()
        const map=target.closest('.or-room-map')?.getBoundingClientRect()
        // On small screens the search and the button that collapses it are a pair.
        const toggle=target.closest('#ops-filters')?.parentElement
          ?.querySelector('.ops-filter-toggle[aria-expanded=true]')?.getBoundingClientRect()
        const search=toggle?.height&&(toggle.top-size.h-16>=area.top||bounds.bottom+size.h+16<=area.bottom)?
          {left:Math.min(toggle.left,bounds.left),right:Math.max(toggle.right,bounds.right),top:toggle.top,bottom:bounds.bottom}:undefined
        const outside=form&&(form.left-area.left>=size.w+16||area.right-form.right>=size.w+16)
        const vertical=form&&(form.top-area.top>=size.h+16||area.bottom-form.bottom>=size.h+16)
        const box=form&&outside?{left:form.left,right:form.right,top:bounds.top,bottom:bounds.bottom}:
          form&&vertical?form:map&&map.bottom+size.h+16<=area.bottom?map:row??search??bounds
        p=beside(area,box,size,rtl)
        p.above=p.y+size.h<=bounds.top
        p.left=p.x+size.w<=bounds.left
      }else if(origin){
        const right=origin.x>(area.left+area.right)/2
        const half=(root.querySelector('button')?.offsetWidth??0)/2
        const point={x:right?origin.x+half-size.w:origin.x-half,y:origin.y-size.h/2}
        p={...within(point,area,size),left:right,perch:origin.perch}
        // Clamp the menu without dragging the character away from the pointer.
        const offset=Math.max(0,size.h/2-half)
        root.style.setProperty('--or-shift',clamp(point.y-p.y,-offset,offset)+'px')
      }else if(atLedger&&ledger){
        const dock=pilotSize(root,'seat')
        p={x:Math.round((ledger.left+ledger.right-dock.w)/2),y:Math.round((ledger.top+ledger.bottom-dock.h)/2),perch:true}
      }else if(pilot&&(pilot.top>area.top-5||anchor?.matches('.visitor-seat')&&pilot.top>=0)&&pilot.bottom<area.bottom){
        const dock=pilotSize(root,seat?'seat':'home')
        p={...within({x:(pilot.left+pilot.right-dock.w)/2,y:(pilot.top+pilot.bottom-dock.h)/2},area,dock),perch:true}
      }else if(manually)p=place(manually,area,root.dataset.perch==='true'?pilotSize(root,'free'):size)
      else p=defaultPoint(area,size,rtl,drift,writer)
      const small=!!p.perch&&seat
      set(prev=>prev.x===p.x&&prev.y===p.y&&p.perch===prev.perch&&prev.above===p.above&&prev.left===p.left&&
        prev.small===small&&prev.ready?prev:{...p,small,ready:true})
    }
    // A travelling companion can briefly cross a submit button. Only the
    // resting portrait captures a tap. Menus, dragging and pointing stay live.
    const transit=(event:TransitionEvent)=>{
      if(event.target===root&&event.propertyName==='transform'){
        root.toggleAttribute('data-in-transit',event.type==='transitionrun')
      }
    }
    root.addEventListener('transitionrun',transit)
    root.addEventListener('transitionend',transit)
    root.addEventListener('transitioncancel',transit)
    const observer=new ResizeObserver(track)
    observer.observe(root)
    const pilot=document.querySelector('.ax-ribbon-pilot')
    if(pilot)observer.observe(pilot)
    if(target)observer.observe(target)
    const parent=target?.closest('dialog')??document.querySelector('.ym-inner')
    if(parent)observer.observe(parent)
    const content=new MutationObserver(track)
    if(parent)content.observe(parent,{childList:true,subtree:true})
    window.addEventListener('resize',track)
    window.addEventListener('scroll',track,true)
    const v=window.visualViewport
    v?.addEventListener('resize',track)
    v?.addEventListener('scroll',track)
    // Direct input needs its final coordinates before the next paint.
    // Recheck once after delayed modal entrances and font measurements.
    if((manually||origin)&&!target)move()
    else track()
    const later=setTimeout(track,295)
    return ()=>{
      root.removeEventListener('transitionrun',transit)
      root.removeEventListener('transitionend',transit)
      root.removeEventListener('transitioncancel',transit)
      root.removeAttribute('data-in-transit')
      cancelAnimationFrame(frame);clearTimeout(later);observer.disconnect();content.disconnect()
      window.removeEventListener('resize',track)
      window.removeEventListener('scroll',track,true)
      v?.removeEventListener('resize',track)
      v?.removeEventListener('scroll',track)
    }
  },[ref,target,manually,modal,origin,rtl,drift,perch,href,available])
  return pos
}
