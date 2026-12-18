'use client'
import {Database,ChevronDown} from 'lucide-react'
import {words} from '../../lib/journey'
import {recordUrl,type RecordSource} from '../../lib/record-source'
import type {Page,DeskScope} from '../../lib/team-navigation'
import type {Session} from '../leadgen/types'
import {usePhoneDock} from '../leadgen/call-window'
import {currentLocale} from '../i18n/core'
import {ui} from '../i18n/interface'

export type OtherRecords={session:null;scope?:never}|{session:Session;scope:DeskScope&{personal:boolean}}
export const recordPage=(p:Page)=>['admin','buyer','tech','operations','manager','owner'].includes(p.panel)&&p.id!=='assistant'
export function sourceName(source:RecordSource){
  const t=words(currentLocale())
  return source==='office'?t('Поточні дані','Текущие данные','Current records','רשומות שוטפות'):'Leadgen CRM'
}

export function RecordsFilter({source,onChange}:{source:RecordSource;onChange:(source:RecordSource)=>void}){
  const t=words(currentLocale())
  const label=t('Джерело записів','Источник записей','Record source','מקור הרשומות')
  return <label className="ym-records" title={label}>
    <Database size={14} aria-hidden/>
    <select value={source} aria-label={label} onChange={e=>onChange(e.target.value as RecordSource)}>
      <option value="office">{sourceName('office')}</option>
      <option value="crm">{sourceName('crm')}</option>
    </select>
    <ChevronDown size={14} aria-hidden/>
  </label>
}

export function RecordsMenu({source,page}:{source:RecordSource;page:Page}){
  const phone=usePhoneDock()
  const t=words(currentLocale())
  const change=(next:RecordSource)=>{
    if(next===source)return
    if(phone.busy){
      window.alert(t('Спочатку завершіть дзвінок і збережіть нотатку.','Сначала завершите звонок и сохраните заметку.',
        'Finish your call and save its note first.','תחילה יש לסיים את השיחה ולשמור את ההערה.'))
      return
    }
    // Never reuse a lead, buyer, campaign or project ID in a different database.
    // In-window navigation also runs the native unsaved changes guard.
    location.assign(recordUrl(page.href,next))
  }
  return <RecordsFilter source={source} onChange={change}/>
}
export function RecordError({retry,page}:{retry:()=>void;page:Page}){
  const t=words(currentLocale())
  return <section className="ym-card ym-stack" role="alert" data-record-error>
    <p>{t('Не вдалося підтвердити доступ до цих записів.','Не удалось подтвердить доступ к этим записям.',
      'We could not verify access to these records.','לא ניתן לאמת גישה לרשומות האלה.')}</p>
    <div className="ym-row"><button type="button" className="ym-btn" onClick={retry}>{ui('Оновити')}</button>
      <button type="button" className="ym-btn ym-primary" onClick={()=>location.replace(page.href)}>
        {t('До доступних записів','К доступным записям','Go to available records','לרשומות הזמינות')}</button></div>
  </section>
}
