'use client'

import {ui} from '../i18n/interface'
import {useRef,useState} from 'react'
import {Check,Copy} from 'lucide-react'
import type {TrafficSnapshot} from '../../lib/traffic-reports'
import {formatSubmittedReport} from '../../lib/traffic-report-view'

export function SubmittedReportText({snapshot}:{snapshot:TrafficSnapshot}) {
  const [state,setState]=useState<'ready'|'copied'|'manual'>('ready')
  const input=useRef<HTMLTextAreaElement>(null)
  const text=formatSubmittedReport(snapshot)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      input.current?.select()
      setState('manual')
    }
  }
  return <details className="traffic-export">
    <summary>{ui('Текст звіту')}</summary>
    <div>
      <p>{ui('Звіт на момент подання. Тестові ліди виключено. Баланс агента наведено на кінець періоду.')}</p>
      <textarea ref={input} readOnly rows={9} dir="ltr" value={text} aria-label={ui('Текст звіту')}/>
      <div className="atr-actions">
        <button type="button" onClick={copy}>{state==='copied'?<Check size={15} aria-hidden="true"/>:<Copy size={15} aria-hidden="true"/>} {ui('Скопіювати звіт')}</button>
        <span role="status">{state==='copied'?ui('Скопійовано'):state==='manual'?ui('Текст виділено. Скопіюйте його вручну.'):''}</span>
      </div>
    </div>
  </details>
}
