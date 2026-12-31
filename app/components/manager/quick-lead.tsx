'use client'
import {registerLanguages} from '../i18n/uk.ts'
import {useRef,useState} from 'react'
import {ClipboardCheck,MessageSquare,Phone,UserCheck} from 'lucide-react'
import {useI18n} from '../i18n'
import {jsonBody} from '../api'
import {adminBase,errorText} from '../leadgen/api'
import type {PhoneRoute} from '../leadgen/browser-line'
import {usePhoneDock} from '../leadgen/call-window'
import {callCopy} from '../leadgen/call-copy'
import {usePrimaryLeadPhone} from '../leadgen/telnyx-phone'
import './quick-lead.css'
import type {Api,Lead,Session} from '../leadgen/types'
import {hasContactBasis} from '../leadgen/contact'
import {isDeskSupervisor,managerCanWorkLead} from './desk-access'
import {isNewManagerLead} from './model'

export type QuickMode='status'|'qualification'|'comment'
export const quickWords=registerLanguages({
 ru:{new:'Новый',start:'В работу',claim:'Взять лид',claimCall:'Взять и позвонить',status:'Изменить статус',qualification:'Квалификация',editQualification:'Редактировать квалификацию',comment:'Добавить комментарий',saveStatus:'Сохранить статус',answersSaved:'Ответы сохранены',claimHint:'После сохранения вы станете ответственным за этот лид.',actions:'Действия',close:'Закрыть',saved:'Статус сохранён',taken:'Лид у вас в работе',started:'Работа начата',reload:'Обновить заявку',loading:'Загружаем заявку…'},
 en:{new:'New',start:'Start work',claim:'Claim lead',claimCall:'Claim & call',status:'Change status',qualification:'Qualification',editQualification:'Edit qualification',comment:'Add comment',saveStatus:'Save status',answersSaved:'Answers saved',claimHint:'Saving this status assigns the lead to you.',actions:'Actions',close:'Close',saved:'Status saved',taken:'Lead is in your queue',started:'Work started',reload:'Reload lead',loading:'Loading lead…'},
 he:{new:'חדש',start:'התחלת טיפול',claim:'לקיחת ליד',claimCall:'לקיחה וחיוג',status:'שינוי סטטוס',qualification:'סינון',editQualification:'עריכת שאלות הסינון',comment:'הוספת הערה',saveStatus:'שמירת סטטוס',answersSaved:'התשובות נשמרו',claimHint:'שמירת הסטטוס תשייך את הליד אליך.',actions:'פעולות',close:'סגירה',saved:'הסטטוס נשמר',taken:'הליד בטיפולך',started:'הטיפול החל',reload:'טעינה מחדש',loading:'הליד בטעינה…'}
})
const leadPath=(id:string)=>adminBase+'/leads/'+encodeURIComponent(id)

export function quickActionAllowed(mode:QuickMode, lead:Lead, session:Session) {
 if (lead.isDuplicate || lead.qualityStatus==='duplicate') return false
 const manager=managerCanWorkLead(session,lead)
 const admin=session.role==='admin' && (session.appRole==='admin'||session.appRole==='owner')
 if (!manager && !admin) return false
 if (mode==='comment') return true
 if (lead.soldAt || lead.deskStatus==='sold') return false
 if (lead.qualityStatus!=='valid' || lead.qualityReason==='review_required' || !hasContactBasis(lead)) return false
 // The original full qualification form also handles assigned practice leads.
 return !lead.isTest || (mode==='status' && (admin || Boolean(lead.operatorId)))
}

type ButtonsProps={lead:Lead;session:Session;apiClient:Api;current:QuickMode|null;edit:(mode:QuickMode,trigger:HTMLButtonElement)=>void;onChanged:()=>Promise<void>;notify:(message:string)=>void}
export function QuickButtons({lead,session,apiClient,current,edit,onChanged,notify}:ButtonsProps){
 const {locale,t}=useI18n(),w=quickWords[locale],busy=useRef(false)
 const [taking,setTaking]=useState(false),[error,setError]=useState('')
 const dock=usePhoneDock(),telnyx=usePrimaryLeadPhone(lead.projectId)
 const manager=managerCanWorkLead(session,lead)
 const admin=session.appRole==='admin'||session.appRole==='owner'
 const duplicate=lead.isDuplicate||lead.qualityStatus==='duplicate'
 const canQualify=quickActionAllowed('qualification',lead,session)
 const canCall=(admin||manager&&!!lead.operatorId)&&!duplicate
 const canComment=quickActionAllowed('comment',lead,session)
 const contactName=[lead.firstName,lead.lastName].filter(Boolean).join(' ')
 const name=contactName||lead.externalId
 const fresh=isNewManagerLead(lead)
 const canStart=manager&&fresh
 const canClaim=manager&&!lead.operatorId&&!lead.isDuplicate&&lead.qualityStatus==='valid'
 const callLabel=canCall?callCopy[locale].dial:w.claimCall
 async function assignLead(){
  await apiClient(leadPath(lead.id)+(canStart?'/start':'/assign'),{method:'POST',...jsonBody(canStart?{revision:lead.revision}:{operatorId:session.userId,revision:lead.revision})})
 }
 async function take(){
  if(busy.current)return
  busy.current=true;setTaking(true);setError('')
  try{
   await assignLead()
   notify(canStart&&lead.operatorId&&lead.operatorId!==session.userId?w.started:w.taken);await onChanged()
  }catch(e){setError(errorText(e));await onChanged()}finally{busy.current=false;setTaking(false)}
 }
 async function claimForCall(){
  await assignLead()
  await onChanged()
 }
 function callVoiceMom(){
  if(busy.current)return
  dock.dial(lead.id,contactName,(mode,attemptId)=>apiClient<PhoneRoute>(leadPath(lead.id)+'/phone',
   {method:'POST',keepalive:mode==='softphone',...jsonBody({mode,attemptId})}),canCall?undefined:claimForCall)
 }
 async function callTelnyx(){
  if(busy.current)return
  if(!canCall){
   busy.current=true;setTaking(true);setError('')
   try{await claimForCall()}
   catch(e){setError(errorText(e));await onChanged();return}
   finally{busy.current=false;setTaking(false)}
  }
  telnyx.open({leadId:lead.id,projectId:lead.projectId,number:contactName})
 }
 if(!canQualify&&!canCall&&!canComment&&!canStart&&!canClaim)return null
 return <div className="ma-quick-buttons">
  {(canStart||canClaim)&&<button type="button" className="ma-take" aria-label={canStart?w.start:w.claim} title={canStart?w.start:w.claim} disabled={taking} onClick={()=>void take()}><UserCheck size={16}/><span>{canStart?w.start:w.claim}</span></button>}
  {!isDeskSupervisor(session)&&(canCall||canClaim)&&!lead.isTest&&lead.confirmationStatus!=='rejected'&&lead.phone&&lead.qualityStatus==='valid'&&hasContactBasis(lead)&&
   <button type="button" className="ma-call" aria-label={callLabel} title={callLabel} disabled={taking||dock.busy||telnyx.loading}
    onClick={telnyx.primary?()=>void callTelnyx():callVoiceMom}>
    <Phone size={15} aria-hidden="true"/><span>{callLabel}</span>
   </button>}
  {canQualify&&<button type="button" className="desk-edit-qualification" data-record-action={w.editQualification} title={w.editQualification} aria-label={w.qualification+' · '+name} aria-haspopup="dialog" aria-expanded={current==='qualification'} onClick={event=>edit('qualification',event.currentTarget)}><ClipboardCheck size={15} aria-hidden="true"/><span>{w.qualification}</span></button>}
  {canComment&&<button type="button" className="desk-add-comment" data-record-action={w.comment} title={w.comment} aria-label={w.comment+' · '+name} aria-haspopup="dialog" aria-expanded={current==='comment'} onClick={event=>edit('comment',event.currentTarget)}><MessageSquare size={15} aria-hidden="true"/><span>{w.comment}</span></button>}
  {error&&<p role="alert">{t(error)}</p>}
 </div>
}
