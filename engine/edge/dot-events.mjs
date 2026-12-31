// ChatGPT MCP Events. Only the authenticated member can subscribe. New
// requests carry one status and its original time, never an id from the
// office, text, account details, URL, files, answers, or a model instruction.
import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
const empty={type:'object',properties:{},additionalProperties:false}
const name='bos.dot.queued'
export const definition={
  name,description:'A new request was submitted to my private bOS Dot queue. Status and time only. Replies and task changes do not trigger this event.',
  delivery:['webhook'],inputSchema:empty,
  payloadSchema:{type:'object',properties:{state:{type:'string',enum:['queued']},at:{type:'integer',minimum:1}},
    required:['state','at'],additionalProperties:false}
}
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const keys=(x,fields)=>object(x)&&Object.keys(x).every(k=>fields.includes(k))
const validSecret=s=>{
  if(typeof s!=='string'||!/^whsec_[a-zA-Z0-9+/]{32,86}={0,2}$/.test(s))return false
  const b=Buffer.from(s.slice(6),'base64')
  return b.length>=24&&b.length<=64&&b.toString('base64').replace(/=+$/,'')===s.slice(6).replace(/=+$/,'')
}
const invalid={error:{code:-32602,message:'Invalid event parameters'}}
const failed=reason=>({error:{code:-32015,message:'CallbackEndpointError',data:{reason}}})
const denied={error:{code:-32003,message:'Connection expired'}}
const maxLife=86400000
const rotation=120000
const attempts=3
// The Worker transport blocks private, link-local and internal DNS results
// at connection time. Never use an arbitrary client URL or follow redirects.
const receivers=new Set(['chatgpt.com','api.openai.com'])
export function validReceiver(url){
  if(typeof url!=='string'||url.length>2048||!/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9_~./%-]+(?:\?[^#\s\\]*)?$/.test(url))return false
  try{
    const u=new URL(url)
    return receivers.has(u.hostname)&&u.href===url&&!u.port&&!u.username&&!u.password&&!u.hash&&
      u.pathname.length>=8&&!u.pathname.includes('//')&&!/%(?:00|2f|5c|0a|0d)/i.test(url)
  }catch{return false}
}
const digest=(key,data)=>createHmac('sha256',key).update(data).digest('hex')
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&
  timingSafeEqual(Buffer.from(a),Buffer.from(b))
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function challengeReply(r,challenge){
  if(!r.ok||!r.body||Number(r.headers.get('Content-Length')||0)>2048)return false
  const reader=r.body.getReader()
  const parts=[]
  let size=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      size+=value.byteLength
      if(size>2048){await reader.cancel();return false}
      parts.push(Buffer.from(value))
    }
    const data=JSON.parse(Buffer.concat(parts).toString('utf8'))
    return keys(data,['challenge'])&&equal(data.challenge,challenge)
  }catch{return false}
}
function signature(secret,id,stamp,body){
  return 'v1,'+createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(id+'.'+stamp+'.'+body).digest('base64')
}
// A separate encryption key per installation. The slot is authenticated so
// neither an OAuth reconnection nor moving ciphertext can revive a grant.
function pack(key,slot,value){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(slot))
  const bytes=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64')
}
function unpack(key,slot,value){
  const bytes=Buffer.from(value,'base64')
  const box=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
  box.setAAD(Buffer.from(slot))
  box.setAuthTag(bytes.subarray(12,28))
  return JSON.parse(Buffer.concat([box.update(bytes.subarray(28)),box.final()]).toString('utf8'))
}
// Access must be checked at subscription, relay, retry, and on every RPC.
export function dotEvents({kv,key,active,request=fetch,now=Date.now,pause=delay}){
  if(!key||key.length!==32)throw Error('Missing event key')
  const local=new Map(),locks=new Map()
  const tag=(user,link)=>digest(key,JSON.stringify([user,link,name]))
  const prefix=(user,link)=>'evt:'+tag(user,link)+':'
  const mutex=async(k,fn)=>{
    const prior=locks.get(k)||Promise.resolve()
    const result=prior.then(fn,fn)
    locks.set(k,result)
    try{return await result}finally{if(locks.get(k)===result)locks.delete(k)}
  }
  async function send(row,id,body){
    if(!validReceiver(row.url))throw Error('endpoint')
    const stamp=String(Math.floor(now()/1000))
    const signatures=[signature(row.secret,id,stamp,body)]
    if(row.oldUntil>now()&&row.old)signatures.push(signature(row.old,id,stamp,body))
    return request(row.url,{method:'POST',redirect:'manual',credentials:'omit',
      signal:AbortSignal.timeout(4500),body,headers:{
        'Content-Type':'application/json','webhook-id':id,'webhook-timestamp':stamp,
        'webhook-signature':signatures.join(' '),'X-MCP-Subscription-Id':row.id
      }})
  }
  const get=async slot=>{
    const value=await kv.get(slot)
    if(!value)return
    const row=unpack(key,slot,value)
    if(row.until<=now())return
    return row
  }
  const set=(slot,row)=>kv.put(slot,pack(key,slot,row),{expirationTtl:Math.max(1,Math.ceil((row.until-now())/1000))})
  const list=async(user,link)=>{
    const slots=await kv.list({prefix:prefix(user,link),limit:64})
    const rows=[]
    for(const {name:slot} of slots.keys){
      const row=await get(slot)
      if(row)rows.push({slot,row})
    }
    return rows
  }
  const run=async(user,link,method,p={})=>{
    if(!await active(user,link))return denied
    if(method==='events/list'){
      if(!keys(p,['_meta','cursor'])||p.cursor!=null)return invalid
      return {events:[definition]}
    }
    const add=method==='events/subscribe'
    if(!add&&method!=='events/unsubscribe')return invalid
    if(!keys(p,['name','arguments','delivery','_meta',...(add?['cursor','ttlMs']:[])])||
       p.name!==name||!keys(p.arguments??{},[])||p.cursor!=null||
       !keys(p.delivery,add?['mode','url','secret']:['mode','url'])||p.delivery.mode!=='webhook')return invalid
    const {url,secret}=p.delivery
    if(!validReceiver(url))return failed('invalid_url')
    if(add&&(!validSecret(secret)||(p.ttlMs!=null&&(!Number.isSafeInteger(p.ttlMs)||p.ttlMs<=0))))return invalid
    const id='sub_'+digest(key,JSON.stringify([user,link,url,name,{}]))
    const slot=prefix(user,link)+id
    return mutex(prefix(user,link),async()=>{
      if(!await active(user,link))return denied
      if(!add){await kv.delete(slot);return {}}
      const existing=await get(slot)
      if(!existing&&(await list(user,link)).length>=4)return {error:{code:-32000,message:'Subscription limit reached'}}
      const row={url,secret,id,verified:existing?.verified??0}
      if(existing&&existing.secret!==secret){row.old=existing.secret;row.oldUntil=now()+rotation}
      else if(existing?.old&&existing.oldUntil>now()){row.old=existing.old;row.oldUntil=existing.oldUntil}
      if(!existing||existing.verified+180000<now()||existing.secret!==secret){
        const challenge=randomBytes(32).toString('base64url')
        try{
          const r=await send(row,'msg_'+randomBytes(18).toString('hex'),JSON.stringify({type:'verification',challenge}))
          if(!await challengeReply(r,challenge))return failed('challenge_failed')
        }catch(e){return failed(e?.name==='TimeoutError'?'timeout':'challenge_failed')}
        row.verified=now()
      }
      if(!await active(user,link))return denied
      row.until=now()+Math.min(maxLife,p.ttlMs??maxLife)
      await set(slot,row)
      return {id,refreshBefore:new Date(row.until).toISOString(),cursor:null,truncated:false}
    })
  }
  async function deliver(user,link,slot,data){
    for(let i=0;i<attempts;i++){
      if(i)await pause(i===1?850:1900)
      const row=await get(slot)
      if(!row||!await active(user,link))return false
      let code
      try{
        const r=await send(row,data.eventId,JSON.stringify(data))
        code=r.status
        if(r.body)await r.body.cancel().catch(()=>{})
      }catch{code=503}
      if(code>=200&&code<300)return true
      if(code===410){
        // A terminal response from an old request cannot erase a refreshed subscription.
        await mutex(prefix(user,link),async()=>{
          const current=await get(slot)
          if(current?.until===row.until&&current?.secret===row.secret)await kv.delete(slot)
        })
        return false
      }
      if(code!==408&&code!==429&&code<500)return false
    }
    return false
  }
  const slotFor=(user,link,seq)=>'notice:evt_'+digest(key,tag(user,link)+'/'+seq)
  async function receipt(user,link,seq){
    if(!link||!Number.isSafeInteger(seq)||seq<1||!await active(user,link))return null
    const slot=slotFor(user,link,seq)
    const raw=await kv.get(slot)
    if(raw)return JSON.parse(raw)
    return local.has(slot)?{status:'sending'}:null
  }
  async function notify(user,link,seq,created){
    if(!Number.isSafeInteger(seq)||seq<1||!await active(user,link))return {status:'disconnected'}
    const base=tag(user,link)
    const eventId='evt_'+digest(key,base+'/'+seq),slot='notice:'+eventId
    // A replay of the same committed revision has a stable event id. A
    // duplicate notification from a second tab joins the in-flight delivery.
    if(local.has(slot))return local.get(slot)
    const run=(async()=>{
      const saved=await kv.get(slot)
      if(saved)return JSON.parse(saved)
      const rows=await list(user,link)
      if(!rows.length)return {status:'unsubscribed'}
      // A repeated browser receipt and the signed server receipt join the
      // same send. Bound event fan-out even when an older gateway only
      // signs the current office revision and not the operation type.
      const permit=await mutex('quota:'+base,async()=>{
        const last=JSON.parse(await kv.get('quota:'+base)||'[]').filter(t=>t>now()-60000)
        if(last.length>=12)return false
        await kv.put('quota:'+base,JSON.stringify([...last,now()]),{expirationTtl:60})
        return true
      })
      const at=Number.isSafeInteger(created)&&created>0&&created<=now()+30000&&created>now()-60000?created:now()
      if(!permit){
        const limited={status:'retry',at,accepted:0}
        await kv.put(slot,JSON.stringify(limited),{expirationTtl:60})
        return limited
      }
      const message={eventId,name,timestamp:new Date(at).toISOString(),data:{state:'queued',at},cursor:null}
      const results=await Promise.all(rows.map(({slot})=>deliver(user,link,slot,message)))
      if(!await active(user,link))return {status:'disconnected'}
      const status=results.some(Boolean)?'delivered':'retry'
      const receipt={status,at,accepted:results.filter(Boolean).length}
      await kv.put(slot,JSON.stringify(receipt),{expirationTtl:status==='delivered'?maxLife/1000:60})
      return receipt
    })()
    local.set(slot,run)
    try{return await run}finally{local.delete(slot)}
  }
  async function status(user,link){
    if(!link||!await active(user,link))return {linked:false,subscriptions:0}
    const rows=await list(user,link)
    return {linked:true,subscriptions:rows.length,...(rows.length?{expires:Math.min(...rows.map(x=>x.row.until))}:{})}
  }
  async function clear(user,link){
    if(!link)return
    await mutex(prefix(user,link),async()=>{
      for(const {slot} of await list(user,link))await kv.delete(slot)
    })
  }
  return {run,notify,status,clear,receipt}
}
