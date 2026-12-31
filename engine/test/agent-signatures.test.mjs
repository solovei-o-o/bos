import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {rooms,id} from './rooms.mjs'
import {connector} from '../../macOS/frontier-mcp.mjs'
import {assistant} from './mcp-test-client.mjs'
import {containsCredential,readPairCode} from '../dist/runtime/core.mjs'

test('Briefs and workspace grants read the same complete pairing code',()=>{
  const publicKey=Buffer.alloc(32,1).toString('base64url')
  for(const protocol of ['BOS1','BOS2'])for(const client of ['codex','claude','openclaw','hermes','qwencode','mcp']){
    const code=[protocol,client,publicKey].join('.')
    assert.deepEqual(readPairCode(code),{protocol,client,publicKey})
    assert.equal(readPairCode(code+'='),null)
    assert.equal(readPairCode(code.slice(0,-1)),null)
  }
  for(const value of [null,{},'BOS2.codex.'+'B'.repeat(43),'BOS2.invalid.'+publicKey]){
    assert.equal(readPairCode(value),null)
  }
})

const offline={query:async()=>({status:404,data:{code:'pair_first'}})}
const summary='/api/team/frontier-tool?account=crm'
const privateRoute='/api/bos/brief'
const control=(a,owner,body)=>a.query('/api/team/frontier',{headers:{cookie:owner.cookie},body})
const allow=code=>({action:'allow',code,areas:['work'],allowReview:false,minutes:5})
const change=s=>(s.startsWith('A')?'B':'A')+s.slice(1)
async function verifyBoth(a,route,frame){
  const {auth,...old}=frame
  assert.ok(auth?.ed&&auth?.ml&&auth?.signature)
  assert.equal(frame.key.length,43)
  assert.equal(auth.ml.length,2632)
  assert.equal(auth.signature.length,4412)
  const post=body=>a.query(route,{body})
  for(const body of [
    old,{...frame,sig:change(frame.sig)},{...frame,auth:{...auth,signature:change(auth.signature)}},
    {...frame,auth:{...auth,ed:change(auth.ed)}},{...frame,auth:{...auth,ml:change(auth.ml)}},
    {...frame,key:change(frame.key)},{...frame,id:id()},{...frame,auth:{...auth,algorithm:'alternate'}},
    {...frame,client:'claude'},{...frame,at:frame.at-120000}
  ])assert.equal((await post(body)).status,403)
  const good=await post(frame)
  assert.equal(good.status,200,good.data?.code)
  assert.notEqual((await post(frame)).status,200)
  return good.data
}

test('A fresh personal agent requires both Ed25519 and ML-DSA-65 and cannot replay, switch grant type or survive revocation',async t=>{
  const {a,owner}=await rooms(t)
  const client=await assistant(offline)
  assert.match(client.code,/^BOS2\.codex\.[\w-]{43}$/)
  assert.equal(containsCredential(client.code),true)
  assert.equal((await control(a,owner,allow(client.code))).status,200)
  const [grant]=(await control(a,owner)).data.grants
  assert.equal(grant.protocol,'BOS2')
  await client.call('bos_my_day')
  const data=await verifyBoth(a,summary,client.frames.at(-1))
  assert.equal(data.area,'work')
  assert.equal((await control(a,owner)).data.grants[0].uses,1)
  assert.equal((await control(a,owner,{action:'close',id:grant.id})).status,200)
  await client.call('bos_my_day')
  assert.equal((await a.query(summary,{body:client.frames.at(-1)})).status,403)
})

test('A signed private question is bound to the requesting session. Long multilingual drafts still fit the transport',async t=>{
  const {a,configure,start}=await rooms(t)
  await configure()
  const customer=await start(),client=await assistant(offline)
  assert.match(client.code,/^BOS2\./)
  const opened=await customer('brief',{code:client.code,prompt:'TEST · next step?',confirm:true})
  await client.get()
  const frame=client.frames.at(-1)
  assert.equal((await verifyBoth(a,privateRoute,frame)).id,opened.id)
  const draft='日'.repeat(3500)
  await client.reply(opened.id,draft)
  assert.ok((await verifyBoth(a,privateRoute,client.frames.at(-1))).privateDraft)
  assert.equal((await customer('state')).brief.answer,draft)
})

test('An explicitly approved earlier process works only with the original signature format',async t=>{
  const {a,owner,configure,start}=await rooms(t)
  await configure()
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const key=publicKey.export({format:'jwk'}).x,client='mcp',code='BOS1.'+client+'.'+key
  assert.equal((await control(a,owner,allow(code))).status,200)
  assert.equal((await control(a,owner)).data.grants[0].protocol,'BOS1')
  const message=(domain,extra,args)=>{
    const rid=id(),at=Date.now()
    const bytes=Buffer.from(JSON.stringify([domain,...extra,client,key,rid,at,...args]))
    return {id:rid,at,key,client,sig:sign(null,bytes,privateKey).toString('base64url')}
  }
  const body={action:'read',area:'work',ref:'',...message('bos.frontier/1',['crm'],['read','work',''])}
  assert.equal((await a.query(summary,{body})).status,200)
  const guest=await start()
  await guest('brief',{confirm:true,code,prompt:'TEST · older client'})
  const pick={action:'brief',ref:'',text:'',...message('bos.brief/1',[],['brief','',''])}
  assert.equal((await a.query(privateRoute,{body:pick})).status,200)
})

test('The client bounds an upstream response before JSON parsing without sharing the reply',async()=>{
  let cancelled=false,chunks=0
  const agent=await connector('mcp',async()=>new Response(new ReadableStream({
    pull(c){if(++chunks>6)c.close();else c.enqueue(new Uint8Array(5000).fill(32))},
    cancel(){cancelled=true}
  }),{headers:{'Content-Type':'application/json'}}))
  const rpc=(method,params)=>agent({jsonrpc:'2.0',method,id:1,params})
  await rpc('initialize',{protocolVersion:'2025-11-25'})
  const r=await rpc('tools/call',{name:'bos_my_day',arguments:{}})
  assert.equal(JSON.parse(r.result.content[0].text).error,'connection_unavailable')
  assert.ok(cancelled)
})
test('Removing an app ends report access through an already paired agent. Revocation is still available.',async t=>{
  const {a,owner}=await rooms(t)
  const client=await assistant(offline)
  const session={cookie:owner.cookie}
  assert.equal((await control(a,owner,allow(client.code))).status,200)
  const [grant]=(await control(a,owner)).data.grants
  const packages={format:'bos.pack/1',modules:[],apps:[],connectors:[]}
  const path='/api/bos/packages'
  const {revision}=(await a.query(path,{headers:session})).data
  const r=await a.query(path,{headers:session,body:{revision,password:a.input.password,packages}})
  assert.equal(r.status,200)
  const view=(await control(a,owner)).data
  assert.deepEqual(view.areas,[])
  assert.equal(view.grants[0].id,grant.id)
  await client.call('bos_my_day')
  const result=await a.query(summary,{body:client.frames.at(-1)})
  assert.equal(result.status,403)
  assert.equal(result.data.counts,undefined)
  assert.equal((await a.query('/api/team/frontier?part=report&area=sales',{headers:session})).status,403)
  assert.equal((await a.query('/api/bos/core?lead-brief',{headers:session})).status,404)
  assert.equal((await a.query('/api/bos/core',{headers:session})).data.finance,undefined)
  assert.equal((await control(a,owner,{action:'close',id:grant.id})).status,200)
  assert.equal((await control(a,owner)).data.grants.length,0)
})
