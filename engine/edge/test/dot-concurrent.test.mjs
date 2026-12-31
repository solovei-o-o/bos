import test from 'node:test'
import assert from 'node:assert/strict'
import {threadFlow} from '../dot-flow.mjs'
import {taskChannel,extension,supportsTasks} from '../dot-tasks.mjs'
import {connect,response} from './dot-client.mjs'
import {fixture,credentials} from './harness.mjs'

const route='/api/bos/dot-live'
const names=['queued','reading','inbox','verified']
const counts={pending:18567,review:1,answered:2,applied:0,tasks:12,expenses:0,
  work:{planned:1,active:5,blocked:6},latest:null,more:false,partial:false}
const args=(after,meta)=>({name:'bos_dot_follow',arguments:{after},_meta:meta})
const taskMeta={'io.modelcontextprotocol/clientCapabilities':{extensions:{[extension]:{}}}}
const sample=async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close);await f.pin();await f.all()
  const rpc=await connect(f)
  return {f,rpc,ask:async after=>(await response(await rpc('tools/call',args(after)))).result.structuredContent,
    panel:(op,data={})=>f.request('owner',route,{op,...data})}
}
test('Dot · two independent readers, a retry and one slow host retain every server transition',async t=>{
  const {f,rpc,ask,panel}=await sample(t)
  const {tools}=(await response(await rpc('tools/list'))).result
  assert.equal(tools[1]._meta.ui.resourceUri,tools[0]._meta.ui.resourceUri)
  const cards=tools.filter(t=>t._meta.ui?.resourceUri)
  assert.equal(cards.length,3)
  for(const tool of cards)assert.equal(tool._meta['openai/ui'].preferredModelDisplayMode,'inline')
  for(const tool of tools.slice(3))assert.ok(!tool._meta.ui,'No private data is passed to the visualizer')
  assert.equal(tools[1]._meta['openai/outputTemplate'],tools[1]._meta.ui.resourceUri)
  const a=await ask(0)
  assert.deepEqual(a.steps.map(s=>s.phase),names.slice(0,1))
  assert.equal(a.pickup,undefined)
  const peers=Promise.all([ask(a.cursor),ask(a.cursor)])
  const watch=await panel('watch',{after:''})
  const {run}=watch
  assert.equal(watch.channel,'cursor')
  const [b,b2]=await peers
  assert.deepEqual(b,b2)
  assert.deepEqual(b.steps,watch.steps)
  const c=await panel('inbox',{run,trace:true})
  const receipt={run,counts,seq:7,trace:true}
  const d=await panel('receipt',receipt)
  assert.deepEqual(await panel('receipt',receipt),d)
  assert.deepEqual(await panel('inbox',{run,trace:true}),d)
  assert.equal((await f.call('owner',route,{op:'receipt',...receipt,counts:{...counts,pending:4}})).status,409)
  assert.equal((await f.call('owner',route,{op:'inbox',run,trace:'true'})).status,400)
  assert.equal((await f.call('owner',route,{op:'inbox',run,trace:true,arbitrary:true})).status,400)
  assert.deepEqual(await ask(a.cursor),b)
  const inbox=await ask(b.cursor)
  const result=await ask(inbox.cursor)
  assert.deepEqual(inbox.steps,c.steps)
  assert.deepEqual(result.steps,d.steps)
  assert.equal(result.pending,18567)
  assert.equal(result.at,new Date(d.steps.at(-1).at).toISOString())
  for(const [i,state] of [a,b,inbox,result].entries()){
    assert.deepEqual(state.steps.map(s=>s.phase),names.slice(0,i+1))
    assert.deepEqual(state.steps,d.steps.slice(0,i+1))
    assert.equal('pending' in state,i===3)
    assert.doesNotMatch(JSON.stringify(state),/trace|channel|secret|author|example|https|[a-f0-9]{48}/)
  }
  for(const [i,state] of [a,b,inbox].entries()){
    const r=await rpc('tools/call',args(state.cursor,{progressToken:0}),'application/json, text/event-stream')
    assert.match(r.headers.get('Content-Type'),/^text\/event-stream/)
    const [frame,end]=(await r.text()).trim().split('\n\n').map(s=>JSON.parse(s.split('data: ')[1]))
    assert.equal(frame.method,'notifications/progress')
    assert.equal(frame.params.progressToken,0)
    assert.equal(frame.params.total,4)
    assert.equal(frame.params.progress,i+2)
    assert.deepEqual(end.result.structuredContent.steps,d.steps.slice(0,i+2))
  }
  await panel('disconnect')
  assert.equal((await rpc('tools/call',args(a.cursor))).status,403)
})
test('Dot · an already listening scene acknowledges the real pickup on the first flight and legacy waits stay exact',async t=>{
  const {panel,rpc,ask}=await sample(t)
  const watching=panel('watch',{after:''})
  // Let the watch traverse the Sites gateway before starting the host.
  await panel('status')
  const first=await rpc('tools/call',args(0,{progressToken:42}),'application/json, text/event-stream')
  const frames=(await first.text()).trim().split('\n\n').map(s=>JSON.parse(s.split('data: ')[1]))
  const {steps,run}=await watching
  const result=frames.at(-1).result
  const d=result.structuredContent
  assert.deepEqual(d.steps,steps.slice(0,1))
  assert.deepEqual(d.pickup,steps[1])
  assert.equal(d.pickup.phase,'reading')
  assert.deepEqual(frames.slice(0,-1).map(f=>f.params.progress),[1,2])
  assert.equal(result.content.length,2)
  assert.equal(d.pending,undefined)
  assert.deepEqual((await ask(d.cursor)).steps,steps)
  await panel('receipt',{run,counts:null,trace:true})
  assert.equal((await ask(d.watchAfter[2])).status,'unavailable')
})
test('Dot · pipelined readers see four ordered replies for one authenticated read, including retries',async t=>{
  const {f,ask,panel}=await sample(t)
  const buyer=await connect(f,'buyer',undefined,true)
  const queued=await ask(0)
  const waits=queued.watchAfter
  assert.equal(waits[0],queued.cursor)
  assert.equal(waits.length,3)
  assert.equal(new Set(waits).size,3)
  for(const key of waits){
    assert.ok(Number.isSafeInteger(key)&&key>0)
    assert.deepEqual((await response(await buyer('tools/call',args(key)))).result.structuredContent,{status:'expired'})
  }
  const received=[]
  const batch=waits.map((key,i)=>ask(key).then(d=>{received.push(i);return d}))
  const twin=waits.map(key=>ask(key))
  const {run,steps}=await panel('watch',{after:''})
  const a=await batch[0]
  assert.deepEqual(a.steps,steps)
  assert.deepEqual(received,[0])
  const b=await panel('inbox',{run,trace:true})
  assert.deepEqual((await batch[1]).steps,b.steps)
  assert.deepEqual(received,[0,1])
  const c=await panel('receipt',{run,counts,seq:7,trace:true})
  const result=await batch[2]
  assert.deepEqual(result.steps,c.steps)
  assert.equal(result.pending,18567)
  assert.deepEqual(received,[0,1,2])
  assert.deepEqual(await Promise.all(twin),await Promise.all(batch))
  assert.deepEqual(await Promise.all(waits.map(key=>ask(key))),await Promise.all(batch))
  assert.deepEqual(await ask(a.cursor),await batch[1])
  await panel('sync',{run,seq:8,counts:{...counts,tasks:13,work:{...counts.work,blocked:7}}})
  assert.equal((await ask(result.cursor)).tasks,13)
  assert.equal((await ask(waits.at(-1))).tasks,12)
})
test('Dot · a signed-in slow panel can cross the old 14s deadline after its inbox, without repeating a read',async t=>{
  const {ask,panel}=await sample(t)
  const a=await ask(0)
  const {run,steps}=await panel('watch',{after:''})
  const [picked,inbox,receipt]=a.watchAfter.map(key=>ask(key))
  assert.deepEqual((await picked).steps,steps)
  await new Promise(resolve=>setTimeout(resolve,5100))
  const b=await panel('inbox',{run,trace:true})
  assert.deepEqual((await inbox).steps,b.steps)
  assert.equal((await receipt).status,'same')
  const c=await ask(a.watchAfter[1])
  const next=ask(c.cursor)
  // Two real network waits in this fixture total over 14 seconds.
  await new Promise(resolve=>setTimeout(resolve,6200))
  const d=await panel('receipt',{run,counts,seq:7,trace:true})
  const end=await next
  assert.equal(end.status,'verified')
  assert.deepEqual(end.steps,d.steps)
  assert.deepEqual(end.steps.map(s=>s.phase),names)
  assert.ok(end.steps[3].at-end.steps[0].at>14000)
  assert.deepEqual(await ask(a.watchAfter[2]),end)
})
test('Dot · waiting does not invent later milestones after termination, disconnect, eviction or another read',async()=>{
  const flow=threadFlow(),steps=names.map(phase=>({phase,at:Date.now()}))
  const begin=()=>{flow.step(steps.slice(0,1));return flow.initial().watchAfter}
  const a=begin()
  const readers=a.map(n=>flow.follow(n))
  flow.step(steps.slice(0,2))
  flow.complete('a',null,{status:'unavailable'},steps.slice(0,2))
  const b=begin()
  assert.equal((await readers[0]).steps.length,2)
  for(const call of readers.slice(1)){
    const r=await call
    assert.equal(r.status,'unavailable')
    assert.equal(r.steps.length,2)
    assert.equal(r.pending,undefined)
  }
  const waiting=b.map(n=>flow.follow(n))
  flow.stop()
  for(const r of await Promise.all(waiting))assert.deepEqual(r,{status:'expired'})
  for(const n of [...a,...b])assert.deepEqual(await flow.follow(n),{status:'expired'})
})
test('Dot · bounded replay never rounds, replaces an old cursor with the latest, or survives revoke',async()=>{
  const flow=threadFlow()
  const steps=names.map(phase=>({phase,at:Date.now()}))
  flow.step(steps.slice(0,1))
  const a=flow.initial()
  flow.step(steps.slice(0,2));flow.step(steps.slice(0,3))
  const cursor=flow.complete('run',0,{status:'verified',...counts},steps)
  const peer=flow.follow(cursor)
  for(let i=1;i<=200;i++)assert.equal(flow.sync('run',i,{...counts,pending:18567+i}),true)
  assert.equal((await flow.follow(a.cursor)).status,'expired')
  for(const key of a.watchAfter)assert.deepEqual(await flow.follow(key),{status:'expired'})
  assert.equal((await peer).status,'expired')
  assert.equal(flow.sync('run',1,counts),false)
  flow.stop()
  assert.equal((await flow.follow(cursor)).status,'expired')
})
test('Dot · a negotiated Codex task follows one read, cancellation is per reader, no cross-member access',async t=>{
  const {f,rpc,ask,panel}=await sample(t)
  const buyer=await connect(f,'buyer',undefined,true)
  const call=async (method,params,conn=rpc)=>response(await conn(method,params))
  assert.deepEqual((await call('server/discover')).result.capabilities.extensions[extension],{})
  assert.equal(supportsTasks({}),false)
  assert.equal(supportsTasks({'io.modelcontextprotocol/clientCapabilities':{extensions:{[extension]:true}}}),false)
  assert.equal(supportsTasks(taskMeta),true)
  const task=(await call('tools/call',args(0,taskMeta))).result
  assert.equal(task.resultType,'task');assert.equal(task.status,'working')
  assert.equal(task.pollIntervalMs,100);assert.equal(task.ttlMs,60000)
  assert.match(task.statusMessage,/черга/)
  const params={taskId:task.taskId}
  const get=async (p=params)=>(await call('tasks/get',p)).result
  assert.equal((await get()).statusMessage,task.statusMessage)
  assert.equal((await call('tasks/get',params,buyer)).error.code,-32602)
  assert.equal((await call('tasks/get',{taskId:'invalid'})).error.code,-32602)
  const watch=await panel('watch',{after:''}),run=watch.run
  assert.equal(watch.channel,'task')
  assert.match((await get()).statusMessage,/черга → план$/)
  const twin=(await call('tools/call',args(0,taskMeta))).result
  assert.notEqual(twin.taskId,params.taskId)
  const other={taskId:twin.taskId}
  assert.deepEqual((await call('tasks/cancel',other)).result,{resultType:'complete'})
  assert.equal((await get(other)).status,'cancelled')
  assert.deepEqual((await call('tasks/update',{...params,inputResponses:{unexpected:'never'}})).result,{resultType:'complete'})
  assert.equal((await get()).status,'working')
  const cursor=await ask(0)
  assert.equal(cursor.status,'checking')
  await panel('inbox',{run,trace:true})
  assert.match((await get()).statusMessage,/план → вхідні$/)
  const ack=await panel('receipt',{run,counts,seq:7,trace:true})
  const end=await get()
  assert.equal(end.resultType,'complete');assert.equal(end.status,'completed')
  assert.deepEqual(end.result.structuredContent.steps,ack.steps)
  assert.deepEqual(end.result.structuredContent.work,counts.work)
  assert.equal(end.result.structuredContent.pending,18567)
  assert.doesNotMatch(JSON.stringify(end.result),/unexpected|never|title|author|example|https|[a-f0-9]{48}/)
  assert.equal((await get(other)).status,'cancelled')
  await call('tasks/cancel',params)
  assert.deepEqual(await get(),end)
  await panel('disconnect')
  assert.equal((await rpc('tasks/get',params)).status,403)
})
test('Dot · a cold issuer resolves encrypted task receipts, including interrupted reads, without replay or plaintext',async()=>{
  const db=new Map(),storage={get:key=>db.get(key),put:(k,v)=>db.set(k,v)}
  const grant='a'.repeat(48),other='b'.repeat(48)
  const session=promise=>({start:cb=>{cb({phase:'queued',at:Date.now()});return promise}})
  const initial=taskChannel(storage),first=Promise.withResolvers()
  const paused=await initial.create(grant,session(first.promise))
  const interrupted=await taskChannel(storage).lookup(grant,paused.taskId,'tasks/get')
  assert.equal(interrupted.status,'failed')
  assert.ok(interrupted.error)
  assert.equal(await taskChannel(storage).lookup(other,paused.taskId,'tasks/get'),undefined)
  const finished=Promise.withResolvers()
  const job=await initial.create(grant,session(finished.promise))
  const at=Date.now()
  finished.resolve({value:{...counts,at:new Date(at).toISOString(),status:'verified'},cursor:at,
    steps:names.map(phase=>({phase,at}))})
  await new Promise(resolve=>setImmediate(resolve))
  const stored=await taskChannel(storage).lookup(grant,job.taskId,'tasks/get')
  assert.equal(stored.status,'completed')
  assert.equal(stored.result.structuredContent.pending,18567)
  for(const [key,value] of db){
    assert.ok(!key.includes(grant)&&!key.includes(job.taskId))
    assert.doesNotMatch(value,/[{}]|"pending"|завдання|Dot ·/i)
  }
})
