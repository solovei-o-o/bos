'use client'
import {ukText,registerLanguages} from '../i18n/uk.ts'
import {useCallback,useEffect,useId,useMemo,useRef,useState} from 'react'
import {Popover} from 'radix-ui'
import {X} from 'lucide-react'
import {useI18n} from '../i18n'
import {jsonBody} from '../api'
import {adminBase,errorText} from '../leadgen/api'
import {CommentList,InternalNotes} from '../leadgen/internalNotes'
import type {Api,Lead,LeadComment,Project,Session} from '../leadgen/types'
import {Alert} from '../leadgen/ui'
import {quickActionAllowed,quickWords} from './quick-lead'
import {QuickQualification} from './quick-qualification'
import {aduPartnerDesk,type AduPartnerSend} from '../../lib/adu-partner'
import './row-editor.css'
import {useIsMobile} from '../../hooks/use-mobile'

const historyLabels=registerLanguages({
 en:{history:'Comment history',loading:'Loading comments…',retry:'Try again'},
 ru:{history:'История комментариев',loading:'Загрузка комментариев…',retry:'Повторить'},
 he:{history:'היסטוריית הערות',loading:'ההערות נטענות…',retry:'ניסיון נוסף'},
})

function CommentHistory({apiClient,path}:{apiClient:Api;path:string}) {
 const {locale,t}=useI18n(),words=historyLabels[locale]
 const [open,setOpen]=useState(false),[comments,setComments]=useState<LeadComment[]|null>(null)
 const [error,setError]=useState(''),[attempt,setAttempt]=useState(0)
 useEffect(()=>{
  if(!open||comments!==null)return
  const controller=new AbortController()
  void apiClient<{comments:LeadComment[]}>(path+'/comments',{signal:controller.signal})
   .then(result=>{if(!controller.signal.aborted)setComments(result.comments)})
   .catch(cause=>{if(!controller.signal.aborted)setError(errorText(cause))})
  return ()=>controller.abort()
 },[open,comments,attempt,path,apiClient])
 return <details onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>{words.history}</summary>
  {open&&(error?<Alert error>{t(error)} <button type="button" onClick={()=>{setError('');setAttempt(n=>n+1)}}>{words.retry}</button></Alert>
    :comments===null?<p role="status">{words.loading}</p>:<CommentList comments={comments}/>)}
 </details>
}

type Props={
 lead:Lead;name:string;anchor:HTMLButtonElement;mode:'comment'|'qualification';project?:Project;session:Session;apiClient:Api
 onClose:(restoreFocus?:boolean)=>void;onChanged:()=>Promise<void>;onSaved:(message:string)=>void;onDirtyChange:(value:boolean)=>void
}

export function RowEditor({lead,name,anchor,mode,project,session,apiClient,onClose,onChanged,onSaved,onDirtyChange}:Props) {
 const {t,locale,dir}=useI18n(),words=quickWords[locale],title=useId()
 const [record,setRecord]=useState(lead),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const dirty=useRef(false),saving=useRef(false),body=useRef<HTMLDivElement>(null)
 const virtualAnchor=useMemo(()=>({current:anchor}),[anchor])
 const isMobile=useIsMobile()
 const beside=mode==='qualification'&&!isMobile
 const path=adminBase+'/leads/'+encodeURIComponent(lead.id)
 const aduPartner=record.projectId===aduPartnerDesk&&!record.isTest
 const markDirty=useCallback((value:boolean)=>{dirty.current=value;onDirtyChange(value)},[onDirtyChange])
 useEffect(()=>()=>onDirtyChange(false),[onDirtyChange])
 function close(restoreFocus=true) {
  if(!saving.current&&(!dirty.current||window.confirm(t('Перейти без сохранения изменений?'))))onClose(restoreFocus)
 }
 function finish(message:string) {
  markDirty(false);onSaved(message);onClose();void onChanged()
 }
 async function saveAnswers(answers:unknown) {
  if(saving.current)return
  saving.current=true;setBusy(true);setError('')
  try {
   const latest=await apiClient<Lead>(path+'/answers',{method:'POST',...jsonBody(answers)})
   if(aduPartner){setRecord(latest);markDirty(false);onSaved(words.answersSaved);void onChanged()}
   else finish(words.answersSaved)
  }catch(cause){setError(errorText(cause))}
  finally{saving.current=false;setBusy(false)}
 }
 async function sendToPartner(input:AduPartnerSend) {
  if(saving.current||dirty.current)return
  saving.current=true;setBusy(true);setError('')
  try {
   await apiClient(path+'/send-to-partner',{method:'POST',...jsonBody(input)})
   finish({uk:ukText('Заявка отправлена партнёру'), en:'Sent to partner',ru:'Заявка отправлена партнёру',he:'נשלח לשותף'}[locale])
  }catch(cause){setError(errorText(cause))}
  finally{saving.current=false;setBusy(false)}
 }
 async function reload() {
  if(saving.current||(dirty.current&&!window.confirm(t('Перейти без сохранения изменений?'))))return
  saving.current=true;setBusy(true)
  try {const latest=await apiClient<Lead>(path);setRecord(latest);markDirty(false);setError('');void onChanged()}
  catch(cause){setError(errorText(cause))}
  finally{saving.current=false;setBusy(false)}
 }
 return <Popover.Root open modal={false}>
  <Popover.Anchor virtualRef={virtualAnchor}/>
  <Popover.Portal container={anchor.closest<HTMLElement>('.manager-workspace')||undefined}>
   <Popover.Content ref={body} dir={dir} className="desk-row-editor" data-mode={mode}
    align={beside?'center':'end'} side={beside?(dir==='rtl'?'right':'left'):'bottom'}
    sideOffset={5} collisionPadding={10} aria-labelledby={title}
    onOpenAutoFocus={event=>{
     event.preventDefault()
     const first=body.current?.querySelector<HTMLElement>('textarea[name=comment],form select,form input:not([type=hidden])')
     const target=first||body.current
     target?.focus({preventScroll:true})
    }}
    onCloseAutoFocus={event=>event.preventDefault()}
    onEscapeKeyDown={event=>{event.preventDefault();close()}}
    onInteractOutside={event=>{
     if(event.target instanceof Node&&anchor.contains(event.target)){event.preventDefault();return}
     event.preventDefault()
     if(!saving.current&&!dirty.current)onClose(false)
    }}>
    <header className="desk-row-editor-heading"><h3 id={title}>{mode==='comment'?words.comment:words.qualification}<small>{name}</small></h3>
     <button type="button" title={words.close} aria-label={words.close} onClick={()=>close()}><X size={16}/></button></header>
    {!quickActionAllowed(mode,record,session)?<Alert>{t('Это действие недоступно для вашей роли.')}</Alert>
    :mode==='comment'?<InternalNotes commentsOnly compactHistory={<CommentHistory apiClient={apiClient} path={path}/>} fixedAudience={session.appRole==='manager'}
      leadId={lead.id} base={adminBase} apiClient={apiClient} tags={[]} comments={[]} onDirtyChange={markDirty} onBusyChange={v=>{saving.current=v}}
      onChanged={async()=>finish(t('Комментарий добавлен'))}/>
    :<>{error&&<Alert error>{t(error)} <button type="button" disabled={busy} onClick={()=>void reload()}>{words.reload}</button></Alert>}
     <QuickQualification key={record.revision} lead={record} project={project} busy={busy} onDirty={markDirty} onSave={saveAnswers}
      partner={aduPartner?{apiClient,path,onSend:sendToPartner}:undefined}/></>}
   </Popover.Content>
  </Popover.Portal>
 </Popover.Root>
}
