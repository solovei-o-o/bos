// CPU and transfer on the actual local static route. No external URL input.
import {tenant} from './tenant.mjs'
import {Agent,request} from 'node:https'
import assert from 'node:assert/strict'
import {stats} from './workload.mjs'
import {readFileSync} from 'node:fs'
const after=[]
const a=await tenant({after:fn=>after.push(fn)})
assert.ok(a.origin.startsWith('https://127.0.0.1:'))
const agent=new Agent({keepAlive:true,maxSockets:2})
const {index,entry}=JSON.parse(readFileSync(new URL('../dist/runtime/web.json',import.meta.url)))
const worker='/'+Object.keys(index).find(s=>s.includes('pdf.worker.min-'))
const query=(path,method,encoding)=>new Promise((ok,fail)=>{
  const req=request(a.origin+path,{method,ca:a.current.c.tls.cert,agent,servername:'localhost',
    headers:{'Accept-Encoding':encoding}},res=>{
    let bytes=0
    res.on('data',chunk=>bytes+=chunk.length)
    res.on('error',fail)
    res.on('end',()=>res.statusCode===200?ok(bytes):fail(new Error(String(res.statusCode))))
  })
  req.once('error',fail)
  req.end()
})
try{
  for(const [name,path,method,encoding] of [
    ['entry',entry,'GET','br'],['css','/app.css','GET','br'],['worker',worker,'GET','identity'],['headers',worker,'HEAD','identity']
  ]){
    const times=[]
    for(let i=0;i<8;i++)await query(path,method,encoding)
    global.gc?.()
    const start=process.cpuUsage()
    let bytes
    for(let i=0;i<80;i++){
      const at=performance.now()
      bytes=await query(path,method,encoding)
      times.push(performance.now()-at)
    }
    const used=process.cpuUsage(start)
    console.log(JSON.stringify({name,bytes,...stats(times),cpuMs:Math.round((used.user+used.system)/times.length)/1000}))
  }
}finally{agent.destroy();while(after.length)await after.pop()()}
