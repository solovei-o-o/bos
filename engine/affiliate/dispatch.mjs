import {randomBytes} from 'node:crypto'
import {encrypt,decrypt} from './envelope.mjs'
import {authentic,fingerprint,policy,submission,resultOf,wire} from './adapter.mjs'
import {boundedBody} from '../edge/bridge.mjs'

const common={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow'}
const answer=(code,status,info={})=>Response.json({status:false,code,...info},{headers:common,status})
const none=()=>new Response(null,{status:404,headers:common})
const digestPattern=/^[a-f0-9]{64}$/
const ttl=90000
const path='/api/signup/procform'
function continuation(){
  // Opaque capability in the fragment only. Confirmation prevents link
  // previews from redeeming it, and replace() keeps it out of history.
  const nonce=randomBytes(20).toString('base64url')
  const policy="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OneTwo · Sign in</title>'+
    '<style nonce="'+nonce+'">body{font:17px system-ui;margin:16vh auto;padding:24px;max-width:28rem;color:#eff0f8;background:#111322}button{background:#baaaff;color:#191334;padding:14px 20px;font:inherit;border:0;border-radius:12px;cursor:pointer}p{color:#c2cadd;line-height:1.55}</style>'+
    '<main><h1>Continue to OneTwo</h1><p id="note">This link signs you in once and expires in 90 seconds.</p><button id="go">Continue to my account</button></main>'+
    '<script nonce="'+nonce+'">const ticket=location.hash.slice(1);history.replaceState(null,"","/continue");const go=document.getElementById("go");const fail=()=>{go.hidden=true;document.getElementById("note").textContent="Link unavailable. Sign in directly or contact support."};if(!/^[a-f0-9]{64}$/.test(ticket))fail();go.onclick=async()=>{go.disabled=true;try{const r=await fetch("/redeem",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket}),credentials:"omit",cache:"no-store",redirect:"error"});if(!r.ok)throw 0;const {url}=await r.json();if(!url.startsWith("https://client.onetwomarket.org/#/auth/autologin?"))throw 0;location.replace(url)}catch{fail()}}</script></html>',
    {headers:{...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':policy}})
}
export async function ingress(req,env,object){
  try{
    const c=policy(env),url=new URL(req.url)
    if(url.origin!==c.origin||url.search||url.hash||req.headers.has('cookie'))return none()
    if(url.pathname==='/continue'&&req.method==='GET'&&c.mode!=='hold')return continuation()
    if(req.method!=='POST'||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||''))return none()
    if(url.pathname==='/redeem'){
      if(c.mode==='hold'||req.headers.get('origin')!==c.origin||req.headers.get('sec-fetch-site')!=='same-origin')return none()
      const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await boundedBody(req,160)))
      if(typeof v?.ticket!=='string'||!digestPattern.test(v.ticket))return none()
      return object().redeem(v.ticket)
    }
    if(url.pathname!==path||req.headers.has('origin')||req.headers.has('sec-fetch-site')||req.headers.has('authorization')||!authentic(req.headers,c))return none()
    // Never queue requests made while waiting, including malformed ones.
    if(c.mode==='hold')return answer('awaiting_allowlist',423)
    let lead
    try{
      const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await boundedBody(req,12288)))
      lead=submission(data,c)
    }catch{return answer('invalid_or_unapproved',400)}
    return await object().deliver(lead)
  }catch{return none()}
}
export function tables(db){
  db.exec('CREATE TABLE IF NOT EXISTS receipt (visit TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, phone TEXT UNIQUE NOT NULL, state TEXT NOT NULL, sent INTEGER NOT NULL, test INTEGER NOT NULL, partner TEXT)')
  db.exec('CREATE TABLE IF NOT EXISTS once_only (tag TEXT PRIMARY KEY, expires INTEGER NOT NULL, box TEXT NOT NULL)')
}
export function status(db,c){
  const totals={created:0,approval:0,review:0,rejected:0}
  for(const {state,n} of db.exec('SELECT state, COUNT(*) n FROM receipt WHERE test=0 GROUP BY state')){
    if(state==='created'||state==='secure_login')totals.created+=n
    else if(state==='approval'||state==='rejected')totals[state]+=n
    else totals.review+=n
  }
  return {company:c.company,label:c.label,language:'EN',mode:c.mode,destinationId:c.destinationId||null,ip:c.ip,totals}
}
export async function deliver(storage,c,lead,host,exchange){
  if(c.mode==='hold')return answer('awaiting_allowlist',423)
  const db=storage.sql,{visit,email,phone,payload}=lead
  let bytes
  try{
    const verified=submission({ai:1,ci:1,gi:1,lg:'en',sub:payload.subSourceId,email:payload.email,phone:payload.phone,
      firstname:payload.firstName,lastname:payload.lastName,userip:payload.clientIp,MPC_1:payload.country,MPC_2:payload.utmCampaign,MPC_3:payload.sourceId},c)
    if(visit!==verified.visit||email!==verified.email||phone!==verified.phone)return answer('invalid',400)
    bytes=wire(c,verified.payload,host)
  }catch{return answer('invalid',400)}
  let accepted=false
  try{
    // One atomic reservation for visit, email and phone. No raw identifiers,
    // serialized form, credential or auto-login URL in the receipt history.
    const now=Date.now()
    const rows=db.exec("INSERT OR IGNORE INTO receipt(visit,email,phone,state,sent,test) VALUES(?,?,?,'sending',?,?) RETURNING visit",visit,email,phone,now,c.mode==='test'?1:0).toArray()
    if(!rows.length)return answer('already_received',409)
    accepted=true
    // Ensure the reservation has reached durable storage before a side effect.
    await storage.sync()
    const r=await exchange(c,bytes,AbortSignal.timeout(11500))
    const result=await resultOf(r,payload.email)
    const partner=result.id?encrypt(c.privacy,'receipt/'+visit,result.id):null
    db.exec('UPDATE receipt SET state=?,partner=? WHERE visit=?',result.state,partner,visit)
    if(result.state==='approval')return answer('awaiting_approval',202)
    if(result.state==='rejected')return answer('rejected',400)
    if(!['created','secure_login'].includes(result.state))return answer('review_required',502)
    let data=''
    if(result.link){
      try{
        const ticket=randomBytes(32).toString('hex'),tag=fingerprint(c,'redeem',ticket)
        const expires=Date.now()+ttl
        // Only the browser has the random ticket that can decrypt the link.
        db.exec('INSERT INTO once_only VALUES (?,?,?)',tag,expires,encrypt(ticket,tag,result.link))
        const alarm=await storage.getAlarm()
        if(alarm===null||expires<alarm)await storage.setAlarm(expires)
        data=c.origin+'/continue#'+ticket
      }catch{ /* The accepted lead must not be sent again on login failure. */ }
    }
    return answer('created',200,{status:true,data,id:visit.slice(0,24)})
  }catch{
    if(accepted)db.exec("UPDATE receipt SET state='unknown' WHERE visit=? AND state='sending'",visit)
    return answer('review_required',502)
  }finally{bytes.fill(0)}
}
export function redeem(db,c,ticket){
  if(c.mode==='hold'||!digestPattern.test(ticket))return none()
  const tag=fingerprint(c,'redeem',ticket)
  const row=db.exec('DELETE FROM once_only WHERE tag=? RETURNING box,expires',tag).toArray()[0]
  if(!row||row.expires<=Date.now())return none()
  try{return Response.json({url:decrypt(ticket,tag,row.box)},{headers:common})}catch{return none()}
}
export async function expire(storage){
  storage.sql.exec('DELETE FROM once_only WHERE expires<=?',Date.now())
  const row=storage.sql.exec('SELECT min(expires) AS next FROM once_only').toArray()[0]
  if(row?.next)await storage.setAlarm(row.next)
}
