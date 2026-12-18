'use client'

import {registerLanguages} from '../i18n/uk.ts'
import {useState} from 'react'
import {Activity, CalendarClock, ChartColumn, ClipboardList, Headphones} from 'lucide-react'
import {useI18n} from '../i18n'
import {LiveCallMonitor} from '../leadgen/live-call-monitor'
import {SupervisorRecordings} from '../supervisor/workspace'
import {shiftWords} from './copy'
import {LiveShifts, ShiftRecords} from './supervision'
import './team-desk.css'

const views = [
  {id:'live', icon:Activity}, {id:'attendance', icon:CalendarClock}, {id:'reports', icon:ChartColumn},
  {id:'history', icon:ClipboardList}, {id:'recordings', icon:Headphones},
] as const
type View = typeof views[number]['id']
const copy = registerLanguages({
  en: {group:'Team views', attendance:'Shift log'},
  ru: {group:'Разделы команды', attendance:'Журнал смен'},
  he: {group:'מסכי צוות', attendance:'יומן משמרות'},
})

export default function TeamDesk() {
  const {locale} = useI18n()
  const [view, setView] = useState<View>('live')
  const labels={...shiftWords[locale], ...copy[locale]}
  return <div className="desk-team">
    <nav className="desk-team-tabs" aria-label={labels.group}>
      {views.map(({id,icon:Icon})=><button key={id} type="button"
        aria-pressed={view===id} onClick={()=>setView(id)}><Icon size={16} aria-hidden="true"/>{labels[id]}</button>)}
    </nav>
    <div className="desk-team-content">
      {view==='live' ? <><LiveCallMonitor/><LiveShifts compact/></> : view==='recordings' ? <SupervisorRecordings compact openCallLog={()=>setView('history')}/> :
        <ShiftRecords key={view} tab={view} compact/>}
    </div>
  </div>
}
