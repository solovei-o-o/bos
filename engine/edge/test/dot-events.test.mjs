import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHmac} from 'node:crypto'
import {dotEvents,definition,validReceiver} from '../dot-events.mjs'
import {fixture,credentials} from './harness.mjs'
import {connect,response} from './dot-client.mjs'
const path='/api/bos/dot-live'
const url='https://chatgpt.com/mcp-events/callback_synthetic_123'
const secret=()=> 'whsec_'+randomBytes(32).toString('base64')
const sub=(s,extra={})=>({name:definition.name,arguments:{},delivery:{mode:'webhook',url,secret:s},cursor:null,...extra})
const remove={name:definition.name,arguments:{},delivery:{mode:'webhook',url}}
function verify(s,h,body){
  const payload=[h.get('webhook-id'),h.get('webhook-timestamp'),body].join('.')
  const signature=createHmac('sha256',Buffer.from(s.slice(6),'base64')).update(payload).digest('base64')
  assert.ok(h.get('webhook-signature').split(' ').includes('v1,'+signature))
  assert.match(h.get('x-mcp-subscription-id'),/^sub_[0-9a-f]{64}$/)
}
const inspect=async r=>JSON.parse(await r.text())
function local(){
  const state=new Map(),key=randomBytes(32)
  let time=Date.now(),active=true,received=[]
  const kv={
    async get(k){const r=state.get(k);return r?.until>time?r.value:null},
    async put(k,v,{expirationTtl}){state.set(k,{value:v,until:time+expirationTtl*1000})},
    async delete(k){state.delete(k)},
    async list({prefix}){return {keys:[...state.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))}}
  }
  const opts={kv,key,active:async()=>active,now:()=>time,pause:async ms=>time+=ms,request:async(u,init)=>{
    assert.equal(u,url);assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit')
    const data=JSON.parse(init.body)
    received.push({...init,headers:new Headers(init.headers),data})
    return control.action(data)
  }}
  const control={create:()=>dotEvents(opts),received,tick:ms=>time+=ms,set:v=>active=v,state,
    action:d=>d.type==='verification'?Response.json({challenge:d.challenge}):new Response(null,{status:204})}
  return control
}
test('ChatGPT events · type checks reject non-public, unrecognized, redirected and malformed webhook destinations before verification',async()=>{
  for(const s of ['http://chatgpt.com/events/view','https://evil.example/events/view','https://chatgpt.com.evil.example/a/b',
    'https://10.0.0.1/notify','https://chatgpt.com:3333/hook/abc','https://user@chatgpt.com/hook/abc','https://chatgpt.com/X#token',
    'https://chatgpt.com/a/../path/hook','https://chatgpt.com/hook/a%2fother','https://chatgpt.com//example.test','https://[::1]/events/view'])assert.equal(validReceiver(s),false)
  assert.ok(validReceiver(url))
  const s=secret(),lab=local(),hub=lab.create()
  const run=p=>hub.run('member','grant','events/subscribe',p)
  for(const value of [sub(s,{name:'all'}),sub(s,{arguments:{prompt:'never'}}),sub(s,{ttlMs:0}),sub(s,{cursor:'untrusted'}),sub('x'),
    sub('whsec_'+randomBytes(23).toString('base64')),sub('whsec_'+randomBytes(65).toString('base64')),sub(s,{delivery:{mode:'other',secret:s,url}})])
    assert.equal((await run(value)).error.code,-32602)
  assert.equal((await run(sub(s,{delivery:{mode:'webhook',url:'https://example.test/other',secret:s}}))).error.code,-32015)
  assert.equal(lab.received.length,0)
  lab.action=()=>Response.json({challenge:'incorrect'})
  assert.equal((await run(sub(s))).error.data.reason,'challenge_failed')
  lab.action=()=>new Response(null,{status:303,headers:{Location:url}})
  assert.equal((await run(sub(s))).error.data.reason,'challenge_failed')
  lab.action=()=>Response.json({challenge:'x'.repeat(2200)})
  assert.equal((await run(sub(s))).error.data.reason,'challenge_failed')
  assert.equal((await hub.status('member','grant')).subscriptions,0)
})
test('ChatGPT events · authenticated challenge, isolated sealed storage, stable id, key rotation, concurrent notification and unsubscribe across restarts',async()=>{
  const lab=local(),hub=lab.create(),s=secret(),next=secret()
  const run=(p,h=hub)=>h.run('owner','grant','events/subscribe',p)
  const [first,again]=await Promise.all([run(sub(s)),run(sub(s))])
  assert.equal(first.id,again.id)
  assert.equal(lab.received.length,1)
  const check=lab.received[0]
  assert.equal(check.data.type,'verification')
  assert.equal(check.headers.get('x-mcp-subscription-id'),first.id)
  verify(s,check.headers,check.body)
  assert.equal((await hub.status('buyer','grant')).subscriptions,0)
  assert.equal((await hub.status('owner','different')).subscriptions,0)
  const stored=JSON.stringify([...lab.state])
  for(const v of [s,url,'owner','grant',check.data.challenge])assert.ok(!stored.includes(v))
  const restart=lab.create()
  assert.equal((await restart.status('owner','grant')).subscriptions,1)
  const renewal=await run(sub(next),restart)
  assert.equal(first.id,renewal.id)
  assert.notEqual(check.data.challenge,lab.received[1].data.challenge)
  const a=await Promise.all([0,1,2].map(()=>restart.notify('owner','grant',123)))
  assert.deepEqual(a[0],a[1])
  assert.equal(a[0].status,'delivered')
  assert.equal(lab.received.length,3)
  const delivery=lab.received.at(-1),d=delivery.data
  assert.deepEqual(d.data,{state:'queued',at:a[0].at})
  assert.deepEqual(Object.keys(d).sort(),['cursor','data','eventId','name','timestamp'])
  assert.equal(d.timestamp,new Date(a[0].at).toISOString())
  assert.equal(d.eventId,delivery.headers.get('webhook-id'))
  verify(s,delivery.headers,delivery.body)
  verify(next,delivery.headers,delivery.body)
  lab.tick(123000)
  await restart.notify('owner','grant',124)
  assert.equal(lab.received.at(-1).headers.get('webhook-signature').split(' ').length,1)
  assert.deepEqual(await lab.create().notify('owner','grant',123),a[0])
  assert.equal(lab.received.length,4)
  for(let i=0;i<2;i++)assert.deepEqual(await restart.run('owner','grant','events/unsubscribe',remove),{})
  assert.equal((await restart.notify('owner','grant',125)).status,'unsubscribed')
  assert.equal(lab.received.length,4)
})
test('ChatGPT events · bounded retries preserve event identity and stop on permanent failures, expiry or revocation',async()=>{
  for(const [code,n] of [[503,3],[429,3],[408,3],[413,1],[410,1],[302,1],[400,1]]){
    const l=local(),h=l.create(),s=secret()
    await h.run('me','g','events/subscribe',sub(s,{ttlMs:5000}))
    l.action=()=>new Response(null,{status:code})
    assert.equal((await h.notify('me','g',10)).status,'retry')
    assert.equal(l.received.length,1+n)
    assert.equal(new Set(l.received.slice(1).map(r=>r.data.eventId)).size,1)
    assert.equal((await h.status('me','g')).subscriptions,code===410?0:1)
    l.tick(6000)
    assert.equal((await h.notify('me','g',11)).status,'unsubscribed')
  }
  const l=local(),h=l.create()
  await h.run('me','g','events/subscribe',sub(secret()))
  l.action=()=>{l.set(false);return new Response(null,{status:503})}
  assert.equal((await h.notify('me','g',11)).status,'disconnected')
  assert.equal(l.received.length,2)
  assert.equal((await h.run('me','g','events/list')).error.code,-32003)
})
test('Workspace · live OAuth RPC grants queue signals only to the same seat, never echoes private text, checks signed invite revocation',async t=>{
  const s=secret(),calls=[]
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'},outboundService:async req=>{
    assert.equal(req.url,url)
    const raw=await req.text(),body=JSON.parse(raw)
    verify(s,req.headers,raw)
    calls.push(body)
    if(body.type==='verification')return Response.json({challenge:body.challenge})
    return new Response(null,{status:202})
  }})
  t.after(f.close);await f.pin()
  const {buyer}=await f.all()
  const api=await connect(f,'buyer')
  const rpc=async(method,params)=>{
    const data=await response(await api(method,params))
    assert.ok(!data.error,JSON.stringify({error:data.error,deliveries:calls.length}))
    return data.result
  }
  for(const method of ['initialize','server/discover'])assert.deepEqual((await rpc(method)).capabilities.events,{})
  assert.deepEqual((await rpc('events/list',{})).events,[definition])
  const subscribed=await rpc('events/subscribe',sub(s))
  assert.ok(subscribed?.id)
  assert.equal(calls.length,1)
  assert.equal((await f.request('buyer',path,{op:'connection'})).subscriptions,1)
  assert.equal((await f.request('finance',path,{op:'connection'})).subscriptions,0)
  const {seq}=await f.act('buyer','ask',{text:'synthetic-text-unique-729'})
  assert.equal((await f.request('finance',path,{op:'dispatch',seq})).status,'disconnected')
  assert.equal((await f.request('buyer',path,{op:'dispatch',seq})).status,'delivered')
  assert.equal(calls.length,2)
  assert.equal(calls[1].name,definition.name)
  for(const value of ['synthetic-text-unique-729',buyer.id,buyer.name,'question',s])assert.ok(!JSON.stringify(calls).includes(value))
  await f.act('owner','revoke',{id:buyer.id})
  await f.request('owner',path,{op:'connection'})
  assert.equal((await api('events/list')).status,403)
  assert.equal((await api('tools/list')).status,403)
  assert.equal((await f.call('buyer',path,{op:'dispatch',seq})).status,403)
})
