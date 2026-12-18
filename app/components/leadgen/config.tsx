import { tr } from '../i18n/core'
import { useI18n } from '../i18n'
import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { jsonBody } from '../api'
import type { Api, ConfigItem, ConfigKind, Project, QualificationField, Snapshot } from './types'
import { Alert, Dialog, Field } from './ui'
import { adminBase, errorText } from './api'

const titles: Record<ConfigKind, string> = { projects: 'Проект', teams: 'Трафик-команда', sources: 'Источник лидов', clients: 'Клиент' }
const csv = (value: FormDataEntryValue | null) => String(value || '').split(/[\s,;]+/).filter(Boolean)
const aduFields: QualificationField[] = [
 { key: 'homeOwner', label: 'Владелец дома', type: 'boolean', required: true },
 { key: 'mortgage', label: 'Есть ипотека', type: 'boolean', required: false },
 { key: 'creditScore', label: 'Примерный кредит-скор', type: 'number', required: false },
 { key: 'budget', label: 'Бюджет, USD', type: 'number', required: true },
 { key: 'timeline', label: 'Когда планирует начать', type: 'select', required: true, options: ['До 3 месяцев', '3–6 месяцев', '6–12 месяцев', 'Позже'] },
 { key: 'purpose', label: 'Для чего нужен Group B', type: 'text', required: true },
]
export function ConfigDialog({ kind, entityLabel, item, data, apiClient, onClose: closeWithoutSave, onSaved }: { kind: ConfigKind; entityLabel?: string; item?: ConfigItem; data: Snapshot; apiClient: Api; onClose: () => void; onSaved: () => Promise<void> }) {
 useI18n()

 const existing = (item || {}) as ConfigItem & Record<string, unknown>
 const [fields, setFields] = useState<QualificationField[]>(kind === 'projects' ? (item as Project | undefined)?.qualificationFields || [] : [])
 const [busy, setBusy] = useState(false), [error, setError] = useState(''), [dirty, setDirty] = useState(false)
 useEffect(() => {
  if (!dirty) return
  const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
  window.addEventListener('beforeunload', protect); return () => window.removeEventListener('beforeunload', protect)
 }, [dirty])
 function onClose() { if (!busy && (!dirty || window.confirm(tr('Есть несохранённые изменения. Перейти и удалить черновик?')))) closeWithoutSave() }
 function changeFields(next: QualificationField[] | ((old: QualificationField[]) => QualificationField[])) { setDirty(true); setFields(next) }
 async function submit(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault(); setBusy(true); setError('')
  const form = new FormData(event.currentTarget), s = (key: string) => String(form.get(key) || ''), n = (key: string) => Number(form.get(key))
  let body: Record<string, unknown> = { name: s('name'), active: form.get('active') === 'on', ...(item ? { revision: item.revision } : {}) }
  if (kind === 'projects') body = { ...body, niche: s('niche'), duplicateWindowDays: n('duplicateWindowDays'), qualificationFields: fields.map(field => ({ ...field, key: field.key.trim(), label: field.label.trim() })) }
  if (kind === 'sources') body = { ...body, projectId: s('projectId'), teamId: s('teamId'), mode: s('mode'), formEnabled: false, zipCodes: csv(form.get('zipCodes')) }
  if (kind === 'clients') body = { ...body, projectId: s('projectId'), zipCodes: csv(form.get('zipCodes')), dailyCap: n('dailyCap'), hourlyCap: n('hourlyCap'), priority: n('priority'), timezone: s('timezone'), workingHours: { days: form.getAll('days').map(Number), start: s('start'), end: s('end') } }
  try { await apiClient(`${adminBase}/${kind}${item ? `/${encodeURIComponent(item.id)}` : ''}`, { method: item ? 'PUT' : 'POST', ...jsonBody(body) }); setDirty(false); await onSaved() }
  catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
 }
 const value = (key: string, fallback: unknown = '') => String(existing[key] ?? fallback)
 const hours = (existing.workingHours || { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }) as { days: number[]; start: string; end: string }
 return <Dialog title={`${item ? tr("Изменить") : tr("Добавить")}${entityLabel ? " " + entityLabel : ": " + tr(titles[kind]).toLowerCase()}`} onClose={onClose} wide={kind === 'projects'}><form onSubmit={submit} onChangeCapture={() => setDirty(true)}><fieldset disabled={busy} style={{display: 'contents'}}><div className="lg-form-body">
  {error ? <Alert error>{tr(error)}</Alert> : null}
  <Field label={tr("Название")}><input name="name" defaultValue={value('name')} required maxLength={120} autoFocus /></Field>
  {kind === 'projects' ? <><Field label={tr("Ниша")}><input name="niche" defaultValue={value('niche', 'Group B')} required maxLength={80} /></Field><Field label={tr("Окно повторной заявки, дней")} hint={tr("Повторный контакт в другом проекте остаётся отдельной заявкой.")}><input name="duplicateWindowDays" type="number" min={1} max={3650} defaultValue={value('duplicateWindowDays', 30)} required /></Field><div className="lg-section-title"><h3>{tr("Вопросы Confirmation")}</h3><button type="button" className="lr-secondary" onClick={() => changeFields(aduFields.map(field => ({ ...field, label: tr(field.label), ...(field.options ? {options: field.options.map(option => tr(option))} : {}) })))}>{tr("Шаблон Group B")}</button></div><p className="lg-help">{tr("У каждого проекта своя анкета. Обязательные ответы проверяются при подтверждении.")}</p>{fields.map((f, i) => <div className="lg-question" key={i}><Field label={tr("Вопрос")}><input value={f.label} onChange={e => changeFields(old => old.map((x, n) => n === i ? { ...x, label: e.target.value } : x))} required /></Field><Field label={tr("Код поля")}><input value={f.key} onChange={e => changeFields(old => old.map((x, n) => n === i ? { ...x, key: e.target.value } : x))} required pattern="[a-z][A-Za-z0-9_]*" /></Field><Field label={tr("Тип")}><select value={f.type} onChange={e => changeFields(old => old.map((x, n) => n === i ? { ...x, type: e.target.value as QualificationField['type'] } : x))}><option value="text">{tr("Текст")}</option><option value="number">{tr("Число")}</option><option value="boolean">{tr("Да / нет")}</option><option value="select">{tr("Список")}</option></select></Field><label className="lg-checkbox"><input type="checkbox" checked={f.required} onChange={e => changeFields(old => old.map((x, n) => n === i ? { ...x, required: e.target.checked } : x))} />{tr("Обязательное")}</label><button type="button" className="lr-icon" aria-label={tr("Удалить вопрос {0}", f.label)} onClick={() => changeFields(old => old.filter((_, n) => n !== i))}><Trash2 size={17} aria-hidden="true" /></button>{f.type === 'select' ? <Field label={tr("Варианты через запятую")}><input value={(f.options || []).join(', ')} onChange={e => changeFields(old => old.map((x, n) => n === i ? { ...x, options: e.target.value.split(',').map(v => v.trim()) } : x))} required /></Field> : null}</div>)}<button type="button" className="lr-secondary lg-fit" onClick={() => changeFields(old => [...old, { key: `question${crypto.randomUUID().replaceAll('-', '')}`, label: '', type: 'text', required: false }])}><Plus size={16} aria-hidden="true" />{tr("Добавить вопрос")}</button></> : null}
  {['sources', 'clients'].includes(kind) ? <Field label={tr("Проект")}><select name="projectId" defaultValue={value('projectId', data.projects[0]?.id)} required disabled={Boolean(item)}><option value="">{tr("Выберите проект")}</option>{data.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{item ? <input type="hidden" name="projectId" value={value('projectId')} /> : null}</Field> : null}
  {kind === 'sources' ? <><Field label={tr("Трафик-команда")}><select name="teamId" defaultValue={value('teamId')} required disabled={Boolean(item)}><option value="">{tr("Выберите команду")}</option>{data.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select>{item ? <input type="hidden" name="teamId" value={value('teamId')} /> : null}</Field><Field label={tr("Путь лида")}><select name="mode" defaultValue={value('mode', 'confirmation')}><option value="confirmation">{tr("Через Confirmation")}</option><option value="direct">{tr("Сразу в очередь клиента")}</option></select></Field><p className="lg-help">{tr("После сохранения источника настройте приём заявок в разделе интеграций.")}</p></> : null}
  {['sources', 'clients'].includes(kind) ? <Field label={tr("ZIP-коды зоны")} hint={kind === 'sources' ? tr("Оставьте пустым, чтобы не ограничивать источник. Доступность клиента проверяется отдельно.") : tr("ZIP-коды через запятую или с новой строки.")}><textarea name="zipCodes" rows={3} defaultValue={((existing.zipCodes || []) as string[]).join(', ')} placeholder="90001, 90002, 90003" required={kind === 'clients'} /></Field> : null}
  {kind === 'clients' ? <><div className="lg-form-grid"><Field label={tr("Лимит в день")}><input name="dailyCap" type="number" min={0} defaultValue={value('dailyCap', 30)} required /></Field><Field label={tr("Лимит в час")}><input name="hourlyCap" type="number" min={0} defaultValue={value('hourlyCap', 10)} required /></Field><Field label={tr("Приоритет")}><input name="priority" type="number" min={0} defaultValue={value('priority', 10)} required /></Field><Field label={tr("Часовой пояс")}><input name="timezone" defaultValue={value('timezone', 'America/Los_Angeles')} required /></Field></div><fieldset className="lg-fieldset"><legend>{tr("Рабочие дни")}</legend><div className="lg-day-picker">{[tr("Вс"), tr("Пн"), tr("Вт"), tr("Ср"), tr("Чт"), tr("Пт"), tr("Сб")].map((day, i) => <label key={day}><input name="days" type="checkbox" value={i} defaultChecked={hours.days.includes(i)} />{day}</label>)}</div></fieldset><div className="lg-form-grid"><Field label={tr("Начало работы")}><input name="start" type="time" defaultValue={hours.start} required /></Field><Field label={tr("Конец работы")}><input name="end" type="time" defaultValue={hours.end} required /></Field></div></> : null}
  <label className="lg-checkbox"><input type="checkbox" name="active" defaultChecked={existing.active !== false} />{tr("Активен")}</label>
 </div><footer className="lg-form-footer"><button className="lr-secondary" type="button" onClick={onClose} disabled={busy}>{tr("Отмена")}</button><button className="lr-primary" type="submit" disabled={busy}>{busy ? tr("Сохраняется…") : tr("Сохранить")}</button></footer></fieldset></form></Dialog>
}
