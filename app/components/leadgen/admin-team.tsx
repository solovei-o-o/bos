'use client'

import {ukText} from '../i18n/uk.ts'
import { useState } from 'react'
import { Activity, CalendarClock, ChartColumn } from 'lucide-react'
import { useI18n } from '../i18n'
import { shiftWords } from '../shifts/copy'
import { LiveShifts, ShiftRecords } from '../shifts/supervision'
import '../supervisor/workspace.css'

const attendance = {uk:ukText('Журнал смен'), en:'Shift log',ru:'Журнал смен',he:'יומן משמרות'}
const sections = [
 {id:'live' as const,icon:Activity},
 {id:'attendance' as const,icon:CalendarClock},
 {id:'reports' as const,icon:ChartColumn},
]

export function AdminTeam() {
 const {locale} = useI18n()
 const w = shiftWords[locale]
 const [tab,setTab] = useState<(typeof sections)[number]['id']>('live')
 const labels = {live:w.live,attendance:attendance[locale],reports:w.reports}
 return <div className="admin-feature">
  <div className="admin-segments" role="group" aria-label={{uk:ukText('Отчёты команды'), en:'Team reports',ru:'Отчёты команды',he:'דוחות צוות'}[locale]}>
   {sections.map(({id,icon:Icon})=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>
    <Icon size={16} aria-hidden="true"/>{labels[id]}
   </button>)}
  </div>
  <div className="admin-supervision">
   {tab==='live' ? <LiveShifts compact/> : <ShiftRecords compact key={tab} tab={tab} dashboard={tab==='reports'}/>}
  </div>
 </div>
}
