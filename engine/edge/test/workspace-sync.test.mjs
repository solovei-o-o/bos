import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {fixture} from './harness.mjs'
import {syncPath} from '../workspace-sync.mjs'
const follow=(since='')=>({op:'follow',since,client:randomUUID().replaceAll('-','')})
const next=(f,who,before)=>f.request(who,syncPath,follow(before?.cursor))
const change=(f,who,seq)=>f.request(who,syncPath,{op:'changed',seq})
const shape=r=>{
  assert.deepEqual(Object.keys(r).sort(),['checkedAt','cursor'])
  assert.match(r.cursor,/^[a-f0-9]{64}$/)
  assert.ok(Math.abs(Date.now()-r.checkedAt)<5000)
}
test('Workspace sync · signed cursors wake the same seat without transferring payloads or accepting invented revisions',async t=>{
  const f=await fixture()
  t.after(f.close)
  await f.all()
  const a=await next(f,'owner'),b=await next(f,'buyer')
  shape(a);shape(b)
  assert.notEqual(a.cursor,b.cursor)
  const pending=next(f,'owner',a)
  const receipt=await f.act('owner','ask',{text:'synthetic PRIVATE-1234'})
  const result=await change(f,'owner',receipt.seq)
  assert.deepEqual(result,{ok:true})
  const woken=await pending
  shape(woken)
  assert.notEqual(woken.cursor.slice(0,32),a.cursor.slice(0,32))
  assert.equal(woken.cursor.slice(32),a.cursor.slice(32))
  await change(f,'owner',receipt.seq)
  assert.equal((await next(f,'owner')).cursor,woken.cursor)
  assert.equal((await next(f,'buyer')).cursor,b.cursor)
  for(const payload of [{op:'changed',seq:receipt.seq+1},{op:'changed',seq:0},{...follow(),target:'owner'},{...follow(),client:'x'},follow('1'),{op:'changed',seq:receipt.seq,message:'x'}]){
    assert.equal((await f.call('owner',syncPath,payload)).status,400)
  }
  assert.equal((await f.call('owner',syncPath)).status,400)
  assert.equal((await f.call('',syncPath,follow())).status,401)
  assert.equal((await f.call('visitor',syncPath,follow())).status,403)
  assert.equal((await f.call('owner',syncPath,follow(),{Origin:'https://elsewhere.test'})).status,403)
  assert.equal((await f.call('owner',syncPath,follow(),{'Sec-Fetch-Site':'cross-site'})).status,403)
})
test('Workspace sync · work journal visibility, targeted task and self-chosen availability carry no private content',async t=>{
  const f=await fixture()
  t.after(f.close)
  const people=await f.all()
  const viewers=async()=>Promise.all(['owner','buyer','finance'].map(w=>next(f,w)))
  const open=await viewers()
  const work=async()=>f.request('buyer','/api/bos/work',{action:'record',event:'aio.open',requestId:randomUUID()})
  await work()
  const told=await viewers()
  assert.notEqual(told[0].cursor,open[0].cursor)
  assert.notEqual(told[1].cursor,open[1].cursor)
  assert.equal(told[2].cursor,open[2].cursor)
  for(const [i,p] of told.entries()){
    shape(p);assert.equal(p.cursor.slice(0,32),open[i].cursor.slice(0,32))
  }
  const watched=next(f,'finance',told[2])
  await f.act('owner','task',{title:'Synthetic 123',assignee:people.finance.id,priority:'normal'})
  assert.notEqual((await watched).cursor,told[2].cursor)
  assert.equal((await next(f,'buyer')).cursor,told[1].cursor)
  const shared=await viewers()
  await f.request('buyer','/api/team/spatial',{beacon:'free'})
  for(const [i,r] of (await viewers()).entries())assert.notEqual(r.cursor,shared[i].cursor)
})
test('Workspace sync · a long poll rechecks membership before returning a change',async t=>{
  const f=await fixture()
  t.after(f.close)
  const people=await f.all()
  const initial=await next(f,'finance')
  const call=f.call('finance',syncPath,follow(initial.cursor))
  await delay(50)
  await f.act('owner','revoke',{id:people.finance.id})
  await next(f,'owner')
  assert.equal((await f.call('finance',syncPath,follow())).status,403)
  assert.equal((await call).status,403)
})
