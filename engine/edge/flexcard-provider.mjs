import {exchange,pinned} from './relay/disabled.mjs'
import {boundedBody} from './bridge.mjs'
// A capability limited to four fixed read operations. Never proxy a caller's
// URL, headers, pagination links, provider errors, card numbers or OTP data.
export const names={cards:'cards/cards/',accounts:'finance/accounts/',transactions:'finance/transactions/',wallets:'coins/wallets/'}
const positive=n=>Number.isSafeInteger(n)&&n>0
export const rowsPerPage=50
const failure=error=>({ok:false,error})
export function provider(env,office,origin){
  const token=env.BOS_FLEXCARD_KEY
  if(!office||office!==(env.BOS_FLEXCARD_OFFICE||env.BOS_INTAKE_OFFICE)||origin!==env.BOS_PUBLIC_URL||
    typeof token!=='string'||!/^[!-~]{20,220}$/.test(token))return
  const network=env.FLEXCARD_EGRESS,relay=env.BOS_FLEXCARD_EGRESS
  if((network&&relay)||(pinned&&!relay))return
  return {route:relay?'relay':network?'gateway':'worker',async list(category,page=0,card,permitted){
    if(!Object.hasOwn(names,category)||!Number.isSafeInteger(page)||page<0||page>999||
      (category==='transactions'?!positive(card):card!==undefined))return failure('input')
    if(permitted!==undefined&&(category!=='cards'||page!==0||!Array.isArray(permitted)||permitted.length<1||permitted.length>rowsPerPage||!permitted.every(positive)))return failure('input')
    const u=new URL('https://flexcard.cards/api/v1/'+names[category])
    u.searchParams.set('limit',String(rowsPerPage))
    u.searchParams.set('offset',String(page*rowsPerPage))
    if(card)u.searchParams.set('card',String(card))
    if(permitted)u.searchParams.set('id__in',permitted.join(','))
    const init={method:'GET',headers:{'X-API-KEY':token,Accept:'application/json'},cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(10500)}
    try{
      // Do not fall back to a shared address if a dedicated route fails.
      const r=relay?await exchange(relay,u,token,init.signal):network?await network.fetch(u.href,init):await fetch(u.href,init)
      if(!r.ok||!r.headers.get('content-type')?.toLowerCase().includes('application/json')){
        await r.body?.cancel()
        return failure(r.status===429?'rate':r.status===401?'auth':r.status===403?'restricted':'provider')
      }
      const v=JSON.parse(new TextDecoder().decode(await boundedBody(r,1024*1024)))
      if(!Number.isSafeInteger(v?.count)||v.count<0||!Array.isArray(v.results)||v.results.length>rowsPerPage)return failure('shape')
      const data=v.results.flat(1)
      if(data.length>500||!data.every(d=>positive(d?.id)))return failure('shape')
      return {ok:true,data,more:!!v.next}
    }catch{return failure('network')}
  }}
}
