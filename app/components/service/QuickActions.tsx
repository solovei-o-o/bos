import {useLayoutEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from 'react'
import {Ellipsis,type LucideIcon} from 'lucide-react'
import {useTerms} from './common'
import './quick-actions.css'

type Action={label:string;icon:LucideIcon;run:()=>void;key:string;danger?:boolean;disabled?:boolean}
type Props={items:(Action|undefined|null|false)[];children?:ReactNode;label?:string;target?:string;compact?:boolean;name?:string;hold?:boolean;subject?:string}
// Pointer, keyboard and touch enter the same action list. Leave browser-native
// selection, clipboard, text fields, and the site frame alone.
export function QuickActions({items,children,label,target,compact,name='quick',hold=false,subject}:Props){
  const {w}=useTerms(),id=useId()
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null)
  const [open,set]=useState(false)
  const title=label||w('Швидкі дії','Быстрые действия','Quick actions','פעולות מהירות')
  const choices=items.filter((v):v is Action=>!!v)
  const show=(x?:number,y?:number)=>{
    const panel=dialog.current,b=trigger.current
    if(!panel||!b||panel.open)return
    const rect=b.getBoundingClientRect()
    panel.showModal()
    const box=panel.getBoundingClientRect()
    panel.style.left=Math.max(8,Math.min((x??rect.left),innerWidth-box.width-8))+'px'
    panel.style.top=Math.max(8,Math.min(y??rect.bottom+4,innerHeight-box.height-8))+'px'
    set(true)
    panel.querySelector<HTMLElement>('button:not(:disabled)')?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    const root=target?trigger.current?.closest<HTMLElement>(target):trigger.current?.parentElement
    if(!root)return
    let selected=false
    const remember=(e:MouseEvent)=>{if(e.button===2||e.ctrlKey)selected=!!window.getSelection()?.toString()}
    const context=(e:MouseEvent)=>{
      if(e.defaultPrevented||e.shiftKey||selected||!(e.target instanceof Element)||
        e.target.closest('input,textarea,select,a[href],iframe,[contenteditable],[data-quick-panel]'))return
      // WebKit selects the nearest word during the context gesture.
      if(!selected)window.getSelection()?.removeAllRanges()
      e.preventDefault();e.stopPropagation();show(e.clientX,e.clientY)
    }
    const keyboard=(e:globalThis.KeyboardEvent)=>{
      if(!e.defaultPrevented&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')&&!(e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')){
        e.preventDefault();e.stopPropagation();show()
      }
    }
    let timer=0,start:{id:number;x:number;y:number}|undefined,swallow=0
    const cancel=()=>{clearTimeout(timer);start=undefined}
    const down=(e:PointerEvent)=>{
      cancel()
      if(!e.isPrimary||e.pointerType!=='touch'||!(e.target instanceof Element)||e.target.closest('input,select,textarea,.bc-quick,a,[contenteditable]'))return
      const x=e.clientX,y=e.clientY
      start={id:e.pointerId,x,y}
      timer=window.setTimeout(()=>{swallow=Date.now()+700;show(x,y);cancel()},510)
    }
    // Pointer events for a trackpad can arrive during a touch hold.
    // Only the finger that started this hold may move or release it.
    const active=(e:PointerEvent)=>e.pointerType==='touch'&&start?.id===e.pointerId
    const end=(e:PointerEvent)=>{if(active(e))cancel()}
    const move=(e:PointerEvent)=>{if(start&&active(e)&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>9)cancel()}
    const tap=(e:MouseEvent)=>{
      if(Date.now()<swallow&&!dialog.current?.contains(e.target as Node)){e.preventDefault();e.stopPropagation()}
    }
    const watch=new AbortController(),options={signal:watch.signal},capture={...options,capture:true}
    if(hold){
      root.addEventListener('pointerdown',down,options)
      root.addEventListener('pointermove',move,options)
      root.addEventListener('pointerup',end,options)
      root.addEventListener('pointercancel',end,options)
      root.addEventListener('click',tap,capture)
    }
    root.addEventListener('mousedown',remember,capture)
    root.addEventListener('contextmenu',context,options)
    root.addEventListener('keydown',keyboard,options)
    return ()=>{watch.abort();cancel()}
  },[target,hold])
  function move(e:KeyboardEvent<HTMLDialogElement>){
    const enabled=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
    if(!enabled.length)return
    const i=enabled.indexOf(document.activeElement as HTMLButtonElement),n=enabled.length
    const k=e.key==='ArrowDown'?(i+1)%n:e.key==='ArrowUp'?(i+n-1)%n:e.key==='Home'?0:e.key==='End'?n-1:-1
    if(k>=0){e.preventDefault();enabled[k].focus()}
    if(e.key==='Escape')e.stopPropagation()
  }
  return <div className="bc-quick" data-compact={compact}>
    {children}
    <button type="button" ref={trigger} className="bs-icon bc-more" data-bs={name} title={title} aria-label={title} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={()=>show()}>
      <Ellipsis size={18}/>
    </button>
    <dialog data-quick-panel ref={dialog} className="bc-actions" id={id} aria-label={title} onKeyDown={move}
      onClose={()=>set(false)} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
      <div role="menu" aria-label={title}>
        {subject&&<strong className="bc-subject"><bdi>{subject}</bdi></strong>}
        {choices.map(({label,icon:Icon,run,key,disabled,danger})=><button role="menuitem" type="button" data-bs={name+'-'+key} className={danger?'bs-alert':'bs-text'} disabled={disabled} key={key}
          onClick={e=>{e.stopPropagation();dialog.current?.close();run()}}><Icon size={16}/>{label}</button>)}
      </div>
    </dialog>
  </div>
}
