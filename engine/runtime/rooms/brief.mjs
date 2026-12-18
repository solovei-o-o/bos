// One private request. A paired process gets the author's explicit text, never
// a conversation, another participant's memory, instructions or tool authority.
// A new user action is required for every question. No background agent loop.
import {verifyAgent,pairCode,containsCredential,teamDigest,teamSessionByDigest,passwordSessionDigest,passwordSessionByDigest,resolveLinkedCredential} from '../core.mjs'
import {asStaff,staffCase} from './reception.mjs'
import {isFree} from './collaboration.mjs'
import {isId,isToken,validates,one,permit,current,paragraph,requireThat,stamp,rate,available} from './base.mjs'

const tenants=new WeakMap(),duration=10*60000,clients=['codex','claude','mcp']
const safe=s=>!containsCredential(s)&&!/(?:[a-z][\w.+-]*:\/\/[^\s]*#join=|(?:^|[^\w-])[a-zA-Z0-9_-]{43,}(?:$|[^\w-]))/i.test(s)
const decode=(s,n)=>{
  const raw=Buffer.from(s,'base64url')
  requireThat(raw.length===n&&raw.toString('base64url')===s)
  return raw
}
function keys(db){
  let cache=tenants.get(db)
  if(!cache){cache=new Map();tenants.set(db,cache)}
  const at=Date.now()
  for(const [key,r] of cache)if(r.expires<=at)cache.delete(key)
  return cache
}
export const discardExpiredBriefs=db=>{keys(db)}
const mine=(ctx,r)=>r.session===ctx.session&&r.person===ctx.person&&r.room===ctx.room.id
const summary=({id,client,prompt,created,read,answer,expires})=>({id,client,prompt,created,read,answer,expires})
export function myBrief(ctx){
  for(const r of keys(ctx.db).values())if(mine(ctx,r))return summary(r)
  return null
}
export function updateBrief(ctx,b,req){
  const {db,staff,person,room,session}=ctx,cache=keys(db)
  if(b.action==='eraseBrief'){
    for(const [k,r] of cache)if(mine(ctx,r)&&r.id===b.id){cache.delete(k);return {ok:true}}
    return {ok:false}
  }
  requireThat(isId(b.requestId)&&b.confirm===true&&paragraph(b.prompt,900)&&safe(b.prompt))
  const match=typeof b.code==='string'&&pairCode.exec(b.code)
  requireThat(match)
  const [,client,value]=match
  decode(value,32)
  const key=b.code.slice(0,5)+value
  const old=cache.get(key)
  if(old&&mine(ctx,old)&&old.id===b.requestId&&old.prompt===b.prompt&&old.client===client)return summary(old)
  current(!old&&!myBrief(ctx))
  rate(ctx,'brief',10)
  requireThat(cache.size<2000,429,'slow_down')
  const created=Date.now(),sso=staff?teamDigest(req):null
  const check=staff?sso??passwordSessionDigest(req):session
  permit(check&&!staff?.mobileGrant)
  const task={person,session,check,sso:!!sso,room:room.id,epoch:room.epoch,id:b.requestId,
    client,created,expires:created+duration,prompt:b.prompt,read:null,answer:null,used:new Set()}
  stamp(db,staff,'case.ask')
  cache.set(key,task)
  return summary(task)
}
async function checkAuthor(env,w,r){
  const db=env.DB.handle
  if(r.person.startsWith('guest/')){
    permit(db.prepare(`SELECT 1 FROM bos_guest_sessions s JOIN bos_rooms r ON r.id=s.room AND r.epoch=s.epoch
      WHERE s.hash=? AND s.room=? AND r.workspace=? AND s.epoch=? AND r.suspended=0 AND s.expires>?`)
      .get(r.session,r.room,w,r.epoch,Date.now()))
    return
  }
  const auth=r.sso?await teamSessionByDigest(r.check,env):await passwordSessionByDigest(r.check,env.DB)
  const a=await resolveLinkedCredential(env,permit(auth))
  await a.validate(env.DB)
  const ctx=asStaff(a,env,w,r.session)
  ctx.room=staffCase(ctx,r.room)
  permit(!isFree(ctx)&&mine(ctx,r)&&!ctx.room.suspended&&ctx.room.epoch===r.epoch)
  return a
}
export async function signedBrief(req,env,workspace){
  try{
    permit(req.method==='POST'&&!req.headers.has('cookie')&&!req.headers.has('x-crm-tab')&&req.headers.get('content-type')==='application/json')
    const p=await req.json()
    requireThat(validates(p,['key','client','id','at','action','ref','text','sig','auth'])&&isId(p.id)&&isToken(p.key)&&
      one(p.client,clients)&&typeof p.sig==='string'&&p.sig.length===86&&Number.isSafeInteger(p.at)&&Math.abs(Date.now()-p.at)<=45000)
    const read=p.action==='brief'
    requireThat(read?p.ref===''&&p.text==='':p.action==='draft'&&isId(p.ref)&&paragraph(p.text,3500)&&safe(p.text))
    const protocol=permit(verifyAgent(p,'brief',[],[p.ref,p.text]))
    const key=protocol+'.'+p.key
    const db=env.DB.handle,cache=keys(db)
    const r=available(cache.get(key))
    permit(r.client===p.client&&!r.used.has(p.id)&&r.used.size<20)
    permit(r.created<=p.at+2000)
    r.used.add(p.id)
    const staff=await checkAuthor(env,workspace,r).catch(()=>{if(cache.get(key)===r)cache.delete(key);permit(false)})
    permit(cache.get(key)===r&&r.expires>Date.now())
    if(read){
      permit(!r.answer)
      r.read??=Date.now()
      return Response.json({id:r.id,prompt:r.prompt,expires:r.expires,draftOnly:true})
    }
    permit(r.read&&p.ref===r.id&&(!r.answer||r.answer===p.text))
    if(!r.answer){stamp(db,staff,'case.draft');r.answer=p.text}
    return Response.json({id:r.id,privateDraft:true})
  }catch{
    return Response.json({code:'not_available'},{status:403})
  }
}
