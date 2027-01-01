import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,edgeHost,credentials} from './harness.mjs'
import {connect,response} from './dot-client.mjs'

test('Dot · anonymous discovery has no write access, private requests need an active panel',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close)
  await f.pin()
  await f.all()
  const call=(url,init)=>f.mf.dispatchFetch(edgeHost+url,init)
  const challenge=await call('/mcp',{method:'POST',body:'{}'})
  assert.equal(challenge.status,401)
  assert.ok(challenge.headers.get('www-authenticate').includes(edgeHost+'/.well-known/oauth-protected-resource/mcp'))
  assert.equal((await call('/mcp',{method:'POST',headers:{Origin:'https://example.test'},body:'{}'})).status,404)
  const rpc=await connect(f)
  const start=Date.now()
  const r=await response(await rpc('tools/call',{name:'bos_cloud_focus',arguments:{}}))
  assert.equal(r.result.isError,false)
  const status=JSON.parse(r.result.content[0].text)
  assert.deepEqual(status,{status:'panel_required',verified:false,open:f.bindings.BOS_PUBLIC_URL+'/crm?view=space&mode=cloud&run=priorities'})
  assert.deepEqual(r.result.structuredContent,status)
  assert.ok(Date.now()-start<5000,'No active scene should return a launch link promptly')
})

test('Dot · a buyer can reconnect after a missing panel and finish a slow read with their own receipt',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close)
  await f.pin()
  await f.all()
  const rpc=await connect(f,'buyer')
  const path='/api/bos/dot-live'
  const check=async()=>response(await rpc('tools/call',{name:'bos_cloud_focus',arguments:{}}))
  assert.equal((await check()).result.structuredContent.status,'panel_required')
  const read=check()
  const {run}=await f.request('buyer',path,{op:'watch',after:''})
  assert.ok(run)
  const counts={tasks:2,expenses:0,pending:1,partial:false,more:false}
  const receipt={op:'receipt',run,counts}
  assert.deepEqual(await f.request('owner',path,receipt),{linked:false})
  await new Promise(resolve=>setTimeout(resolve,2200))
  assert.deepEqual(await f.request('buyer',path,receipt),{ok:true})
  const {result}=await read
  assert.equal(result.isError,false)
  const data=JSON.parse(result.content[0].text)
  assert.ok(data.at)
  assert.deepEqual(data,{status:'verified',...counts,at:data.at})
})

test('Dot · actual read failures are never reported as a launch action or verified zeros',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close)
  await f.pin()
  await f.all()
  const rpc=await connect(f)
  const request=rpc('tools/call',{name:'bos_cloud_focus',arguments:{}})
  const path='/api/bos/dot-live'
  const {run}=await f.request('owner',path,{op:'watch',after:''})
  await f.request('owner',path,{op:'receipt',run,counts:null})
  const {result}=await response(await request)
  assert.equal(result.isError,true)
  assert.deepEqual(JSON.parse(result.content[0].text),{status:'unavailable',open:f.bindings.BOS_PUBLIC_URL+'/crm?view=space&mode=cloud&run=priorities'})
})

test('Dot · concurrent requests share one run, revocation invalidates it for every caller',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close)
  await f.pin()
  await f.all()
  const rpc=await connect(f)
  const path='/api/bos/dot-live'
  const asks=Promise.all([1,2].map(()=>rpc('tools/call',{name:'bos_cloud_focus',arguments:{}}).then(r=>r.status)))
  const fetchRun=()=>f.request('owner',path,{op:'watch',after:''})
  const [a,b]=await Promise.all([fetchRun(),fetchRun()])
  assert.ok(a.run)
  assert.equal(a.run,b.run)
  assert.deepEqual(await f.request('owner',path,{op:'disconnect'}),{linked:false})
  assert.deepEqual(await asks,[403,403])
  assert.deepEqual(await f.request('owner',path,{op:'receipt',run:a.run,counts:null}),{linked:false})
})
