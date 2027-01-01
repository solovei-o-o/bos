// The long-lived release authority authenticates each distribution key and
// content address. No workspace credentials, cookies or IDs leave the host.
import {createPublicKey,verify,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

export const root=resolve(import.meta.dirname,'../..')
export const installed=JSON.parse(readFileSync(resolve(root,'package.json'))).version
export const authority='ae1da9bbb941326194c9cea7de2029f26c064af6bcb9ca399d32275615c24492'
export const base='https://b10s.click/install/x/'
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const hex=/^[0-9a-f]{64}$/
export const layout=folder=>digest(readFileSync(resolve(folder,'runtime/schema.json')))
function valid(ok){if(!ok)throw Error('Release check failed')}
function number(version){
  valid(typeof version==='string'&&/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/.test(version))
  return version.split('.').reduce((n,d)=>n*10000+Number(d),0)
}
export const newer=(candidate,current=installed)=>number(candidate)>number(current)
export const message=entry=>Buffer.from('bOS X stable release v1\n'+JSON.stringify(entry))
export function validateChannel(envelope,floor=installed,pin=authority,now=Date.now()){
  const {spki,signature,entry}=envelope
  const der=Buffer.from(spki,'base64')
  valid(digest(der)===pin&&der.toString('base64')===spki)
  const key=createPublicKey({key:der,type:'spki',format:'der'})
  const signatureBytes=Buffer.from(signature,'base64')
  valid(key.asymmetricKeyType==='ml-dsa-65'&&signatureBytes.toString('base64')===signature&&verify(null,message(entry),key,signatureBytes))
  const {channel,version,created,sha256,bytes,releasePin,schema}=entry
  valid(channel==='stable'&&number(version)>=number(floor)&&[sha256,releasePin,schema].every(x=>typeof x==='string'&&hex.test(x)))
  valid(Number.isSafeInteger(bytes)&&bytes>0&&bytes<=128*1024*1024&&Number.isSafeInteger(created)&&created>0&&created<=now+300000)
  return entry
}
export async function fetchBounded(path,limit,ms=20000){
  const res=await fetch(new URL(path,base),{redirect:'error',signal:AbortSignal.timeout(ms),cache:'no-store',credentials:'omit'})
  if(!res.ok||Number(res.headers.get('content-length')||0)>limit){await res.body?.cancel();throw Error('Release response unavailable')}
  const chunks=[]
  let total=0
  for await(const part of res.body){total+=part.length;valid(total<=limit);chunks.push(part)}
  return Buffer.concat(chunks,total)
}
export async function checkChannel(floor=installed){
  const raw=await fetchBounded('stable.json',16384)
  const entry=validateChannel(JSON.parse(raw),floor)
  const sameSchema=layout(root)===entry.schema
  return {version:entry.version,available:newer(entry.version),sameSchema,created:entry.created,sha256:entry.sha256,releasePin:entry.releasePin,bytes:entry.bytes}
}
