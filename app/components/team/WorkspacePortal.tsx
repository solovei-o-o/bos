import type {ReactNode} from 'react'
import {Boxes,PanelRightOpen,Expand,Columns2} from 'lucide-react'
import {words,type Language} from '../../lib/journey'

// Both signed-in shells have the same two entrances. A smaller control
// chooses the layout, not a second application or a second conversation.
type Props={
 locale:Language
 dot:()=>void
 cloud?:()=>void
 pair?:()=>void
 full?:()=>void
 current?:'dot'|'space'
 count?:number
 pilot:ReactNode
}
const spaceTitle=(locale:Language)=>words(locale)('Простір 3D','Пространство 3D','3D workspace','מרחב תלת ממד')
export function CompactSpace({locale,cloud}:Pick<Props,'locale'|'cloud'>){
 const title=spaceTitle(locale)
 return <button type="button" className="bos-compact-space" data-bos="compact-space" title={title}
   aria-label={title} onClick={cloud}><Boxes size={16}/><span dir="ltr">3D</span></button>
}
export function WorkspacePortal({locale,dot,cloud,pair,full,current,count,pilot}:Props){
 const w=words(locale)
 const title=spaceTitle(locale)
 const wide=w('Чат і простір поруч','Чат и пространство рядом','Chat and workspace together','שיחה ומרחב זה לצד זה')
 const side=w('Відкрити Dot поверх роботи','Открыть Dot поверх работы','Open Dot over your work','פתיחת Dot מעל העבודה')
 const paired=w('Завдання поруч із 3D','Задачи рядом с 3D','Tasks beside 3D','משימות לצד תלת ממד')
 return <div className="bos-portal">
   <div data-current={current==='dot'}>
     <button type="button" className="portal-start" title={full?side:'Dot'} aria-label="Dot"
       aria-current={current==='dot'?'page':undefined} data-nav="dot" data-bos="dot" onClick={dot}>
       <i aria-hidden>{pilot}</i><span>Dot</span>
       {!!count&&<sup>{count}</sup>}
     </button>
     {full?<button type="button" className="portal-option" onClick={full} data-bos="wide-chat" title={wide} aria-label={wide}><Expand size={15}/></button>:
       <kbd dir="ltr">{/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ J':'Ctrl J'}</kbd>}
   </div>
   {cloud&&<div data-current={current==='space'}>
     <button type="button" className="portal-start" data-office="space" data-destination="space" data-bos="cloud"
       aria-current={current==='space'?'page':undefined} title={title} aria-label={title} onClick={cloud}>
       <i aria-hidden><Boxes size={19}/></i><span>{title}</span>
     </button>
     {pair&&<button type="button" className="portal-option" data-bos="codex" onClick={pair} title={paired} aria-label={paired}>
       {full?<Columns2 size={16}/>:<PanelRightOpen size={16}/>}
     </button>}
   </div>}
 </div>
}
