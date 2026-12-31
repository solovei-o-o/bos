'use client'
import {useId, useState} from 'react'
import {Calendar} from '../ui/calendar'
import {Field} from '../leadgen/ui'
import {garageWindows, garageZone} from '../../lib/garage-visit'
import {useI18n} from '../i18n'

export function GarageSchedule({date, window, busy = false, onDate, onWindow}: {
  date: string; window: string; busy?: boolean; onDate: (value: string) => void; onWindow: (value: string) => void;
}) {
  const [calendar, setCalendar] = useState(false)
  const calendarId = useId(), {t} = useI18n()
  const selected = date ? new Date(date + 'T12:00:00') : undefined
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone: garageZone}).format(new Date())
  return <>
    <div className="lg-field"><span>{t('Дата выезда')}</span>
      <button className="lr-secondary" type="button" aria-label={t('Дата выезда')+' · '+(date || t('Выбрать дату'))} aria-expanded={calendar} aria-controls={calendarId}
        disabled={busy} onClick={()=>setCalendar(!calendar)}>{date || t('Выбрать дату')}</button>
      {calendar && <div id={calendarId}><Calendar mode="single" selected={selected} defaultMonth={selected || new Date(today+'T12:00:00')}
        onSelect={day=>{if(day&&!busy){onDate([day.getFullYear(), String(day.getMonth()+1).padStart(2,'0'), String(day.getDate()).padStart(2,'0')].join('-'));setCalendar(false)}}}/></div>}
    </div>
    <Field label={t('Окно выезда · Лос-Анджелес (PT)')} hint={t('Обычные часы 08:00–19:00. После 20:30 техник не приезжает.')}>
      <select name="window" value={window} disabled={busy} onChange={e=>onWindow(e.target.value)}><option value="">{t('Выберите окно')}</option>
        {garageWindows.map(w=><option key={w.start} value={w.start}>{w.start}–{w.end}{w.exception==='early'?' ⚠ '+t('Ранний выезд'):w.exception==='late'?' ⚠ '+t('Поздний выезд'):''}</option>)}</select>
    </Field>
  </>
}
