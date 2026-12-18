// Only part of the sandbox build. Disposable in-memory example data and
// signatures. Never substitute this module for Node crypto in an installation.
import {Buffer} from './buffer.mjs'
import {sha256,sha384,sha512} from '@noble/hashes/sha2.js'
import {hmac} from '@noble/hashes/hmac.js'
import {hkdf} from '@noble/hashes/hkdf.js'
import {gcm} from '@noble/ciphers/aes.js'
import {ml_dsa65} from '@noble/post-quantum/ml-dsa.js'

const invalid=()=>{throw Error('Not available in the browser demo')}
export const randomUUID=()=>crypto.randomUUID()
export const randomBytes=n=>Buffer.from(crypto.getRandomValues(new Uint8Array(n)))
export const generateKeySync=(k,o)=>k==='hmac'?randomBytes(o.length/8):invalid()
export const timingSafeEqual=(a,b)=>{
  if(a.byteLength!==b.byteLength)return false
  let v=0
  for(let i=0;i<a.length;i++)v|=a[i]^b[i]
  return v===0
}
const hash=alg=>({sha256,sha384,sha512}[String(alg).toLowerCase().replace('-','')]??invalid())
const out=(bytes,enc)=>enc?Buffer.from(bytes).toString(enc):Buffer.from(bytes)
const wrap=fn=>({
  update(s,enc){fn.update(Buffer.from(s,enc));return this},
  digest(enc){return out(fn.digest(),enc)}
})
export const createHash=name=>wrap(hash(name).create())
export const createHmac=(name,key)=>wrap(hmac.create(hash(name),Buffer.from(key)))
export const hkdfSync=(alg,key,salt,info,n)=>hkdf(hash(alg),Buffer.from(key),Buffer.from(salt),Buffer.from(info),n)
function box(kind,key,iv,decode){
  if(kind!=='aes-256-gcm')invalid()
  let extra,tag
  const parts=[]
  return {
    setAAD(v){extra=Buffer.from(v);return this},
    setAuthTag(v){tag=Buffer.from(v);return this},
    getAuthTag(){return tag??invalid()},
    update(v,enc,output){parts.push(Buffer.from(v,enc));return output?'':Buffer.alloc(0)},
    final(output){
      const cipher=gcm(key,iv,extra)
      if(decode)return out(cipher.decrypt(Buffer.concat([...parts,tag])),output)
      const value=cipher.encrypt(Buffer.concat(parts))
      tag=Buffer.from(value.subarray(-16))
      return out(value.subarray(0,-16),output)
    }
  }
}
export const createCipheriv=(a,k,iv)=>box(a,k,iv,false)
export const createDecipheriv=(a,k,iv)=>box(a,k,iv,true)
export const scrypt=invalid
export const promisify=()=>invalid
// A temporary ML-DSA signing key exists only in the worker's private map.
// The simulated receipt contains the public SPKI and carries no legal status.
const keys=new Map()
const prefix=Buffer.from('308207b2300b0609608648016503040312038207a100','hex')
const pem=pub=>'-----BEGIN PUBLIC KEY-----\n'+Buffer.concat([prefix,pub]).toString('base64').match(/.{1,64}/g).join('\n')+'\n-----END PUBLIC KEY-----\n'
export function generateKeyPairSync(algorithm){
  if(algorithm!=='ml-dsa-65')invalid()
  const pair=ml_dsa65.keygen()
  const privateKey=randomUUID()
  keys.set(privateKey,pair)
  return {privateKey,publicKey:pem(pair.publicKey)}
}
export const createPrivateKey=key=>keys.get(key)??invalid()
export const createPublicKey=key=>{
  const pub=key?.publicKey??Buffer.from(String(key).split('\n').slice(1,-2).join(''),'base64').subarray(prefix.length)
  if(pub.length!==1952||!key.publicKey&&pem(pub)!==key)invalid()
  return {asymmetricKeyType:'ml-dsa-65',pub,export:()=>pem(pub)}
}
export const sign=(alg,data,key)=>alg===null?Buffer.from(ml_dsa65.sign(data,createPrivateKey(key).secretKey)):invalid()
export const verify=(alg,data,key,sig)=>alg===null&&ml_dsa65.verify(sig,data,key.pub)
