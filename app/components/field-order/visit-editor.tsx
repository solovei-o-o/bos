'use client'
import {useI18n} from '../i18n'
import {Field} from '../leadgen/ui'
import {fieldTimeUtc,hasVisitAddress,type VisitDetails} from '../../lib/field-order'

export function missingVisitFields(details:VisitDetails){
 const start=fieldTimeUtc(details.start,details.timeZone),end=fieldTimeUtc(details.end,details.timeZone)
 const missing:(keyof VisitDetails)[]=[]
 if(!hasVisitAddress(details.address))missing.push('address')
 if(!start)missing.push('start')
 if(!end||(start&&end<=start))missing.push('end')
 for(const key of ['company','description','workType'] as const)if(!details[key].trim())missing.push(key)
 return missing
}

type Props={details:VisitDetails;initial:VisitDetails;expanded:boolean;setExpanded:(value:boolean)=>void;change:(key:keyof VisitDetails,value:string)=>void}
export function VisitEditor({details,initial,expanded,setExpanded,change}:Props){
 const {t}=useI18n()
 const missing=missingVisitFields(initial)
 const visible=(key:keyof VisitDetails)=>expanded||missing.includes(key)
 const zones=['America/Los_Angeles','America/Denver','America/Chicago','America/New_York','America/Phoenix','Pacific/Honolulu','UTC']
 return <div className="wo-editor">
  {missing.length>0&&!expanded&&<p className="wo-editor-hint">{t('Дополните данные выезда')}</p>}
  {visible('address')&&<Field label={t('Адрес объекта')}><input name="address" required value={details.address} onChange={e=>change('address',e.target.value)} maxLength={500}/></Field>}
  {(visible('start')||visible('end'))&&<div><p className="wo-time-zone">{t('Часовой пояс объекта')} · <bdi>{details.timeZone}</bdi></p><div className="wo-window">
   <Field label={t('Начало выезда')}><input name="start" type="datetime-local" required value={details.start} onChange={e=>change('start',e.target.value)}/></Field>
   <Field label={t('Конец выезда')}><input name="end" type="datetime-local" min={details.start||undefined} required value={details.end} onChange={e=>change('end',e.target.value)}/></Field>
  </div></div>}
  {visible('description')&&<Field label={t('Описание заявки')}><input name="description" required value={details.description} onChange={e=>change('description',e.target.value)} maxLength={160}/></Field>}
  {visible('workType')&&<Field label={t('Вид работ (Occu)')}><input name="workType" required value={details.workType} onChange={e=>change('workType',e.target.value)} maxLength={160}/></Field>}
  {visible('company')&&<Field label={t('Название компании')}><input name="company" required autoComplete="off" placeholder={t('Введите название компании')} value={details.company} onChange={e=>change('company',e.target.value)} maxLength={160}/></Field>}
  {expanded&&<>
   <Field label={t('Часовой пояс объекта')}><select value={details.timeZone} onChange={e=>change('timeZone',e.target.value)}>{Array.from(new Set([...zones,details.timeZone])).map(z=><option key={z}>{z}</option>)}</select></Field>
   <Field label={t('Заметки для исполнителя')}><textarea value={details.notes} onChange={e=>change('notes',e.target.value)} maxLength={1500} rows={2}/></Field>
  </>}
  <button type="button" className="lg-inline-button wo-edit-toggle" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{t(expanded?'Свернуть поля':'Изменить данные выезда')}</button>
 </div>
}
