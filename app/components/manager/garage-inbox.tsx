'use client'

import { useCallback, useEffect, useRef } from 'react'
import { usePhoneDock } from '../leadgen/call-window'
import './garage-inbox.css'

type CallEvent = CustomEvent<{ frame: Window; action: 'reserve' | 'release' }>
const colors={canvas:'bg',surface:'panel',raised:'inset',line:'edge',text:'ink',muted:'muted',
  accent:'accent',on:'accent-ink',tint:'inset',success:'green',warning:'amber'}

export const inboxWords = {
  uk:{title:'Чат сайту Group A',loading:'Відкриваємо чат сайту…',unavailable:'Чат сайту недоступний.',waiting:'очікують дзвінка',unanswered:'діалоги чекають на відповідь',inCall:'Триває дзвінок із сайту'},
  en: { title:'Website inbox', loading:'Opening the website inbox…', unavailable:'The website inbox is unavailable.', waiting:'waiting for a call', unanswered:'conversations awaiting a reply', inCall:'Website call in progress' },
  ru: { title:'Чат сайта', loading:'Открываем чат сайта…', unavailable:'Чат сайта недоступен.', waiting:'ожидают звонка', unanswered:'диалоги ждут ответа', inCall:'Идёт звонок с сайта' },
  he: { title:'פניות מהאתר', loading:'פותחים את תיבת הפניות מהאתר…', unavailable:'תיבת הפניות מהאתר אינה זמינה.', waiting:'ממתינים לשיחה', unanswered:'שיחות ממתינות למענה', inCall:'שיחה מהאתר מתנהלת' },
}

export function GarageInbox({visible,title,appearance,onCall}:{
  visible:boolean;title:string;appearance:string;onCall:(active:boolean)=>void
}) {
  const frame=useRef<HTMLIFrameElement>(null)
  const held=useRef<null|(()=>void)>(null)
  const {reserveWebCall}=usePhoneDock()
  const release=useCallback(()=>{
    if(!held.current)return
    held.current();held.current=null;onCall(false)
  },[onCall])
  const syncFrame=useCallback(()=>{
    const style=getComputedStyle(frame.current?.closest('.ym')??document.documentElement)
    const palette=Object.fromEntries(Object.entries(colors).map(([key,variable])=>[key,style.getPropertyValue('--'+variable).trim()]))
    frame.current?.contentWindow?.postMessage({type:'crm:garage-view',visible,locale:appearance,
      scheme:document.documentElement.dataset.officeTheme,palette},window.location.origin)
  },[visible,appearance])
  useEffect(()=>{
    syncFrame()
    const observer=new MutationObserver(syncFrame)
    observer.observe(document.documentElement,{attributeFilter:['data-office-theme','class']})
    return ()=>observer.disconnect()
  },[appearance,syncFrame])
  useEffect(()=>{
    function onCallEvent(event:Event){
      const {detail}=event as CallEvent
      if(!detail||detail.frame!==frame.current?.contentWindow)return
      if(detail.action==='release'){release();return}
      if(detail.action!=='reserve')return
      if(held.current){event.preventDefault();return}
      held.current=reserveWebCall()
      if(!held.current){event.preventDefault();return}
      onCall(true)
    }
    window.addEventListener('crm:garage-call',onCallEvent)
    return ()=>{window.removeEventListener('crm:garage-call',onCallEvent);release()}
  },[onCall,release,reserveWebCall])
  return <iframe ref={frame} className="ma-garage-frame" title={title} hidden={!visible}
    allow="microphone 'self'; autoplay 'self'" src="/garage-inbox?view=crm" onLoad={syncFrame}/>
}
