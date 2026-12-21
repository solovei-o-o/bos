import {Buffer} from 'node:buffer'

// Fixed-width protocol fields must round-trip exactly. Node's decoder
// otherwise accepts padding and several spellings for the same bytes.
export function fixedBytes(value:unknown,size:number,invalid='Invalid encoding',wrongSize=invalid){
  if(typeof value!=='string'||value.length!==Math.ceil(size*4/3))throw Error(wrongSize)
  const bytes=Buffer.from(value,'base64url')
  if(bytes.length!==size||bytes.toString('base64url')!==value)throw Error(invalid)
  return bytes
}
