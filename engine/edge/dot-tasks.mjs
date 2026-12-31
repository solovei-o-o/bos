// Optional 2026-07-28 MCP tasks. This is the transport for a single
// read, never a business task. Only opt in per request. A cancelled
// reader cannot interrupt another tab or confirm a business decision.
import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {liveResult,progressText} from './thread-card.mjs'

export const extension='io.modelcontextprotocol/tasks'
export const supportsTasks=meta=>{
  const flag=meta?.['io.modelcontextprotocol/clientCapabilities']?.extensions?.[extension]
  return !!flag&&typeof flag==='object'&&!Array.isArray(flag)
}
const lifetime=60000
const failed={status:'failed',statusMessage:'Dot · перевірка перервана',
  error:{code:-32001,message:'Read interrupted. Start a new check.'}}
const working=(phases)=>'Dot · '+phases.map(p=>({queued:'черга',reading:'план',inbox:'вхідні'})[p]).join(' → ')
// A task handle is not an authorization grant. Bind its lookup and its
// short-lived encrypted receipt to the active OAuth link, with separate
// domains for key derivation and lookup. No new credentials or RPC scopes.
function envelope(grant,handle){
  const derive=label=>createHmac('sha256',Buffer.from(grant,'hex')).update('bos:dot-task:v1:'+label+':'+handle).digest()
  const key=derive('receipt')
  return {
    name:'check:'+derive('slot').toString('hex'),
    seal(data){
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
      const body=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()])
      return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64')
    },
    open(value){
      const buf=Buffer.from(value,'base64')
      const cipher=createDecipheriv('aes-256-gcm',key,buf.subarray(0,12))
      cipher.setAuthTag(buf.subarray(12,28))
      return JSON.parse(Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()]).toString('utf8'))
    }
  }
}
export function taskChannel(kv){
  const running=new Map()
  const commit=async(record,box)=>{
    // Expires from creation, not the last poll.
    const remaining=Date.parse(record.createdAt)+lifetime-Date.now()
    if(remaining>0)await kv.put(box.name,box.seal(record),{expirationTtl:remaining/1000})
  }
  return {
    async create(grant,session){
      const taskId=randomBytes(24).toString('hex'),box=envelope(grant,taskId)
      const now=new Date().toISOString()
      const item={taskId,createdAt:now,lastUpdatedAt:now,ttlMs:lifetime,pollIntervalMs:100,status:'working'}
      const phases=[]
      const read=session.start(step=>{
        // A verified status is released with the complete receipt only.
        if(item.status!=='working'||step.phase==='verified')return
        phases.push(step.phase)
        item.statusMessage=working(phases)
        item.lastUpdatedAt=new Date(Math.max(Date.parse(now),step.at)).toISOString()
      },'task')
      if(!phases.length)return liveResult((await read).value)
      const seed={...item}
      // Await a durable record before returning a handle. A restarted
      // instance can resolve an interrupted read without inventing success.
      const initial=commit(seed,box)
      const entry={item,writing:initial}
      running.set(box.name,entry)
      const finish=change=>{
        if(item.status!=='working')return entry.writing
        Object.assign(item,change,{lastUpdatedAt:new Date().toISOString()})
        entry.writing=initial.then(()=>commit(item,box)).finally(()=>running.delete(box.name))
        return entry.writing
      }
      entry.cancel=()=>finish({status:'cancelled',statusMessage:'Dot · перевірку скасовано'})
      void read.then(({value,steps,cursor})=>{
        if(value.status==='disconnected')return finish(failed)
        const data={...value,steps,...(cursor?{cursor}:{})}
        return finish({status:'completed',statusMessage:value.status==='verified'?'Dot · звірено':progressText(data),result:liveResult(data)})
      },()=>finish(failed)).catch(()=>running.delete(box.name))
      await initial
      return {resultType:'task',...seed}
    },
    async lookup(grant,taskId,method){
      if(typeof taskId!=='string'||!(/^[a-f0-9]{48}$/.test(taskId)))return
      const box=envelope(grant,taskId),entry=running.get(box.name)
      let record
      if(entry){
        if(method==='tasks/cancel')await entry.cancel()
        await entry.writing
        record=entry.item
      }else{
        const data=await kv.get(box.name)
        if(!data)return
        try{record=box.open(data)}catch{return}
        if(record.status==='working'){
          Object.assign(record,failed,{lastUpdatedAt:new Date().toISOString()})
          await commit(record,box)
        }
      }
      if(Date.parse(record.createdAt)+lifetime<=Date.now())return
      // This operation never asks for input. Ignore unsolicited inputs.
      return method==='tasks/get'?{resultType:'complete',...record}:{resultType:'complete'}
    }
  }
}
