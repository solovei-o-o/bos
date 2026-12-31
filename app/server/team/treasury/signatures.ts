import {secp256k1} from '@noble/curves/secp256k1.js'
import {keccak_256} from '@noble/hashes/sha3.js'
import {bytesToHex,concatBytes,hexToBytes,utf8ToBytes} from '@noble/hashes/utils.js'
import {tron58} from '../../../lib/tron-transfer.ts'

const compact=(text:string)=>hexToBytes(text.replace(/^0x/u,''))
function check(address:string,hash:Uint8Array,value:string){
  try{
    const bytes=compact(value)
    if(bytes.length!==65||hash.length!==32||![0,1,27,28].includes(bytes[64]))return null
    const recovery=bytes[64]%27,rs=bytes.slice(0,64)
    const pk=secp256k1.recoverPublicKey(Uint8Array.from([recovery,...rs]),hash,{prehash:false})
    if(!secp256k1.verify(rs,hash,pk,{prehash:false,lowS:true}))return null
    const key=secp256k1.Point.fromBytes(pk).toBytes(false)
    const candidate=tron58.encode(Uint8Array.from([65,...keccak_256(key.slice(1)).slice(-20)]))
    return candidate===address?bytesToHex(Uint8Array.from([...rs,recovery])):null
  }catch{return null}
}
export function signedBy(address:string,message:string,signature:string){
  const bytes=utf8ToBytes(message)
  const hash=keccak_256(concatBytes(utf8ToBytes('\x19TRON Signed Message:\n'+bytes.length),bytes))
  return !!check(address,hash,signature)
}
export const forTransfer=(sender:string,tx:string,signature:string)=>check(sender,hexToBytes(tx),signature)
