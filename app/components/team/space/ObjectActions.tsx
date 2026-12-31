import {useLayoutEffect,useRef} from 'react'
import {ArrowUpRight,Boxes,ChartNoAxesCombined,GalleryHorizontalEnd,ClipboardCheck,Focus,Inbox,MessagesSquare,Sparkles,type LucideIcon} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import type {Area} from './activity'

export type Target={index:number;peer?:string;x:number;y:number}

// A menu only opens an authorized surface or the existing read-only check.
// No shortcut is allowed to submit, confirm or pre-fill a business action.
export function ObjectActions({at,area,title,close,open,zoom,check,ask,inbox,visit}:{
  at:Target;area:Area;title:string;close:()=>void;open:()=>void;zoom:()=>void
  check:()=>void;ask:()=>void;inbox:()=>void;visit?:(dest:'panorama'|'apps'|'dashboard')=>void
}){
  const element=useRef<HTMLDialogElement>(null)
  const w=words(useI18n().locale)
  const items:[LucideIcon,string,()=>void,string?][]=[]
  if(at.peer)items.push([MessagesSquare,w('Написати','Написать','Write a message','כתיבת הודעה'),open])
  else if(area!=='dot')items.push([ArrowUpRight,
    ['traffic','leads','finance'].includes(area)?w('Переглянути звіт','Посмотреть отчёт','View report','צפייה בדוח'):
    w('Відкрити','Открыть','Open','פתיחה'),open])
  items.push([Sparkles,w('Запитати Dot','Спросить Dot','Ask Dot','שאלה ל־Dot'),ask,visit&&!at.peer?'T':undefined])
  if(visit&&!at.peer){
    items.push([GalleryHorizontalEnd,w('Панорама кімнати','Панорама комнаты','Room panorama','מבט פנורמי'),()=>visit('panorama'),'V'])
    items.push([Boxes,w('Застосунки','Приложения','Apps','יישומים'),()=>visit('apps'),'G'])
    if(['plan','dot','traffic','leads','team'].includes(area))
      items.push([ChartNoAxesCombined,w('Дашборди','Дашборды','Dashboards','לוחות בקרה'),()=>visit('dashboard'),'D'])
  }
  if(area==='dot')items.push([Inbox,w('Відкрити чергу','Открыть очередь','Open queue','פתיחת התור'),inbox])
  if(['plan','dot','finance','expenses','focus'].includes(area))
    items.push([ClipboardCheck,w('Пріоритети й черга Dot','Приоритеты и очередь Dot','Priorities and Dot queue','סדרי עדיפויות ותור Dot'),check])
  if(!at.peer)items.push([Focus,w('Роздивитися зблизька','Рассмотреть вблизи','View up close','מבט מקרוב'),zoom])
  useLayoutEffect(()=>{
    const d=element.current!
    d.showModal()
    const fit=()=>{
      d.style.left=Math.max(8,Math.min(innerWidth-d.offsetWidth-8,at.x))+'px'
      d.style.top=Math.max(8,Math.min(innerHeight-d.offsetHeight-8,at.y))+'px'
    }
    fit();window.addEventListener('resize',fit)
    return ()=>{window.removeEventListener('resize',fit);d.close()}
  },[at])
  return <dialog ref={element} className="cw-actions" aria-label={title} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===element.current)close()}} onContextMenu={e=>e.preventDefault()}
    onKeyDown={e=>{
      if(e.key==='Escape'){e.stopPropagation();return}
      if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.repeat&&!e.nativeEvent.isComposing){
        const shortcut=items.find(([, , ,k])=>k&&'Key'+k===e.code)
        if(shortcut){e.preventDefault();e.stopPropagation();close();shortcut[2]();return}
      }
      if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return
      e.preventDefault()
      const buttons=[...element.current!.querySelectorAll('button')]
      const i=buttons.findIndex(b=>b===document.activeElement)
      buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()
    }}>
    <section><strong dir="auto">{title}</strong>
      {items.map(([Icon,label,action,k])=><button type="button" key={label} data-jump-key={k} aria-keyshortcuts={k} onClick={()=>{close();action()}}><Icon/>{label}{k&&<kbd aria-hidden="true" dir="ltr" data-key={k}/>}</button>)}
    </section>
  </dialog>
}
