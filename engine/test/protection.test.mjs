import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'
import {configure} from '../dist/runtime/instance.mjs'

test('An owner sees a real, non-sensitive server self-test. A coworker and a guest have no diagnostics',async t=>{
  const {a,member,owner}=await rooms(t)
  const controller=await member('finance')
  const path='/api/bos/protection'
  const get=(user=owner)=>a.query(path,{headers:{cookie:user.cookie},group:'X25519MLKEM768'})
  const res=await get()
  assert.equal(res.status,200)
  assert.match(res.h['cache-control'],/no-store/)
  const view=res.data
  assert.equal(view.mode,'preferred')
  assert.equal(view.storage,true)
  assert.equal(view.envelopes,true)
  assert.equal(view.signatures,true)
  assert.equal(view.hybrid,true)
  assert.equal(view.handshake,true)
  assert.equal(view.policy,true)
  assert.equal(view.fallback,'allowed')
  assert.equal(view.valid,true)
  assert.equal(view.ok,true)
  assert.ok(Math.abs(view.at-Date.now())<5000)
  assert.ok(view.until>view.at)
  for(const secret of [a.input.company,a.input.email,a.input.password,a.current.c.files,a.current.c.db,
    'BEGIN ','fingerprint','connectors','password','credential']){
    assert.equal(res.raw.includes(secret),false)
  }
  assert.equal((await get(controller)).status,403)
  assert.equal((await a.query(path)).status,401)
  assert.equal((await a.query(path+'?verbose=1',{headers:{cookie:owner.cookie}})).status,400)
  assert.equal((await a.query(path,{headers:{cookie:owner.cookie},body:{}})).status,405)
  a.db.pragma('secure_delete=OFF')
  try{
    const changed=(await get()).data
    assert.equal(changed.storage,false)
    assert.equal(changed.ok,false)
  }finally{a.db.pragma('secure_delete=ON')}
  await a.stop()
  configure(a.dir,a.root,{strictHybrid:true})
  await a.start()
  const strict=(await get()).data
  assert.equal(strict.mode,'required')
  assert.equal(strict.handshake,true)
  assert.equal(strict.policy,true)
  assert.equal(strict.fallback,'blocked')
  assert.equal((await get()).data.ok,true)
})

test('A probe rejects a certificate for a different office and never calls that host',async()=>{
  const {testTransport}=await import('../dist/runtime/transport.mjs')
  const {certificate}=await import('../dist/runtime/instance.mjs')
  const tls=certificate(),origin='https://company.example'
  assert.deepEqual(await testTransport({origin,strictHybrid:false,tls}),{handshake:false,fallback:'unknown',policy:false})
  assert.equal((await testTransport({origin,strictHybrid:true,tls})).handshake,false)
  assert.equal((await testTransport({origin:'https://127.0.0.1',tls,strictHybrid:true})).handshake,true)
})
