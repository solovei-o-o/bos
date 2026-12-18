import { tr } from '../i18n/core'
import { useI18n } from '../i18n'
import { useRef, useState } from 'react'
import { jsonBody } from '../api'
import { errorText } from './api'
import type { Api } from './types'
import { Alert, Dialog, Field } from './ui'

export function ConsentWithdrawal({ leadId, base, apiClient, onClose, onSaved }: { leadId: string; base: string; apiClient: Api; onClose: () => void; onSaved: () => Promise<void> }) {
 useI18n()

 const requestId = useRef(crypto.randomUUID()), [busy, setBusy] = useState(false), [error, setError] = useState('')
 async function save(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError(''); try { await apiClient(`${base}/leads/${encodeURIComponent(leadId)}/consent-withdraw`, { method: 'POST', ...jsonBody({ requestId: requestId.current, reason: String(form.get('reason') || '').trim() }) }); await onSaved(); onClose() } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
 return <Dialog title={tr("Отозвать согласие лида")} onClose={onClose}><form onSubmit={save}><div className="lg-form-body">{error ? <Alert error>{tr(error)}</Alert> : null}<p>{tr("Подтвердите запрос человека на отзыв согласия. Решение сохранится в истории заявки и изменит доступность последующих действий и отправок.")}</p><Field label={tr("Основание отзыва")}><textarea name="reason" rows={3} required minLength={3} maxLength={250} /></Field><label className="lg-checkbox"><input type="checkbox" required /><span>{tr("Подтверждаю, что человек отозвал согласие.")}</span></label></div><footer className="lg-form-footer"><button type="button" className="lr-secondary" onClick={onClose} disabled={busy}>{tr("Отмена")}</button><button type="submit" className="lr-primary" disabled={busy}>{busy ? tr("Сохраняется…") : tr("Подтвердить отзыв согласия")}</button></footer></form></Dialog>
}
