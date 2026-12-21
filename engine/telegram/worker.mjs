import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {createHmac,createHash,timingSafeEqual,randomBytes} from 'node:crypto'

// The public route accepts only Telegram's authenticated management events.
// All other methods are RPC-only. One registry per manager arbitrates username
// and bot ownership across installations. It never keeps chat messages.
const company=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const validID=id=>Number.isSafeInteger(id)&&id>0
const username=n=>typeof n==='string'&&/^[a-zA-Z0-9_]{4,32}$/.test(n)
const token=n=>typeof n==='string'&&/^\d{6,15}:[A-Za-z0-9_-]{30,70}$/.test(n)
const tag=(env,s)=>createHmac('sha256',env.BOS_MANAGER_SEAL).update(s).digest('hex')
const digest=s=>createHash('sha256').update(s).digest()
const allowed=new Set(['getMe','getWebhookInfo','getChatMember','getUpdates','sendMessage'])
const failure=(code=502)=>({ok:false,error_code:code})
const lifetime=12*60*1000
async function decode(r,limit){
  if(!r.body||Number(r.headers.get('content-length'))>limit)throw Error('size')
  const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
  let s='',n=0
  for(;;){
    const chunk=await reader.read()
    if(chunk.done)break
    n+=chunk.value.byteLength
    if(n>limit){await reader.cancel();throw Error('size')}
    s+=decoder.decode(chunk.value,{stream:true})
  }
  return JSON.parse(s+decoder.decode())
}
async function request(secret,method,body){
  if(!token(secret)||!allowed.has(method)&&method!=='getManagedBotToken')return failure()
  try{
    const r=await fetch('https://api.telegram.org/bot'+secret+'/'+method,{
      method:'POST',headers:{'Content-Type':'application/json'},redirect:'manual',cache:'no-store',
      signal:AbortSignal.timeout(6500),body:JSON.stringify(body)})
    if(!r.ok){await r.body?.cancel();return failure(r.status)}
    const value=await decode(r,2600000)
    return value?.ok===true&&value.result!==undefined?{ok:true,result:value.result}:failure()
  }catch{return failure()}
}

export class Registry extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.sql=ctx.storage.sql
    this.sql.exec(`CREATE TABLE IF NOT EXISTS bots(
      tenant TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
      code TEXT UNIQUE, attempt TEXT NOT NULL, expires INTEGER NOT NULL,
      verified TEXT, child INTEGER UNIQUE, held INTEGER NOT NULL DEFAULT 0,
      last_event INTEGER NOT NULL DEFAULT -1
    )`)
    this.credentials=new Map()
  }
  #find(q,...args){return this.sql.exec('SELECT * FROM bots WHERE '+q,...args).toArray()[0]}
  #proof(tenant,attempt){return tag(this.env,'start/'+tenant+'/'+attempt).slice(0,48)}
  office(tenant,action){
    if(!company(tenant)||!['reserve','status'].includes(action))return {stage:'unavailable'}
    const now=Date.now(),env=this.env
    let row=this.#find('tenant=?',tenant)
    if(!row?.child&&action==='reserve'&&(!row||row.expires<now)){
      const handle=row?.handle||'bOS_'+randomBytes(10).toString('hex')+'_bot'
      const attempt=randomBytes(16).toString('hex'),code=tag(env,this.#proof(tenant,attempt))
      this.sql.exec(`INSERT INTO bots(tenant,handle,code,attempt,expires) VALUES(?,?,?,?,?)
        ON CONFLICT(tenant) DO UPDATE SET code=excluded.code,attempt=excluded.attempt,expires=excluded.expires,
        verified=NULL WHERE bots.child IS NULL`,tenant,handle,code,attempt,now+lifetime)
      row=this.#find('tenant=?',tenant)
    }
    if(!row)return {stage:'available'}
    if(row.held)return {stage:'held'}
    if(row.child)return {stage:'ready',id:row.child,handle:row.handle}
    if(row.expires<now)return {stage:'expired'}
    if(!username(env.BOS_MANAGER_NAME))return {stage:'unavailable'}
    const base='https://t.me/',manager=env.BOS_MANAGER_NAME
    return row.verified?{stage:'create',handle:row.handle,until:row.expires,
      url:base+'newbot/'+manager+'/'+row.handle+'?name=bOS'}:
      {stage:'verify',until:row.expires,url:base+manager+'?start=bx_'+this.#proof(tenant,row.attempt)}
  }
  update(u){
    const uid=u?.update_id
    if(!Number.isSafeInteger(uid)||uid<0)return
    const m=u.message
    if(m?.chat?.type==='private'&&m.from?.is_bot===false&&validID(m.from.id)&&m.from.id===m.chat.id&&typeof m.text==='string'){
      const claim=/^\/start bx_([a-f0-9]{48})$/.exec(m.text)?.[1]
      if(claim)this.sql.exec(`UPDATE bots SET verified=?,code=NULL WHERE code=? AND expires>=?
        AND child IS NULL AND verified IS NULL`,tag(this.env,'owner/'+m.from.id),tag(this.env,claim),Date.now())
      return
    }
    const change=u.managed_bot,b=change?.bot,user=change?.user
    if(!validID(b?.id)||b.is_bot!==true||!validID(user?.id)||user.is_bot!==false||b.id===Number(this.env.BOS_MANAGER_BOT.split(':')[0]))return
    const current=this.#find('child=?',b.id)
    const owner=tag(this.env,'owner/'+user.id)
    if(current){
      if(current.last_event===uid)return
      this.credentials.delete(b.id)
      // An ownership change never reassigns or frees the company's only slot.
      this.sql.exec('UPDATE bots SET held=?,last_event=? WHERE child=?',current.held||Number(current.verified!==owner||!username(b.username)||b.username.toLowerCase()!==current.handle.toLowerCase()),uid,b.id)
      return
    }
    if(!username(b.username))return
    const row=this.#find('handle=?',b.username)
    if(!row||row.child||row.held||row.verified!==owner||row.expires<Date.now())return
    this.sql.exec('UPDATE bots SET child=?,last_event=?,code=NULL WHERE tenant=? AND child IS NULL',b.id,uid,row.tenant)
  }
  async child(tenant,id,method,body){
    if(!company(tenant)||!validID(id)||!allowed.has(method)||!body||typeof body!=='object')return failure(403)
    const access=()=>this.#find('tenant=? AND child=? AND held=0',tenant,id)
    const row=access()
    if(!row)return failure(403)
    let cached=this.credentials.get(id)
    if(!cached||cached.until<=Date.now()){
      const r=await request(this.env.BOS_MANAGER_BOT,'getManagedBotToken',{user_id:id})
      if(!r.ok||!token(r.result)||!r.result.startsWith(String(id)+':'))return failure()
      if(access()?.last_event!==row.last_event)return failure(403)
      cached={key:r.result,until:Date.now()+240000}
      if(this.credentials.size>=48)this.credentials.delete(this.credentials.keys().next().value)
      this.credentials.set(id,cached)
    }
    // Never replay a send on error. The caller owns idempotency and receipts.
    const response=await request(cached.key,method,body)
    if(response.error_code===401)this.credentials.delete(id)
    if(access()?.last_event!==row.last_event)return failure(403)
    return response
  }
}
function registry(env){
  return env.REGISTRY.getByName('manager/'+env.BOS_MANAGER_BOT.split(':')[0])
}
const ready=env=>token(env.BOS_MANAGER_BOT)&&username(env.BOS_MANAGER_NAME)&&env.BOS_MANAGER_SEAL?.length>=40&&env.BOS_MANAGER_WEBHOOK?.length>=40
// No fetch handler on this named service. Only a trusted company Worker can
// bind it. Neither the manager token nor a child token is returned via RPC.
export class BotManager extends WorkerEntrypoint{
  async office(tenant,action){
    if(!ready(this.env))return {stage:'unavailable'}
    return registry(this.env).office(tenant,action)
  }
  async child(tenant,id,method,args){
    if(!ready(this.env))return failure()
    return registry(this.env).child(tenant,id,method,args)
  }
}

export default {
  async fetch(req,env){
    const u=new URL(req.url)
    const done=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
    if(req.method!=='POST'||u.pathname!=='/updates'||u.search||!ready(env))return done(404)
    const header=req.headers.get('X-Telegram-Bot-Api-Secret-Token')||''
    if(!timingSafeEqual(digest(header),digest(env.BOS_MANAGER_WEBHOOK)))return done(403)
    if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return done(415)
    let event
    try{event=await decode(req,128*1024)}catch{return done(204)}
    if(!event?.managed_bot&&!/^\/start bx_[a-f0-9]{48}$/.test(event?.message?.text??''))return done(204)
    try{await registry(env).update(event);return done(204)}catch{return done(503)}
  }
}
