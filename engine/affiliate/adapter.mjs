// Trackbox is the inbound wire format. There is no request to Trackbox.
// The outbound contract is a OneTwo affiliate token link, with a fixed origin.
import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {isIP} from 'node:net'

const hex=/^[0-9a-f]{64}$/
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const text=x=>typeof x==='string'?x.trim():''
const valid=x=>{if(!x)throw Error('invalid submission')}
export const fingerprint=(c,kind,value)=>createHmac('sha256',Buffer.from(c.privacy,'hex')).update('destination/v1/'+kind+'/').update(value).digest('hex')
export function policy(env){
  const c=JSON.parse(env.BOS_DESTINATION)
  valid([c.key,c.privacy,c.passHash,c.apiHash,c.office].every(s=>typeof s==='string'&&hex.test(s)))
  valid(new Set([c.key,c.privacy,c.passHash,c.apiHash]).size===4)
  valid(uuid.test(c.token)&&/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,40}$/.test(c.label))
  valid(isIP(c.ip)===4&&/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(c.origin))
  valid(/^https:\/\/[a-z0-9.-]+$/.test(c.officeOrigin))
  valid(!c.destinationId||/^\d{1,14}$/.test(c.destinationId))
  valid(['hold','test','live'].includes(c.mode))
  if(c.mode!=='hold'){
    valid(c.destinationId&&Number.isSafeInteger(c.allowlistedAt)&&c.allowlistedAt>1_700_000_000_000&&c.allowlistedAt<=Date.now())
    valid(hex.test(c.testProof))
    if(c.mode==='live'){
      let last=c.allowlistedAt
      for(const field of ['tagConfirmedAt','readBackAt','removedAt','releasedAt']){
        valid(Number.isSafeInteger(c[field])&&c[field]>=last&&c[field]<=Date.now())
        last=c[field]
      }
    }
  }
  return c
}
export function authentic(headers,c,user='aio-en'){
  const matches=(name,want)=>{
    const value=headers.get(name)||''
    return value.length===64&&timingSafeEqual(createHash('sha256').update(value).digest(),Buffer.from(want,'hex'))
  }
  const key=matches('x-api-key',c.apiHash)
  const pass=matches('x-trackbox-password',c.passHash)
  return key&&pass&&headers.get('x-trackbox-username')===user
}
function name(s){
  const v=text(s).normalize('NFC')
  valid(v.length>0&&v.length<=300&&!/[\p{Cc}{}<>]/u.test(v))
  return v
}
function clientAddress(s){
  const ip=text(s).toLowerCase(),v=isIP(ip)
  valid(v&&ip.length<=45&&!ip.includes('%'))
  if(v===4){
    const [a,b]=ip.split('.').map(Number)
    valid(![0,10,127].includes(a)&&a<224&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<32)&&!(a===192&&b===168)&&!(a===100&&b>=64&&b<128))
  }else valid(/^[23][a-f0-9]{3}:/.test(ip))
  return ip
}
export function fromAio(data,c,reference=uuid){
  valid(data&&typeof data==='object'&&!Array.isArray(data))
  const visit=text(data.sub).toLowerCase(),email=text(data.email).toLowerCase()
  valid(uuid.test(visit)&&email.length<=300&&/^[^\s@<>{}\p{Cc}]+@[^\s@<>{}\p{Cc}]+\.[^\s@<>{}\p{Cc}]+$/u.test(email))
  let phone=text(data.phone).replace(/[ ()-]/g,'').replace(/^00/,'+')
  if(/^\d+$/.test(phone))phone='+'+phone
  valid(/^\+[1-9]\d{6,14}$/.test(phone))
  const country=text(data.MPC_1??data.mpc_1).toUpperCase()
  valid(/^[A-Z]{2}$/.test(country)&&country!=='XX'&&country!=='ZZ')
  const clientIp=clientAddress(data.userip)
  valid(clientIp!==c.ip)
  const payload={firstName:name(data.firstname),lastName:name(data.lastname),email,phone,country,clientIp,subSourceId:visit}
  for(const [k,attr] of [['MPC_2','utmCampaign'],['MPC_3','sourceId']]){
    const value=text(data[k]??data[k.toLowerCase()]).toLowerCase()
    if(value){valid(reference.test(value));payload[attr]=value}
  }
  // Never forward the incoming password or pass through arbitrary fields.
  return {payload,visit:fingerprint(c,'visit',visit),email:fingerprint(c,'email',email),phone:fingerprint(c,'phone',phone)}
}
export function submission(data,c){
  valid(data&&['ai','ci','gi'].every(f=>data[f]===1||data[f]==='1')&&text(data.lg).toLowerCase()==='en')
  const lead=fromAio(data,c)
  const testProof=fingerprint(c,'test',JSON.stringify(lead.payload))
  valid(c.mode==='test'?testProof===c.testProof:c.mode==='live'&&testProof!==c.testProof)
  return lead
}
export function wire(c,payload,host){
  valid(/^[a-z0-9-]{1,63}\.dataconect\.com$/.test(host)&&uuid.test(c.token))
  const body=JSON.stringify(payload),size=Buffer.byteLength(body)
  const path='/api/v1/affiliate/token/lead?affiliateToken='+c.token
  const head='POST '+path+' HTTP/1.1\r\nHost: '+host+'\r\nContent-Type: application/json\r\nAccept: application/json\r\nAccept-Encoding: identity\r\nConnection: close\r\nContent-Length: '+size+'\r\n\r\n'
  valid(size+head.length<=4096)
  return Buffer.from(head+body)
}
export async function resultOf(r,email){
  if(r.status===400)return {state:'rejected'}
  if(r.status===401||r.status===403)return {state:'unauthorized'}
  if(r.status!==201)return {state:'unknown'}
  const body=await r.json()
  const id=typeof body?.id==='string'?body.id:Number.isSafeInteger(body?.id)?String(body.id):''
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))return {state:'unknown'}
  if(body.email!==undefined&&text(body.email).toLowerCase()!==email)return {state:'unknown',id}
  // The provider defines password login. Never reinterpret a different
  // credential type as a password or let a provider response choose a URL.
  if(body.loginToken)return {state:'secure_login',id}
  if(typeof body.password==='string'&&body.password.length&&body.password.length<=512&&body.email){
    const fragment=new URLSearchParams({lang:'en',email,password:body.password})
    return {state:'created',id,link:'https://client.onetwomarket.org/#/auth/autologin?'+fragment}
  }
  if(body.shortId!=null)return {state:'created',id}
  return {state:body.source==='affiliate'?'approval':'unknown',id}
}
