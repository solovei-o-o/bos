import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {credentials,edgeHost,fixture} from './harness.mjs'
import {relay} from '../live.mjs'

test('Only the owner can receive recent stages from a bound device in this office',async t=>{
  const alg={name:'ECDSA',namedCurve:'P-256'}
  const device=await crypto.subtle.generateKey(alg,true,['sign','verify'])
  const bindings={...credentials(),BOS_CODEX_DEVICE:Buffer.from(await crypto.subtle.exportKey('raw',device.publicKey)).toString('base64')}
  const f=await fixture({bindings})
  t.after(f.close)
  await f.pin()
  await f.all()
  const a=randomBytes(16).toString('hex'),b=randomBytes(16).toString('hex')
  const url='/api/bos/codex', read={channel:a,after:0}
  const submit=async(packet,extra={},body=JSON.stringify(packet))=>{
    const data=new TextEncoder().encode('bOS/Codex/phase/1\n'+JSON.stringify(packet))
    const sig=Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},device.privateKey,data)).toString('base64')
    return f.mf.dispatchFetch(edgeHost+'/v1/codex',{method:'POST',body,
      headers:{'Content-Type':'application/json','X-bOS-Signature':sig,...extra}})
  }
  for(const role of ['buyer','finance','visitor','']){
    assert.equal((await f.call(role,url,read)).status,role?403:401)
  }
  assert.equal((await f.call('owner',url)).status,403)
  assert.equal((await f.call('owner',url,{...read,query:'not allowed'})).status,400)
  const bad={at:Date.now(),events:[]}
  for(const extra of [{'X-bOS-Signature':'wrong'}, {Origin:edgeHost},{Cookie:'unexpected=1'},{Authorization:'Bearer invalid'}]){
    assert.equal((await submit(bad,extra)).status,404)
  }
  assert.equal((await submit(bad,{},'{}')).status,404)
  assert.equal((await submit({at:0,events:[]})).status,404)
  assert.equal((await submit({at:Date.now(),events:[[a,'message',Date.now()]]})).status,404)
  assert.equal((await submit({at:Date.now(),events:[[a,'acting',Date.now(),'test-only']] })).status,404)
  const probe={at:Date.now(),events:[]}
  assert.deepEqual(await (await submit(probe)).json(),{watch:[]})
  assert.equal((await submit(probe)).status,409)
  const pending=f.call('owner',url,read)
  let watches=[]
  for(let i=0;i<20&&!watches.length;i++){
    await new Promise(resolve=>setTimeout(resolve,30))
    watches=(await (await submit({at:Date.now(),events:[]})).json()).watch
  }
  assert.deepEqual(watches,[a])
  const at=Date.now()
  const r=await submit({at,events:[[a,'acting',at],[b,'waiting',at]]})
  assert.equal(r.status,200)
  const before=await pending
  assert.match(before.headers.get('cache-control'),/no-store/)
  assert.deepEqual(await before.json(),{phase:'acting',at})
  const changed=f.call('owner',url,{channel:a,after:at})
  await new Promise(resolve=>setTimeout(resolve,40))
  const next=Date.now()
  assert.equal((await submit({at:next,events:[[a,'finished',next]]})).status,200)
  assert.deepEqual(await (await changed).json(),{phase:'finished',at:next})
  assert.equal((await f.call('buyer',url,read)).status,403)
  assert.deepEqual(await f.request('owner',url,read),{phase:'finished',at:next})
  const last={phase:'finished',at:next}
  assert.deepEqual(await f.request('owner',url,{...read,trail:1}),{current:last,frames:[{phase:'acting',at},last]})
  assert.deepEqual(await f.request('owner',url,{...read,after:at,trail:1}),{current:last,frames:[last]})
  for(const trail of [true,'all',0])assert.equal((await f.call('owner',url,{...read,trail})).status,400)
  assert.equal((await f.call('finance',url,{...read,trail:1})).status,403)
})
test('Stage read without a registered publisher times out without inventing activity',async()=>{
  const room=relay()
  const read=await room.read(Buffer.from(JSON.stringify({channel:'a'.repeat(32),after:0})))
  assert.equal(read.status,204)
})
