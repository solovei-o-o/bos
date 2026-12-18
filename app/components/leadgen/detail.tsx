import {record as noteWork} from '../work-activity'
import {InquiryLink,ServiceFeed} from '../service/Signal'
import {LanguageContext} from '../service/common'
import {WorkMenuButton} from '../work-menu/context'
import {LinkedTasks} from '../team/task-links'
import {ukText} from '../i18n/uk.ts'
import {LeadMarkers} from './desk-outcomes'
import {LeadTelnyxHistory} from './lead-telnyx-history'
import {garageDesk,garageQualificationIsComplete, garageQualificationKey, isGarageProject} from '../../lib/garage-visit'
import {GarageQualificationForm, type GarageQualificationPatch} from './garage-qualification'
import {aduAppointmentKey, aduAppointmentStart, aduAppointmentZone, aduPartnerDesk} from '../../lib/adu-partner'
import {appointmentText} from '../../lib/field-order'
import {savedQualificationAnswers, savedQualificationComments} from '../../lib/lead-qualification'
import {AduAppointmentField, aduAppointmentInput} from './adu-appointment'
import {AduPartnerActions, useAduPartnerLabels, type AduPartnerControls} from './adu-partner-actions'
import {clientWall,nextWallDay} from '../../lib/callback-time'
import {CallbackField,CallbackTimes} from '../manager/callback-clock'
import './lead-page.css'
import { LeadQuestionnaire, canReadQuestionnaire } from './questionnaire'
import { LeadPhone } from './lead-phone'
import { isDeskSupervisor, managerCanWorkLead } from '../manager/desk-access'
import { LeadRecordings } from './lead-recordings'
import { recordingCopy } from './recording-copy'
import { WorkOrderDesk } from '../field-order/office'
import { SalesResult } from './sales-result'
import { salesText } from './sales-text'
import { tr } from '../i18n/core'
import { useI18n } from '../i18n'
import { lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ClipboardCheck, Copy, Globe2, Headphones, Phone, Send } from 'lucide-react'
import { jsonBody } from '../api'
import { errorText } from './api'
import {LeadCampaign} from '../corporate/campaign'
import {ClientLinkControl} from '../corporate/client-links'
import { hasContactBasis } from './contact'
import { ConsentWithdrawal } from './consent'
import { useVisiblePolling } from './polling'
import { InternalNotes } from './internalNotes'
import type { Api, Lead, Project, Session, Snapshot } from './types'
import { Alert, Badge, Busy, date, Dialog, Empty, Field, text } from './ui'

export type DetailTab='questionnaire'|'qualification'|'calls'|'deliveries'|'work-order'|'internal'|'sales'|'history'|'browser'|'greeting'
type QualificationSave = { status:string; answers:Record<string,unknown>; reason?:string; callbackAt?:string; revision:number };
function propertyAddress(lead:Lead) {
 const address=lead.address?.trim() || ''
 const zip=lead.zip?.trim()
 if(!zip || address.split(/[\s,]+/).includes(zip))return address || tr('Не указан')
 return address ? address+', '+zip : zip
}
type Props = { presentation?: 'dialog'|'page'; onSectionChange?: (tab:DetailTab)=>void; onOpenLead?: (id:string)=>void; leadHref?: (id:string)=>string; onDirtyChange?: (dirty:boolean)=>void; id: string; base: string; apiClient: Api; session: Session; snapshot: Snapshot; onClose: () => void; onChanged: () => Promise<void>; initialTab?:DetailTab; onNext?:()=>void; position?:{index:number;total:number} }
const CardClock=lazy(()=>import('../service/ClientClock').then(m=>({default:m.CardClock})))
const ClientWindow=lazy(()=>import('../service/CustomURL').then(m=>({default:m.ClientWindow})))
const RoutePreview=lazy(()=>import('./shift-route-preview').then(m=>({default:m.RoutePreview})))
export function LeadDetail({ id, base, apiClient, session, snapshot, onClose, onChanged, initialTab,onNext,position,presentation='dialog',onOpenLead,leadHref,onDirtyChange,onSectionChange }: Props) {
 const {locale}=useI18n()
 const service=useContext(ServiceFeed)
 const isPage = presentation==='page'

 const [lead, setLead] = useState<Lead | null>(null), [error, setError] = useState(''), [localTab, setLocalTab] = useState<DetailTab|undefined>(initialTab), [busy, setBusy] = useState(false), [notice, setNotice] = useState('')
 const selectedTab=onSectionChange?initialTab:localTab
 useEffect(()=>{
  if(!lead||lead.id!==id||!['owner','admin','sales_head','manager'].includes(session.appRole??''))return
  let sent=false
  const seen=()=>{if(!sent&&!document.hidden){sent=true;noteWork('lead.open')}}
  const delay=setTimeout(seen,130)
  document.addEventListener('visibilitychange',seen)
  return ()=>{clearTimeout(delay);document.removeEventListener('visibilitychange',seen)}
 },[id,lead?.id,session.appRole])
 const deskManager = Boolean(lead && managerCanWorkLead(session,lead))
 const adminReview = session.appRole==='owner'||session.appRole==='admin'
 const managesAssigned = Boolean(lead?.operatorId && deskManager)
 const aduPartnerLead = lead?.projectId===aduPartnerDesk && !lead.isTest
 const copyOnlyOrder=lead?.projectId===garageDesk
 const canHandleOrder = Boolean(lead && (session.appRole==='owner'||session.appRole==='admin'||managesAssigned))
 const reviewOnly = lead?.qualityReason === 'review_required'
 const confirmedForDispatch=Boolean(!aduPartnerLead&&!copyOnlyOrder&&canHandleOrder&&!reviewOnly&&lead?.confirmationStatus==='confirmed'&&lead.qualityStatus==='valid'&&!lead.isDuplicate&&!lead.isTest&&hasContactBasis(lead))
 const canEditTags = session.role === 'admin' || (session.appRole === 'manager' ? managesAssigned : session.role === 'operator' && !!session.userId && lead?.operatorId === session.userId)
 const canUseInternal = canEditTags || deskManager
 const questionnaireVisible = !!lead && canReadQuestionnaire(session,lead) && !!lead.questionnaire?.some(item=>item.answers.length>0)
 const project = snapshot.projects.find(p => p.id === lead?.projectId)
 const serviceForm = Boolean(lead && !lead.isTest && project && isGarageProject(project.name) &&
   ['manager','owner','admin'].includes(session.appRole ?? ''))
 const recordingRole = deskManager || session.appRole === 'owner' || session.appRole === 'admin'
 const canListen = Boolean(isPage && recordingRole && lead && !lead.isTest && /\b(?:adu|garage)\b/i.test(project?.name || ''))
 const canOperate = session.role === 'admin' || session.role === 'operator'
 const duplicate = lead?.isDuplicate || lead?.qualityStatus === 'duplicate'
 const canSeeSales=Boolean(lead&&!duplicate&&!lead.isTest&&lead.qualityStatus==='valid'&&canHandleOrder)
 const sections:{id:DetailTab;label:string}[]=[]
 if(!isPage&&questionnaireVisible)sections.push({id:'questionnaire',label:tr('Анкета клиента')})
 sections.push({id:'qualification',label:tr('Квалификация')})
 if(isPage&&questionnaireVisible)sections.push({id:'questionnaire',label:tr('Анкета клиента')})
 const commentCount=lead?.comments?.length?' ('+lead.comments.length+')':''
 if(isPage&&canUseInternal)sections.push({id:'internal',label:tr('Комментарии и теги')+commentCount})
 if(canOperate)sections.push({id:'calls',label:canListen ? tr('Звонки') : tr('Звонки ({0})',lead?.calls?.length||0)})
 if(!aduPartnerLead&&canHandleOrder&&!reviewOnly)sections.push({id:'work-order',label:tr(copyOnlyOrder?'Черновик выезда':'Заявка исполнителю')})
 sections.push({id:'deliveries',label:tr('Передача и обратная связь')})
 if(canSeeSales)sections.push({id:'sales',label:salesText[locale].title})
 const browserAllowed=!!(service&&lead&&!lead.isTest&&!reviewOnly&&!duplicate&&lead.qualityStatus==='valid'&&
   (session.appRole==='owner'||session.appRole==='manager'&&session.userId&&lead.operatorId===session.userId))
 if(browserAllowed)sections.push({id:'browser',label:'Custom URL'},{id:'greeting',label:{uk:'Привітання',ru:'Приветствие',en:'Welcome',he:'ברכה'}[locale]})
 if(!isPage&&canUseInternal)sections.push({id:'internal',label:tr('Теги и комментарии{0}',commentCount)})
 sections.push({id:'history',label:tr('История')})
 const tab=selectedTab&&sections.some(section=>section.id===selectedTab)?selectedTab:confirmedForDispatch&&!adminReview?'work-order':'qualification'
 const actionStatus=useRef<HTMLDivElement>(null)
 const [followUp,setFollowUp]=useState<'qualification'|'callback'|null>(null)
 const sectionBar=useRef<HTMLElement>(null)
 useEffect(()=>{
  const bar=sectionBar.current,selected=bar?.querySelector<HTMLElement>('[aria-current="page"]')
  if(!bar||!selected||bar.scrollWidth<=bar.clientWidth)return
  const frame=bar.getBoundingClientRect(),item=selected.getBoundingClientRect()
  if(item.left<frame.left)bar.scrollLeft+=item.left-frame.left
  else if(item.right>frame.right)bar.scrollLeft+=item.right-frame.right
 },[tab,lead?.id])
 const callbackSection=useRef<HTMLDivElement>(null)
 const jumpToCallback=useRef(false)
 const [orderOpened,setOrderOpened]=useState(initialTab==='work-order')
 const [withdrawalOpen, setWithdrawalOpen] = useState(false), [withdrawn, setWithdrawn] = useState(false)
 const [dirtySections,setDirtySections]=useState<string[]>([]),[pendingLeave,setPendingLeave]=useState<'close'|'next'|null>(null)
 const hasDraft=dirtySections.length>0
 useEffect(()=>{onDirtyChange?.(hasDraft);return ()=>onDirtyChange?.(false)},[hasDraft,onDirtyChange])
 const dirty=useCallback((section:string,value:boolean)=>setDirtySections(current=>value?current.includes(section)?current:[...current,section]:current.includes(section)?current.filter(item=>item!==section):current),[])
 const salesDirty=useCallback((value:boolean)=>dirty('sales',value),[dirty])
 const internalDirty=useCallback((value:boolean)=>dirty('internal',value),[dirty])
 const discardRef=useRef<HTMLDivElement>(null)
 const leave=(kind:'close'|'next')=>{if(busy)return;if(dirtySections.length){setPendingLeave(kind);return}if(kind==='next')onNext?.();else onClose()}
 useEffect(()=>{if(pendingLeave){discardRef.current?.scrollIntoView({block:'nearest'});discardRef.current?.focus({preventScroll:true})}},[pendingLeave])
 useEffect(()=>{if(!dirtySections.length)return;const prevent=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''};window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent)},[dirtySections.length])
 const [qualificationDraft,setQualificationDraft] = useState<{lead:Lead;project?:Project;revision?:number}|null>(null)
 const [garageDraft,setGarageDraft] = useState<GarageQualificationPatch>()
 useEffect(()=>{if(followUp)actionStatus.current?.focus()},[followUp])
 const canWithdraw = canOperate && (session.appRole !== 'manager' || deskManager) && (session.role !== 'operator' || !lead?.operatorId || lead.operatorId === session.userId)
 const canManageLead = session.appRole === 'manager' ? deskManager : canWithdraw
 const eligibleForWork = !!lead && lead.qualityStatus === 'valid' && !duplicate && !reviewOnly && hasContactBasis(lead)
 const canWorkLead = canManageLead && eligibleForWork
 const canLogCall = canWorkLead
 const canPlaceCall = canHandleOrder && !isDeskSupervisor(session)

 useEffect(()=>{
  if(tab==='qualification'&&jumpToCallback.current){
   jumpToCallback.current=false
   const editor=callbackSection.current?.querySelector<HTMLDetailsElement>('.lg-qualification-editor')
   if(editor)editor.open=true
   callbackSection.current?.querySelector<HTMLButtonElement>('.lg-callback-shortcuts button')?.focus()
  }
 },[tab])
 function selectSection(section:DetailTab) {
  if(section==='work-order')setOrderOpened(true)
  if(onSectionChange)onSectionChange(section);else setLocalTab(section)
  setFollowUp(null)
 }
 const canRoute=Boolean(canWorkLead&&lead&&!lead.isTest&&hasContactBasis(lead)&&lead.qualityStatus==='valid'&&['confirmed','bypassed'].includes(lead.confirmationStatus))
 const currentLead=useRef<string|null>(id)
 useEffect(()=>{currentLead.current=id;return ()=>{currentLead.current=null}},[id])
 const loadSequence=useRef(0), appliedSequence=useRef(0)
 const load = useCallback(async (signal?: AbortSignal) => {
  const request=++loadSequence.current
  const result=await apiClient<Lead>(`${base}/leads/${encodeURIComponent(id)}`, {signal})
  if(signal?.aborted||currentLead.current!==id||request<appliedSequence.current)return
  appliedSequence.current=request
  setLead(current=>current?.id===result.id&&current.revision>result.revision?current:result)
 },[apiClient,base,id])
 useEffect(() => {
  const controller = new AbortController()
  const refresh = (event: Event) => { if ((event as CustomEvent).detail === id) void load(controller.signal).catch(() => {}) }
  window.addEventListener('crm:call-note', refresh)
  window.addEventListener('crm:call-attempt', refresh)
  return () => {
   controller.abort()
   window.removeEventListener('crm:call-note', refresh)
   window.removeEventListener('crm:call-attempt', refresh)
  }
 }, [id, load])
 useEffect(() => { const c = new AbortController(); void load(c.signal).catch(e => { if (!c.signal.aborted) setError(errorText(e)) }); return () => c.abort() }, [load])
 useVisiblePolling(signal => load(signal), !busy && !dirtySections.length)
 async function action(suffix:string,body:unknown) {
  setBusy(true);setError('');setNotice('');setFollowUp(null)
  try {
   const updated=await apiClient<Lead>(`${base}/leads/${encodeURIComponent(id)}/${suffix}`,{method:'POST',...jsonBody(body)})
   if(suffix==='qualify'){setQualificationDraft(null);dirty('qualification',false)}
   const saved=body as {outcome?:string;status?:string;revision?:number;garageVisit?:unknown}
   if(suffix==='answers'&&saved.garageVisit){
    setQualificationDraft(current=>current&&(current.revision??current.lead.revision)===saved.revision
      ? {...current,revision:updated.revision} : current)
   }
   if(saved.garageVisit&&(suffix==='answers'||suffix==='qualify')){
    setGarageDraft(undefined);dirty('garage-qualification',false)
   }
   if(suffix==='calls')dirty('calls',false)
   if(suffix==='assign')dirty('assignment',false)
   const refresh=await Promise.allSettled([load(),onChanged()])
   if(currentLead.current!==id)return true
   if(refresh.some(result=>result.status==='rejected')){
    setNotice('Данные сохранены. Обновите карточку, чтобы увидеть изменения.')
    return true
   }
   setNotice(suffix==='send-to-partner'?'Заявка отправлена партнёру':'Изменения сохранены')
   if(suffix==='qualify'&&saved.status==='confirmed'&&!aduPartnerLead&&!copyOnlyOrder&&canHandleOrder&&lead&&!lead.isTest&&!lead.isDuplicate&&hasContactBasis(lead))selectSection('work-order')
   if(suffix==='calls'&&canManageLead)setFollowUp(saved.outcome==='connected'?'qualification':'callback')
   return true
  }catch(e){setError(errorText(e));return false}finally{setBusy(false)}
 }
 async function saveQualification(body:QualificationSave) {
  const revision=qualificationDraft?.revision??body.revision
  if(!serviceForm||body.status!=='confirmed'||!garageDraft)return action('qualify',{...body,revision})
  if(!lead?.phone?.trim()||!garageQualificationIsComplete(garageDraft.garageVisit)){
   setNotice('');setError('Заполните имя, телефон, адрес с ZIP, дату и окно выезда.')
   return false
  }
  if(garageDraft.revision!==revision){
   setNotice('');setError('Карточка изменилась. Обновите данные.')
   return false
  }
  return action('qualify',{...body,...garageDraft})
 }
 const name=lead ? [lead.firstName||lead.externalId,lead.lastName].filter(Boolean).join(' ') : tr('Карточка лида')
 const phone=lead&&canLogCall&&!isDeskSupervisor(session)&&<LeadPhone leadId={lead.id} projectId={lead.projectId} key={lead.id} contactName={[lead.firstName,lead.lastName].filter(Boolean).join(' ')} url={base+'/leads/'+encodeURIComponent(lead.id)+'/phone'} apiClient={apiClient} active={isPage||tab==='calls'} compact={isPage} eligible={Boolean(!lead.isTest&&hasContactBasis(lead)&&lead.qualityStatus==='valid'&&lead.confirmationStatus!=='rejected')} canCall={canPlaceCall}/>
 const badges=lead&&<div className="lg-inline"><LeadMarkers lead={lead}/>{reviewOnly?<Badge value="unverified">{tr('На проверке')}</Badge>:<Badge value={lead.qualityStatus} />}{duplicate && lead.qualityStatus !== 'duplicate' && <Badge value="duplicate"/>}{!reviewOnly&&!lead.soldAt&&<Badge value={lead.confirmationStatus} />}{lead.isTest&&<strong className="ma-example-label">{{uk:ukText('Тестовый лид'),ru:'Тестовый лид',en:'Test lead',he:'ליד לבדיקה'}[locale]}</strong>}</div>
 const claim=lead&&(canWorkLead && session.role === 'operator' && !lead.operatorId && session.userId ? <button className="lr-secondary" disabled={busy} onClick={() => void action('assign', { operatorId: session.userId, revision: lead.revision })}>{tr("Взять в работу")}</button> : null)
 const alerts=<>
   {reviewOnly&&<Alert>{tr('Форма не передала подтверждение согласия на связь. Звонок и передача исполнителю заблокированы.')}</Alert>}
  {error ? <Alert error>{tr(error)}</Alert> : null}{notice ? <div ref={actionStatus} tabIndex={-1}><Alert>{tr(notice)}{followUp&&<button type="button" className="lg-inline-button lg-follow-up" onClick={()=>{
    jumpToCallback.current=followUp==='callback';selectSection(followUp==='callback'?'qualification':followUp)
   }}>{tr(followUp==='callback'?'Запланировать перезвон':'Продолжить квалификацию')}</button>}</Alert></div> : null}
  {pendingLeave?<div className="lg-draft-guard" ref={discardRef} tabIndex={-1} role="alert"><strong>{tr('Есть несохранённые изменения')}</strong><p>{tr('Сохраните текущую форму или явно отмените ввод перед переходом.')}</p><div><button className="lr-primary" onClick={()=>setPendingLeave(null)}>{tr('Вернуться к форме')}</button><button className="lr-secondary" onClick={()=>{const kind=pendingLeave;setPendingLeave(null);if(kind==='next'&&onNext)onNext();else onClose()}}>{tr('Отменить ввод и продолжить')}</button></div></div>:null}
 </>
 const contacts=lead&&<>
   {!isPage&&!lead.customerNumber&&<p className="lg-record-id"><bdi>#{lead.externalId}</bdi></p>}
   <LeadCampaign lead={lead}/>
   {browserAllowed&&<LanguageContext.Provider value={locale}><div className="bs">
     <Suspense fallback={null}><CardClock key={lead.id} lead={lead.id}/></Suspense>
   </div></LanguageContext.Provider>}
   <dl className="lg-contact-grid"><div><dt>{tr("Телефон")}</dt><dd><bdi>{lead.phone || tr("Скрыт для этой роли")}</bdi>{lead.phone?<button className="lg-copy-phone" type="button" aria-label={tr('Скопировать телефон')} onClick={async()=>{try{if(!navigator.clipboard)throw Error('unavailable');await navigator.clipboard.writeText(lead.phone!);setNotice('Телефон скопирован')}catch{setNotice('Выделите номер телефона и скопируйте его вручную')}}}><Copy size={16} aria-hidden="true"/></button>:null}</dd></div><div><dt>Email</dt><dd>{lead.email || '—'}</dd></div><div><dt>{tr("Адрес объекта")}</dt><dd>{propertyAddress(lead)}</dd></div><div><dt>{tr("Получен")}</dt><dd>{date(lead.createdAt)}</dd></div>{canOperate ? <div><dt>{tr("Ответственный оператор")}</dt><dd>{snapshot.operators?.find(operator => operator.id === lead.operatorId)?.name || (lead.operatorId === session.userId ? session.label : lead.operatorId ? tr("Назначен оператор") : tr("Не назначен"))}</dd></div> : null}{lead.callbackAt ? <div><dt>{tr("Перезвон")}</dt><dd>{<CallbackTimes stamp={lead.callbackAt}/>}</dd></div> : null}{lead.teamId ? <div><dt>{tr("Источник")}</dt><dd>{snapshot.sources.find(s => s.id === lead.sourceId)?.name || '—'}<small>{snapshot.teams.find(t => t.id === lead.teamId)?.name}</small></dd></div> : null}<div><dt>{tr("Кампания / креатив / subid")}</dt><dd>{[lead.campaign, lead.creative, lead.subid].filter(Boolean).join(' / ') || '—'}</dd></div></dl>
   {adminReview&&session.role==='admin'&&lead.operatorId&&!lead.isTest&&<Suspense fallback={null}>
     <RoutePreview key={lead.id+':'+lead.operatorId} api={apiClient} row={{leadId:lead.id,userId:lead.operatorId,projectId:lead.projectId}}/>
   </Suspense>}
   {session.role === 'admin' ? <OwnerAssignment key={lead.id+':'+lead.operatorId} lead={lead} snapshot={snapshot} session={session} busy={busy} onDirtyChange={value=>dirty('assignment',value)} onAssign={operatorId => action('assign', {operatorId, revision:lead.revision})} /> : null}
   {canOperate&&!reviewOnly ? <div className="lg-consent-actions">{lead.facebookInbound && lead.consent===null && !lead.consentWithdrawn && <span className="lg-help">{tr('В заявке из Facebook нет отдельного ответа о согласии на связь.')}</span>}{withdrawn || lead.consentWithdrawn || lead.consent?.allowed === false ? <Badge value="rejected">{tr(lead.consent?.allowed===false&&!lead.consentWithdrawn&&!withdrawn?"Нет согласия":"Согласие отозвано")}</Badge> : canWithdraw ? <button className="lg-inline-button" onClick={() => setWithdrawalOpen(true)}>{tr("Отозвать согласие")}</button> : null}</div> : null}
 </>
 const sectionsNav=<nav ref={sectionBar} className="lg-tabs lg-section-tabs" aria-label={tr('Разделы карточки')}>{sections.map(section=>
     <button key={section.id} aria-current={tab===section.id?'page':undefined} onClick={()=>selectSection(section.id)}>{section.label}</button>)}</nav>
 const qualificationEditor=lead&&!lead.soldAt&&canWorkLead&&<>
   {project && serviceForm &&
    <GarageQualificationForm key={lead.id} lead={lead} projectRevision={project.revision} busy={busy} draft={garageDraft} onDraftChange={setGarageDraft}
      onDirty={value=>dirty('garage-qualification',value)} onSave={body=>action('answers',{...body,draftOnly:true})}/>}
   <QualificationForm key={`${lead.id}-${qualificationDraft?.lead.revision ?? lead.revision}-${qualificationDraft?.project?.revision ?? project?.revision}`} lead={qualificationDraft?.lead || lead} project={qualificationDraft?.project || project} busy={busy} onDirty={() => { setQualificationDraft(previous=>previous??{lead,project});dirty('qualification',true) }} hasServiceForm={serviceForm} partner={aduPartnerLead?{apiClient,path:base+'/leads/'+encodeURIComponent(lead.id),onSend:body=>action('send-to-partner',body)}:undefined} onSave={saveQualification} />
 </>
 const panels=lead&&<>
   {(tab==='browser'||tab==='greeting')&&browserAllowed&&<LanguageContext.Provider value={locale}>
     <div className="bs" data-bs={tab==='browser'?'lead-browser':'lead-greeting'}><Suspense fallback={<Busy/>}><ClientWindow lead={lead.id} greeting={tab==='greeting'}/></Suspense></div>
   </LanguageContext.Provider>}
   {!aduPartnerLead&&canHandleOrder&&!reviewOnly&&(tab==='work-order'||orderOpened||confirmedForDispatch&&!adminReview||dirtySections.includes('work-order'))&&<div hidden={tab!=='work-order'}><WorkOrderDesk key={lead.id} lead={lead} project={project?.name||''} onDirty={value=>dirty('work-order',value)}/></div>}
   {tab==='questionnaire'&&questionnaireVisible&&<LeadQuestionnaire items={lead.questionnaire!}/>}
   <div ref={callbackSection} hidden={tab !== 'qualification'}>
   {adminReview||lead.soldAt ? <>
     <SavedQualification lead={lead} project={project}/>
     {qualificationEditor&&<details className="lg-qualification-editor"><summary>{tr('Редактировать квалификацию')}</summary>{qualificationEditor}</details>}
   </> : qualificationEditor || <dl className="lg-contact-grid">{Object.entries(lead.answers || {}).filter(([key])=>key!==garageQualificationKey).map(([key, value]) => <div key={key}><dt>{key===aduAppointmentKey ? tr('Дата и время встречи (Лос-Анджелес)') : project?.qualificationFields.find(f => f.key === key)?.label || key}</dt>
    <dd>{key===aduAppointmentKey ? appointmentText({startsAt:aduAppointmentStart(value),endsAt:null,timeZone:aduAppointmentZone}) || '—'
      : typeof value === 'boolean' ? value ? tr("Да") : tr("Нет") : String(value ?? '—')}</dd></div>)}</dl>}</div>
   {canOperate ? <div hidden={tab!=='calls'}>{tab==='calls'&&canListen&&<LeadRecordings key={lead.id} leadId={lead.id} base={base} apiClient={apiClient}/>}
    {canLogCall&&<>{!isPage&&phone}<CallForm busy={busy} onDirty={()=>dirty('calls',true)} onSave={body => action('calls', body)} /></>}<LeadTelnyxHistory calls={lead.telnyxCalls} actor={session.userId} onChanged={load}/><div className="lg-timeline">{lead.calls?.filter(call=>!lead.telnyxCalls?.length||call.note!=='Telnyx').map(call => <article key={call.id}><Phone size={16} aria-hidden="true" /><div><strong>{text(call.outcome)}</strong><p>{call.note || tr("Без комментария")}</p>{call.durationSeconds ? <small>{call.durationSeconds} {tr(" сек.")}</small> : null}<small>{call.operatorName ? tr('Звонил {0}',call.operatorName) : tr('Звонивший неизвестен')} · {date(call.occurredAt || call.createdAt)}</small>{call.recordingUrl ? <a className="lg-inline-button" href={call.recordingUrl} target="_blank" rel="noopener noreferrer">{tr("Запись разговора")}</a> : null}</div></article>)}</div>{!lead.calls?.length && !lead.telnyxCalls?.length && !canListen ? <Empty title={tr("Звонков пока нет")}>{canLogCall?tr("Запишите первую попытку и результат разговора."):null}</Empty> : null}</div> : null}
   <div hidden={tab!=='deliveries'}><div className="lg-section-title"><h3>{tr("Передачи клиентам")}</h3>{canRoute ? <button className="lr-primary" disabled={busy} onClick={() => void action('route', {})}><Send size={16} aria-hidden="true" />{tr("Подобрать клиента")}</button> : null}</div>{canWorkLead&&!canRoute&&<p className="lg-help">{tr('Для передачи клиенту подтвердите рабочую заявку.')}</p>}{canRoute ? <p className="lg-help">{({uk:ukText('При распределении учитываются зона, квалификация, лимиты и рабочее время. После резервирования можно создать закрытую ссылку для клиента.'),en:'Routing checks service area, qualification, limits and opening hours. After reservation you can create a private link for the client.',ru:'При распределении учитываются зона, квалификация, лимиты и рабочее время. После резервирования можно создать закрытую ссылку для клиента.',he:'הניתוב בודק אזור שירות, התאמה, מכסות ושעות פעילות. לאחר ההקצאה ניתן ליצור קישור פרטי ללקוח.'})[locale]}</p> : null}{lead.deliveries?.length ? lead.deliveries.map(d => <article className="lg-delivery" key={d.id || `${d.leadId}-${d.state}`}><div className="lg-section-title"><div><strong>{d.clientName || snapshot.clients.find(c => c.id === d.clientId)?.name || tr("Передача клиенту")}</strong><p className="lg-help">{date(d.createdAt)}</p></div><div className="lg-inline"><Badge value={d.state} />{d.outcome ? <Badge value={d.outcome} /> : null}</div></div>{d.reason ? <p>{d.reason}</p> : null}{tab==='deliveries'&&hasContactBasis(lead)&&!lead.isTest&&canHandleOrder&&<ClientLinkControl key={d.id} deliveryId={d.id}/>}{session.role === 'client' || session.role === 'admin' || session.role === 'operator' && (session.appRole === 'manager' ? managesAssigned : lead.operatorId === session.userId) ? <FeedbackForm busy={busy} onDirty={()=>dirty('feedback:'+d.id,true)} onSave={async body => { setBusy(true); setError(''); try { await apiClient(`${base}/deliveries/${encodeURIComponent(d.id)}/feedback`, { method: 'POST', ...jsonBody(body) }); await Promise.all([load(), onChanged()]); dirty('feedback:'+d.id,false);setNotice("Результат сохранён в CRM");return true } catch (e) { setError(errorText(e));return false } finally { setBusy(false) } }} /> : null}</article>) : <Empty title={tr("Лид ещё не передан")}>{tr("Подходящий клиент выбирается по правилам проекта.")}</Empty>}</div>
   {canSeeSales&&<SalesResult key={lead.id} lead={lead} admin={adminReview} onChanged={()=>void Promise.allSettled([load(),onChanged()])} apiClient={apiClient} url={base+'/leads/'+encodeURIComponent(lead.id)+'/sales-result'} active={tab==='sales'} onDirty={salesDirty} onBusy={setBusy}/>}
   {canUseInternal ? <div hidden={tab !== 'internal'}><InternalNotes commentsFirst={isPage} readOnlyTags={!canEditTags} fixedAudience={session.appRole==='manager'} key={lead.id} leadId={lead.id} base={base} apiClient={apiClient} tags={lead.tags || []} comments={lead.comments || []} onDirtyChange={internalDirty} onChanged={async () => { await Promise.all([load(), onChanged()]) }} /></div> : null}
   {tab === 'history' ? <div className="lg-timeline">{lead.events?.length ? lead.events.map(event => <article key={event.id}><ClipboardCheck size={17} aria-hidden="true" /><div><strong>{text(event.type)}{event.type==='lead.qualify'&&typeof event.data?.status==='string'&&' · '+text(event.data.status)}</strong><small>{date(event.occurredAt || event.createdAt)}</small></div></article>) : <Empty title={tr("История пуста")} />}</div> : null}
 </>
 const duplicateNotice=lead&&duplicate&&<div className="lg-duplicate-notice"><p>{tr('Повторная заявка сохранена отдельно.')}</p>{lead.duplicateOf&&<a className="lr-secondary" href={leadHref?.(lead.duplicateOf) ?? '/manager?'+new URLSearchParams({lead:lead.duplicateOf}).toString()} target={isPage?undefined:'_blank'} rel={isPage?undefined:'noopener noreferrer'} onClick={event=>{
    if(isPage&&onOpenLead&&lead.duplicateOf&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();onOpenLead(lead.duplicateOf)}
   }}>{tr('Открыть исходную заявку')}</a>}</div>
 const withdrawal=withdrawalOpen && lead ? <ConsentWithdrawal leadId={lead.id} base={base} apiClient={apiClient} onClose={() => setWithdrawalOpen(false)} onSaved={async () => { await Promise.all([load(), onChanged()]); setWithdrawn(true); setNotice("Согласие отозвано. Решение сохранено в истории заявки.") }} /> : null

 if(isPage)return <article className="lead-page" aria-labelledby="lead-page-title" aria-busy={!lead&&!error}>
  <div className="lead-page-nav">
   <button type="button" className="lead-page-back" disabled={busy} onClick={()=>leave('close')}><ArrowLeft size={16} aria-hidden="true"/>{tr('Назад к списку')}</button>
   {position&&<span>{tr('Позиция {0} из {1}',position.index,position.total)}</span>}
   {onNext&&<button type="button" disabled={busy} onClick={()=>leave('next')}>{tr('Следующий в списке')}<ArrowRight size={16} aria-hidden="true"/></button>}
  </div>
  <header className="lead-page-header" data-work-record={browserAllowed?'true':undefined} tabIndex={browserAllowed?0:undefined}>
   <div>
    {lead&&<p className="lead-page-origin">{project?.name&&<span title={lead.externalId}>{project.name}</span>}{!lead.customerNumber&&<bdi>#{lead.externalId}</bdi>}</p>}
    <h1 id="lead-page-title">{name}</h1>
    {badges}
   </div>
   {((canPlaceCall&&phone)||claim||canListen||lead)&&<div className="lead-page-actions">{claim}
    {lead&&!duplicate&&!lead.isTest&&lead.qualityStatus==='valid'&&<InquiryLink key={lead.id} id={lead.id} disabled={busy||hasDraft}/>}
    {canSeeSales&&lead&&[garageDesk,aduPartnerDesk].includes(lead.projectId)&&!reviewOnly&&tab!=='sales'&&
      <button type="button" className="lr-secondary" onClick={()=>selectSection('sales')}>{lead.soldAt?'Sold':({uk:'Підтвердити продаж',ru:'Отметить Sold',en:'Mark as Sold',he:'סימון Sold'})[locale]}</button>}
    {canListen&&<button type="button" className="lr-secondary" onClick={()=>selectSection('calls')}><Headphones size={16} aria-hidden="true"/>{recordingCopy[locale].open}</button>}
    {canPlaceCall&&phone}
    {browserAllowed&&<WorkMenuButton record name={name} items={[
      {label:'Custom URL',icon:Globe2,run:()=>selectSection('browser')},
      ...sections.filter(s=>s.id!=='browser').map(s=>({label:s.label,icon:s.id==='calls'?Phone:ClipboardCheck,run:()=>selectSection(s.id)}))
    ]}/>}</div>}
  </header>
  {lead&&<LinkedTasks kind="lead" record={id}/>}
  {alerts}
  {!lead ? error ? <button type="button" className="lr-secondary" onClick={()=>{setError('');void load().catch(e=>setError(errorText(e)))}}>{tr('Обновить')}</button> : <Busy/> : <>
   {duplicateNotice}
   <div className="lead-page-layout">
    <section className="lead-page-contact" aria-labelledby="lead-contact-title">
     <h2 id="lead-contact-title">{tr('Контакты и данные заявки')}</h2>{contacts}
    </section>
    <section className="lead-page-work" aria-label={tr('Разделы карточки')}>
     {sectionsNav}<div className="lead-page-panel">{panels}</div>
    </section>
   </div>
  </>}
  {withdrawal}
 </article>
 return <Dialog title={name} onClose={()=>leave('close')} wide className="lg-lead-window">
  <div className="lg-form-body lg-lead-scroll">
   {alerts}
   {!lead ? <Busy/> : <>
    <div className="lg-detail-top"><div><p>{project?.name||tr('Проект')}</p>{badges}</div>{claim}</div>
    {duplicateNotice}
    <details className="lg-record-info"><summary>{tr('Контакты и данные заявки')}</summary>{contacts}</details>
    {sectionsNav}{panels}
   </>}
   {withdrawal}
  </div>{onNext||position?<footer className="lg-form-footer lg-worklist-footer"><span>{dirtySections.length?tr('Есть несохранённые изменения'):position?tr('Позиция {0} из {1}',position.index,position.total):tr('Карточка обновлена')}</span><button className="lr-secondary" disabled={busy} onClick={()=>leave('close')}>{tr('Закрыть')}</button><button className="lr-primary" disabled={busy||!onNext} onClick={()=>leave('next')}>{tr('Следующий в списке')}</button></footer>:null}</Dialog>
}

const savedFieldLabels:Record<string,string> = {
 [aduAppointmentKey]:'Дата и время встречи (Лос-Анджелес)',garage_name:'Имя и фамилия',garage_address:'Полный адрес с ZIP',
 garage_date:'Дата',garage_window:'Окно выезда (Лос-Анджелес)',garage_company:'Название компании',
 garage_issues:'Описание проблемы',garage_notes:'Заметки для исполнителя',
}

function SavedQualification({lead,project}:{lead:Lead;project?:Project}) {
 const {t}=useI18n()
 const answers=savedQualificationAnswers(lead.answers,project?.qualificationFields)
 const comments=savedQualificationComments(lead.events)
 return <section className="lg-saved-qualification">
  <div className="lg-section-title"><h3>{t('Сохранённая квалификация')}</h3><Badge value={lead.confirmationStatus}/></div>
  {answers.length ? <dl className="lg-contact-grid">{answers.map(({key,label,value})=><div key={key}>
   <dt>{savedFieldLabels[key]?t(savedFieldLabels[key]):label}</dt>
   <dd dir="auto">{key===aduAppointmentKey ? appointmentText({startsAt:aduAppointmentStart(value),endsAt:null,timeZone:aduAppointmentZone}) || String(value)
    : typeof value==='boolean' ? t(value?'Да':'Нет') : value}</dd>
  </div>)}</dl> : <p className="lg-help">{t('Ответы квалификации пока не сохранены.')}</p>}
  <h3>{t('Комментарии к квалификации')}</h3>
  {comments.length ? <div className="lg-comment-list">{comments.map(comment=><article className="lg-comment" key={comment.id}>
   <header><strong>{comment.status?text(comment.status):t('Комментарий')}</strong><time dateTime={comment.createdAt}>{date(comment.createdAt)}</time></header>
   <p dir="auto">{comment.body}</p>
  </article>)}</div> : <p className="lg-help">{t('Комментариев к квалификации пока нет.')}</p>}
 </section>
}

export function QualificationForm({ lead, project, busy, onSave, onDirty, partner, hasServiceForm = false }: { partner?: AduPartnerControls; hasServiceForm?: boolean; lead: Lead; project?: Project; busy: boolean; onDirty: () => void; onSave: (body: QualificationSave) => Promise<unknown> }) {
 useI18n()

 const partnerLabels=useAduPartnerLabels()
 const [partnerZip,setPartnerZip]=useState(()=>String(lead.answers?.property_zip??''))
 const [unsaved,setUnsaved]=useState(false)
 function markChanged(){setUnsaved(true);onDirty()}

 const [status, setStatus] = useState(['confirmed', 'rejected', 'callback', 'contacting','no_answer'].includes(lead.confirmationStatus) ? lead.confirmationStatus : 'contacting')
 const [callbackAt,setCallbackAt]=useState(()=>lead.callbackAt?clientWall(lead.callbackAt):'')
 const hasAppointment=lead.projectId===aduPartnerDesk
 const required=(project?.qualificationFields || []).filter(field=>field.required).map(field=>field.key)
 if(hasAppointment)required.push(aduAppointmentKey)
 const [answered,setAnswered]=useState(()=>required.filter(key=>String(lead.answers?.[key] ?? '').trim()!=='').length)
 function preset(value:number|'tomorrow'){setStatus('callback');setCallbackAt(value==='tomorrow'?nextWallDay(clientWall(Date.now())):clientWall(Date.now()+value*60000));markChanged()}
 function changed(event:React.FormEvent<HTMLFormElement>){markChanged();const form=new FormData(event.currentTarget);if(partner)setPartnerZip(String(form.get('answer-property_zip')??''));setAnswered(required.filter(key=>String(form.get('answer-'+key) ?? '').trim()!=='').length)}
 async function save(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault()
  const f=new FormData(e.currentTarget), answers:Record<string, unknown>={}
  for(const field of project?.qualificationFields || []){
   const value=String(f.get(`answer-${field.key}`) ?? '')
   answers[field.key]=field.type==='boolean' ? value==='' ? null : value==='true' : field.type==='number' ? value==='' ? null : Number(value) : value
  }
  const appointment=f.get(aduAppointmentInput)
  if(hasAppointment&&(appointment||Object.hasOwn(lead.answers ?? {},aduAppointmentKey)))answers[aduAppointmentKey]=appointment||null
  const reason=String(f.get('reason')??'').trim()
  await onSave({status,answers,...(reason ? {reason} : {}),
   callbackAt:status==='callback'&&f.get('callbackAt')?String(f.get('callbackAt')):undefined,revision:lead.revision})
 }
 return <form onSubmit={save} onChangeCapture={changed}>{required.length?<p className="lg-completion">{tr('Обязательные ответы: {0} из {1}',answered,required.length)}</p>:null}<div className="lg-form-grid">{project?.qualificationFields.map(field => <Field key={field.key} label={`${field.label}${field.required ? ' *' : ''}`}>{field.type === 'boolean' ? <select disabled={busy} name={`answer-${field.key}`} defaultValue={lead.answers?.[field.key] == null ? '' : String(lead.answers[field.key])} required={field.required && status === 'confirmed'}><option value="">{tr("Не выяснено")}</option><option value="true">{tr("Да")}</option><option value="false">{tr("Нет")}</option></select> : field.type === 'select' ? <select disabled={busy} name={`answer-${field.key}`} defaultValue={String(lead.answers?.[field.key] || '')} required={field.required && status === 'confirmed'}><option value="">{tr("Выберите")}</option>{field.options?.map(option => <option key={option}>{option}</option>)}</select> : <input disabled={busy} name={`answer-${field.key}`} type={field.type === 'number' ? 'number' : 'text'} defaultValue={String(lead.answers?.[field.key] ?? '')} required={field.required && status === 'confirmed'} />}</Field>)}{hasAppointment && <AduAppointmentField disabled={busy} required={status==='confirmed'}
  defaultValue={String(lead.answers?.[aduAppointmentKey] ?? '')}/>}</div>{!project?.qualificationFields.length && !hasServiceForm && !hasAppointment ? <p className="lg-help">{tr("В этом проекте ещё нет дополнительных вопросов.")}</p> : null}<div className="lg-form-grid lg-spaced"><Field label={tr("Статус Confirmation")}><select disabled={busy} value={status} onChange={e => setStatus(e.target.value)}><option value="contacting">{tr("В работе")}</option><option value="no_answer">{tr("Нет ответа")}</option><option value="confirmed">{tr("Подтверждён")}</option><option value="callback">{tr("Перезвон")}</option><option value="rejected">{tr("Отказ")}</option></select></Field>{status === 'callback' ? <CallbackField wall={callbackAt} onWall={setCallbackAt} previous={lead.callbackAt} busy={busy}/> : null}</div><div className="lg-callback-shortcuts"><span>{tr('Запланировать перезвон')}</span><button type="button" className="lr-secondary" disabled={busy} onClick={()=>preset(15)}>{tr('Через 15 минут')}</button><button type="button" className="lr-secondary" disabled={busy} onClick={()=>preset(60)}>{tr('Через час')}</button><button type="button" className="lr-secondary" disabled={busy} onClick={()=>preset('tomorrow')}>{tr('Завтра в это время')}</button></div><Field label={status === 'rejected' ? tr("Причина отказа") : tr("Комментарий")}><textarea disabled={busy} name="reason" rows={3} maxLength={250} required={status === 'rejected'} defaultValue={lead.qualityReason || ''} /></Field><button className="lr-primary lg-spaced" disabled={busy} type="submit"><ClipboardCheck size={17} aria-hidden="true" />{busy ? tr("Сохраняется…") : partner ? partnerLabels.save : tr(hasServiceForm?"Сохранить статус":"Сохранить квалификацию")}</button>{partner&&<AduPartnerActions {...partner} zip={partnerZip} revision={lead.revision} dirty={unsaved} busy={busy}/>}</form>
}
function CallForm({ busy, onSave,onDirty }: { busy: boolean; onDirty:()=>void; onSave: (body: unknown) => Promise<unknown> }) {
 useI18n()

 const request = useRef<{ fingerprint: string; id: string } | null>(null)
 async function save(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); const payload = { outcome: f.get('outcome'), durationSeconds: Number(f.get('durationSeconds') || 0), note: f.get('note') }; const fingerprint = JSON.stringify(payload); if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() }; if (await onSave({ requestId: request.current.id, ...payload }) !== false) { form.reset(); request.current = null } }
 return <form className="lg-call-form" onSubmit={save} onChangeCapture={onDirty}><h3>{tr("Результат звонка")}</h3><div className="lg-form-grid"><Field label={tr("Результат")}><select disabled={busy} name="outcome"><option value="attempted">{tr("Попытка звонка")}</option><option value="connected">{tr("Разговор состоялся")}</option><option value="no_answer">{tr("Нет ответа")}</option><option value="busy">{tr("Занято")}</option><option value="failed">{tr("Ошибка")}</option></select></Field><Field label={tr("Длительность, сек.")}><input disabled={busy} name="durationSeconds" type="number" min={0} max={86400} defaultValue={0} /></Field></div><Field label={tr("Комментарий")}><textarea disabled={busy} name="note" rows={2} maxLength={2000} /></Field><button className="lr-primary" disabled={busy}>{busy ? tr("Сохраняется…") : tr("Записать результат")}</button></form>
}
export function FeedbackForm({ busy, onSave,onDirty }: { busy: boolean; onDirty?:()=>void; onSave: (body: unknown) => Promise<unknown> }) {
 useI18n()

 const [status, setStatus] = useState('contacted')
 const receipt = useRef({ fingerprint: '', id: '', at: '' })
 async function save(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); const f = new FormData(e.currentTarget); const fingerprint = JSON.stringify([status, f.get('reason'), f.get('amount')]); if (receipt.current.fingerprint !== fingerprint) receipt.current = { fingerprint, id: crypto.randomUUID(), at: new Date().toISOString() }; await onSave({ eventId: receipt.current.id, status, occurredAt: receipt.current.at, ...(f.get('reason') ? { reason: String(f.get('reason')) } : {}), ...(status === 'sale' && f.get('amount') ? { amount: Number(f.get('amount')), currency: 'USD' } : {}) }) }
 return <form className="lg-feedback-form" onSubmit={save} onChangeCapture={onDirty}><Field label={tr("Результат работы с лидом")}><select disabled={busy} value={status} onChange={e => setStatus(e.target.value)}>{['contacted', 'appointment_scheduled', 'appointment_held', 'sale', 'rejected'].map(s => <option value={s} key={s}>{text(s)}</option>)}</select></Field>{status === 'sale' ? <Field label={tr("Сумма продажи, USD")}><input disabled={busy} type="number" name="amount" min={0} step="0.01" /></Field> : null}<Field label={status === 'rejected' ? tr("Причина отказа") : tr("Комментарий")}><textarea disabled={busy} name="reason" rows={2} maxLength={250} required={status === 'rejected'} /></Field><button className="lr-primary" disabled={busy}>{busy ? tr("Сохраняется…") : tr("Сохранить результат")}</button></form>
}

function OwnerAssignment({lead,snapshot,session,busy,onAssign,onDirtyChange}: {lead:Lead;snapshot:Snapshot;session:Session;busy:boolean;onDirtyChange?:(dirty:boolean)=>void;onAssign:(operatorId:string|null)=>Promise<unknown>}) {
 useI18n()
 const [operatorId,setOperatorId]=useState(lead.operatorId || '')
 const candidates=(snapshot.operators || []).filter(operator=>operator.id===session.userId || (operator as typeof operator & {projectIds?:string[]}).projectIds?.includes(lead.projectId))
 return <div className="lg-owner-assignment"><Field label={tr('Ответственный оператор')}><select aria-label={tr('Назначить менеджера')} value={operatorId} disabled={busy} onChange={event=>{setOperatorId(event.target.value);onDirtyChange?.(event.target.value!==(lead.operatorId || ''))}}><option value="">{tr('Не назначен')}</option>{candidates.map(operator=><option key={operator.id} value={operator.id}>{operator.name}</option>)}</select></Field><button type="button" className="lr-secondary" disabled={busy || operatorId===(lead.operatorId || '')} onClick={()=>void onAssign(operatorId || null)}>{tr('Сохранить назначение')}</button></div>
}
