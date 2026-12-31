// The human pairs a short commitment to both public keys. New processes
// sign the same domain-separated request independently with both keys.
// A BOS1 grant can never authorize a BOS2 frame, or the reverse.
import {Buffer} from 'node:buffer'
import {createPublicKey,createHash,verify} from 'node:crypto'
import {z} from 'zod'
import {fixedBytes as bytes} from '../../lib/fixed-bytes.ts'
import type {Client} from '../../lib/frontier.ts'

export const pairCode=/^BOS[12]\.(codex|claude|openclaw|hermes|qwencode|mcp)\.([A-Za-z0-9_-]{43})$/
export const agentProof=z.object({
  ed:z.string().length(43),ml:z.string().length(2632),signature:z.string().length(4412)
}).strict()
export type Protocol='BOS1'|'BOS2'
type Signed={key:string;id:string;client:string;at:number;action:string;sig:string;auth?:unknown}
export function readPairCode(value:unknown){
  if(typeof value!=='string')return null
  const match=pairCode.exec(value)
  if(!match)return null
  const [,client,publicKey]=match
  try{bytes(publicKey,32)}catch{return null}
  const protocol:Protocol=value.startsWith('BOS2.')?'BOS2':'BOS1'
  return {protocol,client:client as Client,publicKey}
}
export function verifyAgent(p:Signed,domain:'brief'|'frontier',scope:string[],fields:string[]):Protocol|null{
  try{
    const credentials=p.auth===undefined?null:agentProof.parse(p.auth)
    const version=credentials?2:1
    const frame=Buffer.from(JSON.stringify(['bos.'+domain+'/'+version,...scope,p.client,p.key,p.id,p.at,p.action,...fields]))
    const ed=credentials?.ed??p.key
    bytes(ed,32)
    if(credentials){
      const commitment=createHash('sha256').update(JSON.stringify(['bos.mcp/2',p.client,ed,credentials.ml])).digest('base64url')
      if(commitment!==p.key)return null
    }
    const classical=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:ed}})
    if(!verify(null,frame,classical,bytes(p.sig,64)))return null
    if(!credentials)return 'BOS1'
    const der=bytes(credentials.ml,1974)
    const quantum=createPublicKey({key:der,format:'der',type:'spki'})
    if(quantum.asymmetricKeyType!=='ml-dsa-65'||!quantum.export({format:'der',type:'spki'}).equals(der))return null
    return verify(null,frame,quantum,bytes(credentials.signature,3309))?'BOS2':null
  }catch{return null}
}
