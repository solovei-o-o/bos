import {createHmac,createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {fail,type TeamEnv} from './access.ts'

// A random installation secret is supplied by the server, never by a client.
// Derive an independent key per tenant, user, application purpose and row.
// Binding the same data to AEAD prevents swapping two records or user ids.
export const hasKey=(env:TeamEnv)=>/^[a-f\d]{64}$/iu.test(env.ASTRA_DATA_KEY??'')
const unavailable=()=>fail(503,'sealed','Немає доступу до захищеного запису.')
const material=(env:TeamEnv,scope:string[])=>{
  if(!hasKey(env)||scope.length<3||scope.some(v=>!v))throw unavailable()
  const aad=Buffer.from(JSON.stringify(['Astra/A256GCM/v1',...scope]))
  const key=Buffer.from(hkdfSync('sha384',Buffer.from(env.ASTRA_DATA_KEY!,'hex'),'Astra/server/data/1',aad,32))
  return {key,aad}
}
export function seal(env:TeamEnv,scope:string[],data:Uint8Array|string){
  const {key,aad}=material(env,scope)
  try{
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key,iv,{authTagLength:16})
    cipher.setAAD(aad)
    const ct=Buffer.concat([cipher.update(typeof data==='string'?Buffer.from(data):data),cipher.final()])
    return 'ym1.'+Buffer.concat([iv,cipher.getAuthTag(),ct]).toString('base64url')
  }finally{key.fill(0)}
}
export function unseal(env:TeamEnv,scope:string[],value:string){
  if(!/^ym1\.[\w-]{38,}$/u.test(value))throw unavailable()
  const {key,aad}=material(env,scope)
  try{
    const binary=Buffer.from(value.slice(4),'base64url')
    if(binary.toString('base64url')!==value.slice(4))throw unavailable()
    const decipher=createDecipheriv('aes-256-gcm',key,binary.subarray(0,12),{authTagLength:16})
    decipher.setAAD(aad)
    decipher.setAuthTag(binary.subarray(12,28))
    return Buffer.concat([decipher.update(binary.subarray(28)),decipher.final()])
  }catch{throw unavailable()}finally{key.fill(0)}
}
export const unpack=(env:TeamEnv,scope:string[],value:string)=>unseal(env,scope,value).toString('utf8')

export function authenticate(env:TeamEnv,scope:string[],data:string){
  const {key}=material(env,['mac',...scope])
  try{return createHmac('sha384',key).update(data).digest('hex')}finally{key.fill(0)}
}
