import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {request} from 'node:https'
import {connect as openSocket} from 'node:net'
import {once} from 'node:events'
import {tenant} from './tenant.mjs'
import {listen} from '../dist/runtime/http.mjs'

test('Only checked public assets are cacheable. HEAD, validators and compressed variants describe the bytes served',async t=>{
  const {query}=await tenant(t)
  const shell=await query('/crm')
  const path=shell.raw.toString().match(/src="(\/assets\/bos-main-[\w-]+\.js)"/)[1]
  const get=await query(path,{headers:{'Accept-Encoding':'br'}})
  assert.ok(get.raw.length>5000)
  assert.equal(get.h['content-encoding'],'br')
  assert.match(get.h['cache-control'],/immutable/)
  const header=await query(path,{method:'HEAD',headers:{'Accept-Encoding':'br'}})
  assert.equal(header.status,200)
  assert.equal(header.raw.length,0)
  assert.equal(Number(header.h['content-length']),get.raw.length)
  assert.equal(header.h.etag,get.h.etag)
  const tag=await query(path,{headers:{'Accept-Encoding':'br','If-None-Match':'"older", W/'+get.h.etag}})
  assert.equal(tag.status,304)
  assert.equal(tag.raw.length,0)
  assert.equal(tag.h.vary,'Accept-Encoding')
  assert.equal((await query(path,{headers:{'If-None-Match':get.h.etag}})).status,200)
  assert.equal((await query(path,{headers:{'If-None-Match':'*'}})).status,304)
  for(const response of [shell,await query('/_health'),await query('/api/leadgen/session'),await query('/absent')]){
    assert.match(response.h['cache-control'],/no-store/)
  }
})

test('Initial hints are limited to the selected public modules and bind their real bytes',async t=>{
  const {query}=await tenant(t)
  for(const [route,expected] of [['/crm','entry'],['/visit/','Guest'],['/work-order','Dispatch'],['/client','']]){
    const shell=await query(route)
    assert.equal(shell.status,200)
    const tags=shell.raw.toString().match(/<link rel="modulepreload"[^>]*>/g)??[]
    if(!expected){assert.deepEqual(tags,[]);continue}
    const seen=new Set()
    for(const tag of tags){
      const [,path,digest]=tag.match(/^<link rel="modulepreload" crossorigin="anonymous" href="(\/assets\/[\w.-]+\.js)" integrity="sha384-([a-zA-Z0-9+/]{64})">$/)
      assert.ok(!seen.has(path))
      seen.add(path)
      assert.doesNotMatch(path,/\/(?:Room|workspace|pdf|video|Tour)-/i)
      if(route==='/visit/')assert.doesNotMatch(path,/\/(?:pilot|entry)-/i)
      const script=await query(path)
      assert.equal(script.status,200)
      assert.match(script.h['cache-control'],/immutable/)
      assert.equal(createHash('sha384').update(script.raw).digest('base64'),digest)
    }
    assert.ok([...seen].some(file=>file.startsWith('/assets/'+expected+'-')))
  }
})

test('Public service routes have one small integrity-checked style sheet, without the staff office',async t=>{
  const {query}=await tenant(t)
  for(const route of ['/visit','/visit/','/client','/work-order/']){
    const shell=await query(route)
    const links=[...shell.raw.toString().matchAll(/<link rel="stylesheet" href="([^"]+)" integrity="sha384-([^"]+)">/g)]
    assert.equal(links.length,1)
    const [,path,digest]=links[0]
    assert.ok(path.startsWith('/service.css?v='),route)
    const response=await query(path)
    assert.equal(response.status,200)
    assert.equal(createHash('sha384').update(response.raw).digest('base64'),digest)
    assert.match(response.h['cache-control'],/immutable/)
    assert.match((await query(path.split('?')[0]+'?v=wrong')).h['cache-control'],/no-cache/)
    const compressed=await query(path,{headers:{'Accept-Encoding':'br'}})
    assert.equal(compressed.h['content-encoding'],'br')
    assert.ok(compressed.raw.length<20000)
    assert.match(response.raw.toString(),/\.bs-guest/)
    assert.doesNotMatch(response.raw.toString(),/\.ym-sidebar|\.b3-stage|\.ym-logins/)
  }
})

test('Sign-in uses a small initial style sheet. A cookie can affect preload cost but grants no access',async t=>{
  const {query}=await tenant(t)
  for(const cookie of ['','site=demo']){
    const headers=cookie?{cookie}:{}
    const entry=await query('/crm',{headers})
    assert.match(entry.h['cache-control'],/no-store/)
    const html=entry.raw.toString()
    const [,path,hash]=html.match(/rel="stylesheet" href="([^"]+)" integrity="sha384-([^"]+)"/)
    const matches=async(link,expected)=>{
      const style=await query(link)
      assert.equal(createHash('sha384').update(style.raw).digest('base64'),expected)
      assert.match(style.h['cache-control'],/immutable/)
      return style.raw.toString()
    }
    if(!cookie){
      assert.match(path,/^\/signin.css\?v=/)
      const login=await matches(path,hash)
      const compressed=await query(path,{headers:{'Accept-Encoding':'br'}})
      assert.ok(compressed.raw.length<30000)
      assert.doesNotMatch(login,/\.b3-stage|\.ym-sidebar/)
      assert.match(login,/\.platform-sign-in/)
      const [,full,sig]=html.match(/data-office-sheet="([^"]+)" data-office-hash="sha384-([^"]+)"/)
      assert.match(full,/^\/app.css\?v=/)
      assert.match(await matches(full,sig),/\.b3-stage/)
    }else{
      assert.match(path,/^\/app.css\?v=/)
      assert.doesNotMatch(html,/data-office-sheet/)
      assert.equal((await query('/api/leadgen/session',{headers})).status,401)
    }
  }
})

async function dummy(t,handle){
  const a=await tenant(t)
  const local=await listen(a.current,{port:0,disableJobs:true,route:handle})
  t.after(()=>local.stop())
  const host=new URL(a.origin).host,port=local.server.address().port
  return (body,headers={},path='/api/bos/clients/upload')=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',servername:'localhost',port,path,agent:false,method:'POST',ca:a.current.c.tls.cert,
      headers:{host,origin:a.origin,'Content-Type':'application/json',...headers},timeout:7000},res=>{
      res.resume()
      res.once('end',()=>resolve({status:res.statusCode,h:res.headers}))
      res.on('error',reject)
    })
    req.on('error',reject)
    req.on('timeout',()=>req.destroy(new Error('TEST local timeout')))
    if(Array.isArray(body)){for(const chunk of body)req.write(chunk);req.end()}else req.end(body)
  })
}

test('An internal JSON route cannot enable public caching, CORS or framing of private data',async t=>{
  const post=await dummy(t,async()=>Response.json({private:true},{headers:{
    'Cache-Control':'public, max-age=31536000','Access-Control-Allow-Origin':'*','Access-Control-Allow-Credentials':'true',
    'X-Frame-Options':'SAMEORIGIN','Expires':'Fri, 18 Dec 2037 06:00:00 GMT','Set-Cookie':'Test=1; Secure; HttpOnly'
  }}))
  const out=await post('{}')
  assert.equal(out.status,200)
  assert.equal(out.h['cache-control'],'private, no-store')
  assert.equal(out.h['x-frame-options'],'DENY')
  assert.equal(out.h['access-control-allow-origin'],undefined)
  assert.equal(out.h['access-control-allow-credentials'],undefined)
  assert.equal(out.h.expires,undefined)
  assert.ok(out.h['set-cookie'][0].includes('HttpOnly'))
})

test('The gateway rejects ambiguous credentials, unsupported encodings and oversized JSON before the handler',async t=>{
  let calls=0
  const post=await dummy(t,async req=>{calls++;return Response.json({read:(await req.text()).length})})
  assert.equal((await post('{}',{'Content-Encoding':'gzip'})).status,415)
  assert.equal((await post('{}',{'X-CRM-Tab':['first','second']})).status,400)
  assert.equal((await post('{}',{'Authorization':['Bearer invalid','Bearer invalid']})).status,400)
  assert.equal((await post('a'.repeat(131073),{},'/api/bos/clients')).status,413)
  assert.equal((await post(['a'.repeat(100000),'b'.repeat(40000)],{},'/api/bos/clients')).status,413)
  assert.equal(calls,0)
  assert.equal((await post(['{','}'])).status,200)
  assert.equal((await post('{}',{'Content-Encoding':'identity'})).status,200)
  assert.equal(calls,2)
})

test('Busy attachment capacity leaves small messages available and releases on completion',async t=>{
  let count=0,release,ready
  const complete=new Promise(ok=>release=ok)
  const occupied=new Promise(ok=>ready=ok)
  const post=await dummy(t,async req=>{
    const input=await req.json()
    if(input.hold){
      if(++count===4)ready()
      await complete
    }
    return Response.json({ok:true})
  })
  // A tiny chunked fixture reserves its logical maximum. No large uploads are needed.
  const jobs=Array.from({length:4},()=>post(['{"hold":','true}']))
  try{
    await Promise.race([occupied,...jobs.map(job=>job.then(()=>assert.fail('Released early')))])
    const busy=await post(['{','}'])
    assert.equal(busy.status,503)
    assert.equal(busy.h['retry-after'],'1')
    assert.equal((await post('{}',{},'/api/bos/clients')).status,200)
  }finally{release();await Promise.all(jobs)}
  assert.equal((await post(['{}'])).status,200)
})

test('Leaving a tab during JSON upload releases the reservation without a false server fault. A handler failure stays visible',async t=>{
  const a=await tenant(t)
  let entered=0
  const local=await listen(a.current,{port:0,disableJobs:true,route:async()=>{
    if(++entered===1)throw Object.assign(new Error('TEST interrupted upstream (private)'),{code:'ECONNRESET'})
    return Response.json({ready:true})
  }})
  t.after(()=>local.stop())
  const options={host:'127.0.0.1',servername:'localhost',port:local.server.address().port,method:'POST',path:'/api/bos/clients',
    agent:false,ca:a.current.c.tls.cert,headers:{host:new URL(a.origin).host,origin:a.origin,'Content-Type':'application/json','Content-Length':'2'}}
  const warnings=[]
  const stderr=process.stderr.write.bind(process.stderr)
  t.mock.method(process.stderr,'write',(chunk,...args)=>{
    if(String(chunk).includes('bOS request failed')){warnings.push(String(chunk));return true}
    return stderr(chunk,...args)
  })
  const incoming=new Promise(ok=>local.server.once('request',req=>req.once('close',ok)))
  const leaving=request(options)
  leaving.on('error',()=>{})
  const bodyStarted=new Promise(ok=>local.server.once('request',req=>req.once('data',ok)))
  leaving.write('{')
  await bodyStarted
  leaving.destroy()
  await incoming
  await new Promise(ok=>setImmediate(ok))
  const send=()=>new Promise((resolve,reject)=>{
    const r=request(options,res=>{res.resume();res.once('end',()=>resolve(res.statusCode))})
    r.once('error',reject);r.end('{}')
  })
  assert.equal(entered,0)
  const aborted=warnings.length
  assert.equal(await send(),500)
  assert.equal(warnings.length-aborted,1)
  assert.equal(warnings.at(-1),'bOS request failed (unavailable)\n')
  assert.equal(await send(),200)
  assert.equal(aborted,0)
})

for(const parent of [false,true])test(parent?
  'Office shutdown waits for outstanding handlers on every secondary socket':
  'Stop holds database ownership after a socket has closed, until outstanding handlers leave',{timeout:12000},async t=>{
  const a=await tenant(t)
  const arrived=Promise.withResolvers(),last=Promise.withResolvers(),hidden=Promise.withResolvers()
  const order=[]
  const local=await listen(a.current,{port:0,disableJobs:true,route:async request=>{
    request.signal.addEventListener('abort',()=>hidden.resolve(),{once:true})
    await request.text()
    arrived.resolve()
    await last.promise
    // An already started operation may need to finish its audit or roll
    // back on cancellation. It must happen before the DB is released.
    assert.equal(a.db.prepare('SELECT 1 n').get().n,1)
    order.push('drained')
    return Response.json({ok:true})
  }})
  const req=request({host:'127.0.0.1',servername:'localhost',port:local.server.address().port,path:'/api/bos/clients',
    agent:false,method:'POST',ca:a.current.c.tls.cert,headers:{host:new URL(a.origin).host,origin:a.origin,'Content-Type':'application/json'}})
  req.on('error',()=>{})
  try{
    req.end('{}')
    await arrived.promise
    req.destroy()
    await hidden.promise
    const shutdown=(parent?a.stop():local.stop()).then(()=>order.push('stopped'))
    await new Promise(ok=>setTimeout(ok,40))
    last.resolve()
    await shutdown
    assert.deepEqual(order,['drained','stopped'])
    await Promise.all([local.stop(),local.stop()])
  }finally{
    last.resolve()
    req.destroy()
    await local.stop()
  }
})

test('Stop releases browser preconnections before they send an HTTP request',{timeout:12000},async t=>{
  const a=await tenant(t)
  const local=await listen(a.current,{port:0,disableJobs:true})
  const accepted=once(local.server,'connection')
  const client=openSocket(local.server.address().port,'127.0.0.1')
  client.on('error',()=>{})
  let timer
  try{
    await accepted
    const stopped=local.stop()
    assert.equal(local.stop(),stopped)
    await Promise.race([stopped,new Promise((_,fail)=>{
      timer=setTimeout(()=>fail(Error('A preconnected browser must not hold shutdown open')),1200)
    })])
    assert.equal(local.server.listening,false)
  }finally{
    clearTimeout(timer)
    client.destroy()
    await local.stop()
  }
})
