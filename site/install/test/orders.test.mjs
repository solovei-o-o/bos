import test from 'node:test'
import assert from 'node:assert/strict'
import {challenge,secret,token,synthetic} from './mock.mjs'
const input=quote=>({quote,challenge,accept:true,secret})

test('X only offers supported images, sizes and regions, with server-only access',async()=>{
  const {send,events,orders}=synthetic()
  const x=await send('options')
  assert.equal(x.status,200)
  assert.equal(x.choices.length,8)
  assert.deepEqual([...new Set(x.choices.map(p=>p.model))],['9b','4b','vast','web'])
  assert(x.choices.every(c=>c.model!=='35b'))
  assert.deepEqual(x.choices.filter(p=>p.iso==='NL').map(p=>p.monthly),[48,24,12,12])
  assert.ok(x.choices.every(p=>p.hostImageID==='2404'&&p.hostID===0&&p.regionID!=='ams2'))
  assert.equal(events.length,6)
  assert.equal(orders.length,0)
})
test('X does not send anything to a provider without a valid local request',async()=>{
  const {send,events}=synthetic()
  assert.equal((await send('options',{},{origin:'https://example.test'})).status,403)
  assert.equal((await send('options',{},{'sec-fetch-site':'cross-site'})).status,403)
  assert.equal((await send('options',{},{'x-bos-setup':''})).status,403)
  assert.equal((await send('options',{password:secret})).status,400)
  assert.equal((await send('options',{token:'X'.repeat(9000)})).status,413)
  assert.equal((await send('options',{token:'synthetic-without-access'})).status,401)
  assert.deepEqual(events,[])
})
test('X rechecks consent, offer, release, access method and initialisation before creating a server',async()=>{
  const {send,state,orders}=synthetic()
  const plan=input((await send('options')).choices[0].id)
  assert.equal((await send('order',{...plan,accept:false})).status,400)
  assert.equal((await send('order',{...plan,challenge:'hello'})).status,400)
  assert.equal((await send('order',{...plan,rootScript:'unsupported'})).status,400)
  state.price=65
  assert.equal((await send('order',plan)).error,'price')
  state.price=48
  state.keys=[{id:'key-2',name:'Synthetic',content:'private descriptive fields'}]
  assert.equal((await send('order',plan)).error,'price')
  const quote=(await send('options')).choices[0].id
  assert.equal((await send('order',input(quote))).error,'ssh')
  assert.equal(orders.length,0)
  assert.equal((await send('order',{quote,challenge,accept:true,ssh:'key-2'})).status,'pending')
  assert.deepEqual(orders[0].sshKeys,['key-2'])
  assert.ok(!Object.hasOwn(orders[0],'password'))
  assert.ok(!orders[0].initscript.includes(token))
  assert.ok(orders[0].initscript.includes(challenge))
  assert.ok(!orders[0].initscript.includes('private descriptive'))
})
test('X two tabs and an uncertain response cannot trigger a second charge',async()=>{
  const {send,state,orders,reservations}=synthetic({mode:'timeout'})
  const plan=input((await send('options')).choices[0].id)
  const results=await Promise.all([send('order',plan),send('order',plan)])
  assert.deepEqual(results.map(r=>r.status).sort(),['pending','unknown'])
  assert.equal(orders.length,1)
  assert.equal((await send('order',{...plan,challenge:'f'.repeat(64)})).error,'busy')
  assert.equal((await send('state',{challenge})).ip,state.ip)
  assert.equal((await send('order',plan)).ip,state.ip)
  assert.equal(orders.length,1)
  state.ip='10.1.2.3'
  assert.equal((await send('state',{challenge})).status,'pending')
  assert.doesNotMatch(JSON.stringify([...reservations]),/Bearer|display-only|synthetic|8\.8\.8|zero-authority/)
  assert.equal(orders[0].password,secret)
  assert.ok(!orders[0].initscript.includes(secret))
})
test('X no tariffs or a rejected provision leave a recoverable installer',async()=>{
  const {send,state,orders}=synthetic({available:false})
  assert.equal((await send('options')).error,'capacity')
  state.available=true
  state.mode='rejected'
  const plan=input((await send('options')).choices[0].id)
  assert.equal((await send('order',plan)).error,'rejected')
  state.mode='normal'
  assert.equal((await send('order',plan)).status,'pending')
  assert.equal(orders.length,1)
})

test('X returns a fresh quote if the connection failed before billing. A delayed request cannot rent',async()=>{
  const {send,state,orders}=synthetic()
  const original=input((await send('options')).choices[0].id)
  assert.equal((await send('state',{challenge})).status,'unsubmitted')
  state.price=71
  const replacement=await send('recheck',{challenge})
  assert.equal(replacement.choices[0].monthly,71)
  assert.equal(orders.length,0)
  state.price=48
  assert.equal((await send('order',original)).error,'price')
  assert.equal(orders.length,0)
  state.price=71
  const purchase={...input(replacement.choices[0].id),challenge:'b'.repeat(64)}
  assert.equal((await send('order',purchase)).status,'pending')
  assert.equal(orders.length,1)
  assert.ok((await send('recheck',{challenge:purchase.challenge})).ip)
  // The provider can be eventually consistent. Never re-open checkout
  // while a charge is in flight, even when the inventory looks empty.
  orders.length=0
  assert.equal((await send('recheck',{challenge:purchase.challenge})).status,'unknown')
  assert.equal((await send('state',{challenge:purchase.challenge})).status,'unknown')
})
test('X quote follows the BitLaunch account even with matching region, keys and prices',async()=>{
  const {send,state,orders}=synthetic()
  const original=input((await send('options')).choices[0].id)
  state.uid='second-test-account'
  assert.equal((await send('order',original)).error,'price')
  assert.equal(orders.length,0)
})

for(const [model,sku] of [['9b','regular'],['4b','double'],['web','small'],['vast','small']]){
 test('approved '+model+' order only runs matching bootstrap',async()=>{
   const {orders,send}=synthetic()
   const plan=(await send('options')).choices.find(p=>p.model===model)
   assert.ok(plan?.id)
   await send('order',input(plan.id))
   assert.equal(orders.length,1)
   assert.equal(orders[0].sizeID,sku)
   assert.ok(orders[0].initscript.trimEnd().endsWith(' '+model+' '+challenge))
   assert.ok(!orders[0].initscript.includes(token))
 })
}
