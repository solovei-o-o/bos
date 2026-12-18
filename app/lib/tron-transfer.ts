// Encode a single USDT transfer. The interface deliberately cannot accept an
// arbitrary smart contract, approval, memo, spender, account permission or call.
import {createBase58check} from '@scure/base'
import {sha256} from '@noble/hashes/sha2.js'
import {bytesToHex,concatBytes,hexToBytes,utf8ToBytes} from '@noble/hashes/utils.js'
import {usdtContract} from './team.ts'
import type {PaymentFields} from './treasury.ts'

export const tron58=createBase58check(sha256)
export const feeMax=100_000_000
export const lifetime=180_000
const malformed=()=>Error('Invalid transfer')
function address(s:string){
  const b=tron58.decode(s)
  if(b.length!==21||b[0]!==65||tron58.encode(b)!==s)throw malformed()
  return b
}
function scalar(n:number){
  if(!Number.isSafeInteger(n)||n<=0)throw malformed()
  const bytes=[]
  while(n>=128){
    bytes.push(n%128+128)
    n=Math.floor(n/128)
  }
  return Uint8Array.from([...bytes,n])
}
const field=(key:number,v:number|Uint8Array)=>typeof v==='number'?concatBytes(scalar(8*key),scalar(v)):
  concatBytes(scalar(8*key+2),scalar(v.length),v)
export function transfer(x:PaymentFields){
  if(!/^[1-9]\d{0,17}$/u.test(x.amount)||!Number.isSafeInteger(x.fee)||x.fee>feeMax||x.fee<1_000_000||
     !/^[a-f0-9]{64}$/u.test(x.block)||x.expiration-x.timestamp!==lifetime||x.recipient===x.sender)throw malformed()
  const from=address(x.sender),to=address(x.recipient),token=address(usdtContract)
  const data='a9059cbb'+bytesToHex(to.slice(1)).padStart(64,'0')+BigInt(x.amount).toString(16).padStart(64,'0')
  const type_url='type.googleapis.com/protocol.TriggerSmartContract'
  const trigger=concatBytes(field(1,from),field(2,token),field(4,hexToBytes(data)))
  const parameter=concatBytes(field(1,utf8ToBytes(type_url)),field(2,trigger))
  const contract=concatBytes(field(1,31),field(2,parameter))
  const block=hexToBytes(x.block),ref=block.slice(6,8),hash=block.slice(8,16)
  const bytes=concatBytes(field(1,ref),field(4,hash),field(8,x.expiration),field(11,contract),field(14,x.timestamp),field(18,x.fee))
  return {visible:false,txID:bytesToHex(sha256(bytes)),raw_data_hex:bytesToHex(bytes),raw_data:{
    contract:[{parameter:{value:{data,owner_address:bytesToHex(from),contract_address:bytesToHex(token)},type_url},type:'TriggerSmartContract'}],
    ref_block_bytes:bytesToHex(ref),ref_block_hash:bytesToHex(hash),expiration:x.expiration,timestamp:x.timestamp,fee_limit:x.fee
  }}
}
