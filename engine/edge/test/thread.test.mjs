import test from 'node:test'
import assert from 'node:assert/strict'
import {connect,response} from './dot-client.mjs'
import {fixture,credentials} from './harness.mjs'
import {renderResult} from '../thread-card.mjs'
const path='/api/bos/dot-live'
const check={name:'bos_cloud_focus',arguments:{},_meta:{progressToken:42}}
const accept='application/json, text/event-stream'
const counts={tasks:2,expenses:0,pending:1,partial:false,more:false}
const parseStream=text=>text.trim().split('\n\n').map(s=>JSON.parse(s.split('data: ')[1]))

test('Dot · a text client follows a real queued read through every 3D step and later replies with one cursor',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close);await f.pin();await f.all()
  const rpc=await connect(f),buyer=await connect(f,'buyer',undefined,true)
  const call=(after,conn=rpc)=>conn('tools/call',{name:'bos_dot_follow',arguments:{after}})
  const step=async(after,conn)=>{const a=(await response(await call(after,conn))).result
    assert.doesNotMatch(JSON.stringify(a),/author|secret|example[.]test|title|https|\.click|[0-9a-f]{48}/)
    return a.structuredContent}
  const a=await step(0)
  assert.equal(a.status,'checking')
  assert.deepEqual(a.steps.map(s=>s.phase),['queued'])
  assert.deepEqual(await step(0),a)
  assert.equal((await step(a.cursor,buyer)).status,'expired')
  assert.equal((await step(a.cursor-1)).status,'expired')
  assert.ok((await response(await call(-1))).error)
  const {run}=await f.request('owner',path,{op:'watch',after:''})
  const b=await step(a.cursor)
  assert.deepEqual(b.steps.map(s=>s.phase),['queued','reading'])
  const data={...counts,pending:25700,review:0,applied:0,answered:2,latest:{phase:'pending',at:Date.now()}}
  const ack={op:'receipt',run,seq:4,counts:data}
  assert.equal((await f.call('owner',path,ack)).status,409)
  for(const key of ['more','partial'])assert.equal((await f.call('owner',path,{...ack,counts:{...data,[key]:true}})).status,400)
  await f.request('owner',path,{op:'inbox',run})
  const c=await step(b.cursor)
  assert.deepEqual(c.steps.map(s=>s.phase),['queued','reading','inbox'])
  const done=step(c.cursor)
  await f.request('owner',path,ack)
  const d=await done
  assert.equal(d.pending,25700)
  assert.deepEqual(d.steps.map(s=>s.phase),['queued','reading','inbox','verified'])
  const event={op:'sync',run,seq:5,counts:{...data,review:1,pending:25699,latest:{...data.latest,phase:'review',answered:Date.now()}}}
  assert.equal((await f.call('buyer',path,event)).status,409)
  assert.equal((await f.call('owner',path,{...event,counts:{...event.counts,content:'never forward'}})).status,400)
  await f.request('owner',path,event)
  const e=await step(d.cursor)
  assert.equal(e.pending,25699)
  assert.equal(e.review,1)
  assert.equal((await f.call('owner',path,{...event,seq:3})).status,409)
  const wait=call(e.cursor)
  await new Promise(resolve=>setTimeout(resolve,25))
  await f.request('owner',path,{op:'disconnect'})
  assert.equal((await wait).status,403)
})

test('Dot · one scoped app advertises a host-only live cursor with no direct network or data',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close);await f.pin();await f.all()
  const rpc=await connect(f)
  const fetch=async (method,params)=>(await response(await rpc(method,params))).result
  const init=await fetch('initialize')
  assert.deepEqual(init.capabilities,{tools:{},resources:{},events:{}})
  const {tools}=await fetch('tools/list')
  const [{uri,mimeType}]=(await fetch('resources/list')).resources
  assert.equal(mimeType,'text/html;profile=mcp-app')
  assert.equal(tools.filter(v=>v._meta.ui).length,3)
  assert.ok(tools.filter(v=>!v._meta.ui).every(v=>v.securitySchemes[0].scopes.includes('dot:assist')))
  assert.deepEqual(tools[1]._meta.ui.visibility,['model','app'])
  assert.equal(tools[0]._meta.ui.resourceUri,uri)
  const {contents:[content]}=await fetch('resources/read',{uri})
  assert.deepEqual(content._meta.ui.csp,{connectDomains:[],resourceDomains:[],frameDomains:[]})
  assert.match(content.text,/ui\/notifications\/tool-result/)
  assert.doesNotMatch(content.text,/document.cookie|localStorage|fetch\(|https?:|example.test|synthetic/i)
  assert.ok((await response(await rpc('resources/read',{uri:uri+'?user=x'}))).error)
  await f.request('owner',path,{op:'disconnect'})
  assert.equal((await rpc('resources/read',{uri})).status,403)
})
test('Dot · progress stream follows authenticated receipt and only monotonically advances',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close);await f.pin();await f.all()
  const rpc=await connect(f)
  const start=rpc('tools/call',check,accept)
  const {run}=await f.request('owner',path,{op:'watch',after:''})
  assert.ok(run)
  const stream=await start
  assert.match(stream.headers.get('Content-Type'),/^text\/event-stream/)
  assert.match(stream.headers.get('Cache-Control'),/no-store/)
  const body=stream.text()
  assert.equal((await f.call('owner',path,{op:'inbox',run,title:'X'})).status,400)
  assert.equal((await f.call('owner',path,{op:'inbox',run:'a'.repeat(48)})).status,409)
  assert.deepEqual(await f.request('buyer',path,{op:'inbox',run}),{linked:false})
  for(let i=0;i<2;i++)assert.deepEqual(await f.request('owner',path,{op:'inbox',run}),{ok:true})
  await f.request('owner',path,{op:'receipt',run,counts})
  const text=await body
  assert.ok(!text.includes(run))
  const msgs=parseStream(text)
  const result=msgs.pop().result
  assert.deepEqual(msgs.map(m=>[m.params.progressToken,m.params.progress,m.params.total]),[1,2,3,4].map(n=>[42,n,4]))
  assert.ok(msgs.every(m=>m.method==='notifications/progress'))
  assert.deepEqual(result.structuredContent.steps.map(s=>s.phase),['queued','reading','inbox','verified'])
  assert.deepEqual(JSON.parse(result.content[0].text),{status:'verified',...counts,at:result.structuredContent.at})
  assert.deepEqual(await f.request('owner',path,{op:'inbox',run}),{ok:true})
  assert.equal((await f.call('owner',path,{op:'inbox',run:'b'.repeat(48)})).status,409)
})
test('Dot · interrupted, revoked or unsupported streams do not invent confirmations',async()=>{
  for(const [token,mime,active,sse] of [[0,accept,false,true],[null,accept,true,false],['id','application/json',true,false],[1,'text/event-stream;q=0',true,false]]){
    const req=new Request('https://example.test',{headers:{Accept:mime}})
    const r=await renderResult({req,id:1,token,open:'https://example.test',authorized:async()=>active,start:async observe=>{
      observe({phase:'queued'})
      return {value:{status:'unavailable'},steps:[]}
    }})
    if(sse){
      const events=parseStream(await r.text())
      assert.equal(events.at(-1).error.code,-32001)
      assert.ok(!events.some(m=>m.params?.progress===4))
    }else{
      assert.match(r.headers.get('Content-Type'),/json/)
      assert.equal((await r.json()).result.structuredContent.status,'unavailable')
    }
  }
})
