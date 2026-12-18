import {browserSupportsWebAuthn,startRegistration,startAuthentication,
  base64URLStringToBuffer,bufferToBase64URLString,
  type PublicKeyCredentialCreationOptionsJSON,type PublicKeyCredentialRequestOptionsJSON} from '@simplewebauthn/browser'
import {requestTab,newPasswordTab} from '../../lib/tab-session'
import type {Language} from '../../lib/journey'
import {send} from '../requests'

type Relay={ticket:string;key:string;lang:Language}
export type Prompt={key:string}&({kind:'create';options:PublicKeyCredentialCreationOptionsJSON}|{kind:'get';options:PublicKeyCredentialRequestOptionsJSON})
const sheet=()=>/^.*BOSWindow\/6\.4/.test(navigator.userAgent)&&!window.dispatchEvent(new Event('ym:key-capable',{cancelable:true}))
export const hasWebAuthn=()=>typeof window!=='undefined'&&window.isSecureContext&&window.top===window&&(browserSupportsWebAuthn()||sheet())
const importKey=(key:string)=>crypto.subtle.importKey('raw',base64URLStringToBuffer(key),'AES-GCM',false,['encrypt','decrypt'])
const aad=()=>new TextEncoder().encode('bOS/credentials/v1/'+location.origin)
export async function envelope(prompt:Prompt){
  const value=prompt.kind==='get'?await startAuthentication({optionsJSON:prompt.options}):await startRegistration({optionsJSON:prompt.options})
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const bytes=new TextEncoder().encode(JSON.stringify(value))
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad()},await importKey(prompt.key),bytes)
  return bufferToBase64URLString(iv.buffer)+'.'+bufferToBase64URLString(data)
}
async function fromSheet(relay:Relay){
  const data=await new Promise<string>((resolve,reject)=>{
    const done=(e:Event)=>{
      clearTimeout(timer)
      window.removeEventListener('ym:key-result',done)
      const result=(e as CustomEvent).detail
      if(typeof result!=='string'||!/^[\w-]{16}\.[\w-]{64,48000}$/.test(result))reject(new Error('cancelled'))
      else resolve(result)
    }
    const timer=setTimeout(()=>done(new Event('cancel')),120000)
    window.addEventListener('ym:key-result',done)
    // The native navigation delegate consumes this request before a page loads.
    location.assign(new URL('/app-key#'+relay.lang+'.'+relay.ticket,location.origin))
  })
  const [nonce,ciphertext]=data.split('.')
  const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64URLStringToBuffer(nonce),additionalData:aad()},
    await importKey(relay.key),base64URLStringToBuffer(ciphertext))
  return JSON.parse(new TextDecoder().decode(decoded)) as unknown
}
export async function signInWithKey(lang:Language){
  newPasswordTab()
  const tab=await requestTab()??''
  const {options,relay}=await send<{options:PublicKeyCredentialRequestOptionsJSON;relay?:Relay}>('/api/team/auth/passkey/begin',{tab,language:sheet()?lang:undefined})
  const credential=relay?await fromSheet(relay):await startAuthentication({optionsJSON:options})
  await send('/api/team/auth/passkey/finish?state='+encodeURIComponent(options.challenge),{tab,credential})
}
export async function addKey(label:string,lang:Language){
  const path='/api/team/login-keys'
  const {options,nonce,relay}=await send<{options:PublicKeyCredentialCreationOptionsJSON;nonce:string;relay?:Relay}>(path,{action:'start',label,language:sheet()?lang:undefined})
  const credential=relay?await fromSheet(relay):await startRegistration({optionsJSON:options})
  await send(path,{action:'finish',label,credential,nonce})
}
