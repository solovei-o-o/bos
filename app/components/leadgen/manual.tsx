import {usePrepared} from '../team/messenger-state'
import { tr } from '../i18n/core'
import { useI18n } from '../i18n'
import { useEffect, useId, useRef, useState } from 'react'
import { jsonBody } from '../api'
import { adminBase, errorText, invalidInboundPhone } from './api'
import { createLeadgenFormDraft } from './submission'
import type { Api, Lead, Snapshot } from './types'
import { Alert, Dialog, Field } from './ui'

const inboundCopy = {
 uk:{help:'Запишіть дані абонента й відкрийте заявку для кваліфікації.',zip:'ZIP-код (необов’язково)',note:'Нотатки до дзвінка (необов’язково)',consent:'Абонент погодився на зв’язок щодо цієї заявки.',phoneError:'Введіть дійсний номер телефону США.'},
 en:{help:'Log an inbound caller and open their lead to continue qualification.',zip:'ZIP code (optional)',note:'Call notes (optional)',consent:'The caller agreed to be contacted about this request.',phoneError:'Enter a valid US phone number.'},
 ru:{help:'Запишите данные звонящего и откройте заявку для квалификации.',zip:'ZIP-код (необязательно)',note:'Заметки о звонке (необязательно)',consent:'Звонящий согласился на связь по этой заявке.',phoneError:'Введите действительный номер телефона США.'},
 he:{help:'שמרו את פרטי המתקשר ופתחו את הליד כדי להמשיך בסיווג.',zip:'מיקוד (אופציונלי)',note:'הערות שיחה (אופציונלי)',consent:'המתקשר הסכים שייצרו איתו קשר בנוגע לפנייה זו.',phoneError:'יש להזין מספר טלפון תקין בארה״ב.'},
}

type Props = {
 data:Snapshot
 apiClient:Api
 projectId:string
 inbound?:{phone:string;projectId?:string}
 onClose:()=>void
 onSaved:(id:string)=>Promise<void>
}

export function ManualLeadDialog({data,apiClient,projectId,inbound,onClose,onSaved}: Props) {
 const copy=inboundCopy[useI18n().locale]
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const prepared=usePrepared('leads')
 const brief=inbound?undefined:prepared
 const [dirty,setDirty]=useState(!!brief),[discard,setDiscard]=useState(false)
 const phoneField=useRef<HTMLInputElement>(null),phoneErrorId=useId()
 const invalidPhone=error===invalidInboundPhone
 useEffect(()=>{if(invalidPhone&&!busy)phoneField.current?.focus()},[invalidPhone,busy])
 const discardRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(discard){discardRef.current?.scrollIntoView({block:'nearest'});discardRef.current?.focus({preventScroll:true})}},[discard])
 const close=()=>{if(busy)return;if(dirty)setDiscard(true);else onClose()}
 useEffect(()=>{if(!dirty)return;const prevent=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent)},[dirty])
 const draft=useRef(createLeadgenFormDraft())
 const sources=data.sources.filter(source=>source.active&&(!projectId||source.projectId===projectId))
 const desks=data.projects.filter(project=>project.active)
 const incomingDesk=desks.find(desk=>desk.id===inbound?.projectId)
 const defaultDesk=incomingDesk?.id ?? (desks.some(desk=>desk.id===projectId)?projectId:desks.length===1?desks[0].id:'')

 async function save(event:React.FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form=new FormData(event.currentTarget),get=(key:string)=>String(form.get(key)||'')
  const fields={
   firstName:get('firstName'),lastName:get('lastName'),phone:get('phone'),...(get('email')?{email:get('email')}:{}),
   zip:get('zip'),address:get('address'),contactAllowed:form.get('consent')==='on',
  }
  const payload=draft.current.prepare(inbound
   ? {...fields,projectId:incomingDesk?.id??get('projectId'),note:get('note')}
   : {...fields,sourceId:get('sourceId'),campaign:get('campaign'),creative:get('creative'),subid:get('subid'),isTest:form.get('isTest')==='on',measurementConsent:false},
   ()=>({}))
  setBusy(true);setError('')
  try {
   const result=await apiClient<{lead:Lead}>(adminBase+'/leads/'+(inbound?'inbound':'manual'),{method:'POST',...jsonBody(payload)})
   await onSaved(result.lead.id)
  } catch(cause) { setError(errorText(cause)) }
  finally { setBusy(false) }
 }
 return <Dialog title={tr('Добавить лид')} onClose={close}>
  <form onSubmit={save} onChangeCapture={()=>setDirty(true)}>
   <div className="lg-form-body">
    {error&&!invalidPhone&&<Alert error>{tr(error)}</Alert>}
    {discard&&<div className="lg-draft-guard" ref={discardRef} tabIndex={-1} role="alert">
     <strong>{tr('Есть несохранённые изменения')}</strong>
     <p>{tr('Сохраните текущую форму или явно отмените ввод перед переходом.')}</p>
     <div><button type="button" className="lr-primary" onClick={()=>setDiscard(false)}>{tr('Вернуться к форме')}</button>
      <button type="button" className="lr-secondary" onClick={onClose}>{tr('Отменить ввод и продолжить')}</button></div>
    </div>}
    <p className="lg-help">{inbound?copy.help:tr('Заявка сохранится на сервере. Телефон, дубли и ZIP проверяются по правилам проекта.')}</p>
    {inbound?<Field label={tr('Деск')}>
     <select name="projectId" defaultValue={defaultDesk} required disabled={busy||Boolean(incomingDesk)}>
      <option value="">{tr('Выберите проект')}</option>
      {desks.map(desk=><option key={desk.id} value={desk.id}>{desk.name}</option>)}
     </select>
    </Field>:<Field label={tr('Источник')}>
     <select name="sourceId" defaultValue={sources.length===1?sources[0].id:''} required disabled={busy}>
      <option value="">{tr('Выберите источник')}</option>
      {sources.map(source=><option key={source.id} value={source.id}>{source.name} · {data.projects.find(project=>project.id===source.projectId)?.name}</option>)}
     </select>
    </Field>}
    <div className="lg-form-grid">
     <Field label={tr('Имя')}><input name="firstName" defaultValue={inbound?undefined:brief?.firstName} autoFocus autoComplete="given-name" required maxLength={80} disabled={busy}/></Field>
     <Field label={tr('Фамилия')}><input name="lastName" defaultValue={inbound?undefined:brief?.lastName} autoComplete="family-name" maxLength={80} disabled={busy}/></Field>
    </div>
    <Field label={tr('Телефон в США')}><input ref={phoneField} name="phone" aria-invalid={invalidPhone||undefined} aria-describedby={invalidPhone?phoneErrorId:undefined} onChange={()=>{if(invalidPhone)setError('')}} type="tel" autoComplete="tel" required maxLength={40} placeholder="+1 213 555 0100" defaultValue={inbound?.phone??brief?.phone} disabled={busy}/></Field>
    {invalidPhone&&<div id={phoneErrorId}><Alert error>{tr(error)}</Alert></div>}
    <Field label="Email"><input name="email" defaultValue={inbound?undefined:brief?.email} type="email" autoComplete="email" disabled={busy}/></Field>
    <Field label={inbound?copy.zip:tr('ZIP-код объекта')}><input name="zip" defaultValue={inbound?undefined:brief?.zip} inputMode="numeric" pattern="[0-9]{5}" maxLength={5} autoComplete="postal-code" required={!inbound} disabled={busy}/></Field>
    <Field label={tr('Адрес объекта')}><input name="address" autoComplete="street-address" maxLength={500} disabled={busy}/></Field>
    {inbound?<Field label={copy.note}><textarea name="note" rows={3} maxLength={2000} disabled={busy}/></Field>:<>
     <details className="lg-attribution"><summary>{tr('Атрибуция трафика (необязательно)')}</summary>
      <div className="lg-form-grid">
       <Field label={tr('Кампания')}><input name="campaign" maxLength={200} disabled={busy}/></Field>
       <Field label={tr('Креатив')}><input name="creative" maxLength={200} disabled={busy}/></Field>
      </div><Field label="SubID"><input name="subid" maxLength={200} disabled={busy}/></Field>
     </details>
     <label className="lg-checkbox"><input type="checkbox" name="isTest" disabled={busy}/>{tr('Тестовая заявка')}</label>
    </>}
    <label className="lg-checkbox"><input type="checkbox" name="consent" required={!inbound} disabled={busy}/>
     <span>{inbound?copy.consent:tr('Подтверждаю согласие человека на контакт по заявке и обработку данных исполнителем.')}</span>
    </label>
    {!inbound&&<p className="lg-help">{tr('Рекламное измерение и внешние отправки отключены.')}</p>}
   </div>
   <footer className="lg-form-footer">
    <button className="lr-secondary" type="button" disabled={busy} onClick={close}>{tr('Отмена')}</button>
    <button className="lr-primary" type="submit" disabled={busy||(inbound?!desks.length:!sources.length)}>{tr(busy?'Сохраняется…':'Сохранить лид')}</button>
   </footer>
  </form>
 </Dialog>
}
