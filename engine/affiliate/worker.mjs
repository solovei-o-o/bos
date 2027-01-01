import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {connect} from 'cloudflare:sockets'
import {createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import wasm from './affiliate.wasm'
import {transfer,read} from '../edge/relay/tunnel.mjs'
import {ingress,deliver,redeem,tables,status,expire} from './dispatch.mjs'
import {policy} from './adapter.mjs'

const host=__AFFILIATE_HOST__
const relay=(c,bytes,signal)=>transfer(wasm,c,()=>bytes,signal,true)
function office(env){
  return env.RECEIPTS.get(env.RECEIPTS.idFromName('destination-v1'))
}
// Authenticated probe verifies only the fixed host, credential and policy of
// the intermediary. The probe never creates an upstream socket.
async function probe(c){
  const socket=connect({hostname:c.ip,port:8444})
  socket.closed.catch(()=>{})
  const reader=socket.readable.getReader(),writer=socket.writable.getWriter()
  const cancel=()=>{socket.close().catch(()=>{})}
  const signal=AbortSignal.timeout(3200)
  signal.addEventListener('abort',cancel,{once:true})
  try{
    await socket.opened
    const hello=await read(reader,64)
    const mac=(type,tail='')=>createHmac('sha256',Buffer.from(c.key,'hex')).update(type+'/').update(hello.subarray(0,32)).update(tail).digest()
    if(!timingSafeEqual(hello.subarray(32),mac('server')))return false
    await writer.write(mac('probe'))
    return timingSafeEqual(await read(reader,32),mac('mode',(c.mode==='hold'?'hold':'ready')+host))
  }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();writer.releaseLock();cancel()}
}
export class DestinationStatus extends WorkerEntrypoint{
  async read(id,origin){
    const c=policy(this.env)
    if(id!==c.office||origin!==c.officeOrigin)return null
    return office(this.env).info()
  }
}
export class Receipts extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    tables(ctx.storage.sql)
  }
  async info(){
    return status(this.ctx.storage.sql,policy(this.env))
  }
  deliver(lead){return deliver(this.ctx.storage,policy(this.env),lead,host,relay)}
  redeem(ticket){return redeem(this.ctx.storage.sql,policy(this.env),ticket)}
  alarm(){return expire(this.ctx.storage)}
}
export default {
  async fetch(req,env){
    // No HTTP access to reports, secrets, gate controls or generic proxying.
    if(req.url.endsWith('/_relay')&&req.method==='POST'){
      try{
        const c=policy(env)
        if(req.url===c.origin+'/_relay'&&!req.headers.has('origin')&&!req.headers.has('cookie')&&req.headers.get('authorization')==='Bearer '+createHmac('sha256',Buffer.from(c.privacy,'hex')).update('probe-only').digest('hex')){
          const ok=await probe(c)
          return new Response(null,{status:ok?204:503,headers:{'Cache-Control':'no-store'}})
        }
      }catch{}
      return new Response(null,{status:404})
    }
    return ingress(req,env,()=>office(env))
  }
}
