'use client'
import {GarageSchedule} from './garage-schedule'
import {Field} from '../leadgen/ui'
import {garageIssues, garageWorkTypes, garageWallTimes, garageZone, type GarageVisit} from '../../lib/garage-visit'
import type {VisitDetails} from '../../lib/field-order'
import {useI18n} from '../i18n'

export function GarageEditor({visit, details, update}: {
  visit: GarageVisit; details: VisitDetails; update: (next: VisitDetails) => void
}) {
  const {t} = useI18n()
  function change(patch: Partial<GarageVisit>, fields: Partial<VisitDetails> = {}) {
    const garage = {...visit, ...patch}
    update({...details, ...fields, ...garageWallTimes(garage), garage, timeZone: garageZone})
  }
  return <div className="wo-editor">
    <Field label={t('Имя и фамилия')}><input name="name" autoComplete="name" maxLength={160} value={visit.name} onChange={e=>change({name:e.target.value})}/></Field>
    <Field label={t('Телефон')}><input name="phone" type="tel" autoComplete="tel" dir="ltr" maxLength={40} value={visit.phone} onChange={e=>change({phone:e.target.value})}/></Field>
    <Field label={t('Полный адрес с ZIP')}><input name="address" maxLength={500} autoComplete="street-address" value={details.address} onChange={e=>change({}, {address:e.target.value})}/></Field>
    <GarageSchedule date={visit.date} window={visit.window} onDate={date=>change({date})} onWindow={window=>change({window})}/>
    <Field label={t('Название компании')}><input name="company" autoComplete="off" maxLength={160} value={details.company}
      placeholder={t('Введите название компании')} onChange={e=>change({}, {company:e.target.value})}/></Field>
    <Field label={t('Вид работ')}><select name="workType" value={details.workType} onChange={e=>change({}, {workType:e.target.value})}>
      <option value="">{t('Выберите вид работ')}</option>
      {details.workType && !garageWorkTypes.some(type=>type.value===details.workType) && <option>{details.workType}</option>}
      {garageWorkTypes.map(type=><option key={type.value} value={type.value}>{t(type.label)}</option>)}
    </select></Field>
    <div className="lg-field"><span>{t('Заметки для исполнителя')}</span><div className="wo-issue-buttons" role="group" aria-label={t('Причина обращения')}>
      {garageIssues.map(issue=><button type="button" key={issue} className="lr-secondary" aria-pressed={visit.issues.includes(issue)}
        onClick={()=>change({issues:visit.issues.includes(issue)?visit.issues.filter(i=>i!==issue):[...visit.issues,issue]})}>{issue}</button>)}</div>
      <textarea name="notes" aria-label={t('Слова клиента')} placeholder={t('Слова клиента')} value={details.notes} maxLength={1350} rows={3} onChange={e=>change({}, {notes:e.target.value})}/>
    </div>
  </div>
}
