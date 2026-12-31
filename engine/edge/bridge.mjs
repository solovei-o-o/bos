// Private service protocol. A browser never receives a service credential.
// An edge identity is rebuilt after the Sites checks for each individual call.
// The signature covers the route, method, body digest, tenant, active roster,
// sequence, audience, origin, actor, issue time and an unpredictable nonce.
import {startGrant,callback,validGrant,browserProof,beginGrant,finishGrant} from './grants.mjs'
const enc=new TextEncoder()
const dec=new TextDecoder('utf-8',{fatal:true})
const base=v=>btoa(Array.from(v,b=>String.fromCharCode(b)).join('')).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const raw=v=>Uint8Array.from(atob(v.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const hash=async data=>base(new Uint8Array(await crypto.subtle.digest('SHA-256',data)))
const secret=(value,use)=>{
  if(!/^[a-zA-Z0-9+\/]{43}=$/.test(value))throw Error('Link not provisioned')
  return crypto.subtle.importKey('raw',raw(value),{name:'HMAC',hash:'SHA-256'},false,[use])
}
import {seatRoles,version,officeProtocol} from '../managed/seats.mjs'
const maxFile=7*1024*1024
const staff=/^\/(?:crm|admin|buyer|owner|manager|tech|operations|core|access|supervisor|visit|client|work-order|tour)\/?$/
const asset=/^\/(?:assets\/[\w@./-]+|(?:app|service|signin)\.css|(?:ym-notify|ym-auth|ym-studio|licenses)\/[\w.-]+|(?:branding|marks|icons|assets3d|images|fonts)\/[\w@./-]+)$/
const server=/^\/api\/(?:team|core|office|leadgen|admin\/leadgen|usability|bos)\/[a-zA-Z0-9_./-]+$/
// A signed-in seat is necessary but never sufficient to read a handoff.
// A fragment credential is valid only at its matching endpoint.
const dispatch=new Map([['/api/worker-order',/^job_[a-f0-9]{64}$/],['/api/core/client-portal',/^hnd_[a-f0-9]{64}$/]])
const forbidden=/^\/api\/(?:core\/(?:client-portal|public-pages)|(?:admin\/)?leadgen\/(?:internal|ingress|provision|release|diagnostics|members|users|accounts\/passwords|auth|password)|team\/(?:auth\/(?:device|start|pair|password)|window|replica|records|frontier-tool)|bos\/(?:crew-join|brief))(?:\/|$)/
export const isOfficePath=path=>callback(path)||dispatch.has(path)||staff.test(path)||asset.test(path)||server.test(path)
export const isFile=path=>asset.test(path)
export const isPage=path=>staff.test(path)
export const safeMethod=(method,path)=>['GET','HEAD'].includes(method)||server.test(path)&&['POST','PUT','PATCH','DELETE'].includes(method)
const cap=path=>['/api/team/ap-document','/api/team/chat-file','/api/bos/client/upload','/api/bos/clients/upload'].includes(path)?maxFile:131072
const validID=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v)
export function officeRequest(method,url){
  const path=url.pathname
  if(path===startGrant)return !url.search&&method==='POST'
  if(callback(path))return method==='GET'&&url.search.length<5100
  if(dispatch.has(path))return !url.search&&['GET','POST'].includes(method)
  if(path.startsWith('/api/team/login-keys/'))return false
  if(method!=='GET'&&/^\/api\/(?:(?:admin\/)?leadgen\/access\/(?:members|accounts|signins)|team\/(?:login-keys|identity|devices|native-window)|bos\/crew)(?:\/|$)/.test(path))return false
  return isOfficePath(path)&&safeMethod(method,path)&&url.search.length<4096&&!path.includes('//')&&
    !path.includes('..')&&!forbidden.test(path)&&!['trading','terminal'].includes(url.searchParams.get('view'))
}
export async function boundedBody(req,max){
  if(Number(req.headers.get('Content-Length'))>max)throw RangeError()
  if(!req.body)return new Uint8Array()
  const reader=req.body.getReader(),chunks=[]
  let n=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(!value)continue
    n+=value.length
    if(n>max){await reader.cancel().catch(()=>{});throw RangeError()}
    chunks.push(value)
  }
  const bytes=new Uint8Array(n)
  let offset=0
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  return bytes
}
export const guestRoute=path=>['/api/bos/visit','/api/bos/client','/api/bos/client/upload'].includes(path)
const guestCookie='__Host-bos-visitor'
async function readVisit(req,ctx,origin){
  const pairs=(req.headers.get('Cookie')||'').split(/;\s*/).filter(c=>c.startsWith(guestCookie+'='))
  if(pairs.length!==1||pairs[0].length>700)return ''
  try{
    const saved=await ctx.key.open(['visitor',ctx.p.id,origin],pairs[0].slice(guestCookie.length+1))
    if(saved.until>Date.now()&&/^__Host-bosclient-[a-f0-9]{16}=[a-zA-Z0-9_-]{43}$/.test(saved.value))return saved.value
  }catch{}
  return ''
}
async function writeVisit(res,ctx,origin,out){
  const value=res.headers.get('X-bOS-Visitor')
  if(!value||!/^__Host-bosclient-[a-f0-9]{16}=(?:[a-zA-Z0-9_-]{43})?$/.test(value))return
  const lifetime=value.endsWith('=')?0:43200
  const box=lifetime?await ctx.key.seal(['visitor',ctx.p.id,origin],{value,until:Date.now()+lifetime*1000}):''
  out.set('Set-Cookie',guestCookie+'='+box+'; Max-Age='+lifetime+'; Path=/; HttpOnly; SameSite=Strict; Secure')
}
const forward=['accept','accept-language','content-type','x-bos-if-current','x-astra-panel','x-garage-call','x-ym-history-line','range','if-none-match']
export const deny=(status=404)=>new Response(null,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
export async function toOffice(req,env,ctx,request=fetch){
  const u=new URL(req.url),path=u.pathname,method=req.method
  if(!officeRequest(method,u))return deny()
  if(!ctx?.p?.active||![env.BOS_PUBLIC_URL,env.BOS_SITES_URL].includes(u.origin))return deny(403)
  if(!['GET','HEAD'].includes(method)){
    if(req.headers.get('Origin')!==u.origin||!['same-origin',''].includes(req.headers.get('Sec-Fetch-Site')||''))return deny(403)
    if(req.body&&!/^application\/(?:json|octet-stream)(?:;|$)/i.test(req.headers.get('content-type')||''))return deny(415)
  }
  const host=env.BOS_EDGE_HOST||''
  if(host===env.BOS_PUBLIC_URL||host===env.BOS_SITES_URL||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host))return deny(503)
  const actor=ctx.p
  let bytes
  try{bytes=await boundedBody(req,cap(path))}catch{return deny(413)}
  const roster=ctx.s.people.filter(m=>m.active).map(({id,name,role})=>({id,name,role}))
  const headers=Object.fromEntries(forward.filter(h=>req.headers.has(h)).map(h=>[h,req.headers.get(h).slice(0,320)]))
  if(path===startGrant&&!validGrant(bytes))return deny(403)
  if(callback(path)){
    const pair=await browserProof(req,ctx,u)
    if(!pair)return finishGrant(null,u)
    headers.cookie=pair
  }
  if(dispatch.has(path)){
    const token=req.headers.get('X-bOS-Dispatch')||''
    if(!dispatch.get(path).test(token))return deny(404)
    headers.authorization='Bearer '+token
  }
  if(guestRoute(path)){
    const session=await readVisit(req,ctx,u.origin)
    if(session)headers.cookie=session
  }
  const msg={v:Number(officeProtocol),version,host:env.BOS_EDGE_HOST,origin:u.origin,target:path+u.search,method,headers,
    until:Date.now()+30000,id:crypto.randomUUID(),tenant:await ctx.key.tag('office','tenant'),company:env.BOS_COMPANY,
    roster,actor:actor.id,seq:ctx.s.seq,hash:await hash(bytes),
    feed:1,...(ctx.notice&&path==='/api/bos/activity-sync'?{notice:ctx.notice}:{})}
  const payload=base(enc.encode(JSON.stringify(msg)))
  const mac=base(new Uint8Array(await crypto.subtle.sign('HMAC',await secret(env.BOS_EDGE_LINK,'sign'),enc.encode('office/1/'+payload))))
  const r=await request(env.BOS_EDGE_HOST+'/v1/office',{method:'POST',redirect:'manual',
    headers:{Authorization:'bOS '+payload+'.'+mac,'Content-Type':'application/octet-stream'},body:bytes})
  if(path===startGrant&&r.ok)return beginGrant(r,ctx,u)
  if(callback(path))return finishGrant(r,u)
  if(r.status>=300&&r.status<400&&r.status!==304)return deny(502)
  const out=new Headers()
  for(const k of ['content-type','content-security-policy','content-range','accept-ranges','content-disposition','permissions-policy','x-frame-options','cross-origin-resource-policy','x-content-type-options','referrer-policy','etag','retry-after','cache-control','x-bos-version','x-bos-release','x-bos-web-release','x-bos-protocol','x-bos-verified','x-bos-revision','x-bos-if-current']){
    if(r.headers.has(k))out.set(k,r.headers.get(k))
  }
  if(r.ok&&guestRoute(path))await writeVisit(r,ctx,u.origin,out)
  if(!asset.test(path)||!r.ok)out.set('Cache-Control','private, no-store')
  out.set('X-Content-Type-Options','nosniff')
  out.set('Referrer-Policy','no-referrer')
  return new Response(method==='HEAD'?null:r.body,{status:r.status,headers:out})
}
export async function openEnvelope(req,env){
  const u=new URL(req.url)
  if(req.method!=='POST'||u.pathname!=='/v1/office'||u.search||!env.BOS_EDGE_LINK||!env.BOS_INSTANCE)return
  const auth=req.headers.get('Authorization')||''
  if(auth.length>14000)return
  const [,payload,mac]=/^bOS ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(auth)||[]
  if(!payload||!await crypto.subtle.verify('HMAC',await secret(env.BOS_EDGE_LINK,'verify'),raw(mac),enc.encode('office/1/'+payload)))return
  const msg=JSON.parse(dec.decode(raw(payload)))
  if(msg.host!==u.origin||msg.v!==Number(officeProtocol)||!validID(msg.id)||!validID(msg.actor)||!Number.isSafeInteger(msg.seq)||msg.seq<1||
     msg.until<Date.now()||msg.until>Date.now()+35000||!/^[a-zA-Z0-9_-]{43}$/.test(msg.tenant)||
     ![env.BOS_PUBLIC_URL,env.BOS_SITES_URL].includes(msg.origin)||!Array.isArray(msg.roster)||msg.roster.length>Object.keys(seatRoles).length||
     msg.roster.filter(p=>p.role==='owner').length!==1||!msg.roster.some(p=>p.id===msg.actor)||
     new Set(msg.roster.map(p=>p.id)).size!==msg.roster.length||new Set(msg.roster.map(p=>p.role)).size!==msg.roster.length||
     msg.roster.some(p=>!validID(p.id)||!Object.hasOwn(seatRoles,p.role)||typeof p.name!=='string'||p.name.length>64))return
  const url=new URL(msg.target,msg.origin)
  if(url.origin!==msg.origin||!officeRequest(msg.method,url))return
  const bytes=await boundedBody(req,cap(url.pathname))
  if(await hash(bytes)!==msg.hash)return
  return {msg,bytes}
}
