'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {api} from './api';

type Options<T>={
  version?:number|string
  poll?:number
  read?:(url:string,signal:AbortSignal)=>Promise<T>
}
type Snapshot<T>={scope:object;data:T|null;code:string;status?:number;received:number;readAt:string}
const readApi=<T,>(path:string,signal:AbortSignal)=>api<T>(path,{signal})

// Keep results, errors and timestamps together. Switching away and back to a
// filter before the next response must not restore its obsolete snapshot.
export function useLivePanel<T>(path:string|null,{version=0,poll=30000,read=readApi<T>}:Options<T>={}){
  const scope=useMemo(()=>({path,version,read}),[path,version,read])
  const [rev,bump]=useState(0)
  const [snapshot,setSnapshot]=useState<Snapshot<T>>()
  const latest=useRef(0)
  useEffect(()=>{
    if(!scope.path)return
    const url=scope.path
    const controller=new AbortController()
    let loading=false
    async function load(){
      if(loading)return
      loading=true
      const seq=++latest.current
      try{
        const data=await scope.read(url,controller.signal)
        if(!controller.signal.aborted&&seq===latest.current){
          setSnapshot({scope,data,code:'',received:performance.now(),readAt:new Date().toISOString()})
        }
      }catch(error){
        if(!controller.signal.aborted&&seq===latest.current){
          const {code,status}=(error??{}) as {code?:string;status?:number}
          setSnapshot({scope,data:null,code:code||'failed',status,received:0,readAt:''})
        }
      }finally{loading=false}
    }
    void load()
    if(!poll)return ()=>controller.abort()
    const refresh=()=>{if(document.visibilityState==='visible')void load()}
    const timer=window.setInterval(refresh,poll)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[scope,rev,poll])
  const current=snapshot?.scope===scope?snapshot:null
  return {
    data:current?.data??null,status:current?.status,error:!!current?.code,code:current?.code??'',
    received:current?.received??0,readAt:current?.readAt??'',
    reload:()=>bump(v=>v+1),
    replace:(data:T)=>{
      if(!scope.path)return
      latest.current++
      setSnapshot({scope,data,code:'',received:performance.now(),readAt:new Date().toISOString()})
    },
  }
}
