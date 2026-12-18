'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
import {tr,type Locale} from './i18n/core'
import {api,jsonBody} from './api'
import {newPasswordTab,requestTab} from '../lib/tab-session'
import type {GooglePurpose} from '../lib/team'

// Shared by sign-in and the workspace. Keep this entry free of chat,
// department screens and the authenticated assistant.
export const send=<T=unknown,>(path:string,value:unknown)=>api<T>(path,{method:'POST',...jsonBody(value)})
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
export function useLoad<T>(request:string|null|{path:string;language:Locale},ms=0,background=false){
  const path=request&&typeof request==='object'?request.path:request
  const language=request&&typeof request==='object'?request.language:undefined
  const [state,set]=useState<{path:string;data?:T;error?:string;at?:number}>()
  const [revision,reload]=useState(0)
  const retry=useCallback(()=>reload(v=>v+1),[])
  // Inbox events can arrive faster than a read completes. Keep the current
  // request and queue one follow-up. A new scope or manual retry still aborts.
  const current=useRef<(()=>Promise<void>)|null>(null)
  const revalidate=useCallback(()=>{void current.current?.()},[])
  useEffect(()=>{
    if(!path)return
    const controller=new AbortController()
    let busy=false,queued=false
    const load=async()=>{
      if(controller.signal.aborted||document.hidden&&!background)return
      if(busy){queued=true;return}
      busy=true
      try{
        const url=language?path+(path.includes('?')?'&':'?')+'lang='+language:path
        const data=await api<T>(url,{signal:controller.signal})
        if(!controller.signal.aborted)set({path,data,at:Date.now()})
      }catch(e){
        if(controller.signal.aborted)return
        const status=(e as {status?:number}).status
        if(status===401){set({path,error:readError(e)});window.location.replace('/crm');return}
        set(prev=>({path,error:readError(e),...(status!==403&&status!==404&&status!==409&&prev?.path===path?{data:prev.data,at:prev.at}:{})}))
      }finally{
        busy=false
        if(queued){queued=false;void load()}
      }
    }
    current.current=load
    void load()
    const timer=ms?setInterval(load,ms):null
    document.addEventListener('visibilitychange',load)
    window.addEventListener('focus',load)
    window.addEventListener('bos-refresh',load)
    return ()=>{
      current.current=null
      controller.abort()
      if(timer)clearInterval(timer)
      window.removeEventListener('bos-refresh',load)
      window.removeEventListener('focus',load)
      document.removeEventListener('visibilitychange',load)
    }
  },[path,language,ms,revision,background])
  return {data:state?.path===path?state.data:undefined,error:state?.path===path?state.error:undefined,
    at:state?.path===path?state.at:undefined,retry,revalidate}
}
