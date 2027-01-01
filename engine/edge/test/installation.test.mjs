import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,credentials,edgeHost} from './harness.mjs'
import {start,host,fake} from '../../managed/test/harness.mjs'
import {connect,response} from './dot-client.mjs'

const auto=()=>({...credentials(),BOS_MACHINE_ORIGIN:edgeHost,BOS_DOT_AUTO:'first-owner'})
const path='/api/bos/dot-live'
const discover=f=>f.mf.dispatchFetch(edgeHost+'/.well-known/oauth-protected-resource/mcp')
test('Install · first authorized owner initializes the existing office and cannot be displaced by a second tenant',async t=>{
  const f=await fixture({bindings:auto()})
  t.after(f.close)
  assert.equal((await discover(f)).status,404)
  assert.equal((await f.call('',path,{op:'enroll'})).status,401)
  assert.equal((await f.call('visitor',path,{op:'enroll'})).status,403)
  assert.equal((await discover(f)).status,404)
  await f.act('owner','enroll')
  assert.equal((await discover(f)).status,200)
  const statuses=await Promise.all(Array.from({length:5},()=>f.request('owner',path,{op:'connection'})))
  for(const s of statuses)assert.deepEqual(s,{linked:false,subscriptions:0})
  assert.equal((await f.me('owner')).seq,1)
  const rpc=await connect(f,'owner')
  assert.equal((await response(await rpc('tools/list'))).result.tools.length,5)
  await f.join('buyer')
  assert.equal((await f.call('buyer',path,{op:'enroll'})).status,403)
  const outsider=start(f.worker)
  Object.assign(outsider.config,{BOS_EDGE_LINK:f.bindings.BOS_EDGE_LINK,BOS_EDGE_HOST:edgeHost})
  await outsider.act('owner','enroll')
  const call=()=>f.worker.fetch(new Request(host+path,{method:'POST',headers:{...fake('owner'),Origin:host,
    'Content-Type':'application/json'},body:JSON.stringify({op:'enroll'})}),outsider.config)
  assert.equal((await call()).status,404)
  assert.equal((await f.request('owner',path,{op:'connection'})).linked,true)
  await f.restart()
  assert.equal((await discover(f)).status,200)
  assert.equal((await f.request('owner',path,{op:'connection'})).linked,true)
  assert.equal((await call()).status,404)
})
test('Install · reconnecting never replays requests, double counts a private reply, or publishes the answer',async t=>{
  const f=await fixture({bindings:auto()})
  t.after(f.close)
  await f.all()
  const signals='/api/bos/activity-sync',log='/api/bos/workspace-activity'
  await connect(f,'owner')
  const q=await f.act('owner','ask',{text:'synthetic only'})
  assert.equal((await f.call('owner',path,{op:'dispatch',seq:q.seq})).status,409)
  assert.equal((await f.call('owner',signals,{op:'changed',seq:q.seq,notice:'reply'})).status,400)
  const answer={id:q.id,answer:'synthetic reply'}
  const send=()=>f.api('owner','tool',{name:'bos_dot_reply',input:answer})
  for(let i=0;i<2;i++)assert.equal((await send()).delivered,true)
  const manual=await f.act('owner','ask',{text:'manual'})
  await f.act('owner','paste',{id:manual.id,answer:'manual'})
  const result=await f.request('owner',log,{})
  assert.equal(result.kinds.agent,1)
  assert.equal((await f.request('buyer',log,{})).total,0)
  assert.doesNotMatch(JSON.stringify(result),/synthetic|manual|Alex|@|[a-f0-9]{16}/)
})

test('Install · first activation and plugin kit work on an assigned private Sites address without DNS changes',async t=>{
  const site='https://studio.example.chatgpt.site'
  const origins={BOS_PUBLIC_URL:site,BOS_SITES_URL:site}
  const f=await fixture({bindings:{...auto(),...origins}})
  t.after(f.close)
  Object.assign(f.config,origins)
  function post(actor,path,data,origin=site){
    return f.worker.fetch(new Request(origin+path,{method:'POST',
      headers:{...fake(actor),'X-bOS':'7',Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify(data)}),f.config)
  }
  const action={action:'enroll',op:crypto.randomUUID()}
  assert.equal((await post('owner','/api/act',action,host)).status,421)
  assert.equal((await discover(f)).status,404)
  assert.equal((await post('owner','/api/act',action)).status,200)
  assert.equal((await discover(f)).status,200)
  const kit=await post('owner','/api/bos/workspace-config',{op:'kit'})
  assert.equal(kit.status,200)
  const {files}=await kit.json()
  assert.equal(JSON.parse(files['workspace/launch.json']).launch,site+'/crm?view=space&mode=cloud')
  assert.equal((await post('visitor','/api/bos/workspace-config',{op:'kit'})).status,403)
  const invite=await (await post('owner','/api/link',{role:'finance'})).json()
  assert.equal(new URL(invite.link).origin,site)
})
