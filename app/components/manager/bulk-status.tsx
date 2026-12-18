'use client'

import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { jsonBody } from '../api'
import { useI18n } from '../i18n'
import { adminBase, errorText } from '../leadgen/api'
import { hasContactBasis } from '../leadgen/contact'
import type { Api, Lead, Session } from '../leadgen/types'
import { Field, text } from '../leadgen/ui'
import { managerCanWorkLead } from './desk-access'
import { CallbackField } from './callback-clock'
import './bulk-status.css'

export type SelectedLead = Pick<Lead, 'id' | 'revision'> & { name: string; unassigned: boolean }

export function bulkEligible(lead: Lead, session: Session) {
  if(lead.soldAt || lead.deskStatus==='sold')return false
  return managerCanWorkLead(session, lead) &&
    !lead.isTest && !lead.isDuplicate && lead.qualityStatus === 'valid' && lead.qualityReason !== 'review_required' && hasContactBasis(lead)
}

export function bulkItem(lead: Lead): SelectedLead {
  return { id: lead.id, revision: lead.revision, name: [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.externalId, unassigned: !lead.operatorId }
}

const words = registerLanguages({
  en: {
    all: 'Select all eligible leads on this page', select: 'Select', selected: 'Selected', actions: 'Actions', change: 'Change status',
    status: 'Status', choose: 'Choose a status', reason: 'Reason', cancel: 'Cancel', done: 'Done',
    apply: (n: number) => 'Apply to ' + n + (n === 1 ? ' lead' : ' leads'),
    route: 'This updates qualification. Send Group B jobs to a partner separately. For Service A, copy the visit details and share them manually.',
    claim: 'Any unassigned leads in this selection will be assigned to you.',
    results: 'Status change results', saved: 'Updated', pending: 'Updated · awaiting client matching',
    error: 'Could not update', conflict: 'Changed since selection. Review the lead and select it again.',
    retry: 'Retry failed', remaining: 'Still selected', saving: 'Applying changes',
  },
  ru: {
    all: 'Выбрать все доступные лиды на странице', select: 'Выбрать', selected: 'Выбрано', actions: 'Действия', change: 'Изменить статус',
    status: 'Статус', choose: 'Выберите статус', reason: 'Причина', cancel: 'Отмена', done: 'Готово',
    apply: (n: number) => 'Применить · ' + n,
    route: 'Статус изменится на «Подтверждён». Для Group B отправьте заявку партнёру отдельно. Для Service A скопируйте данные выезда и передайте их вручную.',
    claim: 'Свободные лиды из выбранных будут назначены вам.',
    results: 'Результаты изменения статуса', saved: 'Обновлено', pending: 'Обновлено · ожидает подбора клиента',
    error: 'Не удалось обновить', conflict: 'Лид изменился. Проверьте его и выберите заново.',
    retry: 'Повторить для неудачных', remaining: 'Остались выбранными', saving: 'Сохраняем изменения',
  },
  he: {
    all: 'בחירת כל הלידים הזמינים בעמוד', select: 'בחירה', selected: 'נבחרו', actions: 'פעולות', change: 'שינוי סטטוס',
    status: 'סטטוס', choose: 'בחירת סטטוס', reason: 'סיבה', cancel: 'ביטול', done: 'סיום',
    apply: (n: number) => 'החלה על ' + n + ' לידים',
    route: 'העדכון מאשר את הלידים. ב־Group B יש לשלוח את ההזמנה לשותף בנפרד. ב־Service A יש להעתיק את פרטי הביקור ולשתף אותם ידנית.',
    claim: 'לידים שנבחרו ללא אחראי ישויכו אליך.',
    results: 'תוצאות שינוי הסטטוס', saved: 'עודכן', pending: 'עודכן · ממתין להתאמה ללקוח',
    error: 'העדכון נכשל', conflict: 'הליד השתנה מאז הבחירה. יש לבדוק אותו ולבחור שוב.',
    retry: 'ניסיון נוסף לעדכונים שנכשלו', remaining: 'עדיין נבחרו', saving: 'השינויים נשמרים',
  },
})
export const bulkWords = words

export function PageCheckbox({ selected, total, onChange }: { selected: number; total: number; onChange: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const { locale } = useI18n()
  useEffect(() => { if (ref.current) ref.current.indeterminate = selected > 0 && selected < total }, [selected, total])
  return <input ref={ref} type="checkbox" className="desk-select-check" aria-label={words[locale].all}
    disabled={!total} checked={total > 0 && selected === total} onChange={onChange}/>
}

export function BulkActions({ count, onOpen }: { count: number; onOpen: () => void }) {
  const { locale } = useI18n(), w = words[locale]
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  return <div className="desk-bulk-bar">
    <span aria-live="polite">{w.selected} <strong>{count}</strong></span>
    <div className="desk-bulk-actions" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
      onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus() } }}>
      <button ref={toggle} type="button" className="ma-secondary" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(value => !value)}>{w.actions}<ChevronDown size={14} aria-hidden="true"/></button>
      {open && <div id={id} className="desk-bulk-options">
        <button type="button" onClick={() => { setOpen(false); onOpen() }}>{w.change}</button>
      </div>}
    </div>
  </div>
}

const statuses = ['contacting', 'no_answer', 'callback', 'confirmed', 'rejected'] as const
type Status = typeof statuses[number]
type Change = { status: Status; reason?: string; callbackAt?: string }
type ItemResult = { lead: SelectedLead; ok: boolean; pending?: boolean; error?: string; retryable?: boolean; conflict?: boolean }

export function BulkStatusDialog({ items, apiClient, onClose }: {
  items: SelectedLead[]; apiClient: Api; onClose: (applied: string[] | null) => void
}) {
  const { locale, t } = useI18n(), w = words[locale]
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const saving = useRef(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status | ''>('')
  const [wall, setWall] = useState('')
  const [reason, setReason] = useState('')
  const [completed, setCompleted] = useState(0)
  const [results, setResults] = useState<ItemResult[] | null>(null)
  const [submitted, setSubmitted] = useState<Change | null>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  useEffect(() => { const el = dialog.current; el?.showModal(); return () => el?.close() }, [])
  useEffect(() => { if (results && !busy) dismiss.current?.focus() }, [results, busy])
  const successfulIds = results?.filter(row => row.ok).map(row => row.lead.id) ?? []
  const retryItems = results?.filter(row => !row.ok && row.retryable).map(row => row.lead) ?? []
  function close() { if (!saving.current) onClose(results ? successfulIds : null) }

  async function apply(change: Change, targets: SelectedLead[]) {
    if (saving.current || targets.length === 0) return
    saving.current = true
    setBusy(true)
    setSubmitted(change)
    setCompleted(items.length - targets.length)
    // Each operation has its own optimistic revision and preserves its own saved answers.
    // Limit simultaneous CRM requests; only failed, explicitly retried rows are sent again.
    const merged = new Map(results?.map(row => [row.lead.id, row]))
    try {
      for (let i = 0; i < targets.length; i += 3) {
        await Promise.all(targets.slice(i, i + 3).map(async lead => {
          try {
            const data = await apiClient<{ routingPending?: boolean }>(adminBase + '/leads/' + encodeURIComponent(lead.id) + '/qualify', {
              method: 'POST', ...jsonBody({ ...change, revision: lead.revision, preserveAnswers: true }),
            })
            merged.set(lead.id, { lead, ok: true, pending: data.routingPending })
          } catch (err) {
            const { status: httpStatus, code } = (err ?? {}) as { status?: number; code?: string }
            merged.set(lead.id, { lead, ok: false, error: errorText(err), conflict: code === 'leadgen_revision_conflict',
              retryable: !httpStatus || httpStatus === 408 || httpStatus === 429 || httpStatus >= 500 })
          }
          setCompleted(value => value + 1)
        }))
      }
      setResults(items.map(item => merged.get(item.id)!))
    } finally { saving.current = false; setBusy(false) }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!status) return
    const form = new FormData(e.currentTarget)
    const change: Change = { status }
    if (status === 'callback') {
      change.callbackAt = String(form.get('callbackAt') || '')
      if (!change.callbackAt) return
    }
    if (status === 'rejected') {
      change.reason = reason.trim()
      if (!change.reason) return
    }
    void apply(change, items)
  }
  return <dialog ref={dialog} className="lr-dialog lg-dialog desk-bulk-dialog" aria-labelledby={title}
    onCancel={e => { e.preventDefault(); close() }}>
    <header><h2 id={title}>{results ? w.results : w.change}</h2>
      <button className="lr-icon" type="button" aria-label={w.cancel} disabled={busy} onClick={close}><X size={18}/></button>
    </header>
    {results ? <div className="desk-bulk-body">
      <p role="status">{w.saved} <strong>{successfulIds.length}/{items.length}</strong>
        {successfulIds.length < items.length && <> · {w.remaining} {items.length - successfulIds.length}</>}</p>
      <ul className="desk-bulk-results">{results.map(row => <li key={row.lead.id}>
        <strong dir="auto">{row.lead.name}</strong>
        <span>{row.ok ? row.pending ? w.pending : w.saved : row.conflict ? w.conflict : t(row.error || w.error)}</span>
      </li>)}</ul>
      <footer>{retryItems.length > 0 && submitted && <button className="lr-secondary" type="button" disabled={busy}
        onClick={() => void apply(submitted, retryItems)}>{w.retry} · {retryItems.length}</button>}
        <button ref={dismiss} className="lr-primary" type="button" disabled={busy} onClick={close}>{w.done}</button>
      </footer>
    </div> : <form className="desk-bulk-body" onSubmit={submit}>
      <p>{w.selected} <strong>{items.length}</strong></p>
      <Field label={w.status}><select required disabled={busy} value={status} onChange={e => setStatus(e.target.value as Status)}>
        <option value="">{w.choose}</option>{statuses.map(value => <option key={value} value={value}>{text(value)}</option>)}
      </select></Field>
      {status === 'callback' && <CallbackField wall={wall} onWall={setWall} busy={busy}/>}
      {status === 'rejected' && <Field label={w.reason}><input type="text" required pattern=".*\S.*" maxLength={250} disabled={busy}
        value={reason} onChange={e => setReason(e.target.value)}/></Field>}
      {status === 'confirmed' && <p className="desk-bulk-notice">{w.route}</p>}
      {items.some(item => item.unassigned) && <p>{w.claim}</p>}
      <footer><button type="button" className="lr-secondary" disabled={busy} onClick={close}>{w.cancel}</button>
        <button className="lr-primary" type="submit" disabled={busy || !status}>{w.apply(items.length)}</button></footer>
    </form>}
    {busy && <p className="desk-bulk-progress" role="status">{w.saving} · {completed}/{items.length}</p>}
  </dialog>
}
