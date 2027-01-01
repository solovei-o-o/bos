import {useEffect,useId,type CSSProperties} from 'react'
import {ArrowLeft,ArrowRight,Boxes,BookOpen,ChartNoAxesCombined,Clock3,Inbox,MessagesSquare,PencilLine,RefreshCw,ScrollText,type LucideIcon} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {colours} from '../layout'
import type {Area} from '../activity'
import type {Panorama} from './board-data'

export function Deck({zones,seat,graph,inbox,busy,visible,move,interact,fold,loading,apps,dashboard,wide,thread}:{
  zones:{name:string;id:Area;Icon:LucideIcon}[];seat?:number;graph:Panorama;inbox:boolean;busy:boolean;visible:boolean
  move:(i:number)=>void;interact:()=>void;fold:()=>void;loading:boolean;apps:()=>void;dashboard:()=>void;wide:boolean;thread:()=>void
}){
  const {locale,dir}=useI18n()
  const w=words(locale)
  const open=visible&&seat!==undefined
  const legend=useId()
  const area=zones[seat??-1]?.id
  const step=(delta:number)=>((seat??0)+delta+zones.length)%zones.length
  const target:[LucideIcon,string]|undefined=
    area==='dot'?inbox?[ScrollText,w('Усі запити','Все запросы','All requests','כל הבקשות')]:
      [Inbox,w('Черга Dot','Очередь Dot','Dot queue','תור Dot')]:
    area==='plan'?[PencilLine,w('Нове завдання','Новая задача','New task','משימה חדשה')]:
    area==='team'?[Clock3,w('Активність за годину','Активность за час','Last hour','השעה האחרונה')]:
    area==='standards'?[BookOpen,w('Наступний розділ','Следующая глава','Next chapter','הפרק הבא')]:
    area==='leads'||area==='traffic'?[RefreshCw,w('Оновити звіт','Обновить отчёт','Refresh report','רענון הדוח')]:undefined
  useEffect(()=>{
    if(!open||busy)return
    function onKey(e:KeyboardEvent){
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||e.repeat||e.isComposing)return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select,[role=textbox],[role=combobox]')))return
      if(document.querySelector('dialog:modal,[role=menu],.cd-picker'))return
      if(e.code==='BracketLeft'||e.code==='BracketRight'){
        e.preventDefault()
        move(step(e.code==='BracketLeft'?-1:1))
      }else if(e.code==='KeyE'){
        e.preventDefault()
        fold()
      }
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  })
  const grid=w('Застосунки','Приложения','Apps','יישומים')
  const stats=w('Дашборди','Дашборды','Dashboards','לוחות בקרה')
  const chat=w('Гілка Dot','Ветка Dot','Dot thread','שיחת Dot')
  // Keep all six nodes mounted. WebGL borrows them as accessible click
  // targets and never needs to know room names, the role or any record id.
  const ActionIcon=target?.[0]
  return <>
    {[-1,1].map((delta,key)=>{
      const index=step(delta)
      const {name,Icon}=zones[index]
      const Arrow=key?ArrowRight:ArrowLeft
      const shortcut=key?']':'['
      const label=w('Перейти до','Перейти к','Go to','מעבר אל')+' '+name
      return <button type="button" className="orbit-pad" hidden={!open} key={key} data-console-pad={key} data-flight-to={zones[index].id}
        disabled={busy} style={{'--tone':colours[index]} as CSSProperties}
        aria-label={label} aria-keyshortcuts={shortcut} onClick={()=>move(index)}>
        <Icon aria-hidden/><Arrow aria-hidden/><span dir={dir}>{name}<kbd>{shortcut}</kbd></span>
      </button>
    })}
    <button type="button" className="orbit-pad" hidden={!open||!target} data-console-pad={2} style={{'--tone':colours[seat??0]} as CSSProperties}
      disabled={busy||loading} aria-label={target?.[1]} onClick={interact} aria-busy={loading}>
      {ActionIcon&&<ActionIcon aria-hidden/>}<span dir={dir}>{target?.[1]}</span>
    </button>
    <button type="button" className="orbit-pad" hidden={!open} data-console-pad={3} style={{'--tone':colours[seat??0]} as CSSProperties}
      disabled={busy} aria-label={grid} aria-haspopup="dialog" aria-keyshortcuts="G" onClick={apps}>
      <Boxes aria-hidden/><span dir={dir}>{grid}<kbd>G</kbd></span>
    </button>
    <button type="button" className="orbit-pad" hidden={!open} data-console-pad={4} style={{'--tone':colours[seat??0]} as CSSProperties}
      disabled={busy} aria-label={stats} aria-describedby={graph?legend:undefined} aria-haspopup="dialog" aria-keyshortcuts="D" onClick={dashboard}>
      <ChartNoAxesCombined aria-hidden/><span dir={dir}>{stats}<kbd>D</kbd></span>
      {wide&&graph&&<small id={legend} className="orbit-values" dir={dir} data-panorama-board={graph.board}>
        {graph.legend.map(({key,value,tone})=><b key={key} style={{'--marker':tone} as CSSProperties}>{key}<bdi>{value}</bdi></b>)}
      </small>}
    </button>
    <button type="button" className="orbit-pad" hidden={!open||!wide} data-console-pad={5} style={{'--tone':'#c3b0ff'} as CSSProperties}
      disabled={busy} aria-label={chat} aria-haspopup="dialog" aria-keyshortcuts="T" onClick={thread}>
      <MessagesSquare aria-hidden/><span dir={dir}>{chat}<kbd>T</kbd></span>
    </button>
  </>
}
