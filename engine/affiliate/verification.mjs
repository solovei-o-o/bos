// Temporary receiver used for a single, pre-authorized synthetic receipt.
// This build never contacts the partner. No diagnostics on the regular intake.
import {Inbox as Receipt,DestinationStatus} from './inbox.mjs'
import {accept,bind,normalizeInbound,receive} from './intake.mjs'
import {fingerprint} from './adapter.mjs'
import {createHash,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
export {DestinationStatus}
export function identify(c,x){
  const {visit,payload}=normalizeInbound(x,c)
  return fingerprint(c,'retry',bind(c,visit)+'/'+JSON.stringify(payload))
}
export class Inbox extends Receipt{
  async verify(x){
    const c=JSON.parse(this.env.BOS_INBOX)
    if(!c.verification||c.verification.expires<=Date.now()||identify(c,x)!==c.verification.stamp)return null
    if(!await receive(this.ctx.storage,c,x))return null
    const db=this.ctx.storage.sql
    // Consume an individual test once, even when two identical requests race.
    const [row]=db.exec('DELETE FROM inbox WHERE stamp=? RETURNING visit, email, phone, stamp, received, sealed',c.verification.stamp).toArray()
    if(!row)return null
    db.exec('CREATE TABLE IF NOT EXISTS redeemed (stamp TEXT PRIMARY KEY, at_ms INTEGER NOT NULL)')
    const first=db.exec('INSERT OR IGNORE INTO redeemed VALUES (?,?) RETURNING stamp',row.stamp,Date.now()).toArray()
    await this.ctx.storage.sync()
    return first.length===1?row:null
  }
}
function allowed(c,header){
  const a=c.verification
  const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
  return a&&hash(a.stamp)&&hash(header)&&hash(a.keyHash)&&Number.isSafeInteger(a.expires)&&
    a.expires>Date.now()&&a.expires-Date.now()<=3600000&&
    timingSafeEqual(createHash('sha256').update(header).digest(),Buffer.from(a.keyHash,'hex'))
}
export default {async fetch(req,env){
  let row
  const status=await accept(req,env,c=>({
    async receive(x){
      if(!allowed(c,req.headers.get('x-bos-verify'))||identify(c,x)!==c.verification.stamp)return false
      const id=env.INBOX.idFromName('verification-v1/'+c.office+'/'+c.destinationId+'/'+c.verification.stamp)
      row=await env.INBOX.get(id).verify(x)
      return Boolean(row)
    }
  }))
  if(status.status!==202||!row)return status
  return Response.json({status:false,code:'synthetic_receipt',row},{status:202,headers:status.headers})
}}
