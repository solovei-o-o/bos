'use client'
import { lazy, Suspense, useEffect, useState } from 'react'
import {DeviceStore,SettingsContext} from '../display/device-store'
import { DisplayProvider } from '../display/provider'
import { startPasswordTabFromLocation } from '../../lib/tab-session'
import {KeySheet,useKeySheet} from '../auth/key-sheet'
import {officeStyles} from '../auth/office-styles'
import { Login, SignInPending, OfficeRetry } from '../auth/login'
import { I18nProvider, useI18n } from '../i18n'
import { readSession } from './api'
import type { Session } from './types'
import type { WorkspaceMode } from './staff-workspace'
import {localSeat,serverSeat} from '../../lib/server-seat'
import {ServerStart} from '../team/server-start'
import { Busy } from '../form-controls'
import '../corporate/office.css'

import type {BrowserResult} from '../team/identity/browser'
const Assigned=lazy(()=>import('../team/identity/Assigned'))
const CloudSpace=lazy(()=>import('../team/space/CloudSpace'))
const cloudView=()=>{
 const q=new URLSearchParams(location.search)
 return (serverSeat||localSeat)&&(history.state?.bosTerminal===true||location.pathname==='/crm'&&q.get('view')==='space'&&q.get('mode')==='cloud')
}
const TeamWorkspace = lazy(() => import('../team/workspace'))
const SupervisorWorkspace = lazy(() => import('../supervisor/workspace'))


export function LeadgenApp({mode='workspace'}:{mode?:WorkspaceMode}){return useKeySheet()?<KeySheet/>:<I18nProvider showMaintenanceNotice><AuthenticatedWorkspace key={mode}/></I18nProvider>}
function AuthenticatedWorkspace(){
 const {t}=useI18n()
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  const restore=(event:PageTransitionEvent)=>{if(event.persisted)setAttempt(value=>value+1)}
  window.addEventListener('pageshow',restore)
  return ()=>window.removeEventListener('pageshow',restore)
 },[])
 const [result,setResult]=useState<{attempt:number;session:Session|null;status:number;gate?:BrowserResult;device?:DeviceStore;cloud?:boolean;styleError?:boolean}|null>(null)
 useEffect(()=>result?.device?.listen(),[result?.device])
 useEffect(()=>{
  if(new URLSearchParams(location.search).has('app-key'))return
  const controller=new AbortController()
  startPasswordTabFromLocation()
  let unwatch:(()=>void)|undefined
  async function load(){
   if(localSeat){
    const {recognize,watch}=await import('../team/identity/browser')
    const gate=await recognize(controller.signal)
    if(controller.signal.aborted)return
    if(gate){
     unwatch=watch(gate,()=>setAttempt(value=>value+1))
     const f=gate.policy.front
     const query=new URLSearchParams(location.search)
     const landing=location.pathname==='/crm'&&(!query.has('view')||cloudView()&&['thread',''].includes(query.get('desk')??''))
     if(gate.policy.blocked||gate.policy.managed||f==='focus'&&landing){
      await officeStyles(true)
      if(!controller.signal.aborted)setResult({attempt,session:null,status:200,gate})
      return
     }
     if(landing&&f==='classic'&&cloudView())history.replaceState(null,'','/crm')
     else if(landing&&f==='space'&&!cloudView()&&['owner','project_manager','affiliate','finance'].includes(gate.role))
       history.replaceState(null,'','/crm?view=space&mode=cloud&scene=orbit&desk=thread')
     else if(landing&&f==='space'&&!cloudView()&&!['supervisor','shift_lead'].includes(gate.role))
       history.replaceState(null,'','/crm?view=space')
    }
   }
   const {deviceKey,...session}=await readSession(controller.signal,true)
   if (controller.signal.aborted) return
   if (session.role==='operator' && session.capabilities?.includes('shift.read') &&
       window.location.pathname.replace(/\/$/,'')==='/supervisor') {
    window.location.replace('/manager?tab=team')
    return
   }
   if (session.role === 'supervisor' && window.location.pathname.replace(/\/$/, '') !== '/supervisor') {
    window.location.replace('/supervisor')
    return
   }
   // The cloud scene has no device store or native bridge. Applications mount only when explicitly selected.
   if(session.appRole&&cloudView()&&localSeat&&!['owner','project_manager','affiliate','finance'].includes(session.membershipRole??session.appRole)){
    window.location.replace('/crm')
    return
   }
   if(session.appRole&&cloudView()){
    // The local first visit starts on the short sign-in sheet. Even a direct
    // desk needs the integrity-checked layout before sizing its first frame.
    if(localSeat){
     try{await officeStyles(true)}
     catch{
      if(!controller.signal.aborted)setResult({attempt,session:null,status:503,styleError:true})
      return
     }
    }
    if(!controller.signal.aborted)setResult({attempt,session,status:200,cloud:true})
    return
   }
   if (session.appRole && window.location.pathname === '/crm') {
    const returnTo = new URLSearchParams(window.location.search).get('returnTo')
    if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
     const destination = new URL(returnTo, window.location.origin)
     const allowed = (destination.pathname === '/dot-connect' && typeof session.needsDotPairing === 'boolean') || ['/office', '/office/', '/map.html', '/vault', '/insights'].includes(destination.pathname)
       || destination.pathname.startsWith('/design/')
     if (allowed && destination.origin === window.location.origin) {
      window.location.replace(destination.href)
      return
     }
    }
   }
   if(serverSeat&&session.appRole&&session.role!=='supervisor')void import('../team/workspace').catch(()=>{})
   try{await officeStyles(true)}
   catch{
    if(!controller.signal.aborted)setResult({attempt,session:null,status:503,styleError:true})
    return
   }
   if(controller.signal.aborted)return
   const device=await DeviceStore.load(session.tenantId+'/'+session.userId,deviceKey)
   if(controller.signal.aborted){device.lock();return}
   setResult({attempt,session,status:200,device})
  }
  void load().catch(cause=>{
   if(!controller.signal.aborted)setResult({attempt,session:null,status:Number((cause as {status?:number})?.status)||503})
  })
  return ()=>{controller.abort();unwatch?.()}
 },[attempt])
 if(!result||result.attempt!==attempt)return serverSeat?<ServerStart/>:<SignInPending label={t('Проверяем доступ…')}/>
 if(result.styleError)return <OfficeRetry onRetry={()=>setAttempt(value=>value+1)}/>
 const {session,status}=result
 if(result.gate)return <Suspense fallback={<ServerStart/>}><Assigned initial={result.gate} retry={()=>setAttempt(value=>value+1)}/></Suspense>
 if(session?.appRole&&result.cloud)return <Suspense fallback={<ServerStart/>}><CloudSpace session={session}/></Suspense>
 if (session?.appRole&&result.device) {
  return <SettingsContext.Provider value={result.device}><Suspense fallback={serverSeat?<ServerStart/>:<div className="lr-workspace lg-login"><Busy label={t('Открываем рабочее пространство…')}/></div>}>
   {session.role === 'supervisor'
    ? <DisplayProvider><SupervisorWorkspace session={session}/></DisplayProvider>
    : <DisplayProvider session={session}><TeamWorkspace session={session}/></DisplayProvider>}
  </Suspense></SettingsContext.Provider>
 }
 return <Login denied={status===403} unavailable={status!==401&&status!==403} onRetry={()=>setAttempt(value=>value+1)} onSuccess={()=>setAttempt(value=>value+1)}/>
}
