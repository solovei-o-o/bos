'use client'
import {useCallback,useEffect,useEffectEvent,useMemo,useRef,useState} from 'react'
import {tr,type Locale} from './i18n/core'
import {watchReads} from '../lib/refresh-loop.ts'
import {createSubmission} from '../lib/submission.ts'
import {api,jsonBody} from './api'
import {newPasswordTab,requestTab} from '../lib/tab-session'
import type {GooglePurpose} from '../lib/team'

// Shared by sign-in and the workspace. Keep this entry free of chat,
// department screens and the authenticated assistant.
export const send=<T=unknown,>(path:string,value:unknown)=>api<T>(path,{method:'POST',...jsonBody(value)})
export function useSubmission(){
  const [request]=useState(()=>createSubmission(send))
  return request
}
export const team='/api/team/'
export const readError=(e:unknown)=>e instanceof Error?e.message:tr('Не удалось загрузить данные.')
export async function signIn(provider:'google'|'chatgpt'|'slack'|'openai'|'apple',purpose:GooglePurpose|'login'|'link'|'messages'='login',issuer?:'crm'|'office'){
  if(purpose==='login')newPasswordTab()
  const {url}=await send<{url:string}>(team+'auth/start'+(issuer&&provider==='chatgpt'&&purpose==='login'?'?account='+issuer:''),{provider,purpose,tab:await requestTab()??''})
  window.location.assign(url)
}
// Localizing a response does not switch its owner or resource. Keep the
// current editor mounted across translations only. Path changes and access
// failures still clear it, and an obsolete request cannot replace newer data.
export function useLoad<T>(request:string|null|{path:string;language:Locale},ms:number|((data?:T)=>number)=0,background=false){
  const path=request&&typeof request==='object'?request.path:request
  const language=request&&typeof request==='object'?request.language:undefined
  const scope=useMemo(()=>({path}),[path])
  const interval=typeof ms==='number'?ms:undefined
  const nextInterval=useEffectEvent((data?:T)=>typeof ms==='function'?ms(data):ms)
  const [state,set]=useState<{scope:typeof scope;data?:T;error?:string;at?:number}>()
  const [revision,reload]=useState(0)
  const retry=useCallback(()=>reload(v=>v+1),[])
  // Inbox events can arrive faster than a read completes. Keep the current
  // request and queue one follow-up. A new scope or manual retry still aborts.
  const current=useRef<(()=>void)|null>(null)
  const revalidate=useCallback(()=>{void current.current?.()},[])
  useEffect(()=>{
    if(!path)return
    const url=language?path+(path.includes('?')?'&':'?')+'lang='+language:path
    let latest:T|undefined
    const loop=watchReads(async signal=>{
      try{
        const data=await api<T>(url,{signal})
        if(!signal.aborted){latest=data;set({scope,data,at:Date.now()})}
      }catch(e){
        if(signal.aborted)return
        const status=(e as {status?:number}).status
        if(status===401){set({scope,error:readError(e)});window.location.replace('/crm');return}
        const denied=status===403||status===404||status===409
        if(denied)latest=undefined
        set(prev=>({scope,error:readError(e),...(!denied&&prev?.scope===scope?{data:prev.data,at:prev.at}:{})}))
      }
    },interval??(()=>nextInterval(latest)),{background,focus:true,refreshEvent:'bos-refresh'})
    current.current=loop.refresh
    return ()=>{current.current=null;loop.stop()}
  },[scope,path,language,interval,revision,background])
  return {data:state?.scope===scope?state.data:undefined,error:state?.scope===scope?state.error:undefined,
    at:state?.scope===scope?state.at:undefined,retry,revalidate}
}
