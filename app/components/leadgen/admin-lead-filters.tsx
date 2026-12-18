'use client'

import {ukCopy} from '../i18n/uk.ts'
import {ZipFilters} from './desk-outcomes'
import {aduPartnerDesk} from '../../lib/adu-partner'
import { RotateCcw, Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../i18n'
import type { Project, Snapshot } from './types'
import { Field } from './ui'

export const emptyLeadFilters = { status:'', quality:'', sourceId:'', assignee:'', recording:'', area:'', zipSort:'' }
export type LeadFilters = typeof emptyLeadFilters
type Props = {
  data: Snapshot & {testCount:number;telnyxIndex:boolean}
  projects: Pick<Project,'id'|'name'>[]
  projectId: string
  search: string
  queue: string
  details: LeadFilters
  total: number
  loading: boolean
  hasDateFilter: boolean
  onSearch: (value: string) => void
  onDesk: (value: string) => void
  onQueue: (value: string) => void
  onChange: (key: keyof LeadFilters, value: string) => void
  onReset: () => void
  children: ReactNode
}

export function AdminLeadFilters({data,projects,projectId,search,queue,details,total,loading,hasDateFilter,onSearch,onDesk,onQueue,onChange,onReset,children}: Props) {
  const {locale,t}=useI18n()
  const l=(en:string,ru:string,he:string)=>({uk:ukCopy(ru), en,ru,he})[locale]
  const active=Boolean(search||projectId||queue!=='all'||Object.values(details).some(Boolean)||hasDateFilter)
  const countForm=new Intl.PluralRules(locale).select(total)
  const leadNoun=l(total===1?'inquiry':'inquiries',countForm==='one'?'заявка':countForm==='few'?'заявки':'заявок','פניות')
  const sources=data.sources.filter(source=>!projectId||source.projectId===projectId)
  const deskNames=new Map(projects.map(project=>[project.id,project.name]))
  const sourceCounts=new Map<string,number>()
  for(const source of sources)sourceCounts.set(source.name,(sourceCounts.get(source.name)??0)+1)
  return <section className="admin-lead-filters admin-data-shell" aria-label={l('Lead filters','Фильтры лидов','סינון לידים')}>
    <header className="admin-section-toolbar">
      <label className="admin-search-field">
        <Search size={17} aria-hidden="true"/>
        <input aria-label={t('Поиск лида')} placeholder={l('ID, name, phone, ZIP, email or campaign','ID, имя, телефон, ZIP, email или кампания','מזהה, שם, טלפון, מיקוד, דוא״ל או קמפיין')}
          maxLength={150} value={search} onChange={event=>onSearch(event.target.value)}/>
      </label>
      <Field label={l('Lead queue','Очередь лидов','תור לידים')}><select value={queue} onChange={e=>onQueue(e.target.value)}>
        <option value="all">{t('Все лиды')}</option>
        <option value="cold">{l('Cold Leads · 14d+','Холодные лиды · 14+ дней','לידים קרים · 14+ ימים')}</option>
        <option value="real">{l('Exclude tests','Без тестовых','ללא בדיקות')}</option>
        <option value="first_call">{l('Awaiting first call','Без первого звонка','ממתינים לשיחה ראשונה')}</option>
        <option value="unassigned">{l('Unassigned leads','Без ответственного','ללא אחראי')}</option>
        <option value="awaiting">{t('В работе Confirmation')}</option>
        <option value="confirmed">{t('Подтверждённые')}</option>
        <option value="callback">{t('Перезвоны')}</option>
        <option value="duplicate">{t('Дубли')}</option>
        <option value="rejected">{t('Дубли и отказы')}</option>
        <option value="test">{t('Тестовые')}</option>
      </select></Field>
      <output aria-live="polite" aria-busy={loading}>{new Intl.NumberFormat(locale).format(total)} {leadNoun}
        {data.testCount>0 && <small> · {l('Tests','Тестовые','בדיקות')} {data.testCount}</small>}</output>
      {active && <button className="lr-secondary" type="button" onClick={onReset}><RotateCcw size={15} aria-hidden="true"/>{l('Reset filters','Сбросить фильтры','איפוס מסננים')}</button>}
    </header>
    <div className="admin-lead-filter-grid">
      <Field label={l('Desk','Деск','צוות')}><select value={projectId} onChange={e=>onDesk(e.target.value)}>
        <option value="">{l('All desks','Все дески','כל הצוותים')}</option>
        {projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}
      </select></Field>
      <ZipFilters coverage={!projectId||projectId===aduPartnerDesk} area={details.area} order={details.zipSort}
        onArea={v=>onChange('area',v)} onOrder={v=>onChange('zipSort',v)}/>
      <Field label={l('Qualification status','Статус квалификации','סטטוס סינון')}><select value={details.status} onChange={e=>onChange('status',e.target.value)}>
        <option value="">{l('All statuses','Все статусы','כל הסטטוסים')}</option>
        <option value="sold">Sold</option>
        <option value="new">{l('New','Новый','חדש')}</option>
        <option value="contacting">{t('В работе')}</option>
        <option value="no_answer">{t('Нет ответа')}</option>
        <option value="callback">{t('Перезвон')}</option>
        <option value="confirmed">{t('Подтверждён')}</option>
        <option value="rejected">{t('Отказ')}</option>
        <option value="bypassed">{l('Skipped qualification','Без квалификации','סינון שדולג')}</option>
      </select></Field>
      <Field label={l('Lead quality','Качество лида','איכות הליד')}><select value={details.quality} onChange={e=>onChange('quality',e.target.value)}>
        <option value="">{l('Any quality','Любое качество','כל רמות האיכות')}</option>
        <option value="valid">{l('Validated','Валидный','תקין')}</option>
        <option value="duplicate">{l('Duplicate','Дубль','כפול')}</option>
        <option value="invalid">{l('Invalid','Некорректный','שגוי')}</option>
        <option value="out_of_area">{l('Out of area','Вне зоны','מחוץ לאזור')}</option>
        <option value="rejected">{l('Rejected','Отклонён','נדחה')}</option>
      </select></Field>
      <Field label={l('Assignee','Ответственный','אחראי')}><select value={details.assignee} onChange={e=>onChange('assignee',e.target.value)}>
        <option value="">{l('All assignees','Все ответственные','כל האחראים')}</option>
        <option value="unassigned">{t('Не назначен')}</option>
        {data.operators?.map(operator=><option key={operator.id} value={operator.id}>{operator.name}</option>)}
      </select></Field>
      <Field label={l('Source','Источник','מקור')}><select value={details.sourceId} onChange={e=>onChange('sourceId',e.target.value)}>
        <option value="">{l('All sources','Все источники','כל המקורות')}</option>
        {sources.map(source=><option key={source.id} value={source.id}>{source.name}{(sourceCounts.get(source.name)??0)>1 && deskNames.get(source.projectId) ? ' · '+deskNames.get(source.projectId) : ''}</option>)}
      </select></Field>
      <Field label={l('Call evidence','Данные звонка','נתוני שיחה')}><select value={details.recording} onChange={e=>onChange('recording',e.target.value)}>
        <option value="">{l('Any','Любая','הכול')}</option>
        <option value="telnyx" disabled={!data.telnyxIndex}>{l('Telnyx recording ready','Telnyx · запись готова','Telnyx · הקלטה מוכנה')}</option>
        <option value="voicemom">{l('VoiceMOM answer verified','VoiceMOM · подтверждён ответ','VoiceMOM · מענה מאומת')}</option>
        <option value="with">{l('Either signal','Есть хотя бы один признак','לפחות אחד מהם')}</option>
        <option value="without" disabled={!data.telnyxIndex}>{l('Neither signal','Нет обоих признаков','אף אחד מהם')}</option>
      </select></Field>
    </div>
    {!loading&&!data.telnyxIndex&&<small role="status">{l('Telnyx data unavailable. Call filters only cover VoiceMOM.','Нет данных Telnyx. Фильтр звонков учитывает только VoiceMOM.','נתוני Telnyx חסרים. הסינון מבוסס רק על VoiceMOM.')}</small>}
    {details.recording&&<small>{l('Excludes tests. Open the lead to check playback. A VoiceMOM answer does not guarantee audio.','Тестовые лиды исключены. Проверьте воспроизведение в карточке. Ответ VoiceMOM не гарантирует наличие аудио.','ללא לידי בדיקה. בדקו את ההשמעה בכרטיס הליד. מענה ב־VoiceMOM אינו מבטיח הקלטה.')}</small>}
    {children}
  </section>
}
