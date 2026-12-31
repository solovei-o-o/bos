// The inbox and journal are canonical. This bus only invalidates local
// projections. A cursor exposes no global sequence, seat identity or content.
// The signed Sites gateway and the Office each recheck the active account.
import {deny} from './bridge.mjs'
const change='https://chat.internal/change'
const watch='https://chat.internal/watch'
const valid=v=>v&&typeof v==='object'&&!Array.isArray(v)
import {privateJson as json} from '../runtime/private-response.mjs'
const keyFor=(principal,p)=>principal.key('workspace/sync/v1/'+p.id+'/'+p.role)
export const syncPath='/api/bos/activity-sync'
export function workspaceSync(signals){
  const marks=new Map()
  function emit(keys,quiet){
    return signals.fetch(change,{method:'POST',body:JSON.stringify({keys,quiet})})
  }
  async function handle(principal,msg,bytes){
    if(msg.method!=='POST'||bytes.byteLength>220)return deny(400)
    let input
    try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{return deny(400)}
    if(!valid(input))return deny(400)
    const key=keyFor(principal,principal.p)
    if(input.op==='changed'&&Object.keys(input).length===2){
      // A hint cannot create a log row, identify a peer or trigger ChatGPT.
      // Only a signed revision is eligible, once per account.
      if(!Number.isSafeInteger(input.seq)||input.seq<1||input.seq>msg.seq)return deny(400)
      if(input.seq>(marks.get(key)??0)){
        marks.set(key,input.seq)
        if(marks.size>256)marks.delete(marks.keys().next().value)
        await emit([key],false)
      }
      return json({ok:true})
    }
    if(input.op!=='follow'||Object.keys(input).length!==3||
       typeof input.client!=='string'||!/^[a-f0-9]{32}$/.test(input.client)||
       typeof input.since!=='string'||input.since!==''&&!/^[a-f0-9]{64}$/.test(input.since))return deny(400)
    const r=await signals.fetch(watch,{method:'POST',body:JSON.stringify({keys:[key],client:input.client,since:input.since})})
    if(!r.ok)return deny(r.status)
    return json({cursor:await r.text(),checkedAt:Date.now()})
  }
  async function committed(principal,msg,bytes,status){
    if(msg.method!=='POST'||status<200||status>299)return
    const path=msg.target.split('?')[0]
    const beacon=path==='/api/team/spatial'
    const plan=path==='/api/core/planning'
    const direct=path==='/api/core/comms'
    const shared=msg.target==='/api/team/messages?room=general'
    const work=path==='/api/bos/work'
    const expense=path==='/api/team/finance'
    const lead=/^\/api\/leadgen\/leads\/[a-f0-9-]{36}\/(calls|comments|assign|qualify|answers|start)$/.test(path)
    if(!beacon&&!plan&&!direct&&!shared&&!work&&!expense&&!lead)return
    let d
    try{d=JSON.parse(new TextDecoder().decode(bytes))}catch{return}
    if(!valid(d)||work&&d.action!=='record'||plan&&!['create_entry','update_task','update_entry','delete_entry'].includes(d.action)
      ||direct&&d.action!=='send'||shared&&d.action!=='send')return
    const recipients=new Set([principal.p.id])
    if(shared||beacon)for(const p of msg.roster)recipients.add(p.id)
    if(!direct)recipients.add(principal.owner.id)
    if(expense)for(const p of msg.roster)if(p.role==='finance')recipients.add(p.id)
    // Only use a recipient on a successful, authorized creation. A later
    // browser read still applies the full visibility rules.
    const dest=direct?d.recipientId:plan&&d.action==='create_entry'?d.assigneeId:null
    if(dest)recipients.add(dest==='@owner'?principal.owner.id:dest)
    const keys=msg.roster.filter(p=>recipients.has(p.id)).map(p=>keyFor(principal,p))
    for(let i=0;i<keys.length;i+=2)await emit(keys.slice(i,i+2),true)
  }
  function worked(principal){
    const ids=[...new Set([principal.p.id,principal.owner.id])]
    return emit(ids.map(id=>keyFor(principal,id===principal.p.id?principal.p:principal.owner)),true)
  }
  const personal=p=>emit([keyFor(p,p.p)],false)
  // A read receipt belongs only to the requesting seat. The closure captures
  // its opaque invalidation key, never a request, grant or principal.
  function screen(principal){
    const key=keyFor(principal,principal.p)
    return ()=>emit([key],true)
  }
  return {handle,committed,worked,personal,screen}
}
