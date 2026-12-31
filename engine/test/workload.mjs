// Synthetic tickets and loopback HTTPS only. Never accept a URL or data directory.
// The rows exercise normal (non-demo) queue filters inside the disposable tenant.
import {rooms,id} from './rooms.mjs'
import {Agent,request} from 'node:https'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'

const minute=60000
export async function workload(size=2000){
  assert.ok(Number.isSafeInteger(size)&&size>=100&&size<=20000)
  const cleanup=[]
  const close=async()=>{while(cleanup.length)await cleanup.pop()()}
  try{
    const startAt=performance.now()
    const api=await rooms({after:fn=>cleanup.push(fn)},{strictHybrid:true})
    assert.equal(api.a.current.c.strictHybrid,true)
    const {a,configure,member,start,owner}=api
    const openMs=performance.now()-startAt
    assert.ok(a.origin.startsWith('https://127.0.0.1:'))
    await configure()
    const first=await start(),agent=await member('manager','Synthetic'),second=await member('manager','Alternate')
    const room=first.room
    await agent('assign',{room,leadRevision:1,manager:agent.uid})
    const db=a.db
    const row=db.prepare('SELECT * FROM lg_leads LIMIT 1').get()
    const keys=Object.keys(row)
    assert.ok(keys.every(key=>/^[a-z0-9_]+$/.test(key)))
    const lead=db.prepare('INSERT INTO lg_leads('+keys.join(',')+') VALUES('+keys.map(k=>'@'+k).join(',')+')')
    const thread=db.prepare('INSERT INTO bos_rooms(id,workspace,lead,name,title,stage,created,updated,follow_at) VALUES(?,?,?,?,?,?,?,?,?)')
    const entry=db.prepare("INSERT INTO bos_events(room,visibility,author,side,label,kind,body,at) VALUES(?,'shared',?,?,?,'message',?,?)")
    const seen=db.prepare('INSERT INTO bos_reads(room,person,seq) VALUES(?,?,?)')
    const viewer='seat/'+db.prepare('SELECT subject FROM lg_owner_chatgpt_identity').get().subject
    const now=Date.now(),text=JSON.stringify({text:'TEST · What time suits you for a follow-up?'})
    const stamp=t=>new Date(t).toISOString()
    db.transaction(()=>{
      for(let i=1;i<size;i++){
        const leadId=id(),threadId=id(),actor=[null,agent.uid,second.uid][i%3],name='TEST visitor '+i
        const at=now-(i+2)*minute,created=stamp(at-60000),updated=stamp(at)
        lead.run({...row,id:leadId,external_id:leadId,submission_key:leadId,payload_hash:leadId,first_name:name,
          operator_id:actor,created_at:created,updated_at:updated})
        thread.run(threadId,row.workspace_id,leadId,name,'TEST · appointment',i%7===0?'resolved':'working',created,updated,
          i%10===0?stamp(now+(i%3-1)*minute*30):null)
        let seq
        for(let j=0;j<6;j++){
          const guest=j%2===0||!actor
          seq=entry.run(threadId,guest?'guest/'+threadId:'seat/'+actor,guest?'client':'staff',guest?name:'TEST staff',
            text,stamp(at-(5-j)*12000)).lastInsertRowid
        }
        if(i%4)seen.run(threadId,viewer,seq)
      }
    }).immediate()
    db.pragma('wal_checkpoint(TRUNCATE)')
    const pool=new Agent({keepAlive:true,maxSockets:6,maxCachedSessions:0})
    cleanup.push(()=>pool.destroy())
    const call=(action,params={},session=owner,extra={})=>new Promise((resolve,reject)=>{
      const body=Buffer.from(JSON.stringify({action,requestId:id(),...params}))
      const req=request(a.origin+'/api/bos/clients',{agent:pool,ca:a.current.c.tls.cert,servername:'localhost',
        ecdhCurve:'X25519MLKEM768',minVersion:'TLSv1.3',timeout:15000,method:'POST',
        headers:{'Content-Type':'application/json','Content-Length':body.length,origin:a.origin,cookie:session.cookie,...extra}},
        res=>{
          const chunks=[]
          res.on('data',data=>chunks.push(data))
          res.on('error',reject)
          res.on('end',()=>{
            try{
              const bytes=Buffer.concat(chunks)
              const result=JSON.parse(bytes)
              assert.equal(res.statusCode,200,action+' '+res.statusCode+' '+(result?.code||''))
              resolve({bytes:bytes.length,result})
            }catch(e){reject(e)}
          })
        })
      req.once('timeout',()=>req.destroy(new Error('loopback timeout')))
      req.on('error',reject)
      req.end(body)
    })
    const counts=(await call('signals')).result
    assert.equal(counts.rooms,size)
    assert.ok(counts.unread>=Math.floor(size/4))
    const range={from:stamp(now-86400000),end:stamp(now+86400000)}
    return {...api,first,range,agent,second,room,counts,call,close,openMs}
  }catch(e){await close();throw e}
}
export function stats(values){
  const sorted=[...values].sort((a,b)=>a-b)
  const percentile=p=>Number(sorted[Math.max(0,Math.ceil(sorted.length*p)-1)].toFixed(2))
  return {samples:values.length,p50:percentile(.5),p95:percentile(.95),max:percentile(1)}
}
