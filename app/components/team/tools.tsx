'use client'
import {useEffect,useLayoutEffect,useId,useRef,useState,type ReactNode} from 'react'
import {t} from './astra-text'
import {helpInForm,type GuidedForm} from './orbit-actions'
import {openMessenger} from './messenger-state'
import {ArrowUpRight,LoaderCircle,MessagesSquare,RefreshCw,Sparkles,X} from 'lucide-react'
import {useFeedback} from './feedback'
import {ui} from '../i18n/interface'
import {localeFormat} from '../i18n/core'
import {readError,send,team,signIn} from '../requests'
export {readError,send,team,signIn,useLoad} from '../requests'
import type {GooglePurpose} from '../../lib/team'
import type {Desk} from '../../server/team'
export type {Desk}
export type View=string
export const openLink=(href:string)=>!window.dispatchEvent(new CustomEvent('ym:open',{detail:href,cancelable:true}))
export type Go=(view:View,day?:string)=>void
// Reuse the same draft guards that protect these panels on a normal page exit.
export function canNavigate(){
  const safe=window.dispatchEvent(new Event('beforeunload',{cancelable:true}))
  return safe||window.confirm(ui('Залишилися незбережені зміни. Вийти без збереження?'))
}
export function useDraftGuard(edited:boolean){
  // Register before the following click, even on a heavily loaded phone.
  useLayoutEffect(()=>{
    if(!edited)return
    const guard=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',guard)
    return ()=>window.removeEventListener('beforeunload',guard)
  },[edited])
}
export const refresh=()=>window.dispatchEvent(new Event('bos-refresh'))
export function useAction(updated:()=>void=refresh){
  const {cue}=useFeedback()
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const lock=useRef(false)
  const run=async(fn:()=>Promise<unknown>,success='',sound?:Parameters<typeof cue>[0])=>{
    if(lock.current)return false
    lock.current=true;setBusy(true);setError('');setNotice('')
    try{
      await fn()
      setNotice(success);updated()
      if(sound||success)cue(sound??'saved')
      return true
    }catch(e){
      setError(readError(e));cue('error')
      if([403,409].includes((e as {status:number}).status))updated()
      return false
    }finally{lock.current=false;setBusy(false)}
  }
  return {run,busy,error,notice,clear:()=>{setError('');setNotice('')},
    feedback:error?<p className="ym-warning" role="alert">{ui(error)}</p>:notice?<p className="ym-success" role="status">{ui(notice)}</p>:null}
}
export function State({query}:{query:{data?:unknown;error?:string;retry:()=>void}}){
  if(query.error)return <div role="alert" className="ym-warning">{ui(query.error)} <button className="ym-link" onClick={query.retry}><RefreshCw size={14}/>{ui("Повторити")}</button></div>
  return !query.data?<p className="ym-loading" role="status"><LoaderCircle size={16}/>{ui(" Завантаження…")}</p>:null
}
export function Modal({title,onClose,children,busy=false,draft=false,hint}:{title:string;hint?:GuidedForm;onClose:()=>void;children:ReactNode;busy?:boolean;draft?:boolean}){
  const dialog=useRef<HTMLDialogElement>(null),id=useId()
  const [edited,mark]=useState(false)
  useDraftGuard(edited||draft)
  function dismiss(){
    if(!busy&&(!(edited||draft)||canNavigate()))onClose()
  }
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog className="ym-modal" ref={dialog} aria-labelledby={id} onCancel={e=>{e.preventDefault();dismiss()}}
    onInput={e=>{const control=e.target as HTMLElement
      if(!control.closest('.ya-checklist,.ax-routine')&&control.matches("form :is(input:not([type=search]),textarea,select)"))mark(true)}}>
    <header className="ym-between"><h2 id={id}>{title}</h2>
      <button disabled={busy} className="ym-icon" type="button" aria-label={ui("Закрити")} onClick={dismiss}><X size={19}/></button>
      {hint&&<button type="button" className="ym-icon ym-open-inline" title={t('floatChat')} aria-label={t('floatChat')}
        onClick={()=>openMessenger()}><MessagesSquare size={17}/></button>}
      {hint&&<button type="button" className="ym-icon or-context" disabled={busy} title={t('orFields')} aria-label={t('orFields')}
        onClick={()=>helpInForm(hint)}><Sparkles size={17}/></button>}
    </header>
    {children}
  </dialog>
}
export const dateText=(v:string,year=false)=>new Intl.DateTimeFormat(localeFormat(),{day:'numeric',month:'short',...(year?{year:'numeric'}:{}),timeZone:'Europe/Kyiv'}).format(new Date(v))
export const clockText=(v:string|number)=>new Intl.DateTimeFormat(localeFormat(),{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Kyiv'}).format(new Date(v))
export const stamp=(v:string)=>dateText(v)+' · '+clockText(v)
export const f=(data:FormData,key:string)=>String(data.get(key)??'').trim()
export const uid=()=>crypto.randomUUID()
export function Integration({desk,purpose}:{desk:Desk;purpose:GooglePurpose}){
  const action=useAction()
  const linked=desk.google.connected.includes(purpose)
  const title={docs:'Google Docs · Drive',mirror:'Google · Workspace',mail:'Gmail',calendar:'Google Calendar',directory:'Google Admin'}[purpose]
  const available=desk.google.configured&&desk.google.email
  return <div className="ym-connection">
    <div><b>{title}</b><small>{!desk.google.configured?ui('Потрібне налаштування Google OAuth'):!desk.google.email?ui('Власник має вказати робочу адресу у розділі «Команда»'):desk.google.email}</small></div>
    {linked?<button className="ym-btn" disabled={action.busy} onClick={()=>{if(confirm(ui('Від’єднати {0} у Workspace bOS?',title)))void action.run(()=>send(team+'disconnect',{purpose}))}}>{ui("Від’єднати")}</button>:
      <button className="ym-btn" disabled={action.busy||!available} onClick={()=>void action.run(()=>signIn('google',purpose))}>{ui("Під’єднати ")}<ArrowUpRight size={15}/></button>}
    {action.feedback}
  </div>
}
export function downloadCsv(name:string,rows:(string|number|null)[][]){
  const encode=(v:string|number|null)=>{
    let s=String(v??'')
    if(typeof v==='string'&&/^\s*[=+\-@]/.test(s))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }
  const source=rows.map(r=>r.map(encode).join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\ufeff',source],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download=name+'.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function Pagination({page,more,onPage}:{page:number;more:boolean;onPage:(page:number)=>void}){
  return page>1||more?<div className="ym-row ym-pages"><button className="ym-btn" disabled={page===1} onClick={()=>onPage(page-1)}>{ui("Назад")}</button>{page}
    <button disabled={!more} className="ym-btn" onClick={()=>onPage(page+1)}>{ui("Далі")}</button></div>:null
}
