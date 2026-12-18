// Public-key envelope for service channels and sealed company exports.
// X-Wing combines ML-KEM-768 (FIPS 203) with X25519. The library performs
// its full transcript combiner. Use a fresh encapsulation per envelope.
import {ml_kem768_x25519 as kem} from '@noble/post-quantum/hybrid.js'
import {hkdfSync} from 'node:crypto'

// Existing settings and connector clients use hex. The local engine passes
// a short-lived mutable view, avoiding a second immutable copy of its seed.
type Seed=string|Uint8Array
const secret=(key:Seed)=>{
  if(key instanceof Uint8Array&&key.byteLength===32)return Buffer.from(key)
  if(typeof key!=='string'||!/^[0-9a-f]{64}$/u.test(key))throw Error('recipient')
  return Buffer.from(key,'hex')
}
const parse=(str:string,size:number)=>{
  if(str.length!==Math.ceil(size*4/3))throw Error('size')
  const b=Buffer.from(str,'base64url')
  if(b.length!==size||b.toString('base64url')!==str)throw Error('recipient')
  return b
}
export const kemSuite='xw1'
export function publicFor(seed:Seed){
  const key=secret(seed)
  try{return Buffer.from(kem.getPublicKey(key)).toString('base64url')}
  finally{key.fill(0)}
}
function derive(material:Uint8Array,ct:Uint8Array,context:string){
  try{return Buffer.from(hkdfSync('sha384',material,ct,'bOS/xw1/AES-256-GCM/'+context,32))}
  finally{material.fill(0)}
}
export function encapsulate(recipient:string,context:string){
  const {cipherText,sharedSecret}=kem.encapsulate(parse(recipient,1216))
  return {enc:Buffer.from(cipherText).toString('base64url'),key:derive(sharedSecret,cipherText,context)}
}
export function decapsulate(seed:Seed,enc:string,context:string){
  const ct=parse(enc,1120)
  const key=secret(seed)
  try{return derive(kem.decapsulate(ct,key),ct,context)}
  finally{key.fill(0)}
}
