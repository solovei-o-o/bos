// Owner-only reconciliation. No contact, visit identifier or user-supplied
// parameter leaves the office. The partner accepts date ranges, not a click filter.
import {createHash} from 'node:crypto'
import {boundedBody} from './bridge.mjs'
const digest=value=>createHash('sha256').update(value).digest('hex')
const day=86400000
const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')
const clickId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const valid=ok=>{if(!ok)throw Error('Report unavailable')}

// Never expose arbitrary provider text (some accounts may use free-form labels).
const statuses=new Map(['New','Calling','No Answer','Callback','Call Back','Busy','In Progress','Contacted','Interested','Not Interested','Qualified','Unqualified','Rejected','Invalid','Invalid Number','Wrong Number','Duplicate','Registered','Approved','Pending','Converted','Closed','Declined','Failed','Open','Active','Inactive','Unreachable','Follow Up','No Response','Not Qualified','Do Not Call','FTD','Deposit'].map(s=>[s.toLowerCase(),s]))
export function reconcile(data,visit,campaign){
  valid(String(data?.ret_code)==='200'&&data.ret_valid===true)
  const rows=Array.isArray(data.ret_message)&&data.ret_message.length===0?[]:data.ret_message?.leads
  valid(Array.isArray(rows)&&rows.length<=25000)
  let found,status,uncertain=false
  for(const item of rows){
    if(typeof item?.clickid!=='string'||item.clickid.toLowerCase()!==visit)continue
    const scope=item.campaignid??item.campaign_id??item.CampaignID
    if(scope!=null&&String(scope)!==campaign){uncertain=true;continue}
    const id=typeof item.leadid==='string'||Number.isSafeInteger(item.leadid)?String(item.leadid):''
    if(!id||id.length>256||/[\s\p{Cc}]/u.test(id)||/^(?:0|null|false|undefined|-)$/i.test(id)||found&&found!==id){
      uncertain=true;continue
    }
    const code=typeof item.status==='string'?statuses.get(item.status.trim().toLowerCase().replace(/[-_ ]+/g,' ')):undefined
    if(status&&code&&status!==code)uncertain=true
    status??=code
    found=id
  }
  // An unscoped report proves only that the same click appeared in the
  // report. It cannot certify the final recipient or a downstream conversion.
  return uncertain?{state:'ambiguous'}:found?{state:'matched',status}:{state:'missing'}
}

async function check(profile,visit,received,request){
  const checked=Date.now()
  const date=Math.floor(received/day)*day
  const from=stamp(date-day),to=stamp(date+2*day-1000)
  try{
    const body=new URLSearchParams({ApiKey:profile.key,ApiPassword:profile.password,DateFrom:from,DateTo:to,Grouped:'0'})
    const res=await request('https://tracker.rekwork.work/repost.php?act=get_leads_status',{
      method:'POST',body,redirect:'manual',signal:AbortSignal.timeout(6000),headers:{Accept:'application/json'}})
    // Workers may not support redirect:error. Never forward the credentials.
    if(res.status!==200){await res.body?.cancel();throw Error('Report unavailable')}
    const bytes=await boundedBody(res,2*1024*1024)
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    return {checked,from,to,...reconcile(data,visit,profile.campaign)}
  }catch{return {checked,from,to,state:'unavailable'}}
}

export function receiptReview(request=fetch){
  const cache=new Map()
  return async function review(op,read,secret,office){
    const reply=await read(op)
    if(!secret||op.action!=='lead'||!reply?.lead)return reply
    try{
      const p=JSON.parse(secret)
      valid(p.office===office&&typeof p.campaign==='string'&&/^[1-9]\d{0,11}$/.test(p.campaign))
      valid([p.key,p.password].every(s=>typeof s==='string'&&s.length&&s.length<256))
      const page=op.page??0
      valid(Number.isInteger(page)&&page>=0&&page<=100000)
      const board=await read({action:'overview',page})
      const row=board.rows.find(r=>r.visit===op.visit)
      const target=row?.target&&board.partners.find(v=>v.key===row.target)
      if(!target||target.label!=='Dr Tracker '+p.campaign)return reply
      const visit=reply.lead.subSourceId.toLowerCase()
      valid(clickId.test(visit)&&Number.isSafeInteger(row.received)&&row.received>0&&row.received<=Date.now()+60000)
      const key=digest([office,p.campaign,visit,row.received].join('/'))
      const history=p.archive?.find(r=>r.visitHash===digest(visit)&&row.campaign===r.source&&Math.floor(row.received/1000)===r.received)
      const archive=history?.http===200&&history?.code==='404'&&['brand','country'].includes(history.reason)
        ?{http:200,code:'404',reason:history.reason,outcome:'rejected'}:undefined
      let record=cache.get(key)
      if(!record||record.until<Date.now()){
        if(cache.size>=128)cache.delete(cache.keys().next().value)
        record={until:Date.now()+60000,promise:check(p,visit,row.received,request)}
        cache.set(key,record)
      }
      return {...reply,report:{...await record.promise,archive}}
    }catch{return {...reply,report:{state:'unavailable'}}}
  }
}
