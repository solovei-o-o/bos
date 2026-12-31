import {useEffect,useRef} from 'react'
import {ChevronLeft,ChevronRight} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {TaskKey} from './TaskCard'
import type {useRoom,Entry} from '../room'

// Browse actual objects while the work surface occupies the whole scene.
// One server page at a time; no second materialized list or page cache.
type Room=ReturnType<typeof useRoom>
export function Reader({room,open,choose,disabled,edit}:{
  room:Room;edit?:()=>void;open:()=>void;choose:(row:Entry)=>void;disabled:boolean
}){
  const {locale}=useI18n(),w=words(locale)
  const {rows,cursor,offset,page,pages,picked,total,reading}=room
  const awaiting=useRef<{page:number;last:boolean}|undefined>(undefined)
  const loading=reading==='reading'||!rows.length
  const index=cursor>=offset&&cursor<offset+rows.length?cursor-offset:-1
  const prev=index<0?undefined:cursor===0
  const end=index<0?undefined:cursor===total-1
  const back=w('Попередній об’єкт','Предыдущий объект','Previous object','פריט קודם')
  const forward=w('Наступний об’єкт','Следующий объект','Next object','פריט הבא')
  function step(dir:number){
    if(loading||disabled||dir<0&&prev||dir>0&&end)return
    const n=index<0?dir<0?rows.length-1:0:index+dir
    if(rows[n])choose(rows[n])
    else if(page+dir>=0&&page+dir<pages){
      awaiting.current={page:page+dir,last:dir<0}
      room.turn(page+dir)
    }
  }
  useEffect(()=>{
    const go=awaiting.current
    if(!go)return
    if(disabled||reading==='error'){awaiting.current=undefined;return}
    if(page!==go.page||loading)return
    awaiting.current=undefined
    choose(rows[go.last?rows.length-1:0])
  })
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(disabled||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.isComposing)return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select,[role=textbox],[role=combobox]')))return
      if(document.querySelector('dialog:modal,[role=menu],.cd-picker'))return
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
        e.preventDefault();e.stopPropagation()
        step(e.key==='ArrowRight'?1:-1)
      }
    }
    window.addEventListener('keydown',key,true)
    return ()=>window.removeEventListener('keydown',key,true)
  })
  const title=picked?.title??(loading?w('Завантажую','Загружаю','Loading','בטעינה'):w('Обрати об’єкт','Выбрать объект','Select object','בחירת פריט'))
  const detail=picked?.kind==='chart'||picked?.kind==='task'||picked?.kind==='book'?picked.detail:undefined
  const accessible=detail?title+' · '+detail:title
  return <div className="orbit-reader" dir="ltr">
    <button type="button" aria-label={back} title={back+' · ←'} data-read="prev" disabled={disabled||loading||prev} onClick={()=>step(-1)}><ChevronLeft/></button>
    <button type="button" className="orbit-title" data-read="open" disabled={disabled} onClick={open} title={accessible}>
      <small>{index<0?total:cursor+1+' / '+total}</small>
      <span className="orbit-label" aria-live="polite" aria-atomic="true">
        <bdi>{title}</bdi>{detail&&<bdi className="orbit-note">{detail}</bdi>}
      </span>
    </button>
    <button type="button" aria-label={forward} title={forward+' · →'} data-read="next" disabled={disabled||loading||end} onClick={()=>step(1)}><ChevronRight/></button>
    {edit&&<TaskKey open={edit}/>}
  </div>
}
