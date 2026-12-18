import { openMessenger } from '../team/messenger-state'
import {t as astraText} from '../team/astra-text'
import { tr, localeFormat } from '../i18n/core'
import { LanguageSwitcher, useI18n } from '../i18n'
import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { Inbox, MessageCircle, X } from 'lucide-react'

export const labels: Record<string, string> = {
 'lead.answers': 'Ответы квалификации', 'lead.qualify': 'Квалификация', 'lead.assign': 'Ответственный оператор', 'lead.consent-withdraw': 'Согласие отозвано',
 'lead.partner-sent': 'Заявка отправлена партнёру',
 invalid_phone: 'Некорректный телефон', invalid_zip: 'Некорректный ZIP', out_of_zone: 'Вне зоны клиента', consent_declined: 'Согласие отозвано', valid: 'Проверен', accepted: 'Принят', received: 'Получен', new: 'Новый', pending: 'Ожидает', unverified: 'Не проверен', qualified: 'Подтверждён', confirmed: 'Подтверждён', rejected: 'Отказ', duplicate: 'Дубль', invalid: 'Некорректный', out_of_area: 'Вне зоны', contacting: 'В работе', callback: 'Перезвон', queued: 'В очереди', sending: 'Отправляется', dispatching: 'Отправляется', unknown: 'Нужна сверка', attempted: 'Попытка', connected: 'Разговор', no_answer: 'Нет ответа', busy: 'Занято', failed: 'Ошибка', contacted: 'Дозвонились', appointment_scheduled: 'Встреча назначена', appointment_held: 'Встреча состоялась', sale: 'Продажа', direct: 'Сразу клиенту', confirmation: 'Через Confirmation', delivery: 'Передача клиенту', postback: 'Постбек команды', meta: 'Meta Conversions API', 'consent.withdrawn': 'Согласие отозвано', 'lead.consent_withdrawn': 'Согласие отозвано', ringing: 'Идёт вызов', active: 'Соединён', completed: 'Завершён', ended: 'Завершён', cancelled: 'Отменён', 'lead.received': 'Лид получен', 'lead.qualified': 'Лид подтверждён', 'lead.rejected': 'Лид отклонён', 'call.logged': 'Звонок сохранён', 'lead.delivery_queued': 'Передача поставлена в очередь', 'delivery.accepted': 'Передача принята', 'delivery.rejected': 'Передача отклонена', 'lead.contacted': 'Клиент дозвонился', 'appointment.scheduled': 'Встреча назначена', 'appointment.held': 'Встреча состоялась', admin: 'Администратор', operator: 'Менеджер', tech: 'Технический специалист', owner: 'Овнер', team: 'Трафик-команда', client: 'Клиент', not_required: 'Без Confirmation', not_started: 'Не начат', eligible: 'Допущен', test: 'Тестовый', blocked: 'Заблокирован', dead: 'Недоступен', normalized: 'Проверен'
}
export const text = (value?: string | null) => value ? labels[value] ? tr(labels[value]) : value : '—'
export function date(value?: string | null) { if (!value) return '—'; const d = new Date(value); return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat(localeFormat(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d) }
export function Badge({ value, children }: { value?: string | boolean; children?: ReactNode }) {
 useI18n()

 const v = String(value ?? 'pending')
 const tone = ['confirmed', 'qualified', 'valid', 'accepted', 'connected', 'sale', 'true', 'eligible'].includes(v) ? 'positive' : ['rejected', 'invalid', 'failed', 'false', 'blocked', 'dead'].includes(v) ? 'danger' : ['callback', 'queued', 'unknown', 'duplicate', 'out_of_area', 'unverified'].includes(v) ? 'warning' : 'neutral'
 return <span className={`lg-badge ${tone}`}>{children ?? text(v)}</span>
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
 useI18n()
 return <div className="lg-empty"><Inbox size={30} aria-hidden="true" /><h3>{title}</h3>{children ? <p>{children}</p> : null}{action}</div> }
export {Alert,Busy,Field} from '../form-controls'
export function Dialog({ title, children, onClose, wide = false, className = '' }: { className?:string; title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
 useI18n()

 const ref = useRef<HTMLDialogElement>(null), id = useId()
 useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close() }, [])
 return <dialog ref={ref} className={`lr-dialog lg-dialog ${wide ? 'wide' : ''} ${className}`} aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose()}}><header><h2 id={id}>{title}</h2><div className="lg-dialog-tools"><button type="button" className="lg-icon" aria-label={astraText('floatChat')} title={astraText('floatChat')} onClick={()=>openMessenger()}><MessageCircle size={18} aria-hidden="true"/></button><LanguageSwitcher /><button className="lr-icon" onClick={onClose} aria-label={tr("Закрыть")}><X size={21} aria-hidden="true" /></button></div></header>{children}</dialog>
}
