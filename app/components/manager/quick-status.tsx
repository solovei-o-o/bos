'use client'

import {useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode} from 'react'
import {Check, ChevronDown} from 'lucide-react'
import {Popover} from 'radix-ui'
import {jsonBody} from '../api'
import {useI18n} from '../i18n'
import {adminBase, errorText} from '../leadgen/api'
import type {Api, Lead, Session} from '../leadgen/types'
import {Alert, Badge, Field} from '../leadgen/ui'
import {clientWall} from '../../lib/callback-time'
import {bulkWords} from './bulk-status'
import {deskStatusLabel} from './desk-status'
import {CallbackField} from './callback-clock'
import {quickActionAllowed, quickWords} from './quick-lead'

const statuses = ['contacting', 'no_answer', 'callback', 'confirmed', 'rejected'] as const
type Status = typeof statuses[number]
type RequiredField = Extract<Status, 'callback' | 'rejected'>
type PanelProps = {
  lead:Lead; session:Session; apiClient:Api; label:string
  onChanged:()=>Promise<void>; notify:(message:string)=>void; close:()=>void
  onDirtyChange:(dirty:boolean)=>void; mayLeave:()=>boolean
}
type Props = PanelProps & {
  badge:ReactNode; open:boolean; onOpen:(button:HTMLButtonElement)=>void
}

export function RowStatus({badge,open,onOpen,...props}:Props) {
  const {locale,dir} = useI18n()
  const button = useRef<HTMLButtonElement>(null)
  const savingRef = useRef(false)
  const [host,setHost] = useState<HTMLElement|null>(null)
  function changeOpen(next:boolean) {
    if(next && button.current) {
      setHost(button.current.closest<HTMLElement>('.manager-workspace') || button.current.closest<HTMLElement>('.lux-locale-root'))
      onOpen(button.current)
    } else if(!savingRef.current && props.mayLeave()) {
      props.onDirtyChange(false)
      props.close()
    }
  }
  return <Popover.Root modal={false} open={open} onOpenChange={changeOpen}>
    <Popover.Trigger asChild><button ref={button} type="button" className="desk-status-button" data-record-action={quickWords[locale].status}
      title={quickWords[locale].status} aria-label={props.label} aria-haspopup="menu"
      onClick={event=>event.stopPropagation()}
      onKeyDown={event=>{if(!open && (event.key==='ArrowDown' || event.key==='ArrowUp')){event.preventDefault();changeOpen(true)}}}>
      {badge}<ChevronDown size={12} aria-hidden="true"/>
    </button></Popover.Trigger>
    {open&&<Popover.Portal container={host}><StatusOptions {...props} savingRef={savingRef} dir={dir}/></Popover.Portal>}
  </Popover.Root>
}

function StatusOptions({lead,session,apiClient,label,notify,onChanged,close,onDirtyChange,mayLeave,savingRef,dir}:PanelProps & {
  savingRef:React.RefObject<boolean>;dir:'ltr'|'rtl'
}) {
  const {locale,t}=useI18n(), w=quickWords[locale],bulk=bulkWords[locale]
  const [snapshot,setSnapshot]=useState(lead)
  const [field,setField]=useState<RequiredField|null>(null)
  const [wall,setWall]=useState(()=>lead.callbackAt?clientWall(lead.callbackAt):'')
  const [reason,setReason]=useState('')
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const [conflict,setConflict]=useState(false)
  const panel=useRef<HTMLDivElement>(null)
  const currentStatus=snapshot.deskStatus??snapshot.confirmationStatus
  const [tabStop,setTabStop]=useState<Status>(statuses.find(status=>status===currentStatus)??statuses[0])
  const lastChoice=useRef(currentStatus)
  const dirty=useRef(false)
  const path=adminBase+'/leads/'+encodeURIComponent(lead.id)
  function markDraft(value:boolean){dirty.current=value;onDirtyChange(value)}
  useEffect(()=>()=>onDirtyChange(false),[onDirtyChange])
  function focusChoice(){
    const buttons=Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('[data-status]')??[])
    const choice=buttons.find(item=>item.dataset.status===lastChoice.current)??buttons[0]
    choice?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    if(field)panel.current?.querySelector<HTMLInputElement>('input:not([type=hidden])')?.focus({preventScroll:true})
    else focusChoice()
  },[field])

  async function save(status:Status,extra:{callbackAt?:string;reason?:string}={}) {
    if(savingRef.current || conflict || !quickActionAllowed('status',snapshot,session))return
    savingRef.current=true;setBusy(true);setError('');onDirtyChange(true)
    try{
      let payload
      if(session.appRole==='manager' && !snapshot.isTest) {
        payload={preserveAnswers:true}
      } else {
        // Legacy owner and practice permissions require the original full-answer contract.
        const original=snapshot.answers?snapshot:await apiClient<Lead>(path)
        if(original.revision!==snapshot.revision){
          setConflict(true);setError(bulk.conflict);return
        }
        if(!original.answers)throw Error(w.reload)
        payload={answers:original.answers}
      }
      const result=await apiClient<{routingPending?:boolean}>(path+'/qualify',{
        method:'POST',...jsonBody({...payload,status,...extra,revision:snapshot.revision})
      })
      markDraft(false);notify(result.routingPending?bulk.pending:w.saved);close();void onChanged()
    }catch(cause){
      setConflict((cause as {code?:string}|null)?.code==='leadgen_revision_conflict')
      setError(errorText(cause))
    }finally{
      savingRef.current=false;setBusy(false);onDirtyChange(dirty.current)
    }
  }
  function choose(status:Status){
    if(savingRef.current||conflict)return
    lastChoice.current=status
    if(status==='callback'||status==='rejected'){
      setError('');setField(status)
    } else if(status===currentStatus)close()
    else void save(status)
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(field==='callback'){
      const callbackAt=String(new FormData(event.currentTarget).get('callbackAt')||'')
      if(callbackAt)void save(field,{callbackAt})
    }else if(field==='rejected'&&reason.trim())void save(field,{reason:reason.trim()})
  }
  function resetFields(record:Lead){
    markDraft(false);setField(null);setReason('');setWall(record.callbackAt?clientWall(record.callbackAt):'');setError('')
  }
  async function reload(){
    if(savingRef.current || !mayLeave())return
    savingRef.current=true;setBusy(true)
    try{
      const record=await apiClient<Lead>(path)
      resetFields(record);setSnapshot(record);lastChoice.current=record.deskStatus??record.confirmationStatus
      setConflict(false);void onChanged()
    }catch(cause){setError(errorText(cause))}
    finally{savingRef.current=false;setBusy(false)}
  }
  function menuKeys(event:KeyboardEvent<HTMLDivElement>){
    const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-status]:enabled'))
    if(!buttons.length)return
    const i=buttons.indexOf(document.activeElement as HTMLButtonElement)
    let next:number
    switch(event.key){
      case 'ArrowDown':next=(i+1)%buttons.length;break
      case 'ArrowUp':next=(i+buttons.length-1)%buttons.length;break
      case 'Home':next=0;break
      case 'End':next=buttons.length-1;break
      default:return
    }
    event.preventDefault();buttons[next].focus({preventScroll:true})
  }
  const eligible=quickActionAllowed('status',snapshot,session)
  return <Popover.Content ref={panel} className="desk-status-popover" role="region" aria-label={label} dir={dir}
    align="start" sideOffset={4} collisionPadding={8} hideWhenDetached
    onOpenAutoFocus={event=>{event.preventDefault();focusChoice()}}
    onEscapeKeyDown={event=>{if(savingRef.current)event.preventDefault()}}
    onInteractOutside={event=>{if(savingRef.current||dirty.current)event.preventDefault()}}
    onKeyDown={event=>{if(event.key!=='Escape')event.stopPropagation()}}
    onClick={event=>event.stopPropagation()}>
    {!eligible?<Alert>{t('Это действие недоступно для вашей роли.')}</Alert>:field?
      <form className="desk-status-fields" onSubmit={submit} onChangeCapture={()=>markDraft(true)}>
        <strong>{deskStatusLabel(field,t)}</strong>
        {field==='callback'?<CallbackField wall={wall} onWall={setWall} previous={snapshot.callbackAt} busy={busy}/>:
          <Field label={t('Причина отказа')}><input name="reason" required maxLength={250} pattern={'.*\\S.*'} disabled={busy}
            value={reason} onChange={event=>setReason(event.target.value)}/></Field>}
        <div className="desk-status-footer">
          <button type="button" className="lr-secondary" disabled={busy} onClick={()=>{if(mayLeave())resetFields(snapshot)}}>{t('Назад')}</button>
          <button type="submit" className="lr-primary" disabled={busy||conflict}>{busy?t('Сохраняется…'):t('Применить')}</button>
        </div>
      </form>:
      <div role="menu" aria-label={label} className="desk-status-options" onKeyDown={menuKeys}>
        {statuses.map(status=><button key={status} type="button" role="menuitemradio" data-status={status} data-desk-status={status}
          aria-checked={currentStatus===status} aria-disabled={busy||conflict} tabIndex={tabStop===status?0:-1}
          onFocus={()=>setTabStop(status)}
          title={status==='confirmed'?bulk.route:undefined} onClick={()=>choose(status)}>
          <Badge value={status}>{deskStatusLabel(status,t)}</Badge>{currentStatus===status&&<Check size={15} aria-hidden="true"/>}
        </button>)}
      </div>}
    {!snapshot.operatorId&&eligible&&!field&&<small className="lg-help">{w.claimHint}</small>}
    {busy&&!field&&<small role="status">{t('Сохраняется…')}</small>}
    {error&&<Alert error>{t(error)} {conflict&&<button type="button" disabled={busy} className="ma-inline" onClick={()=>void reload()}>{w.reload}</button>}</Alert>}
  </Popover.Content>
}
