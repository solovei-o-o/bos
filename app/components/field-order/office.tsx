'use client'
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react'
import {api,jsonBody} from '../api'
import {useI18n} from '../i18n'
import {hasContactBasis} from '../leadgen/contact'
import {Alert,Field} from '../leadgen/ui'
import type {OpsLead} from '../operations/types'
import type {SharedComment} from '../../lib/lead-comments'
import {SharedComments} from '../leadgen/shared-comments'
import {GarageEditor} from './garage-editor'
import {garageDesk,isGarageProject,garageWallTimes,garageZone,missingGarageFields} from '../../lib/garage-visit'
import {garageVisitDefaults} from '../../lib/field-order'
import {VisitEditor,missingVisitFields} from './visit-editor'
import {VisitTicket} from './ticket'
import {assembledTicket,fieldTimeUtc,normalizeWorkerPhone,type VisitDetails,type WorkerTicket} from '../../lib/field-order'
import './order.css'

type Job={jobId:string;status:string;assignee:string;report:string;ticket:WorkerTicket;linkRevision:number;expiresAt:string|null;linkActive:boolean;whatsappState:string|null}
type Draft={name:string;phone:string;details:VisitDetails;revision:number}
type Desk={job:Job|null;draft:Draft|null;sharedComments:SharedComment[];workers:{id:string;name:string}[];whatsappReady:boolean;whatsappTicket:boolean}
type ShareResult={job:Job;url?:string;whatsapp?:string|null}
const endpoint='/api/core/worker-handoff'
const say=(cause:unknown)=>cause instanceof Error?cause.message:'Не удалось сохранить.'

export function WorkOrderDesk({lead,project,onDirty}:{lead:OpsLead;project:string;onDirty?:(dirty:boolean)=>void}){
  const {t}=useI18n()
  const [desk,setDesk]=useState<Desk|null>(null),[choice,setChoice]=useState(''),[error,setError]=useState(''),[note,setNote]=useState('')
  const [working,setWorking]=useState(false),[url,setUrl]=useState(''),[send,setSend]=useState(false)
  const locked=useRef(false),receipt=useRef({key:'',id:''})
  const issuedRevision=useRef<number|null>(null),editedRevision=useRef<number|null>(null)
  const [edits,setEdits]=useState<VisitDetails|null>(null),[editOpen,setEditOpen]=useState(false)
  const requests=useRef(0)
  const load=useCallback((signal?:AbortSignal)=>{
    const id=++requests.current
    return api<Desk>(endpoint+'?'+new URLSearchParams({leadId:lead.id}),{signal}).then(data=>{
      if(!signal?.aborted&&id===requests.current){
        if(!data.job?.linkActive||data.job.linkRevision!==issuedRevision.current)setUrl('')
        setDesk(data);setChoice(current=>current==='external'||data.workers.some(w=>w.id===current)?current:data.workers.length===1?data.workers[0].id:data.workers.length===0?'external':'')
      }
      return data
    })
  },[lead.id])
  const latestComment=lead.comments?.at(-1)?.id
  useEffect(()=>{
    const c=new AbortController()
    void load(c.signal).catch(e=>{
      if(c.signal.aborted)return
      if([401,403,404].includes(Number(e?.status))){setDesk(null);setUrl('');setEdits(null)}
      setError(say(e))
    })
    return()=>c.abort()
  },[load,lead.revision,latestComment])
  const previewAllowed=lead.qualityStatus==='valid'&&hasContactBasis(lead)&&!lead.isDuplicate&&lead.confirmationStatus!=='rejected'
  const draft=previewAllowed?desk?.draft:null
  const garageProject=isGarageProject(project)
  const copyOnly=lead.projectId===garageDesk
  const details=edits||draft?.details
  const job=desk?.job
  const garage=draft&&details&&garageProject?garageVisitDefaults(draft.name,draft.phone,details):null
  const garageMissing=garage&&details?missingGarageFields(garage,details.address,details.company,details.notes):[]
  if(garage&&details&&!details.workType.trim())garageMissing.push(t('Вид работ'))
  function replaceDetails(value:VisitDetails){
    if(editedRevision.current===null)editedRevision.current=draft?.revision??null
    setEdits(value);onDirty?.(true)
  }
  function change(key:keyof VisitDetails,value:string){
    if(details)replaceDetails({...details,[key]:value})
  }
  async function saveDraft(){
    if(!edits)return true
    if(!draft||locked.current)return false
    locked.current=true;setWorking(true);setError('')
    try{
      const saved=await api<Pick<Draft,'revision'|'details'>>(endpoint,{method:'PUT',...jsonBody({leadId:lead.id,revision:editedRevision.current??draft.revision,details:edits})})
      setDesk(current=>current?.draft?{...current,draft:{...current.draft,...saved}}:current)
      editedRevision.current=null;setEdits(null);onDirty?.(false);setNote('Данные выезда сохранены.');return true
    }catch(e){setError(say(e));return false}
    finally{locked.current=false;setWorking(false)}
  }
  const allowed=!copyOnly&&previewAllowed&&lead.confirmationStatus==='confirmed'&&!lead.isTest
  function setResult(r:ShareResult){
    issuedRevision.current=r.url?r.job.linkRevision:null
    setDesk(current=>current?{...current,job:r.job}:current);setUrl(r.url||'')
    setNote(r.whatsapp==='accepted'?'WhatsApp принял сообщение.':r.whatsapp==='failed'?'WhatsApp отклонил отправку. Скопируйте ссылку.':r.whatsapp==='unknown'?'Доставка не подтверждена. Проверьте WhatsApp перед повтором.':r.url?'Ссылка готова. Передайте её исполнителю.':'Ссылка отозвана.')
  }
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const element=e.currentTarget;if(!desk||locked.current||!allowed||(!job&&!choice))return
    const form=new FormData(e.currentTarget),val=(name:string)=>String(form.get(name)||'').trim()
    locked.current=true;setWorking(true);setError('');setNote('')
    try{
      const phone=send?normalizeWorkerPhone(val('recipientPhone')):null
      if(send&&!phone)throw Error('Введите номер WhatsApp с плюсом и кодом страны.')
      let target=job
      if(!target){
        if(!draft||!details)throw Error('Не удалось загрузить созданную заявку.')
        if(garageMissing.length)throw Error('Проверьте обязательные поля выезда.')
        const prepared=garage?{...details,...garageWallTimes(garage),timeZone:garageZone}:details
        const {company,pdl,workType,timeZone,description,address}=prepared
        const notes=details.notes
        const startsAt=fieldTimeUtc(prepared.start,timeZone),endsAt=fieldTimeUtc(prepared.end,timeZone)
        const missing=missingVisitFields(prepared)
        if(missing.length||!startsAt||!endsAt) {
          setEditOpen(true)
          requestAnimationFrame(()=>element.querySelector<HTMLElement>('[name="'+missing[0]+'"]')?.focus())
          throw Error('Заполните данные выезда и согласованное время.')
        }
        const payload={leadId:lead.id,revision:lead.revision,draftRevision:editedRevision.current??draft.revision,...(choice==='external'?{externalWorkerName:val('assignee')}:{workerId:choice}),
          title:description,location:address,order:{company,pdl,workType,notes,timeZone,startsAt,endsAt,...(garage?{garage}:{})}}
        const key=JSON.stringify(payload)
        if(receipt.current.key!==key)receipt.current={key,id:crypto.randomUUID()}
        await api('/api/leadgen/ops/dispatch',{method:'POST',...jsonBody({...payload,requestId:receipt.current.id})})
        editedRevision.current=null;setEdits(null);onDirty?.(false);target=(await load()).job
        if(!target)throw Error('Не удалось загрузить созданную заявку.')
        if(target.linkRevision>0){setNote('Заявка уже создана.');return}
      }
      if(target.linkActive&&!window.confirm(t('Заменить действующую ссылку? Предыдущая ссылка перестанет работать.')))return
      setResult(await api<ShareResult>(endpoint,{method:'POST',...jsonBody({jobId:target.jobId,action:'issue',revision:target.linkRevision,
        ...(send?{whatsapp:{phone,optIn:form.get('optIn')==='on'}}:{})})}))
      if(!job&&!send)setNote('Выезд назначен. Ссылка для исполнителя готова.')
      setSend(false)
    }catch(cause){setError(say(cause));void load().catch(()=>{})}finally{locked.current=false;setWorking(false)}
  }
  async function revoke(){
    if(!job||locked.current||!window.confirm(t('Отозвать ссылку исполнителя?')))return
    locked.current=true;setWorking(true);setError('')
    try{setResult(await api<ShareResult>(endpoint,{method:'POST',...jsonBody({jobId:job.jobId,revision:job.linkRevision,action:'revoke'})}))}
    catch(cause){setError(say(cause));void load().catch(()=>{})}finally{locked.current=false;setWorking(false)}
  }
  async function copy(text:string){
    try{await navigator.clipboard.writeText(text);setNote('Скопировано.')}catch{setNote('Выделите текст и скопируйте вручную.')}
  }
  async function shareInWhatsApp(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!job||!url||locked.current)return
    const form=new FormData(e.currentTarget)
    locked.current=true;setWorking(true);setError('')
    try{
      const phone=normalizeWorkerPhone(String(form.get('phone')||''))
      if(!phone)throw Error('Введите номер WhatsApp с плюсом и кодом страны.')
      const prepared=await api<{url:string}>(endpoint,{method:'POST',...jsonBody({action:'prepare_whatsapp',jobId:job.jobId,revision:job.linkRevision,
        token:new URL(url).hash.slice(1),whatsapp:{phone,optIn:form.get('optIn')==='on'}})})
      window.location.assign(prepared.url)
    }catch(cause){
      setError(say(cause))
      if([401,403,404,409].includes((cause as {status?:number})?.status||0))setUrl('')
      void load().catch(()=>{})
    }finally{locked.current=false;setWorking(false)}
  }
  const sendOptions=<>
        {desk?.whatsappReady&&<label><input type="checkbox" checked={send} onChange={e=>setSend(e.target.checked)}/> {t(desk.whatsappTicket?'Автоматически отправить заявку и ссылку в WhatsApp':'Автоматически отправить ссылку в WhatsApp')}</label>}
        {send&&<><Field label={t('WhatsApp исполнителя с кодом страны')}><input type="tel" name="recipientPhone" dir="ltr" maxLength={40} required placeholder="+1…"/></Field>
        <label><input name="optIn" type="checkbox" required/> {t('Исполнитель согласился получать заявки на этот номер.')}</label></>}
      </>
  return <section className="wo-desk">
    {error&&<Alert error>{t(error)}</Alert>}{note&&<p role="status">{t(note)}</p>}
    {!desk?(error?<button className="lr-secondary" onClick={()=>void load().then(()=>setError('')).catch(e=>setError(say(e)))}>{t('Обновить')}</button>:<p role="status">{t('Загрузка…')}</p>):null}
    {draft&&details&&<VisitTicket title={t('Заявка на выезд')} ticket={assembledTicket(draft.name,draft.phone,garage?{...details,...garageWallTimes(garage),timeZone:garageZone,garage}:details)}
      onCopyDraft={garage&&edits?saveDraft:undefined} comments={desk?.sharedComments}>
      <form className="wo-form wo-create" onSubmit={submit}><fieldset disabled={working}>
        {garage?<><GarageEditor visit={garage} details={details} update={replaceDetails}/>
          {!copyOnly&&garageMissing.length>0&&<small>{t('Заполните для назначения выезда')}: {garageMissing.join(', ')}</small>}</>:<VisitEditor details={details} initial={draft.details} expanded={editOpen} setExpanded={setEditOpen} change={change}/> }
        {edits&&<div className="wo-draft-actions"><button type="button" className="lg-inline-button" onClick={()=>void saveDraft()}>{t('Сохранить черновик')}</button>
          <button type="button" className="lg-inline-button" onClick={()=>{setEdits(null);editedRevision.current=null;onDirty?.(false);setError('')}}>{t('Отменить изменения')}</button></div>}
        {allowed&&desk&&<div className="wo-dispatch">
          <Field label={t('Исполнитель')}><select name="workerId" required value={choice} onChange={e=>{setChoice(e.target.value);onDirty?.(true)}}><option value="">{t('Выберите исполнителя')}</option>
            {desk.workers.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}<option value="external">{t('Внешний исполнитель')}</option></select></Field>
          {choice==='external'&&<Field label={t('Имя исполнителя или подрядчика')}><input name="assignee" required maxLength={120}/></Field>}
          {sendOptions}
          <button type="submit" className="lr-primary" disabled={garageMissing.length>0}>{t('Назначить выезд')}</button>
        </div>}
      </fieldset></form>
    </VisitTicket>}
    {draft&&<SharedComments items={desk?.sharedComments}/>}
    {desk&&(!allowed&&!job&&!copyOnly?<p>{t(lead.isTest?'Учебная заявка. Можно скопировать данные без выдачи ссылки.':hasContactBasis(lead)?'Для передачи исполнителю подтвердите заявку.':'Сначала подтвердите квалификацию и согласие лида.')}</p>:<>
      {job&&<>{previewAllowed&&<><VisitTicket title={[t('Заявка исполнителю'),job.assignee].filter(Boolean).join(' · ')} ticket={job.ticket} comments={desk.sharedComments}/><SharedComments items={desk.sharedComments}/></>}
        <p>{t('Статус')}: {t(job.status==='completed'?'Завершена':job.status==='assigned'?'Назначена':'В работе')}{job.report?' · '+job.report:''}</p>
      </>}
      {job&&job.status!=='completed'&&allowed&&<form className="wo-form" onSubmit={submit}><fieldset disabled={working}>
        {sendOptions}
        <button type="submit" className="lr-secondary">{t(job.linkActive?'Выпустить новую ссылку':'Выдать ссылку')}</button>
        </fieldset></form>}
      {job?.whatsappState&&<p role="status">{t(job.whatsappState==='accepted'?'WhatsApp принял сообщение.':job.whatsappState==='failed'?'WhatsApp отклонил отправку. Скопируйте ссылку.':'Доставка не подтверждена. Проверьте WhatsApp перед повтором.')}</p>}
      {job?.linkActive&&<p>{t('Ссылка действует до')} {new Date(job.expiresAt!).toLocaleString()} · <button type="button" className="lr-secondary" disabled={working} onClick={()=>void revoke()}>{t('Отозвать ссылку')}</button></p>}
      {job?.linkActive&&job.status!=='completed'&&url&&<div className="wo-share">
        <Field label={t('Личная ссылка исполнителя')}><input value={url} readOnly onFocus={e=>e.target.select()} dir="ltr"/></Field>
        <button type="button" className="lr-secondary" onClick={()=>void copy(url)}>{t('Скопировать ссылку')}</button>
        <form className="wo-form" onSubmit={shareInWhatsApp}><fieldset disabled={working}>
          <Field label={t('WhatsApp исполнителя с кодом страны')}><input name="phone" type="tel" dir="ltr" maxLength={40} placeholder="+1…" required/></Field>
          <label><input type="checkbox" name="optIn" required/> {t('Исполнитель согласился получать заявки на этот номер.')}</label>
          <button type="submit" className="lr-secondary">{t('Открыть заявку в WhatsApp')}</button>
          <small>{t('Проверьте получателя и текст заявки, затем нажмите «Отправить» в WhatsApp.')}</small>
        </fieldset></form>
      </div>}
    </>)}
  </section>
}
