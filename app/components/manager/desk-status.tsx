'use client'
import {ukText} from '../i18n/uk.ts'
import { deskStatuses, type DeskStatus, type StatusCounts, type StatusFilter } from '../../lib/desk-status'
import { useI18n } from '../i18n'
import './desk-status.css'

const statusLabels: Record<DeskStatus,string> = {
  sold:'Sold', new:'Новый', contacting:'В работе', callback:'Перезвон', no_answer:'Нет ответа', confirmed:'Подтверждён',
  rejected:'Отказ', bypassed:'Без Confirmation', duplicate:'Дубль', review:'На проверке',
  withdrawn:'Согласие отозвано', blocked:'Нет согласия', invalid:'Некорректный',
}
export function deskStatusLabel(status: DeskStatus, t: (source: string) => string) {
  return t(statusLabels[status])
}
const workflow = new Set<StatusFilter>(['all','new','contacting','callback','no_answer','confirmed','rejected','sold'])

export function DeskStatusFilters({ value, counts, onChange }: {
  value: StatusFilter; counts?: StatusCounts; onChange: (value: StatusFilter) => void
}) {
  const { t, locale } = useI18n()
  const allLabel = {uk:ukText('Все статусы'),  ru:'Все статусы', en:'All statuses', he:'כל הסטטוסים' }[locale]
  const values: StatusFilter[] = ['all', ...deskStatuses]
  return <fieldset className="desk-status-filters">
    <legend>{t('Статус')}</legend>
    <div>{values.filter(status => workflow.has(status) || status===value || (counts?.[status]??0)>0).map(status =>
      <button type="button" key={status} data-desk-status={status} aria-pressed={status===value} onClick={()=>onChange(status)}>
        <span className="desk-status-dot" aria-hidden="true"/>{status==='all'?allLabel:deskStatusLabel(status,t)}
        <span className="desk-status-count">{counts?.[status]??'…'}</span>
      </button>)}</div>
  </fieldset>
}
