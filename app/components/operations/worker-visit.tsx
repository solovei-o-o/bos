'use client'
import {LinkedTasks} from '../team/task-links'
import {ukText} from '../i18n/uk.ts'
import {useEffect,useRef,useState} from 'react'
import {CalendarDays,MapPin,Check} from 'lucide-react'
import type {Api} from '../leadgen/types'
import {useFieldText} from './field-copy'
import {useI18n} from '../i18n'
import {SharedComments} from '../leadgen/shared-comments'
import {VisitTicket} from '../field-order/ticket'
import {appointmentText,type WorkerTicket} from '../../lib/field-order'
import {garageWorkTypes} from '../../lib/garage-visit'
import type {SharedComment} from '../../lib/lead-comments'
import type {FieldJob} from './types'

type Visit={ticket:WorkerTicket;sharedComments:SharedComment[]}
type Props={apiClient:Api;job:FieldJob;project:string;busy:boolean;save:(path:string,data:Record<string,unknown>)=>Promise<boolean>;dirty:(id:string,value:boolean)=>void}
const statusLabels={assigned:'Новая заявка',in_progress:'В работе',completed:'Завершена'} as const

export function WorkerOrderStatus({status}: {status:FieldJob['status']}) {
 const t=useFieldText()
 return <span className="partner-order-status" data-state={status}>{t(statusLabels[status])}</span>
}

export function WorkerVisit({apiClient,job,project,busy,save,dirty}:Props){
 const {locale}=useI18n(),t=useFieldText(),card=useRef<HTMLElement>(null)
 const [retry,setRetry]=useState(0)
 const [details,setDetails]=useState<{key:string;visit?:Visit;restricted?:boolean}|null>(null)
 const [report,setReport]=useState('')
 const reportInput=useRef<HTMLTextAreaElement>(null)
 function changeReport(value:string){
  setReport(value)
  dirty('job-'+job.id,Boolean(value.trim()))
 }
 function discardReport(){
  if(pending.current||busy||!window.confirm(t('Удалить черновик отчёта?')))return
  changeReport('')
  reportInput.current?.focus()
 }
 const pending=useRef(false),receipt=useRef({key:'',id:''})
 const closed=job.status==='completed',assigned=job.status==='assigned'
 // Invalidate contact details immediately when a visit changes, while keeping
 // the user's unsaved report for this same job intact during a refresh.
 const request=JSON.stringify([job.id,job.revision,retry])
 const current=!closed&&details?.key===request?details:null
 const visit=current?.visit,restricted=current?.restricted,failure=!!current&&!visit&&!restricted
 useEffect(()=>{
  if(closed)return
  const controller=new AbortController()
  void apiClient<Visit>('/api/core/worker-assignment?'+new URLSearchParams({jobId:job.id}),{signal:controller.signal,cache:'no-store'})
    .then(visit=>{if(!controller.signal.aborted)setDetails({key:request,visit})})
    .catch((err:unknown)=>{
      if(!controller.signal.aborted)setDetails({key:request,restricted:[403,404].includes(Number((err as {status?:number})?.status))})
    })
  return()=>controller.abort()
 },[apiClient,job.id,request,closed])
 async function advance(){
  if(pending.current||busy||closed||(!assigned&&!report.trim()))return
  const payload={jobId:job.id,revision:job.revision,status:assigned?'in_progress':'completed',report:assigned?'':report.trim()}
  const key=JSON.stringify(payload)
  if(key!==receipt.current.key)receipt.current={key,id:crypto.randomUUID()}
  pending.current=true
  try{
   if(await save('/ops/field-report',{...payload,requestId:receipt.current.id})){
    dirty('job-'+job.id,false);if(assigned)requestAnimationFrame(()=>card.current?.scrollIntoView({block:'nearest'}))
   }
  }
  finally{pending.current=false}
 }
 const ticket=closed?undefined:visit?.ticket
 const example=job.leadId.startsWith('sales-practice/')
 const address=ticket?.address||job.location
 const when=ticket?.appointment||(job.order&&appointmentText(job.order))
 const notes=ticket?.notes||job.order?.notes
 const description=ticket?.description||job.title
 const customer=ticket?.name||((!!visit||closed||example)&&!restricted?job.customerName:undefined)
 const workType=ticket?.workType
 const workTypeLabel=garageWorkTypes.find(type=>type.value===workType)?.label
 return <article ref={card} id="partner-order-detail" tabIndex={-1} className="partner-order-detail" aria-labelledby="partner-order-name">
  <header className="partner-order-header">
   <div>
    <WorkerOrderStatus status={job.status}/>
    <h2 id="partner-order-name" dir="auto">{customer||job.title}</h2>
    <p dir="auto">{customer&&description?description:project}</p>
    {example&&<small>{{uk:ukText('Учебная заявка'), ru:'Учебная заявка',en:'Example work order',he:'הזמנה לדוגמה'}[locale]}</small>}
   </div>
   {assigned&&<button className="partner-button partner-primary wv-accept" disabled={busy} type="button" onClick={()=>void advance()}><Check size={17} aria-hidden="true"/>{t('Взять в работу')}</button>}
  </header>
  {!example&&<LinkedTasks kind="job" record={job.id}/>}
  <div className="partner-order-body">
   <dl className="partner-order-facts">
    {address&&<div><dt><MapPin size={16} aria-hidden="true"/>{t('Адрес объекта')}</dt><dd dir="auto">{address}</dd></div>}
    {when&&<div><dt><CalendarDays size={16} aria-hidden="true"/>{t('Время выезда')}</dt><dd dir="auto">{when}</dd></div>}
    {ticket?.customerNumber&&<div><dt>ID</dt><dd><bdi dir="ltr">#{ticket.customerNumber}</bdi></dd></div>}
    {ticket?.phone&&<div><dt>{t('Телефон')}</dt><dd><bdi dir="ltr">{ticket.phone}</bdi></dd></div>}
    {workType&&<div><dt>{t('Вид работ')}</dt><dd dir="auto">{workTypeLabel?t(workTypeLabel):workType}</dd></div>}
    {ticket?.company&&<div><dt>{t('Компания')}</dt><dd dir="auto">{ticket.company}</dd></div>}
   </dl>
   {restricted&&<p className="partner-order-message" role="status">{t('Менеджер уточняет заявку. Контакт откроется после подтверждения.')}</p>}
   {failure&&<div className="partner-order-message" role="status"><button className="partner-button" type="button" onClick={()=>setRetry(n=>n+1)}>{t('Повторить загрузку заявки')}</button></div>}
   {!closed&&!ticket&&!failure&&!restricted&&<p className="partner-order-message" role="status">{t('Загружаем данные…')}</p>}
   {notes&&<section className="partner-order-section"><h3>{t('Квалификация и заметки')}</h3><p dir="auto">{notes}</p></section>}
   <SharedComments items={visit?.sharedComments||job.sharedComments} initiallyOpen/>
   {ticket&&<VisitTicket showFields={false} ticket={ticket} comments={visit?.sharedComments}/>}
   {job.status==='in_progress'&&<form className="partner-order-section wv-report" onSubmit={e=>{e.preventDefault();void advance()}}>
    <label>{t('Отчёт о выполнении')}<textarea ref={reportInput} rows={4} required maxLength={2000} disabled={busy} value={report} onChange={e=>changeReport(e.target.value)}/></label>
    <div className="partner-report-actions">
     <button type="submit" className="partner-button partner-primary" disabled={busy||!report.trim()}>{t('Завершить и сохранить отчёт')}</button>
     {report.trim()&&<button type="button" className="partner-button" disabled={busy} onClick={discardReport}>{t('Отменить ввод')}</button>}
    </div>
   </form>}
   {closed&&job.report&&<section className="partner-order-section"><h3>{t('Отчёт о выполнении')}</h3><p dir="auto">{job.report}</p></section>}
  </div>
 </article>
}
