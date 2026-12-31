import {useLayoutEffect,useMemo} from 'react'
import type {Topic} from './types'

export type Parked={text:string;reply?:number;target?:Topic;request?:{id:string;key:string}}
type Parcel={until:number;request?:string;ready:Promise<{data:ArrayBuffer;iv:Uint8Array<ArrayBuffer>}|undefined>}
const encoder=new TextEncoder(),decoder=new TextDecoder()
const lifetime=30*60_000,limit=24
const aad=(id:string)=>encoder.encode('bos/private/composer/v1/'+id)

// The live editor uses ordinary React state. Park only a sealed copy on
// navigation, avoiding encryption on every keypress. The owning workspace
// creates the cache; there is no cross-tab singleton or persisted key.
export function makeConversationDrafts(){
  const items=new Map<string,Parcel>()
  let key:Promise<CryptoKey>|undefined
  function remove(id:string,request?:string){
    const current=items.get(id)
    if(!current||(request&&request!==current.request))return
    items.delete(id)
    void current.ready.then(blob=>{if(blob)new Uint8Array(blob.data).fill(0)})
  }
  function clear(){
    key=undefined
    for(const id of items.keys())remove(id)
  }
  function prune(){
    const now=Date.now()
    for(const [id,entry] of items)if(now>=entry.until)remove(id)
    if(!items.size)key=undefined
  }
  function save(id:string,body:Parked){
    prune()
    remove(id)
    if(!body.text||!crypto.subtle)return
    if(items.size>=limit)remove(items.keys().next().value!)
    const bytes=encoder.encode(JSON.stringify(body))
    const ready=(async()=>{
      try{
        const iv=crypto.getRandomValues(new Uint8Array(12))
        const secret=await(key??=crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']))
        const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id)},secret,bytes)
        return {data,iv}
      }catch{return undefined}
      finally{bytes.fill(0)}
    })()
    items.set(id,{ready,request:body.request?.id,until:Date.now()+lifetime})
  }
  function load(id:string){
    prune()
    const entry=items.get(id),secret=key
    if(!entry||!secret)return
    return (async()=>{
      try{
        const blob=await entry.ready
        if(!blob||items.get(id)!==entry)return
        const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.iv,additionalData:aad(id)},await secret,blob.data))
        try{
          if(items.get(id)===entry&&Date.now()<entry.until)return JSON.parse(decoder.decode(bytes)) as Parked
        }finally{bytes.fill(0)}
      }catch{return undefined}
    })()
  }
  return {save,load,remove,clear,prune}
}

export type ConversationDrafts=ReturnType<typeof makeConversationDrafts>
export function useConversationDrafts(seat:string|undefined){
  const store=useMemo(()=>seat?makeConversationDrafts():undefined,[seat])
  useLayoutEffect(()=>{
    if(!store)return
    const timer=window.setInterval(store.prune,60000)
    window.addEventListener('pagehide',store.clear)
    return ()=>{clearInterval(timer);window.removeEventListener('pagehide',store.clear);store.clear()}
  },[store])
  return store
}
