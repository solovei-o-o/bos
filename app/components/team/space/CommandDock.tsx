import {viewChunk} from './view-chunks'
import {Suspense,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Activity,Inbox,Search,Sparkles,LoaderCircle} from 'lucide-react'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
import type {Area} from './activity'
import type {zones} from './work-log'
import './command-dock.css'
import type {Actions,Entry} from './desk/results'
import type {Session} from '../../leadgen/types'
import type {Snapshot} from './cloud'
const SearchPanel=viewChunk(async()=>({default:(await import('./desk/Find')).SearchPanel}))

type Props={
  session:Session
  snapshot:Snapshot
  events:Actions
  items:ReturnType<typeof zones>
  counts:Partial<Record<Area,number>>
  pending:number
  select:(index:number,inbox?:boolean)=>void
  log:()=>void
}

// The same read-only search as the web desk, with 3D shortcuts on an empty query.
export function CommandDock({items,counts,pending,select,log,events,snapshot,session}:Props){
  const {locale}=useI18n(),w=words(locale)
  const [shown,show]=useState(false)
  const prompt=useRef<HTMLDialogElement>(null)
  const mac=/Mac|iPhone|iPad/.test(navigator.platform)
  const key=mac?'⌘':'Ctrl'
  const ask=w('Запитати Dot','Спросить Dot','Ask Dot','שאלה ל־Dot')
  const go=w('Знайти розділ','Найти раздел','Find a section','חיפוש אזור')
  const inbox=w('Черга Dot','Очередь Dot','Dot queue','תור Dot')
  const replay=w('Журнал і повтор','Журнал и повтор','Activity and replay','פעילות והילוך חוזר')
  function open(){
    show(true)
  }
  function exit(){
    prompt.current?.close();show(false)
  }
  function visit(fn:()=>void){
    exit();fn()
  }
  const entries:Entry[]=[
    ...items.map(({name,id,Icon},i)=>({label:i?name:ask,key:id,Icon,n:counts[id],run:()=>select(i)})),
    {label:inbox,key:'queue',Icon:Inbox,n:pending,run:()=>select(0,true)},
    {label:replay,key:'activity replay',Icon:Activity,n:undefined,run:log}
  ].map(item=>({...item,detail:'',score:1}))
  useLayoutEffect(()=>{
    if(!shown)return
    const node=prompt.current!
    node.showModal()
    return ()=>node.close()
  },[shown])
  useEffect(()=>{
    function keys(e:KeyboardEvent){
      if(e.defaultPrevented||e.isComposing||e.altKey||e.shiftKey||!(e.metaKey||e.ctrlKey))return
      if(!['KeyK','KeyJ'].includes(e.code)||document.querySelector('.wd-root:not([hidden])'))return
      if(!shown&&document.querySelector('dialog[open], [role="menu"]'))return
      if(!shown&&(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable=true]'))return
      e.preventDefault();e.stopPropagation()
      if(e.repeat)return
      if(e.code==='KeyK')shown?exit():open()
      else visit(()=>select(0))
    }
    window.addEventListener('keydown',keys,true)
    return ()=>window.removeEventListener('keydown',keys,true)
  })
  return <>
    <div className="cd-actions" dir={locale==='he'?'rtl':'ltr'}>
      <button type="button" className="cd-ask" aria-label={ask+' '+key+' J'} title={ask+' · '+key+' J'}
        aria-keyshortcuts={mac?'Meta+J':'Control+J'} onClick={()=>select(0)}>
        <Sparkles/><span>{ask}</span><kbd dir="ltr">{key} J</kbd>
      </button>
      <button type="button" className="cd-find" aria-label={go+' '+key+' K'} aria-haspopup="dialog" aria-expanded={shown}
        aria-keyshortcuts={mac?'Meta+K':'Control+K'} title={go+' · '+key+' K'} onClick={open}>
        <Search/><kbd dir="ltr">{key} K</kbd>
      </button>
    </div>
    {shown&&<dialog className="cd-picker" dir={locale==='he'?'rtl':'ltr'} ref={prompt} aria-label={go}
      onCancel={event=>{event.preventDefault();exit()}}
      onClick={e=>{if(e.target===e.currentTarget)exit()}}
      onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();exit()}}}>
      <Suspense fallback={<div><LoaderCircle className="cw-spin"/></div>}>
        <SearchPanel s={snapshot} session={session} ids={items} events={events} defaults={entries} exit={exit}/>
      </Suspense>
    </dialog>}
  </>
}
