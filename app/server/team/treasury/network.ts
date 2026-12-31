import {z} from 'zod'
import {lifetime,transfer} from '../../../lib/tron-transfer.ts'
import type {PaymentFields,Quote} from '../../../lib/treasury.ts'
import {fail,type TeamEnv} from '../access.ts'
import {providerJson,providerOptions} from '../provider.ts'

const unavailable=()=>fail(503,'tron_node','Немає свіжої відповіді мережі TRON. Перевірте з’єднання.')
const post=async(env:TeamEnv,route:string,payload:object):Promise<unknown>=>{
  const result=await fetch('https://api.trongrid.io/'+route,{
    ...providerOptions,signal:AbortSignal.timeout(11_000),method:'POST',
    headers:{'Content-Type':'application/json',...(env.TEAM_TRONGRID_KEY?{'TRON-PRO-API-KEY':env.TEAM_TRONGRID_KEY}:{})},
    body:JSON.stringify(payload)})
  if(!result.ok)throw unavailable()
  return providerJson(result,160000)
}
const blockSchema=z.object({blockID:z.string().regex(/^[0-9a-f]{64}$/u),
  block_header:z.object({raw_data:z.object({timestamp:z.int().positive(),number:z.int().positive()})})})
export async function prepare(env:TeamEnv,args:Pick<PaymentFields,'sender'|'recipient'|'fee'|'amount'>):Promise<Quote>{
  const result=blockSchema.safeParse(await post(env,'wallet/getblock',{detail:false,visible:false}).catch(()=>null))
  if(!result.success)throw unavailable()
  const {blockID:block,block_header:{raw_data:{number,timestamp}}}=result.data
  if(block.slice(0,16)!==number.toString(16).padStart(16,'0')||timestamp<Date.now()-90_000||timestamp>Date.now()+5000)throw unavailable()
  const q={...args,block,timestamp,expiration:timestamp+lifetime}
  return {...q,tx:transfer(q).txID}
}
// Posting a signed transaction is never retried. Network acceptance is not
// proof of settlement. Only the separately verified Transfer log can match AP.
export async function broadcast(env:TeamEnv,q:Quote,signature:string){
  try{
    const packet=transfer(q)
    if(q.tx!==packet.txID||Date.now()>=q.expiration-3000)return 'uncertain' as const
    const result=z.object({result:z.boolean(),txid:z.string().optional()}).safeParse(
      await post(env,'wallet/broadcasttransaction',{...packet,signature:[signature]}))
    return result.success&&result.data.result&&result.data.txid===q.tx?'sent' as const:'uncertain' as const
  }catch{return 'uncertain' as const}
}
// A timeout may be a successful broadcast. An unidentified transaction cannot
// be replaced automatically. Require an expired reference, two independent
// human checks and a lookup against both current and solidified node APIs.
export async function safeToReview(env:TeamEnv,q:Quote){
  const at=Date.now()
  if(at<q.expiration+30*60_000)return false
  const resp=await post(env,'walletsolidity/getblock',{detail:false,visible:false}).catch(()=>null)
  const b=blockSchema.safeParse(resp)
  if(!b.success||Math.abs(at-b.data.block_header.raw_data.timestamp)>300_000)return false
  for(const route of ['walletsolidity','wallet']){
    const value=await post(env,route+'/gettransactionbyid',{value:q.tx}).catch(()=>null)
    if(!z.object({}).strict().safeParse(value).success){
      const mined=z.object({txID:z.literal(q.tx),ret:z.array(z.object({contractRet:z.enum(['OUT_OF_ENERGY','REVERT','OUT_OF_TIME','FAILED','ILLEGAL_OPERATION'])})).length(1)})
      if(route==='walletsolidity'&&mined.safeParse(value).success)return true
      return false
    }
  }
  return true
}
