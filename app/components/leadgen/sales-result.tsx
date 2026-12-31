'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { useI18n } from '../i18n'
import { jsonBody } from '../api'
import { amountToMinor, grossMargin } from '../../lib/sales-amounts'
import { salesText } from './sales-text'
import { Alert, Busy, Field, date } from './ui'
import type { Api, Lead } from './types'
import {SoldControl} from './sold-control'
import {aduPartnerDesk} from '../../lib/adu-partner'
import {garageDesk} from '../../lib/garage-visit'

const stages=['unknown','scheduled','held','no_show','cancelled'] as const
type Stage=typeof stages[number]
const amountFields=['quoteMinor','estimateCostMinor','collectedMinor','finalPriceMinor','actualCostMinor'] as const
type AmountField=typeof amountFields[number]
type Result={meeting:Stage;feedback:string;currency:'USD';revision:number;updatedAt:string|null}&Record<AmountField,number|null>
type Draft={meeting:Stage;feedback:string}&Record<AmountField,string>
const labels={quoteMinor:'quote',estimateCostMinor:'estimateCost',collectedMinor:'collected',finalPriceMinor:'finalPrice',actualCostMinor:'actualCost'} as const
function toDraft(value:Result):Draft {
 const money=(key:AmountField)=>value[key]===null?'':(value[key]!/100).toFixed(2)
 return {meeting:value.meeting,feedback:value.feedback,quoteMinor:money('quoteMinor'),estimateCostMinor:money('estimateCostMinor'),
  collectedMinor:money('collectedMinor'),finalPriceMinor:money('finalPriceMinor'),actualCostMinor:money('actualCostMinor')}
}
type Props={lead:Lead;admin:boolean;onChanged:()=>void;apiClient:Api; url:string; active:boolean; onDirty:(value:boolean)=>void; onBusy:(value:boolean)=>void}
export function SalesResult({lead,admin,onChanged,apiClient,url,active,onDirty,onBusy}:Props) {
 const {locale}=useI18n(), t=salesText[locale]
 const [record,setRecord]=useState<Result|null>(null),[draft,setDraft]=useState<Draft|null>(null)
 const [error,setError]=useState<'unavailable'|'denied'|'conflict'|'invalid'|null>(null),[notice,setNotice]=useState(false)
 const [busy,setBusy]=useState(false),[retry,setRetry]=useState(0),[dirty,setDirty]=useState(false)
 useEffect(()=>{
  if(!active||record)return
  const controller=new AbortController()
  apiClient<Result>(url,{signal:controller.signal}).then(v=>{if(!controller.signal.aborted){setRecord(v);setDraft(toDraft(v));setError(null)}})
    .catch(e=>{if(!controller.signal.aborted)setError([401,403,404].includes(e?.status)?'denied':'unavailable')})
  return()=>controller.abort()
 },[active,url,apiClient,record,retry])
 const setValue=(key:keyof Draft,value:string)=>{if(draft){setDraft({...draft,[key]:value});setDirty(true);onDirty(true);setNotice(false)}}
 function reload() {
  if(dirty&&!window.confirm(t.discard))return
  setRecord(null);setDraft(null);setError(null);setDirty(false);onDirty(false);setNotice(false);setRetry(v=>v+1)
 }
 async function save(event:FormEvent<HTMLFormElement>) {
  event.preventDefault()
  if(!record||!draft||busy)return
  const amounts={} as Record<AmountField,number|null>
  try{for(const key of amountFields)amounts[key]=amountToMinor(draft[key])}catch{setError('invalid');return}
  setBusy(true);onBusy(true);setError(null);setNotice(false)
  try{
   const updated=await apiClient<Result>(url,{method:'PUT',...jsonBody({revision:record.revision,meeting:draft.meeting,
    feedback:draft.feedback,currency:'USD',...amounts})})
   setRecord(updated);setDraft(toDraft(updated));setDirty(false);onDirty(false);setNotice(true);onChanged()
  }catch(e){const status=(e as {status?:number}).status
   if(status&&[401,403,404].includes(status)){setRecord(null);setDraft(null);setDirty(false);onDirty(false);setError('denied')}
   else setError(status===409?'conflict':status===422?'invalid':'unavailable')
  }finally{setBusy(false);onBusy(false)}
 }
 function margin(price:AmountField,cost:AmountField) {
  if(!draft)return t.incomplete
  try{
   const value=grossMargin(amountToMinor(draft[price]),amountToMinor(draft[cost]))
   if(!value)return t.incomplete
   const money=new Intl.NumberFormat(locale,{style:'currency',currency:'USD',currencyDisplay:'code'}).format(value.minor/100)
   const percentage=value.basisPoints===null?'':new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:2}).format(value.basisPoints/10000)
   return percentage?money+' · '+percentage:money
  }catch{return t.invalid}
 }
 const field=(key:AmountField)=><Field label={t[labels[key]]} hint={key==='collectedMinor'?t.collectedHint:undefined}>
  <input dir="ltr" inputMode="decimal" autoComplete="off" maxLength={16} value={draft?.[key]??''} disabled={busy||!!lead.soldAt&&key==='finalPriceMinor'} onChange={e=>setValue(key,e.target.value)}/></Field>
 return <section hidden={!active}>
  {record&&active&&[aduPartnerDesk,garageDesk].includes(lead.projectId)&&lead.qualityReason!=='review_required'&&
    <SoldControl admin={admin} apiClient={apiClient} url={url.replace(/sales-result$/,'sold')} leadRevision={lead.revision}
      resultRevision={record.revision} locked={busy||dirty} onBusy={onBusy} onSaved={()=>{
        setDraft(null);setRecord(null);setNotice(false);onChanged()
      }}/>}

  {error&&<Alert error>{t[error]} {error!=='invalid'&&<button type="button" className="lg-inline-button" onClick={reload}>{t.reload}</button>}</Alert>}
  {!draft||!record?(!error&&active?<Busy/>:null):<form onSubmit={save} className="lg-form-body">
   <Field label={t.meeting}><select aria-label={t.meeting} value={draft.meeting} disabled={busy||!!lead.soldAt} onChange={e=>setValue('meeting',e.target.value)}>{stages.map(s=><option key={s} value={s}>{t[s]}</option>)}</select></Field>
   <Field label={t.feedback}><textarea value={draft.feedback} maxLength={3000} rows={3} disabled={busy} onChange={e=>setValue('feedback',e.target.value)}/></Field>
   {admin&&<><div className="lg-form-grid">{field('quoteMinor')}{field('estimateCostMinor')}</div>
   <p>{t.projected} · <output>{margin('quoteMinor','estimateCostMinor')}</output></p>
   {field('collectedMinor')}
   <details className="lg-sales-amounts"><summary>{t.actual}</summary><div className="lg-form-grid">{field('finalPriceMinor')}{field('actualCostMinor')}</div><p>{t.finalMargin} · <output>{margin('finalPriceMinor','actualCostMinor')}</output></p></details></>}
   {notice&&<Alert>{t.saved}</Alert>}{record.updatedAt&&<small>{t.updated} · {date(record.updatedAt)}</small>}
   <button type="submit" className="lr-primary" disabled={busy||!dirty}>{t.save}</button>
  </form>}
 </section>
}
