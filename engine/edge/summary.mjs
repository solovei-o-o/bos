// Fixed, read-only projections. Reuse the interactive business rules and
// choose each outgoing scalar explicitly. No contact data, notes, transfers,
// wallet addresses, custom URLs, account IDs or employee names cross to Dot.
import {handleSiteApi,resolveSiteActor} from '../runtime/core.mjs'
import {financeApi} from '../runtime/finance/index.mjs'
import {permit,requireThat} from '../runtime/rooms/base.mjs'
import {currencies} from '../runtime/finance/common.mjs'
const iso=ms=>new Date(ms).toISOString()
const leadCounts=t=>({leads:t.leads,valid:t.valid,confirmed:t.confirmed,appointments:t.appointments,sold:t.sales,waiting:t.waiting,
  callbacks:t.callbacks,unassigned:t.unassigned,duplicates:t.duplicates,testsExcluded:t.tests})
import {version,seatRoles} from '../managed/seats.mjs'
const cap={leads:['owner'],traffic:['owner','buyer'],finance:['owner','finance']}
export async function summary(req,instance){
  const {env,context:{p}}=instance
  const u=new URL(req.url),args=u.searchParams,view=args.get('view')
  permit(req.method==='GET'&&Object.hasOwn(cap,view)&&cap[view].includes(p.role))
  const actor=await resolveSiteActor(req,env)
  permit(actor.appRole===seatRoles[p.role])
  await actor.validate(env.DB)
  const now=Date.now()
  const data={version,view,asOf:iso(now),source:'workspace',role:p.role}
  const day=86400000
  const read=async (path,handler=handleSiteApi)=>{
    const r=await handler(new Request(u.origin+path,{headers:req.headers}),env)
    requireThat(r?.ok,r?.status===403?403:503,'summary_unavailable')
    return r.json()
  }
  if(view==='leads'){
    const midnight=Math.floor(now/day)*day
    const at=async(from,to)=>{
      const params=new URLSearchParams({view:'dashboard',from:iso(from),to:iso(to)})
      const result=await read('/api/leadgen/admin-desk?'+params)
      return {from:iso(from),to:iso(to),...leadCounts(result.report.totals)}
    }
    data.today=await at(midnight,now)
    data.yesterdayAtSameTime=await at(midnight-day,now-day)
    data.link=u.origin+'/admin?tab=dashboard'
  }else if(view==='traffic'){
    const channel=args.get('channel')??'meta'
    requireThat(['meta','google','tiktok','chatgpt'].includes(channel))
    const report=await read('/api/leadgen/buying/campaign-performance?channel='+channel+'&days=7')
    const total=key=>report.campaigns.reduce((n,c)=>n+(c[key]??0),0)
    Object.assign(data,{channel,from:report.startDate,to:report.endDate,timezone:'UTC',campaigns:report.campaigns.length,
      visits:total('visits'),submitted:total('submitted'),confirmed:total('confirmed'),sold:total('sold'),
      confirmedFromSubmitted:total('confirmedFromSubmitted'),soldFromSubmitted:total('soldFromSubmitted'),
      link:u.origin+'/buyer?view=traffic&channel='+channel})
  }else{
    const currency=args.get('currency')??'USD'
    requireThat(currencies.includes(currency))
    const v=await read('/api/bos/finance?currency='+currency,financeApi)
    const cash=v.cashFlow
    Object.assign(data,{currency,decimals:currency==='USDT'?6:2,from:v.from,to:v.to,
      minorUnits:{opening:cash.opening,incoming:cash.incoming,outgoing:cash.outgoing,net:cash.net,closing:cash.closing},
      unreconciled:v.reconciliation.open.length,link:u.origin+'/crm?view=finance&show=ledger'})
  }
  await actor.validate(env.DB)
  return Response.json(data)
}
