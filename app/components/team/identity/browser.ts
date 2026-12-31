import type {BrowserSession} from '../../../lib/identity/access'
import {api,jsonBody} from '../../api'

type Key={x:string;y:string}
type BrowserKey={publicKey:Key;secret:CryptoKey}
export type BrowserResult=BrowserSession&{pendingId?:string;unsupported?:boolean;unlinked?:boolean}
export const endpoint='/api/bos/access'
const post=<T,>(input:unknown,signal?:AbortSignal)=>api<T>(endpoint,{method:'POST',...jsonBody(input),signal})
const base64=(v:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(v))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
function keyFor(id:string,save?:BrowserKey):Promise<BrowserKey|undefined>{
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('bos-browser-proof-v1',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('bindings')
    open.onerror=open.onblocked=()=>reject(new Error('device_storage'))
    open.onsuccess=()=>{
      const db=open.result
      try{
        const tx=db.transaction('bindings',save?'readwrite':'readonly')
        const store=tx.objectStore('bindings')
        let key:BrowserKey|undefined
        const action=save?store.put(save,id):store.get(id)
        action.onsuccess=()=>{key=save??action.result as BrowserKey|undefined}
        tx.oncomplete=()=>resolve(key)
        tx.onabort=tx.onerror=()=>reject(new Error('device_storage'))
      }catch(e){reject(e)}
      finally{db.close()}
    }
  })
}
async function prove(key:BrowserKey,name:string,signal?:AbortSignal){
  const {publicKey}=key
  const p=await post<{nonce:string;message:string}>({action:'challenge',purpose:name?'register':'use',name,publicKey},signal)
  const message=JSON.parse(p.message)
  if(message[0]!=='bOS-browser-proof/v1'||message[1]!==location.origin||message[3]!==p.nonce)throw new Error('device_scope')
  const signature=base64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.secret,new TextEncoder().encode(p.message)))
  return post<BrowserResult>({action:'prove',nonce:p.nonce,publicKey,signature},signal)
}
export async function register(session:BrowserResult,name:string){
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  const {x,y}=await crypto.subtle.exportKey('jwk',pair.publicKey)
  if(!x||!y||pair.privateKey.extractable)throw new Error('device_storage')
  const key={publicKey:{x,y},secret:pair.privateKey}
  const out=await prove(key,name.trim())
  if(out.handle!==session.handle)throw new Error('device_scope')
  await keyFor(session.handle,key)
  return out
}
export async function recognize(signal?:AbortSignal):Promise<BrowserResult|null>{
  const record=await api<BrowserResult|{session:false}>(endpoint+'?view=boot',{cache:'no-store',signal})
  if('session' in record)return null
  if(record.expires>Date.now()+120000||record.policy.blocked==='disabled'||record.policy.blocked==='conflict')return record
  const key=await keyFor(record.handle).catch(()=>null)
  if(!key)return key===null?{...record,unsupported:true}:record
  try{return await prove(key,'',signal)}catch(err){
    const reason=(err as {code?:string})?.code
    if(reason==='device_revoked'||reason==='device_unknown')return {...record,unlinked:true}
    throw err
  }
}
export function watch(session:BrowserResult,update:()=>void){
  const c=new AbortController()
  let busy=false,last=Date.now(),failed=0
  async function check(){
    if(document.hidden||busy||c.signal.aborted)return
    busy=true
    try{
      const latest=await recognize(c.signal)
      if(!c.signal.aborted&&(latest?.stamp!==session.stamp||latest?.pendingId!==session.pendingId))update()
      failed=0
    }catch{
      if(!c.signal.aborted&&++failed>=3&&session.policy.managed)update()
    }finally{last=Date.now();busy=false}
  }
  const visible=()=>{if(!document.hidden&&Date.now()-last>1500)void check()}
  window.addEventListener('focus',visible)
  window.addEventListener('bos:access-changed',check)
  document.addEventListener('visibilitychange',visible)
  const token=setInterval(check,session.pendingId||session.policy.blocked?6000:16000)
  return ()=>{
    c.abort();window.removeEventListener('focus',visible);window.removeEventListener('bos:access-changed',check)
    document.removeEventListener('visibilitychange',visible);clearInterval(token)
  }
}
