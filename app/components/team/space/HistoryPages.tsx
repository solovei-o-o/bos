import {ChevronDown,ChevronLeft,ChevronRight,RefreshCw} from 'lucide-react'
import {words,type Language} from '../../../lib/journey'
import type {useWorkLog} from './work-log'

// Shared by the Dot rail and the full scene. Never dispatches a work action.
export function HistoryPages({log,locale}:{log:ReturnType<typeof useWorkLog>;locale:Language}){
  const w=words(locale)
  const {scene,waiting,turn,error}=log
  if(!scene||scene.totals.total<=12)return null
  const {offset,totals,recent}=scene
  const start=offset+1,last=offset+recent.length
  const earlier=w('Раніші дії','Ранние действия','Earlier activity','פעולות קודמות')
  const later=w('Новіші дії','Новые действия','Newer activity','פעולות מאוחרות יותר')
  const retry=w('Повторити','Повторить','Try again','ניסיון נוסף')
  return <div className="bos-pages" aria-busy={waiting} data-page-start={start} data-page-end={last}>
    <button type="button" disabled={waiting||last>=totals.total} data-page="earlier"
      onClick={()=>void turn('earlier')} aria-label={earlier} title={earlier}><ChevronLeft/></button>
    <output aria-live="polite">
      {error?<button type="button" data-page-retry={error} onClick={()=>void turn(error)}>
        <RefreshCw/>{retry}</button>:
        <bdi dir="ltr">{waiting?'…':start+'–'+last+' / '+totals.total}</bdi>}
    </output>
    <button type="button" disabled={waiting||!offset} data-page="later"
      onClick={()=>void turn('later')} aria-label={later} title={later}><ChevronRight/></button>
  </div>
}

type Log=ReturnType<typeof useWorkLog>
export function subjectTitle(log:Log,locale:Language,label:string){
  const w=words(locale)
  return log.filter==='agent'?w('Лише Dot','Только Dot','Dot only','רק Dot'):
    log.filter==='@owner'?w('Мої дії','Мои действия','My activity','הפעילות שלי'):log.selected?.label||label
}
export function ActivitySelector({log,locale,label}:{log:Log;locale:Language;label:string}){
  const w=words(locale)
  const title=subjectTitle(log,locale,label)
  return <label className="work-lens" data-active={!!log.filter} title={title}>
    <bdi>{title}</bdi><ChevronDown size={14} aria-hidden/>
    <select value={log.filter} aria-label={w('Чиї дії показувати','Чьи действия показать','Whose activity to show','של מי הפעילות המוצגת')}
      data-activity-filter="" onChange={e=>log.choose(e.target.value)}>
      <option value="">{label}</option>
      <option value="agent">{w('Лише Dot','Только Dot','Dot only','רק Dot')}</option>
      {log.team&&<option value="@owner">{w('Мої дії','Мои действия','My activity','הפעילות שלי')}</option>}
      {log.options.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}
    </select>
  </label>
}
