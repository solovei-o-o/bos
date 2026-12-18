// A bounded regression run. No tenant, credentials or host can be supplied.
// Usage: node --expose-gc test/endurance.mjs SECONDS [TICK_MS] [ROOMS]
import assert from 'node:assert/strict'
import {performance,monitorEventLoopDelay} from 'node:perf_hooks'
import {setTimeout as pause} from 'node:timers/promises'
import {join} from 'node:path'
import {statSync,openSync,readSync,closeSync} from 'node:fs'
import {workload,stats} from './workload.mjs'
const seconds=Number(process.argv[2]||30),interval=Number(process.argv[3]||4200),size=Number(process.argv[4]||2000)
assert.ok(Number.isInteger(seconds)&&seconds>=5&&seconds<=21600)
assert.ok(Number.isInteger(interval)&&interval>=320&&interval<=10000)
const f=await workload(size)
const {a,call,first,room,agent,second,owner,close,range}=f
const duration=seconds*1000,lag=monitorEventLoopDelay({resolution:25})
const at=Date.now(),cpu=process.cpuUsage()
let cycles=0,ops=0,writes=0,redirects=0,report=at,nextWrite=at,nextSwitch=at+90000,recipient=agent
const buckets={}
let checkAt=at,nextHealth=at,checks=0,longestGapMs=0
const marker='TEST · internal account information'
function sealed(){
  for(const name of ['workspace.db','workspace.db-wal']){
    const path=join(a.dir,name),stats=statSync(path,{throwIfNoEntry:false})
    if(!stats){assert.ok(name.endsWith('-wal'));continue}
    const fd=openSync(path,'r'),window=Buffer.alloc(65536)
    try{
      for(let i=0;i<stats.size;i+=window.length-128){
        const size=readSync(fd,window,0,window.length,i)
        assert.ok(size>0)
        const bytes=window.subarray(0,size)
        for(const value of [marker,'What time suits you for a follow-up?',a.input.email,'SQLite format 3\0']){
          assert.equal(bytes.includes(value),false,'Unexpected unencrypted test marker')
        }
      }
    }finally{window.fill(0);closeSync(fd)}
  }
}
async function health(){
  const res=await a.query('/api/bos/protection',{headers:{cookie:owner.cookie},group:'X25519MLKEM768'})
  assert.equal(res.status,200)
  assert.equal(res.data.ok,true)
  assert.equal(res.data.mode,'required')
  checks++
}
const r=n=>Math.round(n*100)/100
async function op(name,fn){
  const t=performance.now()
  const out=await fn()
  ;(buckets[name]??=[]).push(performance.now()-t)
  ops++
  return out
}
function metric(state){
  global.gc?.()
  const {heapUsed,rss}=process.memoryUsage(),use=process.cpuUsage(cpu)
  const wal=statSync(join(a.dir,'workspace.db-wal'),{throwIfNoEntry:false})
  console.log(JSON.stringify({state,at:new Date().toISOString(),seconds:r((Date.now()-at)/1000),cycles,ops,writes,redirects,checks,longestGapMs,
    cpuSeconds:r((use.user+use.system)/1e6),heapMiB:r(heapUsed/2**20),rssMiB:r(rss/2**20),walKiB:r((wal?.size||0)/1024),
    p99LagMs:r(lag.percentile(99)/1e6),gc:!!global.gc}))
}
try{
  lag.enable()
  metric('start')
  await owner('note',{room,text:marker})
  sealed()
  while(Date.now()-at<duration){
    const start=Date.now()
    longestGapMs=Math.max(longestGapMs,start-checkAt)
    checkAt=start
    if(start>=nextHealth){
      await health()
      nextHealth=start+300000
    }
    if(start>=nextSwitch){
      const old=recipient
      recipient=recipient===agent?second:agent
      const rev=(await owner('state',{room})).case.leadRevision
      await owner('assign',{room,manager:recipient.uid,leadRevision:rev})
      await old('state',{room},404)
      redirects++
      nextSwitch=start+90000
    }
    if(start>=nextWrite){
      const text='TEST · customer follow-up '+writes
      const v=await first('message',{text})
      const state=await recipient('state',{room})
      assert.ok(state.events.some(e=>e.seq===v.seq&&e.body.text===text))
      await recipient('message',{room,text:'TEST · answer '+writes})
      writes++
      nextWrite=start+18000
    }
    const [badge,assigned,reply]=await Promise.all([
      op('badges',()=>call('signals')),
      op('operator',()=>call('signals',{},recipient)),
      op('client',()=>first('state')),
      op('conversation',()=>call('state',{room},recipient))
    ])
    assert.equal(badge.result.rooms,size)
    assert.ok(assigned.result.rooms<size&&assigned.result.rooms>0)
    assert.ok(reply.events.every(e=>e.visibility==='shared'))
    assert.equal(reply.case.nextStep,undefined)
    assert.ok(reply.events.some(e=>e.body.text==='TEST · answer '+(writes-1)))
    if(cycles%2===0)await op('inbox',()=>call('list',{includeLeads:false,group:cycles%4?'unread':'all'}))
    if(cycles%8===0)await op('agenda',()=>call('agenda',range))
    if(cycles%12===0){
      const results=await op('quality',()=>call('quality',{days:7}))
      assert.ok(results.result.answered>0)
      assert.ok(results.result.opened<=size)
    }
    cycles++
    if(Date.now()-report>=60000){metric('sample');report=Date.now()}
    await pause(Math.max(1,Math.min(start+interval,at+duration)-Date.now()))
  }
  assert.equal(a.db.pragma('quick_check',{simple:true}),'ok')
  assert.deepEqual(a.db.pragma('foreign_key_check'),[])
  await health()
  sealed()
  metric('finish')
  assert.ok(cycles>=Math.floor(duration/interval*.95),'Insufficient cycles')
  console.log(JSON.stringify(Object.fromEntries(Object.entries(buckets).map(([key,values])=>[key,stats(values)]))))
}finally{lag.disable();await close()}
