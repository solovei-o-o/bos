import {deskFetch} from '../../../../lib/desk-fetch'
import {useLayoutEffect,useRef,type ReactNode} from 'react'
import {X,type LucideIcon} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {LiveStatus} from './LiveStatus'
import './window.css'

// The top layer belongs to the active station. Keep the scene mounted so a
// return trip never drops the camera, selected object or the Codex signal.
export function OrbitWindow({name,title,icon:Icon,tools,close,locked,children}:{
  name:string;title:string;icon:LucideIcon;tools?:ReactNode;locked?:boolean;close:()=>void;children:ReactNode
}){
  const element=useRef<HTMLDialogElement>(null)
  const {locale,dir}=useI18n(),w=words(locale)
  useLayoutEffect(()=>{
    const d=element.current!
    // A room and its overlay can arrive in the same commit, in either
    // order. Present the modal after the room's non-modal workbench has
    // mounted, otherwise show() can take focus out of the Escape target.
    let live=true
    queueMicrotask(()=>{if(live&&d.isConnected&&!d.open)d.showModal()})
    return ()=>{live=false;d.close()}
  },[])
  return <dialog className="orb-window" ref={element} aria-label={title} data-window={name} dir={dir}
    onCancel={e=>{if(e.target!==e.currentTarget||e.defaultPrevented)return;e.preventDefault();if(!locked)close()}} onKeyDown={e=>e.stopPropagation()}>
    <header className="orb-head">
      <Icon aria-hidden/><strong>{title}</strong><LiveStatus/>{tools}
      <button type="button" className="orb-exit" disabled={locked} data-window-close
        aria-label={w('Закрити','Закрыть','Close','סגירה')} onClick={close}><X/></button>
    </header>
    {children}
  </dialog>
}

export class WorkError extends Error{
  constructor(readonly status:number){super('workspace')}
}

// Same-origin Sites session, with no tab storage or browser-side write queue.
// Callers choose a single, typed endpoint. Never retry a mutation here.
export async function office<T>(path:`/api/core/planning${string}`|`/api/team/assistant${string}`|'/api/team/desk'|'/api/team/companion'|'/api/team/workflows'|'/api/team/task',
  signal:AbortSignal,body?:object):Promise<T>{
  if(!navigator.onLine)throw new WorkError(0)
  const r=await deskFetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    method:body?'POST':'GET',headers:body?{'Content-Type':'application/json','X-bOS':'7'}:{Accept:'application/json'},
    signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),body:body?JSON.stringify(body):undefined})
  if(!r.ok||!r.headers.get('Content-Type')?.startsWith('application/json'))throw new WorkError(r.status)
  return await r.json() as T
}
