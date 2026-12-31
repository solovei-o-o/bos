import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {today,shift} from '../dist/runtime/finance/common.mjs'
// Optional workload benchmark. No real customer data or outbound traffic.
// Seed the journal directly to measure the read path independently of writes.
test('synthetic read speed with settled accounts',{timeout:180000},async t=>{
 const {a,owner}=await rooms(t),db=a.db
 const {w}=db.prepare("SELECT workspace_id w FROM lg_projects LIMIT 1").get()
 const now=today(),event=db.prepare("INSERT INTO bos_fin_events(id,workspace,actor,member,role,kind,currency,day,due,ref,node,account,target,amount,note,at) VALUES(?,?,'TEST','@owner','owner',?,'USD',?,?,?, 'core',?,?,?,'',?)")
 const line=db.prepare("INSERT INTO bos_fin_legs(event,line,code,pocket,delta) VALUES(?,?,?,?,?)")
 const make=(type,n,amount,day,account,target=null)=>{const key=id();event.run(key,w,type,day,day,type+n,account,target,amount,new Date().toISOString());return key}
 const account=make('account',1,0,shift(now,-180),null)
 let done=0
 const fill=db.transaction(n=>{
   for(;done<n;done++){
     const day=shift(now,-(done%90))
     const src=make('invoice',done,10000,day,null)
     line.run(src,0,'receivable',src,10000);line.run(src,1,'revenue',null,-10000)
     const paid=make('receipt',done,10000,day,account,src)
     line.run(paid,0,'cash',account,10000);line.run(paid,1,'receivable',src,-10000)
     make('match',done,10000,day,account,paid)
   }
 })
 for(const n of [100,500,1000,5000,10000]){
  fill(n)
  let slow=false
  for(const part of ['core','finance']){
    const start=performance.now()
    const out=await a.query('/api/bos/'+part,{headers:{cookie:owner.cookie}})
    assert.equal(out.status,200)
    assert.equal(part==='core'?out.data.finance[0].cash:out.data.balance.cash,10000*n)
    const ms=Math.round(performance.now()-start)
    console.log({events:n*3+1,endpoint:part,ms,bytes:Buffer.byteLength(JSON.stringify(out.data))})
    if(ms>2200)slow=true
  }
  if(slow)break
 }
})