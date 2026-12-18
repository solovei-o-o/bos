'use client'
import {useEffect,useState} from 'react'
import {api} from '../../api'

export function notifyInbox(quiet=false){
  window.dispatchEvent(new Event('ym:refresh-inbox'))
  if(!quiet)window.dispatchEvent(new Event('office:comms-updated'))
}

export function useInboxRefresh(retry:()=>void){
  useEffect(()=>{
    // A receipt and its transport notification usually arrive together.
    let timer=0
    const check=()=>{
      if(timer)return
      timer=window.setTimeout(()=>{timer=0;retry()},90)
    }
    window.addEventListener('ym:refresh-inbox',check)
    return ()=>{clearTimeout(timer);window.removeEventListener('ym:refresh-inbox',check)}
  },[retry])
}

// One subscription per foreground workspace, shared by the drawer, message
// history and badges. A dropped connection falls back to normal polling.
export function useChatEvents(enabled:boolean){
  const [active,connected]=useState(false)
  useEffect(()=>{
    if(!enabled)return
    const client=crypto.randomUUID().replaceAll('-','')
    let marker='',timer=0,controller:AbortController|undefined,delay=800,expire=0
    async function subscribe(){
      if(document.hidden||controller)return
      const request=new AbortController()
      controller=request
      const timeout=window.setTimeout(()=>request.abort(),18000)
      let next=50
      try{
        const {cursor}=await api<{cursor:string}>('/api/team/chat-watch?client='+client+'&since='+marker,{signal:request.signal})
        if(controller!==request)return
        if(!/^[a-f0-9]{64}$/.test(cursor))throw Error()
        const previous=marker
        marker=cursor
        if(previous!==cursor){
          const quiet=previous.slice(0,32)===marker.slice(0,32)
          notifyInbox(!previous||quiet)
          if(quiet){
            clearTimeout(expire)
            expire=window.setTimeout(()=>notifyInbox(true),5600)
          }
        }
        delay=800;connected(true)
      }catch{
        if(controller!==request)return
        connected(false);next=delay;delay=Math.min(20000,delay*2)
      }finally{
        clearTimeout(timeout)
        if(controller===request){
          controller=undefined
          timer=window.setTimeout(subscribe,next)
        }
      }
    }
    function stop(){
      clearTimeout(timer);clearTimeout(expire)
      controller?.abort();controller=undefined
    }
    function visibility(){stop();if(!document.hidden)void subscribe()}
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('online',visibility)
    void subscribe()
    return ()=>{
      stop();document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('online',visibility)
    }
  },[enabled])
  return enabled&&active
}
