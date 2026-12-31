import {LoaderCircle,Pin,PinOff,X} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {ui} from '../../../i18n/interface'
import {icon} from '../../commands'
import type {Instrument} from '../orbit/stations'
import type {FastApps} from './directory'
import './app-pins.css'

export function PinRail({quick,open,locked}:{quick:FastApps;open:(app:Instrument)=>void;locked:boolean}){
  const w=words(useI18n().locale)
  const title=w('Швидкий доступ','Быстрый доступ','Quick access','גישה מהירה')
  if(!quick.shortcuts.length)return null
  return <div className="wd-launchers" role="group" aria-label={title}>
    {quick.shortcuts.map(app=>{
      const id=app.page.id,Icon=icon(id),name=ui(app.page.name)
      return <button key={id} type="button" disabled={locked} data-launcher={id} onClick={()=>open(app)}
        aria-label={name} title={name}><Icon aria-hidden/><span>{name}</span></button>
    })}
  </div>
}
export function AppPin({quick,app,label=false}:{quick:FastApps;app:Instrument;label?:boolean}){
  const w=words(useI18n().locale)
  const {id,name}=app.page
  const mode=quick.status(id)
  if(!mode)return null
  const fixed=mode==='fixed',on=mode==='on'
  const title=(fixed?w('Закріплено організацією','Закреплено организацией','Pinned by workspace','נעוץ על ידי הארגון'):
    on?w('Відкріпити','Открепить','Unpin','ביטול נעיצה'):w('Закріпити','Закрепить','Pin','נעיצה'))+' · '+ui(name)
  return <button type="button" className="wd-app-pin" data-bos-pin={id} data-pin-mode={mode}
    title={title} aria-label={title} disabled={fixed} aria-disabled={!!quick.saving||fixed} aria-pressed={on||fixed}
    onClick={()=>!quick.saving&&quick.toggle(id)}>
    {quick.saving===id?<LoaderCircle className="cw-spin" aria-hidden/>:<Pin aria-hidden/>}
    {on&&<PinOff aria-hidden/>}{label&&<bdi>{ui(name)}</bdi>}
  </button>
}
export function PinNotice({quick}:{quick:FastApps}){
  const w=words(useI18n().locale)
  const problem=quick.notice
  if(!problem)return null
  return <div className="wd-pin-note" role="status" data-pin-notice={problem}>
    {problem==='full'?w('Уже є 6 закріплень. Звільни одне місце.','Уже есть 6 закреплений. Освободи одно место.',
      'Unpin an app to free one of the six slots.','כבר נעוצים שישה יישומים. יש לבטל נעיצה אחת.'):
    problem==='conflict'?w('Закріплення змінилися в іншій вкладці. Перевір список.','Закрепления изменились в другой вкладке. Проверь список.',
      'Pins changed in another tab. Check the latest list.','הנעיצות השתנו בלשונית אחרת. כדאי לבדוק את הרשימה.'):
    w('Немає підтвердження. Перевір закріплення.','Нет подтверждения. Проверь закрепления.',
      'Save not confirmed. Check your pins.','השמירה לא אושרה. כדאי לבדוק את הנעיצות.')}
    <button type="button" aria-label={w('Закрити','Закрыть','Close','סגירה')} onClick={quick.dismiss}><X/></button>
  </div>
}
