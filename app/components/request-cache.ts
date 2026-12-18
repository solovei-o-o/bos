import {allowCache,entryLimit,firstLoad,validator} from '../lib/cache-policy.ts'

// The response pool has no disk backing, no URLs or names as keys and no
// stale/offline path. Only a new authorized match can unlock an existing entry.
type Item={tag:string;cipher:ArrayBuffer;iv:Uint8Array<ArrayBuffer>;time:number}
type Pending={controller:AbortController;read:Promise<Response>;readers:number}
const stored=new Map<string,Item>(),active=new Map<string,Pending>()
const age=3*60_000,limit=2*1024*1024
let current=0,secret:Promise<CryptoKey>|undefined,bytes=0
const encoder=new TextEncoder()
const freshKey=()=>secret??=crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
const aad=(id:string,tag:string)=>encoder.encode('bOS/query/v1/'+id+'/'+tag)
function drop(k:string){
  const v=stored.get(k)
  if(!v)return
  bytes-=v.cipher.byteLength
  stored.delete(k)
}
export function invalidate(){
  current++
  active.clear()
  secret=undefined
  bytes=0
  stored.clear()
}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
  window.addEventListener('ym:logout',invalidate)
  window.addEventListener('pagehide',invalidate)
}
async function fetchValidated(id:string,resource:string,request:RequestInit,revision:number,signal:AbortSignal){
  const original=()=>fetch(resource,{...request,signal})
  if(revision!==current)return original()
  const headers=new Headers(request.headers)
  const now=Date.now()
  for(const [k,v] of stored)if(now-v.time>age||v.time>now)drop(k)
  const item=stored.get(id)
  const key=freshKey().catch(()=>undefined)
  headers.set('X-Bos-If-Current',item?.tag??firstLoad)
  const response=await fetch(resource,{...request,signal,headers})
  if([401,403].includes(response.status)){invalidate();return response}
  const tag=response.headers.get('x-bos-revision')
  if(response.status===204&&!!tag){
    const decrypt=await key
    if(item&&tag===item.tag&&revision===current&&decrypt){
      try{
        const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv,additionalData:aad(id,tag)},decrypt,item.cipher)
        if(revision===current&&!signal.aborted)return new Response(data,{headers:{'Cache-Control':'private, no-store','Content-Type':'application/json'}})
      }catch{/* A corrupt cache is a miss, never a partial response. */}
    }
    drop(id)
    return original()
  }
  if(revision!==current||!tag||!validator.test(tag)||response.status!==200||
     !response.headers.get('content-type')?.startsWith('application/json'))return response
  const data=await response.arrayBuffer()
  const encrypt=await key
  if(encrypt&&data.byteLength<=entryLimit&&revision===current&&!signal.aborted){
    const iv=crypto.getRandomValues(new Uint8Array(12))
    try{
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id,tag)},encrypt,data)
      if(revision===current&&!signal.aborted){
        drop(id)
        stored.set(id,{cipher,iv,time:Date.now(),tag})
        bytes+=cipher.byteLength
        while(bytes>limit||stored.size>32)drop(stored.keys().next().value!)
      }
    }catch{/* Cache errors must not affect the validated network response. */}
  }
  return new Response(data,{headers:{'Cache-Control':'private, no-store','Content-Type':'application/json'}})
}
async function share(p:Pending,signal?:AbortSignal|null){
  signal?.throwIfAborted()
  p.readers++
  let cancel:(()=>void)|undefined
  try{
    const response=await (signal?Promise.race([p.read,new Promise<never>((_,reject)=>{
      cancel=()=>reject(signal.reason)
      signal.addEventListener('abort',cancel,{once:true})
    })]):p.read)
    return p.readers===1?response:response.clone()
  }finally{
    if(signal&&cancel)signal.removeEventListener('abort',cancel)
    if(--p.readers===0&&signal?.aborted)p.controller.abort()
  }
}
export async function readResource(resource:string,request:RequestInit){
  if((request.method??'GET').toUpperCase()!=='GET'){
    invalidate()
    try{return await fetch(resource,request)}finally{invalidate()}
  }
  if(typeof window==='undefined'||!globalThis.crypto?.subtle||!allowCache(resource)||
    request.body||Array.from(new Headers(request.headers).keys()).some(v=>!['accept','x-crm-tab'].includes(v))){
    const r=await fetch(resource,request)
    if(r.status===401||r.status===403)invalidate()
    return r
  }
  const rev=current
  const tab=new Headers(request.headers).get('x-crm-tab')??'-'
  const digest=await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([tab,resource])))
  const id=btoa(String.fromCharCode(...new Uint8Array(digest)))
  request.signal?.throwIfAborted()
  if(rev!==current)return fetch(resource,request)
  const previous=active.get(id)
  if(previous&&!previous.controller.signal.aborted)return share(previous,request.signal)
  const controller=new AbortController()
  const read=fetchValidated(id,resource,request,rev,controller.signal).finally(()=>{
    if(active.get(id)?.controller===controller)active.delete(id)
  })
  const p={controller,read,readers:0}
  active.set(id,p)
  return share(p,request.signal)
}
