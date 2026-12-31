// Run after node build.mjs. Times include JSON over loopback HTTPS, SQLCipher and role checks.
import {workload,stats} from './workload.mjs'
import {performance} from 'node:perf_hooks'
import {readFileSync} from 'node:fs'
import {live} from '../dist/runtime/rooms/live.mjs'
import {id} from './rooms.mjs'
import assert from 'node:assert/strict'

const size=Number(process.argv[2]||2000),samples=Number(process.argv[3]||40)
assert.ok(Number.isSafeInteger(samples)&&samples>=5&&samples<=500)
const {a,room,range,agent,call,close,openMs,counts}=await workload(size)
try{
  console.log(JSON.stringify({node:process.version,tls:process.versions.openssl,size,openMs:Math.round(openMs),counts}))
  const touch=a.db.prepare('UPDATE bos_rooms SET seen=? WHERE id=?')
  // Distinct synthetic visitors become active on the same screen. Each
  // pulse updates the real seen column via the normal presence handler.
  const pulseRows=a.db.prepare('SELECT id,seen FROM bos_rooms WHERE seen IS NULL ORDER BY id LIMIT ?').all(samples+4)
  const tab=id(),visible=true
  const tick=a.db.transaction(()=>{
    const target=pulseRows.pop()
    live({side:'client',session:target.id,person:'guest/'+target.id,room:target,
      db:a.db,env:a.current.env},{tab,action:'pulse',visible})
  })
  const cases=[
    ['badges',()=>call('signals')],
    ['badgesAfterWrite',()=>{touch.run(Date.now(),room);return call('signals')}],
    ...(pulseRows.length>=samples+4?[['badgesAfterPulse',()=>{tick.immediate();return call('signals')}]]:[]),
    ['inbox',()=>call('list',{includeLeads:false})],
    ['link',()=>call('list')],
    ['unread',()=>call('list',{group:'unread',includeLeads:false})],
    ['agenda',()=>call('agenda',range)],
    ['quality',()=>call('quality',{days:7})],
    ['operator',()=>call('signals',{},agent)],
    ['conversation',()=>call('state',{room},agent)],
    ['tls',async()=>{const r=await a.query('/_health',{group:'X25519MLKEM768'});assert.equal(r.status,200);return {bytes:r.raw.length}}]
  ]
  for(const [name,run] of cases){
    const times=[]
    for(let i=0;i<4;i++)await run()
    const cpu=process.cpuUsage()
    let bytes=0
    for(let i=0;i<samples;i++){
      const t=performance.now(),r=await run()
      times.push(performance.now()-t)
      bytes+=r.bytes
    }
    const use=process.cpuUsage(cpu)
    console.log(JSON.stringify({name,...stats(times),...(process.env.BOS_TIMING_SAMPLES==='1'?{timings:times.map(t=>+t.toFixed(4))}:{}),cpuMs:Number(((use.user+use.system)/1000/samples).toFixed(2)),bytes:Math.round(bytes/samples)}))
  }
  const doc=JSON.parse(readFileSync(new URL('../dist/runtime/web.json',import.meta.url),'utf8'))
  console.log(JSON.stringify({entry:doc.entry,mainBr:(await a.query(doc.entry,{headers:{'Accept-Encoding':'br'}})).raw.length,rssMiB:Math.round(process.memoryUsage().rss/1048576)}))
}finally{await close()}
