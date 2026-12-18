import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useI18n } from '../i18n'
import { jsonBody } from '../api'
import { adminBase, errorText } from './api'
import type { Api, Snapshot } from './types'
import { Alert, Dialog, Field } from './ui'

function localMinute(){
 const now=new Date()
 return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16)
}

type Props={
 data:Snapshot;desk?:string;apiClient:Api;onClose:()=>void;onSaved:()=>Promise<void>
}

export function SpendDialog({data,desk,apiClient,onClose,onSaved}:Props){
 const {t,locale}=useI18n()
 // When all desks are visible make the destination explicit. Never silently
 // attribute an expense to the first desk in alphabetical order.
 const [projectId,setProjectId]=useState(()=>desk&&data.projects.some(p=>p.id===desk)?desk:
   data.projects.length===1?data.projects[0].id:'')
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[dirty,setDirty]=useState(false)
 const [initialTime]=useState(localMinute)
 const [requestId]=useState(()=>crypto.randomUUID())
 const sending=useRef(false)
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
 const sourceOptions=data.sources.filter(s=>s.projectId===projectId)

 useEffect(()=>{
  if(!dirty)return
  const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}
  window.addEventListener('beforeunload',protect)
  return ()=>window.removeEventListener('beforeunload',protect)
 },[dirty])

 function close(){
  if(sending.current)return
  if(!dirty||window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?')))onClose()
 }

 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(sending.current)return
  const f=new FormData(event.currentTarget)
  const occurredAt=new Date(String(f.get('occurredAt')))
  if(!Number.isFinite(occurredAt.getTime())||occurredAt.getTime()>Date.now()+300000){
   setError({uk:'Оберіть коректний час витрати. Він не може бути в майбутньому.',en:'Choose a valid expense time up to now.',ru:'Выберите корректное время расхода не позднее текущего момента.',
    he:'יש לבחור זמן הוצאה תקין עד לרגע הנוכחי.'}[locale])
   return
  }
  sending.current=true
  setBusy(true);setError('')
  try{
   await apiClient(adminBase+'/spend',{method:'POST',...jsonBody({requestId,projectId,
    ...(f.get('sourceId')?{sourceId:f.get('sourceId')}:{}),amount:Number(f.get('amount')),currency:f.get('currency'),
    occurredAt:occurredAt.toISOString(),...(f.get('note')?{note:f.get('note')}:{})})})
   setDirty(false)
   await onSaved()
   onClose()
  }catch(cause){setError(errorText(cause))}
  finally{sending.current=false;setBusy(false)}
 }
 return <Dialog title={t('Добавить расходы на трафик')} onClose={close}>
  <form onSubmit={save} onChange={()=>{setDirty(true);setError('')}}>
   <div className="lg-form-body">
    {error&&<Alert error>{t(error)}</Alert>}
    <p>{t('Сумма войдёт в расчёт стоимости лида и встречи. Повтор того же запроса не добавляет расходы второй раз.')}</p>
    <Field label={t('Проект')}>
     <select required disabled={busy} value={projectId} onChange={e=>setProjectId(e.target.value)}>
      <option value="" disabled>{t('Выберите проект')}</option>
      {data.projects.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}
     </select>
    </Field>
    <Field label={t('Источник')}>
     <select key={projectId} name="sourceId" disabled={busy||!projectId}>
      <option value="">{t('Расходы проекта в целом')}</option>
      {sourceOptions.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
     </select>
    </Field>
    <div className="lg-form-grid">
     <Field label={t('Сумма')}>
      <input type="number" inputMode="decimal" name="amount" min={0} max={1000000000} step="0.01" disabled={busy} required/>
     </Field>
     <Field label={t('Валюта')}>
      <select name="currency" disabled={busy}><option>USD</option><option>EUR</option><option>GBP</option></select>
     </Field>
    </div>
    <Field label={t('Дата и время расходов')} hint={zone}>
     <input name="occurredAt" type="datetime-local" defaultValue={initialTime} required disabled={busy}/>
    </Field>
    <Field label={t('Комментарий')}>
     <textarea name="note" rows={2} maxLength={500} disabled={busy} placeholder={t('Например, расходы Meta за 18 ноября')}/>
    </Field>
   </div>
   <footer className="lg-form-footer">
    <button type="button" className="lr-secondary" disabled={busy} onClick={close}>{t('Отмена')}</button>
    <button type="submit" className="lr-primary" disabled={busy||!projectId}>{busy?t('Сохраняется…'):t('Добавить расходы')}</button>
   </footer>
  </form>
 </Dialog>
}
