'use client'

import { useState, type FormEvent } from 'react'
import { isGarageProject } from '../../lib/garage-visit'
import { GarageQualificationForm, type GarageQualificationPatch } from '../leadgen/garage-qualification'
import {aduAppointmentKey, aduPartnerDesk} from '../../lib/adu-partner'
import {AduAppointmentField} from '../leadgen/adu-appointment'
import {AduPartnerActions,useAduPartnerLabels,type AduPartnerControls} from '../leadgen/adu-partner-actions'
import { ClipboardCheck } from 'lucide-react'
import { useI18n } from '../i18n'
import { Field } from '../leadgen/ui'
import type { Lead, Project } from '../leadgen/types'

type Answer = string | number | boolean | null
type AnswerPatch = { answers: Record<string, Answer>; revision: number; projectRevision: number }
type Props = {
  lead: Lead
  project?: Project
  busy: boolean
  onDirty: (dirty: boolean) => void
  onSave: (body: AnswerPatch | GarageQualificationPatch) => Promise<unknown>
  partner?: AduPartnerControls
}

export function QuickQualification(props: Props) {
  const {lead, project, busy, onDirty, onSave} = props
  if (project?.id === lead.projectId && isGarageProject(project.name)) {
    return <GarageQualificationForm lead={lead} projectRevision={project.revision} busy={busy} onDirty={onDirty} onSave={onSave}/>
  }
  return <ProjectQualification {...props}/>
}

function ProjectQualification({ lead, project, busy, onDirty, onSave, partner }: Props) {
  const { t } = useI18n()
  const partnerLabels=useAduPartnerLabels()
  // Keep the field definitions being edited if the desk refreshes its project catalog.
  const [draft, setDraft] = useState<{ project: Project; changes: Map<string, string> }>()
  const schema = draft?.project ?? project
  const hasAppointment = lead.projectId === aduPartnerDesk
  if (!schema || schema.id !== lead.projectId || (!schema.qualificationFields.length && !hasAppointment)) {
    return <p className="lg-help">{t('В этом проекте ещё нет дополнительных вопросов.')}</p>
  }
  const fields = schema.qualificationFields
  const original = (key: string) => String(lead.answers && Object.hasOwn(lead.answers, key) ? lead.answers[key] ?? '' : '')
  function change(key: string, value: string) {
    const changes = new Map(draft?.changes)
    if (value === original(key)) changes.delete(key)
    else changes.set(key, value)
    setDraft(changes.size ? { project: schema!, changes } : undefined)
    onDirty(changes.size > 0)
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || busy) return
    const answers: Record<string, Answer> = {}
    for (const field of fields) {
      const value = draft.changes.get(field.key)
      if (value === undefined) continue
      if (value === '') answers[field.key] = null
      else if (field.type === 'boolean') answers[field.key] = value === 'true'
      else if (field.type === 'number') answers[field.key] = Number(value)
      else answers[field.key] = value
    }
    const appointment = draft.changes.get(aduAppointmentKey)
    if (hasAppointment && appointment !== undefined) answers[aduAppointmentKey] = appointment || null
    await onSave({ answers, revision: lead.revision, projectRevision: draft.project.revision })
  }
  return <form onSubmit={submit}>
    <div className="lg-form-grid">
      {fields.map(field => {
        const value = draft?.changes.get(field.key) ?? original(field.key)
        const required = field.required && lead.confirmationStatus === 'confirmed'
        const input = { name: 'answer-' + field.key, value, required, disabled: busy,
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => change(field.key, event.target.value) }
        return <Field key={field.key} label={field.label + (field.required ? ' *' : '')}>
          {field.type === 'boolean' ? <select {...input}>
            <option value="">{t('Не выяснено')}</option><option value="true">{t('Да')}</option><option value="false">{t('Нет')}</option>
          </select> : field.type === 'select' ? <select {...input}>
            <option value="">{t('Выберите')}</option>
            {value && !field.options?.includes(value) && <option disabled value={value}>{value}</option>}
            {field.options?.map(option => <option key={option} value={option}>{option}</option>)}
          </select> : field.type === 'number' ? <input {...input} type="number" step="any"/> : <input {...input} type="text" maxLength={2000}/>}
        </Field>
      })}
      {hasAppointment && <AduAppointmentField disabled={busy} required={lead.confirmationStatus === 'confirmed'}
        value={draft?.changes.get(aduAppointmentKey) ?? original(aduAppointmentKey)}
        onChange={event => change(aduAppointmentKey, event.target.value)} />}
    </div>
    <button className="lr-primary lg-spaced" disabled={busy || !draft} type="submit">
      <ClipboardCheck size={17} aria-hidden="true"/>{busy ? t('Сохраняется…') : partner ? partnerLabels.save : t('Сохранить квалификацию')}
    </button>
    {partner&&lead.projectId===aduPartnerDesk&&<AduPartnerActions {...partner}
      zip={draft?.changes.get('property_zip')??original('property_zip')} revision={lead.revision} dirty={!!draft} busy={busy}/>}
  </form>
}
