// Dr Tracker's form codec for a separate, operator-approved delivery service.
// This file has no network calls. It is excluded from the receipt-only Worker.
import {decrypt,encrypt} from './envelope.mjs'
import {bind} from './intake.mjs'
import {fingerprint} from './adapter.mjs'

const valid=ok=>{if(!ok)throw Error('Invalid delivery parameters')}
const text=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\p{Cc}]/u.test(x)
const code=x=>typeof x==='string'||Number.isSafeInteger(x)?String(x):''
function form(destination,action,fields){
  // Origin and credentials belong to the separate server profile, not to the submission.
  const {origin,apiKey,password}=destination
  valid(typeof origin==='string'&&/^https:\/\/[a-z][a-z0-9.-]*\.[a-z]{2,}$/.test(origin))
  valid(text(apiKey)&&text(password))
  const body=new URLSearchParams({ApiKey:apiKey,ApiPassword:password,...fields}).toString()
  valid(body.length<=16384)
  return {url:origin+'/repost.php?act='+action,method:'POST',redirect:'error',headers:{
    'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body}
}
// The caller must authorize the exact stored receipt. Switching the inbox
// state alone can never replay a backlog or change the campaign.
export function registration(row,c,partner,approval){
  valid(c.destinationId&&c.campaign===partner.campaign&&c.office===partner.office&&partner.destinationId===c.destinationId)
  valid(row&&/^[a-f0-9]{64}$/.test(row.stamp)&&approval===row.stamp)
  const aad=bind(c,row.visit)
  const raw=decrypt(c.seal,aad,row.sealed)
  valid(fingerprint(c,'retry',aad+'/'+raw)===row.stamp)
  const v=JSON.parse(raw)
  valid(fingerprint(c,'visit',v.subSourceId)===row.visit&&fingerprint(c,'email',v.email)===row.email&&fingerprint(c,'phone',v.phone)===row.phone)
  return form(partner,'register',{
    CampaignID:c.campaign,ClickID:v.subSourceId,FirstName:v.firstName,LastName:v.lastName,Email:v.email,
    PhoneNumber:v.phone,Language:v.language,IP:v.clientIp,SubSource:v.sourceId||'',P1:v.utmCampaign||'',P2:v.country
  })
}
export function registrationResult(http,body,expectedVisit){
  // Error replies may also contain a destination URL. No URL from the API is
  // used as a login, followed by this adapter or exposed to the browser.
  if(http===401||http===403)return {state:'unauthorized'}
  if(http<200||http>=300||!Number.isInteger(http))return {state:'review'}
  const result=code(body?.ret_code)
  if(/^4\d\d$/.test(result))return {state:'rejected',code:result,reason:rejectionSummary(body)}
  if(!['200','201'].includes(result)||![undefined,true].includes(body?.ret_valid))return {state:'review'}
  const id=code(body.leadid)
  if(!text(id)||/\s/.test(id)||!text(expectedVisit)||body.clickid!=null&&body.clickid!==''&&body.clickid!==expectedVisit)return {state:'review'}
  return {state:'registered',id}
}
// Private receipt for the operator. The body may contain identifiers or a
// login link. Only the diagnostic is retained, encrypted with a separate key
// and bound to the exact campaign and click. Keep this out of API responses.
function scope(c,visit){
  valid(typeof c?.audit==='string'&&/^[a-f0-9]{64}$/.test(c.audit)&&text(c.office)&&text(c.campaign)&&text(visit))
  return JSON.stringify(['partner-rejection-v1',c.office,c.campaign,visit])
}
export function registrationReceipt(http,body,visit,c){
  const summary=registrationResult(http,body,visit)
  if(summary.state!=='rejected'||typeof body?.ret_message!=='string')return {summary}
  if(body.clickid!=null&&body.clickid!==''&&body.clickid!==visit)return {summary:{state:'review'}}
  const diagnostic=body.ret_message.slice(0,2048)
    .replace(/https?:\/\/[^\s]+/gi,'[url]').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim()
  const envelope=encrypt(c.audit,scope(c,visit),diagnostic)
  return {summary,envelope}
}
export function readRejection(envelope,c,visit){
  return decrypt(c.audit,scope(c,visit),envelope)
}
function timestamp(x){
  if(typeof x!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(x))return NaN
  const n=Date.parse(x.replace(' ','T')+'Z')
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,19).replace('T',' ')===x?n:NaN
}
// The operator can inspect the reason without exposing echoes of API tokens,
// email addresses, phone numbers, return links, or diagnostic HTML.
export function rejectionSummary(obj){
  const message=obj?.ret_message
  if(typeof message!=='string')return 'unclassified'
  const value=message.replace(/^\s*error\s*[!:\-]?\s*/i,'').trim().toLowerCase().replace(/[.!]+$/,'')
  const known=['invalid phone','invalid email','no brand found','no more fallbacks available','invalid api key','access denied',
    'invalid ip','invalid password','invalid campaign','duplicate','no offer found','email already exists','invalid language']
  return known.includes(value)?value:'unclassified'
}
// Times use the partner's reporting clock. Never derive them from client input.
export function reportRequest(partner,action,from,to){
  valid(['get_leads_status','get_depositors'].includes(action))
  const days=(timestamp(to)-timestamp(from))/86400000
  valid(days>=0&&days<90)
  return form(partner,action,{DateFrom:from,DateTo:to,Grouped:'0'})
}
export function matchingRows(action,http,body,known){
  // Reports may span multiple campaigns. Join exclusively by the confirmed
  // partner ID and check the visit ID if the partner returned one.
  valid(known instanceof Map&&['get_leads_status','get_depositors'].includes(action))
  valid(http===200&&code(body?.ret_code)==='200'&&body?.ret_valid===true)
  const leads=action==='get_leads_status'
  // In production an empty period can be encoded as [] directly.
  if(Array.isArray(body.ret_message)&&body.ret_message.length===0)return []
  const rows=body.ret_message?.[leads?'leads':'deposits']
  valid(Array.isArray(rows)&&rows.length<=25000)
  const out=[]
  for(const entry of rows){
    const id=code(entry?.leadid)
    if(!text(id)||!known.has(id)||!text(known.get(id)))continue
    if(entry.clickid!=null&&entry.clickid!==''&&entry.clickid!==known.get(id))continue
    if(leads){
      if(text(entry.status)&&Number.isFinite(timestamp(entry.registration_date)))out.push({id,status:entry.status,at:entry.registration_date})
    }else if(Number.isFinite(timestamp(entry.date_deposited))&&/^\d{1,15}(?:\.\d{1,8})?$/.test(code(entry.amount))){
      out.push({id,amount:code(entry.amount),at:entry.date_deposited})
    }
  }
  return out
}
