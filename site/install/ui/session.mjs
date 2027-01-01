// An interrupted browser tab can recover the same order with its owner's
// token. Neither the provider credential nor the activation link is saved.
import {hex,bytes,sha,nameFor,validSHA} from '../logic.mjs'
const keyName='bos.x.order.v1'
const random=n=>crypto.getRandomValues(new Uint8Array(n))
const raw=value=>new Uint8Array(value.match(/../g).map(s=>parseInt(s,16)))
// The VPS grants six hours for activation. Polling, recovery and handoff
// must share a single deadline, including after a computer wakes up.
export const canActivate=(at,now=Date.now())=>Number.isSafeInteger(at)&&at>0&&now>=at&&now-at<6*3600000
const parse=()=>{
  const entry=window.sessionStorage.getItem(keyName)
  const data=entry&&JSON.parse(entry)
  if(!canActivate(data?.at))return
  return data
}
async function tabKey(token,salt){
  const key=await crypto.subtle.importKey('raw',bytes(token),'HKDF',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:bytes(location.origin+'/'+keyName)},key,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export const pending=()=>{try{return !!parse()}catch{return false}}
export const clearOrder=()=>window.sessionStorage.removeItem(keyName)
export async function begin(token,makePassword,gpu,packages){
  const code=hex(random(32)),challenge=await sha(code)
  const password=makePassword?'Bx_'+hex(random(15))+'1!':undefined
  const salt=random(32),iv=random(12),at=Date.now(),key=await tabKey(token,salt)
  const value=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(String(at))},key,
    bytes(JSON.stringify({code,password,gpu,packages})))
  sessionStorage.setItem(keyName,JSON.stringify({iv:hex(iv),salt:hex(salt),at,value:hex(value)}))
  if(!parse())throw Error('storage')
  return {code,challenge,password,gpu,packages,name:nameFor(challenge),at}
}
export async function restore(token){
  const {iv,salt,value,at}=parse()
  const key=await tabKey(token,raw(salt))
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw(iv),additionalData:bytes(String(at))},key,raw(value))
  const {code,password,gpu,packages}=JSON.parse(new TextDecoder().decode(plain))
  if(!validSHA(code))throw Error('key')
  const challenge=await sha(code)
  return {code,password,challenge,gpu,packages,name:nameFor(challenge),at}
}
