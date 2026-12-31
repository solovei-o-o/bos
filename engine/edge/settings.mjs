import {Buffer} from 'node:buffer'
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {connections} from '../runtime/configuration.mjs'
import {ownerLinks} from '../runtime/owner-links.mjs'
import {newPasswordVerifier,resolveSiteActor} from '../runtime/core.mjs'
import {rate,requireThat,permit} from '../runtime/rooms/base.mjs'
import {logOperation} from '../runtime/suite.mjs'

// Both connector credentials and per-seat visibility policies live in
// bos_edge_keys. Each caller binds its own key, purpose and row revision.
export function readBinding(key,context,box){
  const data=Buffer.from(box,'base64')
  const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  cipher.setAAD(Buffer.from(context))
  cipher.setAuthTag(data.subarray(-16))
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()]).toString())
}
export function writeBinding(key,context,data){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([iv,cipher.update(Buffer.from(JSON.stringify(data))),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
export function configured(context){
  const {env,key}=context
  const material=Buffer.from(key('connectors'),'hex'),db=env.DB.handle
  const stored=db.prepare("SELECT rev,box FROM bos_edge_keys WHERE purpose='links'").get()
  const rev=stored?.rev||0
  let values={}
  if(stored){
    values=connections(readBinding(material,'links/1/'+rev,stored.box))
    Object.assign(env,values)
  }
  const current=()=>db.prepare("SELECT rev FROM bos_edge_keys WHERE purpose='links'").get()?.rev||0
  const revision=()=>key('connectors/revision/'+current(),'base64url')
  return {env,context,settings:{revision,prepare(clear,patch){
    const next={...values}
    for(const name of clear)delete next[name]
    connections(Object.assign(next,patch))
    const box=writeBinding(material,'links/1/'+(rev+1),next)
    return ()=>{
      requireThat(current()===rev,409,'stale_settings')
      db.prepare("INSERT OR REPLACE INTO bos_edge_keys VALUES('links',?,?)").run(rev+1,box)
      for(const name of clear)delete env[name]
      Object.assign(env,next)
    }
  }}}
}
export async function links(req,instance){
  // Team identity stays with ChatGPT. Third-party subscriptions remain optional.
  const hidden=['openai','apple']
  if(req.method==='POST'&&hidden.includes((await req.clone().json())?.id))return Response.json({code:'managed_login'},{status:403})
  const r=await ownerLinks(req,instance)
  if(!r.ok)return r
  const result=await r.json()
  const destinations=await instance.env.BOS_DESTINATION_STATUS?.(true)
  return Response.json({...result,destinations,providers:result.providers.filter(f=>!hidden.includes(f.id))})
}
export async function stepUp(req,env){
  const a=await resolveSiteActor(req,env)
  await a.validate(env.DB)
  const old=env.BOS_STEP_UP(a)
  if(req.method==='GET')return Response.json({configured:!!old})
  permit(req.method==='POST'&&!old)
  const b=await req.json()
  requireThat(b?.confirm===true&&typeof b.proof==='string'&&b.proof.trim().length>=16&&b.proof.length<=128&&!/[\p{Cc}]/u.test(b.proof))
  const db=env.DB.handle
  rate({db,person:a.userId},'vault.set',5,900000)
  const proof=await newPasswordVerifier(b.proof)
  await a.validate(env.DB)
  db.transaction(()=>{
    requireThat(db.prepare('INSERT OR IGNORE INTO bos_edge_lock VALUES(?,?,?,?)').run(a.userId,proof.version,proof.verifier,proof.salt).changes===1,409,'stale')
    logOperation(db,a,'bos.vault.enroll')
  })()
  return Response.json({configured:true})
}
