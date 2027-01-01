import {useCallback,useLayoutEffect,useRef,useState} from 'react'
import {ArrowUpRight,Box,ChartNoAxesColumn,ChevronDown,X} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {boardChoices,channels,type Board,type ProjectionChoice} from '../orbit/board-data'
import type {Observatory} from '../orbit/AppBench'
import {BoardLens} from '../orbit/BoardLens'
import type {Desktop} from './route'
import type {ThreadLink} from './reports'
import {resolvedReport} from './thread-controls'
import '../orbit/workbench.css'
import './thread-projection.css'

type Selection=Pick<Desktop,'board'|'metric'|'channel'|'angle'>
export type Projector={
  scope:Observatory
  board?:[Board,string]
  change:(next:Selection)=>void
}

// One canvas and one authenticated log. Only the three public chart selectors
// survive while the thread is open. The typed query never goes to the URL.
export function useProjection(projector:Projector|undefined,at:Desktop){
  const w=words(useI18n().locale)
  const insert=useRef<null|((message:string)=>boolean)>(null)
  const handle=useRef(projector)
  useLayoutEffect(()=>{handle.current=projector})
  const close=useCallback(()=>handle.current?.change({board:undefined,channel:undefined,metric:undefined,angle:undefined}),[])
  if(!projector)return
  const {scope,change,board}=projector
  const choices=boardChoices(scope.snapshot,w)
  const hint:ThreadLink['hint']=line=>{
    const offer=resolvedReport(line,scope.snapshot,choices,{...at,board:board?.[0]},scope.log,w)
    if(!offer)return
    const {label,showing,select}=offer
    return {label,showing,open:()=>{if(!showing){change(select());scope.sound.cue('link')}}}
  }
  return {insert,hint,close,showing:!!board}
}

export function ThreadProjection({projector,at,link,more}:{
  projector:Projector;at:Desktop;link:ThreadLink;more:(next:Desktop)=>void
}){
  const {scope,board,change}=projector
  const w=words(useI18n().locale)
  const [notice,announce]=useState<'inserted'|'full'>()
  const back=w('До кімнати','К комнате','Back to the room','חזרה לחדר')
  const details=w('Деталі','Детали','Details','פרטים')
  useLayoutEffect(()=>{announce(undefined)},[board?.[0],at.channel,at.metric])
  useLayoutEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>announce(undefined),3200)
    return ()=>clearTimeout(timer)
  },[notice])
  if(!board)return null
  const options=boardChoices(scope.snapshot,w)
  const edit=({metric,board,channel}:ProjectionChoice)=>change({board,metric,channel:board==='traffic'?channel:undefined})
  return <aside className="orb-bench wd-viz" data-thread-projection={board[0]} aria-label={board[1]}>
    <header>
      <label><ChartNoAxesColumn/>
        <select value={board[0]} aria-label={w('Дашборд','Дашборд','Dashboard','לוח בקרה')} onChange={e=>{
          const next=options.find(([id])=>id===e.target.value)
          if(next){change({board:next[0],metric:undefined,channel:undefined});scope.sound.cue('snap')}
        }}>
          {options.map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        <ChevronDown/>
      </label>
      <button type="button" disabled={scope.busy} data-expand-projection onClick={()=>more({page:'dashboards',board:board[0],
        metric:at.metric,channel:at.channel,origin:at})}>{details} <ArrowUpRight/></button>
      <button type="button" data-end-projection aria-label={back} title={back+' · Esc'} onClick={link.close}><Box/><X/></button>
    </header>
    <BoardLens key={board[0]} scope={scope} choice={board} fail={link.close}
      inline={{metric:at.metric,channel:at.channel,change:edit,angle:at.angle,setAngle:angle=>change({board:board[0],angle})}} discuss={(_,draft)=>{
        if(link.insert.current?.(draft)){announce('inserted');scope.sound.cue('link')}
        else announce('full')
      }}/>
    <span role="status" className="wd-viz-notice">{notice==='inserted'?
      w('Додано до чернетки','Добавлено в черновик','Added to draft','צורף לטיוטה'):notice==='full'?
        w('Скороти чернетку, щоб додати цифри','Сократи черновик, чтобы добавить цифры','Shorten the draft to add figures','יש לקצר את הטיוטה כדי להוסיף נתונים'):null}</span>
  </aside>
}
