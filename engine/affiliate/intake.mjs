// Receipt-only AIO endpoint. The receiver deliberately cannot contact a vendor.
import {isIP} from 'node:net'
import {authentic,fromAio,fingerprint} from './adapter.mjs'
import {encrypt} from './envelope.mjs'
import {boundedBody} from '../edge/bridge.mjs'

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow'}
const missing=()=>new Response(null,{status:404,headers})
// A receipt is not a partner success. No redirect, success flag or revenue.
const reply=(status,code)=>Response.json({status:false,code},{status,headers})
const valid=ok=>{if(!ok)throw Error('Invalid intake')}
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const fixed=(field,n)=>field===n||field===String(n)
const short=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,40}$/.test(s)
export function intakeConfig(env){
  const c=JSON.parse(env.BOS_INBOX)
  const secrets=[c.office,c.privacy,c.seal,c.passHash,c.apiHash]
  valid(secrets.every(hex)&&new Set(secrets).size===secrets.length)
  valid(c.mode==='inbox'&&short(c.label)&&short(c.company))
  valid(typeof c.campaign==='string'&&/^[1-9]\d{0,11}$/.test(c.campaign))
  valid(c.destinationId===null||typeof c.destinationId==='string'&&/^\d{1,14}$/.test(c.destinationId))
  valid(isIP(c.ip)===4&&/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(c.origin))
  valid(/^https:\/\/[a-z0-9.-]+$/.test(c.officeOrigin))
  return c
}
export const campaignReference=/^(?:[0-9]{1,14}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/
export function normalizeInbound(x,c){
  valid(x&&fixed(x.ai,1)&&fixed(x.ci,1)&&fixed(x.gi,Number(c.campaign)))
  const locale=typeof x.lg==='string'?x.lg.trim().toLowerCase():''
  valid(/^[a-z]{2}(?:[-_][a-z]{2})?$/.test(locale))
  const lead=fromAio(x,c,c.central?campaignReference:undefined)
  lead.payload.language=locale.slice(0,2)
  // Only the isolated central QA office may retain a synthetic comment.
  // Never interpret arbitrary form data, campaign codes or tracking tags as notes.
  if(c.central===true&&c.officeOrigin.endsWith('.test')&&lead.payload.email.endsWith('.test')){
    const parts=new Set()
    for(const value of [x.comment,x.comments]){
      if(value==null)continue
      valid(typeof value==='string')
      const note=value.replace(/\r\n?/g,'\n').trim().normalize('NFC')
      valid([...note].length<=1000&&!/[\p{Cc}\p{Cs}]/u.test(note.replace(/[\n\t]/g,'')))
      if(note)parts.add(note)
    }
    valid(parts.size<=1)
    if(parts.size)lead.payload.comment=[...parts][0]
  }
  return lead
}
export function bind(c,visit){
  return ['inbox-v1',c.office,c.origin,c.campaign,c.destinationId,visit].join('/')
}
export function createInbox(db){
  db.exec('CREATE TABLE IF NOT EXISTS inbox (visit TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL UNIQUE, stamp TEXT NOT NULL, received INTEGER NOT NULL, sealed TEXT NOT NULL)')
}
export function receiptInfo(db,c){
  const {received,lastReceived}=db.exec('SELECT COUNT(*) received, MAX(received) lastReceived FROM inbox').toArray()[0]
  return {company:c.company,label:c.label,language:'auto',mode:'inbox',campaign:c.campaign,destinationId:c.destinationId,
    ip:c.ip,totals:{received,lastReceived}}
}
// One atomic insert gates both retries and concurrent submissions. A conflicting
// contact must not silently replace the first submission or expose its identity.
export async function receive(storage,c,x,afterInsert){
  valid(c.mode==='inbox'&&c.destinationId)
  const {visit,email,phone,payload}=normalizeInbound(x,c)
  const plain=JSON.stringify(payload)
  const aad=bind(c,visit)
  const stamp=fingerprint(c,'retry',aad+'/'+plain)
  const box=encrypt(c.seal,aad,plain)
  const db=storage.sql
  function record(){
    const created=db.exec('INSERT OR IGNORE INTO inbox (visit,email,phone,stamp,received,sealed) VALUES (?,?,?,?,?,?) RETURNING visit',
      visit,email,phone,stamp,Date.now(),box).toArray()
    if(created.length)afterInsert?.(db,visit,payload)
    return created.length>0||db.exec('SELECT 1 FROM inbox WHERE visit=? AND stamp=?',visit,stamp).toArray().length===1
  }
  const same=afterInsert?storage.transactionSync(record):record()
  await storage.sync()
  return same
}
export async function accept(req,env,object){
  let c
  try{c=intakeConfig(env)}catch{return missing()}
  if(req.method!=='POST'||req.url!==c.origin+'/api/signup/procform'||
     ['cookie','origin','sec-fetch-site','authorization'].some(k=>req.headers.has(k))||
     !/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||
     !authentic(req.headers,c,'aio-'+c.campaign))return missing()
  if(!c.destinationId)return reply(423,'configuration_pending')
  let x
  try{
    x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await boundedBody(req,12288)))
    const {payload:p}=normalizeInbound(x,c)
    // Only the allowlisted fields cross the private RPC boundary.
    x={ai:1,ci:1,gi:c.campaign,lg:p.language,firstname:p.firstName,lastname:p.lastName,
      sub:p.subSourceId,email:p.email,phone:p.phone,MPC_1:p.country,MPC_2:p.utmCampaign,MPC_3:p.sourceId,userip:p.clientIp}
    if(p.comment)x.comment=p.comment
  }catch{return reply(400,'invalid_submission')}
  try{
    return await object(c).receive(x)?reply(202,'received_internally'):reply(409,'duplicate_or_conflict')
  }catch{return reply(503,'receipt_unavailable')}
}
