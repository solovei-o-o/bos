import {api,jsonBody} from '../api'

// No user id, SIP code, customer name, phone or note in a storage key.
// A new login has a new server-bound key, even in the same browser tab.
export const prefix='bos.dock.2.'
type Field='call'|'echo'
type KeySource=()=>Promise<{key:string}>
const encoder=new TextEncoder()
const toText=(bytes:Uint8Array)=>{
  let s=''
  for(let i=0;i<bytes.length;i+=0x2000)s+=String.fromCharCode(...bytes.subarray(i,i+0x2000))
  return btoa(s)
}
const decode=(s:string)=>Uint8Array.from(atob(s),v=>v.charCodeAt(0))
const getKey=()=>api<{key:string}>('/api/team/resume',{method:'POST',...jsonBody({})})
export class PrivateDock {
  private id?:Promise<string>
  private key?:Promise<CryptoKey>
  private sequence={call:0,echo:0}
  private source:KeySource
  private scope:string
  private disabled=false
  constructor(scope:string,source:KeySource=getKey){this.source=source;this.scope=scope}
  private name(f:Field){
    return (this.id??=crypto.subtle.digest('SHA-256',encoder.encode('dock.v2/'+this.scope))
      .then(bytes=>toText(new Uint8Array(bytes)))).then(id=>prefix+f+'.'+id)
  }
  private open(){
    return this.key??=this.source().then(async({key})=>{
      if(!/^[\da-f]{64}$/u.test(key)||this.disabled)throw Error('locked')
      const bytes=Uint8Array.from(key.match(/../g)!,x=>parseInt(x,16))
      try{return await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt'])}
      finally{bytes.fill(0)}
    }).catch(e=>{this.key=undefined;throw e})
  }
  lock(){
    this.disabled=true
    this.key=undefined
    this.sequence.call++;this.sequence.echo++
  }
  async read<T>(field:Field){
    if(this.disabled||!globalThis.crypto?.subtle)return null
    try{
      const id=await this.name(field)
      const value=sessionStorage.getItem(id)
      if(!value||value.length>200_000)return null
      const [header,iv,ct,...other]=value.split('.')
      if(header!=='v1'||iv.length!==16||!ct||other.length)return null
      const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:encoder.encode(id)},await this.open(),decode(ct))
      const item=JSON.parse(new TextDecoder().decode(bytes))
      if(this.disabled||!Number.isSafeInteger(item.until)||item.until<=Date.now())return null
      return item.value as T
    }catch{return null}
  }
  async write(field:Field,value:unknown){
    if(this.disabled||!globalThis.crypto?.subtle)return false
    const generation=++this.sequence[field]
    const alive=()=>generation===this.sequence[field]&&!this.disabled
    try{
      const id=await this.name(field)
      if(!alive())return false
      if(!value){sessionStorage.removeItem(id);return true}
      const key=await this.open()
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const plain=encoder.encode(JSON.stringify({value,until:Date.now()+12*3600_000}))
      try{
        if(plain.byteLength>140_000)throw Error('size')
        const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(id)},key,plain)
        if(!alive())return false
        sessionStorage.setItem(id,['v1',toText(iv),toText(new Uint8Array(ct))].join('.'))
        return true
      }finally{plain.fill(0)}
    }catch{return false}
  }
}
// Migrate only the current signed-in seat's text into an ended draft.
// A legacy client record must never resume a device, initiate a call or POST.
export function importDesk(scope:string){
  const slot='crm.desk.v1.'+scope
  try{
    const txt=sessionStorage.getItem(slot)
    const echo=sessionStorage.getItem(slot+'.echoNote')
    for(const key of Object.keys(sessionStorage))if(key.startsWith('crm.desk.v1.'))sessionStorage.removeItem(key)
    const old=txt&&txt.length<50000?JSON.parse(txt):null
    if(!old||typeof old.party!=='string'||typeof old.draft!=='string'||!old.draft.trim()||old.draft.length>12000)return {echo}
    return {echo,draft:old.draft as string,party:old.party.slice(0,300) as string,
      lead:typeof old.leadId==='string'&&/^[\w-]{1,120}$/.test(old.leadId)?old.leadId as string:undefined}
  }catch{return null}
}
