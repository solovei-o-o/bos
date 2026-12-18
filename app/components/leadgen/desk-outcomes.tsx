'use client'
import {ukText} from '../i18n/uk'
import {useI18n} from '../i18n'
import type {Lead} from './types'
import './desk-outcomes.css'

function useWords(){
  const {locale}=useI18n()
  return (en:string,ru:string,he:string)=>locale==='uk'?ukText(ru):locale==='en'?en:locale==='ru'?ru:he
}

export function LeadMarkers({lead}:{lead:Lead}){
  const t=useWords()
  const area=lead.zipArea
  const zip=lead.deskZip||lead.zip
  const tag=area==='outside'?t('Outside area','Вне зоны','מחוץ לאזור'):area==='missing'?
    t('ZIP missing','Нет ZIP','חסר מיקוד'):area==='unavailable'?t('Check ZIP','Проверьте ZIP','בדיקת מיקוד'):area
  if(!lead.customerNumber&&!zip&&!area&&!lead.cold&&!lead.soldAt&&!lead.bookedBy)return null
  return <div className="ym-markers">
    {lead.customerNumber&&<bdi dir="ltr" className="ym-number" title={t('Customer ID','ID клиента','מזהה לקוח')}>#{lead.customerNumber}</bdi>}
    {!area&&zip&&<bdi dir="ltr" className="ym-zip-plain">ZIP {zip}</bdi>}
    {area&&<span className="ym-area" data-area={area}>{lead.deskZip&&<bdi>{lead.deskZip} · </bdi>}{tag}</span>}
    {lead.cold&&<span className="ym-cold">{t('No answer 14d+','Без ответа 14+ дней','ללא מענה 14+ ימים')}</span>}
    {(lead.creditedTo||lead.bookedBy)&&<span className={lead.soldAt?'ym-sale-credit':'ym-booked'}>
      {lead.soldAt?'Sold':t('Booked by','Встречу назначил','תיאום')} · <bdi>{lead.creditedTo||lead.bookedBy}</bdi>
    </span>}
  </div>
}
export function ZipFilters({area,order,onArea,onOrder,coverage=true}:{
  coverage?:boolean;
  area:string;order:string;onArea:(v:string)=>void;onOrder:(v:string)=>void
}){
  const t=useWords()
  return <>
    {coverage&&<label className="ym-zip-filter"><span>{t('Group B coverage','Зона Group B','אזור Group B')}</span>
      <select value={area} onChange={e=>onArea(e.currentTarget.value)}>
        <option value="">{t('All areas','Все зоны','כל האזורים')}</option>
        <option value="covered">{t('In area','В зоне','בתוך האזור')}</option>
        <option value="david">David</option>
        <option value="moran">Moran</option>
        <option value="outside">{t('Outside area','Вне зоны','מחוץ לאזור')}</option>
        <option value="missing">{t('ZIP missing','Нет ZIP','חסר מיקוד')}</option>
      </select>
    </label>}
    <label className="ym-zip-filter"><span>{t('Sort by ZIP','Сортировка ZIP','מיון מיקוד')}</span>
      <select value={order} onChange={e=>onOrder(e.currentTarget.value)}>
        <option value="">{t('Default','Обычный','סדר רגיל')}</option>
        <option value="asc">{t('Low to high','Сначала 0','מיקוד עולה')}</option>
        <option value="desc">{t('High to low','Сначала 9','מיקוד יורד')}</option>
      </select>
    </label>
  </>
}
