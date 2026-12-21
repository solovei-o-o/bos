'use client'
import {draftsAllowNavigation} from '../draft-guard'
import {serverSeat,showSidecar} from '../../lib/server-seat'
import {lazy,Suspense,useEffect,useEffectEvent,useId,useRef,useState} from 'react'
import {Maximize2,MessagesSquare,Minimize2,X} from 'lucide-react'
import {t} from './astra-text'
import {chatLink,messengerEvent,type ThreadChoice,useMessenger} from './messenger-state'
import {useFeedback} from './feedback'
import {type Desk} from './tools'

const DraftPicker=lazy(()=>import('./chat/draft-picker'))
const Chat=lazy(()=>import('./chat'))
export const closeMessenger='ym:leave-messenger'
export function Messenger({desk,inline,unread,open,offer}:{
  desk:Desk;inline:boolean;unread:number;open:(url:string)=>true|undefined;offer:(text:string)=>void
}){
  const {recall,addressed,compose}=useMessenger()
  const [ready,go]=useState<ThreadChoice>()
  const nextThread=useEffectEvent((value:ThreadChoice)=>show(value))
  useEffect(()=>{
    if(!ready||addressed)return
    // The picker has left the top layer. Restore the original drawer or
    // change the selected thread inside the existing full-page messenger.
    const frame=requestAnimationFrame(()=>{nextThread(ready);go(undefined)})
    return ()=>cancelAnimationFrame(frame)
  },[ready,addressed])
  const ref=useRef<HTMLDialogElement>(null),source=useRef<HTMLElement|null>(null)
  const trigger=useRef<HTMLButtonElement>(null),id=useId()
  const [target,select]=useState<ThreadChoice>(),[wide,expand]=useState(false)
  const {cue}=useFeedback()
  const close=()=>ref.current?.close()
  function show(choice?:ThreadChoice){
    if(serverSeat&&choice?.assistant&&!choice.pane){showSidecar('dot',choice.draft);return}
    let next=choice&&Object.keys(choice).length?choice:recall()
    if(choice?.draft){
      if(choice.draft.trim()&&choice.draft.length<=3000)offer(choice.draft)
      next={assistant:true}
    }
    if(next.room&&!desk.rooms.some(r=>r.id===next.room))next={list:true}
    if(inline&&!document.querySelector('dialog[open],[aria-modal=true]')){
      if(choice&&Object.keys(choice).length)open(chatLink(next))
      else document.querySelector<HTMLElement>('.ym-messenger textarea:not([disabled]),.ym-messenger input[type=search]')?.focus()
      return
    }
    const el=ref.current
    if(!el)return
    if(!el.open){
      source.current=document.activeElement instanceof HTMLElement?document.activeElement:null
      el.showModal();cue('menu')
    }
    select(next)
  }
  const handle=useEffectEvent((event:Event)=>{
    const e=event as CustomEvent<ThreadChoice>
    show(e.type==='office:open-dot'?{assistant:true,draft:e.detail?.draft}:e.detail)
  })
  const key=useEffectEvent((e:KeyboardEvent)=>{
    if(e.defaultPrevented||e.repeat||e.isComposing||e.altKey||e.shiftKey||!(e.metaKey||e.ctrlKey)||e.code!=='KeyJ')return
    if(ref.current?.querySelector('dialog[open]'))return
    e.preventDefault();e.stopPropagation()
    if(ref.current?.open)close()
    else if(serverSeat)showSidecar('dot')
    else show()
  })
  useEffect(()=>{
    const ask=(e:Event)=>handle(e),shortcut=(e:KeyboardEvent)=>key(e)
    window.addEventListener(messengerEvent,ask)
    window.addEventListener('office:open-dot',ask)
    window.addEventListener(closeMessenger,close)
    window.addEventListener('keydown',shortcut,true)
    return ()=>{
      window.removeEventListener(messengerEvent,ask)
      window.removeEventListener('office:open-dot',ask)
      window.removeEventListener(closeMessenger,close)
      window.removeEventListener('keydown',shortcut,true)
    }
  },[])
  function maximize(){
    if(wide){expand(false);return}
    // Keep the exact editing surface mounted under a wide chat. Do not
    // dismiss, save or navigate away from an open form to enlarge a thread.
    const workDialog=document.querySelector('dialog[open]:not(.ym-messenger-window),[aria-modal=true]')
    const clean=draftsAllowNavigation()
    if(inline||workDialog||!clean||!open(chatLink(target??recall())))expand(true)
  }
  const title=t('floatChat')+' · '+(/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl+')+'J'
  return <>
    {!inline&&<button type="button" ref={trigger} className="ym-icon ym-messenger-trigger" title={title} aria-label={title}
      aria-controls={id} aria-haspopup="dialog" aria-expanded={!!target} aria-keyshortcuts="Meta+J Control+J" onClick={()=>show()}>
      <MessagesSquare size={20}/>{unread>0&&<b className="ym-count">{unread>99?'99+':unread}</b>}
    </button>}
    <dialog ref={ref} id={id} className="ym-messenger-window" aria-label={t('messengerTitle')} data-wide={wide}
      onClose={()=>{
        if(ref.current?.open)return
        select(undefined);expand(false)
        // The browser queues "close". The user can already have opened
        // another menu or focused an input before this handler runs.
        const current=document.activeElement
        const back=source.current?.isConnected?source.current:trigger.current
        source.current=null
        if(!current||current===document.body||ref.current?.contains(current))back?.focus({preventScroll:true})
      }}
      onClick={e=>{
        if(e.currentTarget!==e.target)return
        const b=e.currentTarget.getBoundingClientRect()
        if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
      }}>
      {target&&<>
        <header className="ym-between">
          <h2 className="ym-row"><MessagesSquare size={19}/>{t('messengerTitle')}</h2>
          <div className="ym-row">
            <button type="button" className="ym-icon" title={t(wide?'floatChat':'growChat')} aria-label={t(wide?'floatChat':'growChat')}
              onClick={maximize}>{wide?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
            <button type="button" className="ym-icon" onClick={close} aria-label={t('foldChat')} title={t('foldChat')}><X size={18}/></button>
          </div>
        </header>
        <Suspense fallback={<p className="ym-loading">{t('messengerTitle')}…</p>}>
          <Chat desk={desk} target={target} onChoose={select}/>
        </Suspense>
      </>}
    </dialog>
    {addressed&&<Suspense fallback={null}>
      <DraftPicker offer={addressed} desk={desk} close={choice=>{
        compose(undefined)
        if(choice){addressed.accepted?.();go(choice)}else addressed.cancelled?.()
      }}/>
    </Suspense>}
  </>
}
