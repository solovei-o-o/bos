import {createContext,useContext} from 'react'

// Keys are scoped by the authenticated server. No clear identity, login,
// position, notification preference or work data goes into a browser key.
const previous={feedback:'bos.feedback.1.',orbit:'ym:orbit:1:',sales:'crm.sales.appearance.v1.'}
type Field=keyof typeof previous
const fields=Object.keys(previous) as Field[]
const prefix='bos.look.1.'
const text=new TextEncoder()
const to64=(a:Uint8Array)=>btoa(String.fromCharCode(...a))
const from64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const fallback=()=>null
type Token={name:string;version:number;value:string|null}
export class DeviceStore{
  #key?:CryptoKey
  #tokens=new Map<Field,Token>()
  #watch=new Map<Field,Set<()=>void>>()
  #closed=false
  static async load(scope:string,secret?:string){
    const store=new DeviceStore()
    const legacy=new Map<Field,string>()
    try{
      for(const id of Object.keys(localStorage)){
        const field=fields.find(k=>id.startsWith(previous[k]))
        if(!field)continue
        const content=id===previous[field]+scope&&localStorage.getItem(id)
        localStorage.removeItem(id)
        if(content&&content.length<=4096)legacy.set(field,content)
      }
      sessionStorage.removeItem('garage.test-inbox.invitation.v1')
    }catch{/* Use only this tab's state when site storage is blocked. */}
    if(!secret||!/^[a-f0-9]{64}$/.test(secret)||!globalThis.crypto?.subtle)return store
    const bytes=Uint8Array.from(secret.match(/../g)!,v=>parseInt(v,16))
    try{
      store.#key=await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt'])
      await Promise.all(fields.map(async field=>{
        const digest=await crypto.subtle.digest('SHA-256',text.encode('bos.device.v1/'+field+'/'+secret))
        const name=prefix+to64(new Uint8Array(digest))
        store.#tokens.set(field,{name,value:null,version:0})
        const data=localStorage.getItem(name)
        if(data)await store.#read(field,data)
        else if(legacy.has(field))await store.save(field,legacy.get(field)!)
      }))
    }catch{/* Storage or Web Crypto unavailable. No unencrypted fallback. */}
    finally{bytes.fill(0)}
    return store
  }
  get(field:Field){return this.#tokens.get(field)?.value??null}
  watch(field:Field,listener:()=>void){
    const set=this.#watch.get(field)??new Set()
    this.#watch.set(field,set)
    set.add(listener)
    return ()=>{set.delete(listener)}
  }
  #changed(field:Field){for(const run of this.#watch.get(field)??[])run()}
  async #read(field:Field,encoded:string|null){
    const item=this.#tokens.get(field)
    if(!item||!this.#key||this.#closed)return
    const version=++item.version
    let value:string|null=null
    try{
      if(encoded&&encoded.length<24000){
        const [iv,ct,...rest]=encoded.split('.')
        if(iv.length!==16||!ct||rest.length)throw Error()
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:text.encode(item.name)},this.#key,from64(ct))
        try{value=new TextDecoder().decode(plain)}finally{new Uint8Array(plain).fill(0)}
      }
    }catch{/* Altered or invalid data always reverts to device defaults. */}
    if(!this.#closed&&version===item.version&&value!==item.value){item.value=value;this.#changed(field)}
  }
  async save(field:Field,value:string){
    const item=this.#tokens.get(field)
    if(!item||!this.#key||this.#closed||value.length>4096)return false
    const version=++item.version
    item.value=value
    const data=text.encode(value)
    try{
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const encoded=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:text.encode(item.name)},this.#key,data)
      if(this.#closed)return false
      if(version===item.version)localStorage.setItem(item.name,to64(iv)+'.'+to64(new Uint8Array(encoded)))
      return true
    }catch{return false}finally{data.fill(0)}
  }
  lock(){
    this.#closed=true
    this.#key=undefined
    this.#tokens.clear()
    this.#watch.clear()
  }
  listen(){
    const sync=(e:StorageEvent)=>{
      try{
        if(e.storageArea!==localStorage)return
        for(const [field,item] of this.#tokens){
          if(e.key===item.name||e.key===null)void this.#read(field,localStorage.getItem(item.name))
        }
      }catch{/* The user may lock storage while a tab is open. */}
    }
    const lock=()=>this.lock()
    window.addEventListener('storage',sync)
    window.addEventListener('ym:logout',lock)
    window.addEventListener('pagehide',lock)
    return ()=>{
      window.removeEventListener('storage',sync)
      window.removeEventListener('ym:logout',lock)
      window.removeEventListener('pagehide',lock)
    }
  }
}
type Access=Pick<DeviceStore,'get'|'watch'|'save'>
export const SettingsContext=createContext<Access>({get:fallback,watch:()=>()=>{},save:async()=>false})
export const useSettings=()=>useContext(SettingsContext)
