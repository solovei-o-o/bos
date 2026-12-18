'use client'

import {useRef, useState, type FormEvent} from 'react'
import {ClipboardCheck, Copy} from 'lucide-react'
import {
  garageQualificationIsComplete, garageQualificationText, garageServiceCompany, garageZipAddress,
  savedGarageQualification, savedGarageRequest, type GarageQualification,
} from '../../lib/garage-visit'
import {GarageSchedule} from '../field-order/garage-schedule'
import {useI18n} from '../i18n'
import type {Lead} from './types'
import {Field} from './ui'

export type GarageQualificationPatch = {garageVisit: GarageQualification; revision: number; projectRevision: number}

export function GarageQualificationForm({lead, projectRevision, busy, onDirty, onSave, draft: controlledDraft, onDraftChange}: {
  lead: Lead
  projectRevision: number
  busy: boolean
  onDirty: (dirty: boolean) => void
  onSave: (body: GarageQualificationPatch) => Promise<unknown>
  draft?: GarageQualificationPatch
  onDraftChange?: (draft: GarageQualificationPatch | undefined) => void
}) {
  const {t} = useI18n()
  const current = savedGarageQualification(lead.answers)
  const request = savedGarageRequest(lead.answers)
  const phone = lead.phone?.trim() ?? ''
  const street = lead.address?.trim() ?? ''
  const zip = lead.zip?.trim() ?? ''
  const initial: GarageQualification = current ?? {
    name: [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim(),
    address: [street, garageZipAddress(street) || street === zip ? '' : zip].filter(Boolean).join(', '),
    date: '',
    window: '',
  }
  const [localDraft, setLocalDraft] = useState<GarageQualificationPatch>()
  const draft = onDraftChange ? controlledDraft : localDraft
  const setDraft = onDraftChange ?? setLocalDraft
  const [copyState, setCopyState] = useState<'copied' | 'manual'>()
  const [invalid, setInvalid] = useState(false)
  const manual = useRef<HTMLTextAreaElement>(null)
  const visit = draft?.garageVisit ?? initial
  const text = garageQualificationText(visit, phone, request)
  const payload = text && lead.customerNumber ? `ID: ${lead.customerNumber}\nDesk: GD\n${text}` : text

  function change(patch: Partial<GarageQualification>) {
    setCopyState(undefined)
    setDraft({
      garageVisit: {...visit, ...patch},
      revision: draft?.revision ?? lead.revision,
      projectRevision: draft?.projectRevision ?? projectRevision,
    })
    onDirty(true)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || busy) return
    if (!phone || !garageQualificationIsComplete(visit)) {
      setInvalid(true)
      return
    }
    if (await onSave(draft) !== false) {
      setDraft(undefined)
      setInvalid(false)
      onDirty(false)
    }
  }

  async function copy() {
    if (!payload) {
      setInvalid(true)
      return
    }
    try {
      await navigator.clipboard.writeText(payload)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
      requestAnimationFrame(() => {
        manual.current?.focus()
        manual.current?.select()
      })
    }
  }

  return <form className="lg-garage-qualification" onSubmit={save}>
    <div className="lg-form-grid">
      <Field label={t('Имя и фамилия')}><input name="garageName" autoComplete="name" maxLength={205}
        value={visit.name} disabled={busy} onChange={event=>change({name:event.target.value})}/></Field>
      <Field label={t('Телефон')}><input type="tel" dir="ltr" value={phone} readOnly/></Field>
      <Field label={t('Полный адрес с ZIP')}><input name="garageAddress" autoComplete="street-address" maxLength={520}
        value={visit.address} disabled={busy} aria-invalid={invalid && !garageZipAddress(visit.address)}
        onChange={event=>change({address:event.target.value})}/></Field>
      <GarageSchedule date={visit.date} window={visit.window} busy={busy}
        onDate={date=>change({date})} onWindow={window=>change({window})}/>
      <Field label={t('Название компании')}><input value={request?.company ?? garageServiceCompany} readOnly/></Field>
      {request && <Field label={t('Заметки для исполнителя')}><textarea readOnly value={[request.issues.join(', '), request.notes].filter(Boolean).join('\n')}/></Field>}
    </div>
    {invalid && !payload && <p className="lg-help" role="alert">{t('Заполните имя, телефон, адрес с ZIP, дату и окно выезда.')}</p>}
    <div className="lg-inline lg-spaced">
      <button className="lr-primary" disabled={busy || !draft} type="submit">
        <ClipboardCheck size={16} aria-hidden="true"/>{t(busy?'Сохраняется…':'Сохранить квалификацию')}
      </button>
      <button className="lr-secondary" disabled={busy} type="button" onClick={()=>void copy()}>
        <Copy size={16} aria-hidden="true"/>{t('Скопировать данные лида')}
      </button>
    </div>
    {copyState==='copied' && <p className="lg-help" role="status">{t('Скопировано.')}</p>}
    {copyState==='manual' && payload && <Field label={t('Выделите текст и скопируйте вручную.')}>
      <textarea ref={manual} rows={6} value={payload} dir="ltr" readOnly/>
    </Field>}
  </form>
}
