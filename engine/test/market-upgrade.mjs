import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {inspect} from '../verify.mjs'
import {rooms} from './rooms.mjs'

// Explicit release check with a synthetic office and provider responses.
// Point both variables at a trusted, read-only 10.3.0 server distribution.
const {BOS_TEST_PREVIOUS_DISTRIBUTION:base,BOS_TEST_PREVIOUS_PIN:pin}=process.env
assert.ok(base&&/^[a-f0-9]{64}$/.test(pin||''),'Set BOS_TEST_PREVIOUS_DISTRIBUTION and BOS_TEST_PREVIOUS_PIN')
const status=inspect(pin,resolve(base))
assert.ok(status.verifiedPin&&status.release==='10.3.0')
const read=path=>import(pathToFileURL(resolve(base,'runtime',path)).href)
const previous={...await read('instance.mjs'),...await read('http.mjs')}
test('10.3.0 to 10.4.0 · same installation retains choices, consent, other receipts. Only the old list total must be rechecked.',async t=>{
  const {a,owner}=await rooms(t,{previous})
  const request=async(path,body)=>{
    const r=await a.query('/api/bos/'+path,{headers:{cookie:owner.cookie},body})
    assert.equal(r.status,200,r.data?.code)
    return r.data
  }
  const packages=()=>request('packages')
  let revision=(await packages()).revision
  const fixtures={
    asana:{record:'201',accessKey:randomUUID()},
    listmonk:{server:'shop.example.org',record:'224',user:'synthetic',accessKey:randomUUID()},
  }
  const fixture=async(url,options)=>{
    assert.equal(options.method,'GET')
    if(url.includes('asana.com'))return Response.json({data:{gid:'201',archived:false}})
    assert.equal(url,'https://shop.example.org/api/lists/224')
    return Response.json({data:{id:224,subscriber_count:2,subscriber_statuses:{confirmed:1}}})
  }
  const password=a.input.password
  const choose=await request('packages',{revision,password,packages:{format:'bos.pack/1',modules:['CRM'],apps:['plan'],connectors:['asana','listmonk']}})
  revision=choose.revision
  const link=async(id,action,fields)=>{
    const view=await request('connectors',{revision,password,id,fields,action})
    assert.ok(!JSON.stringify(view).includes(fixtures[id].accessKey))
    revision=view.revision
    return view.providers.find(p=>p.id===id).checked
  }
  a.current.serviceFetch=fixture
  const asana=await link('asana','save',fixtures.asana)
  const list=await link('listmonk','save',fixtures.listmonk)
  assert.equal(asana.metric.value,'active')
  assert.equal(list.metric.value,2)
  const before=await packages()
  assert.ok(before.installed.apps.includes('plan')&&!before.installed.apps.includes('chat'))
  assert.equal(before.linked.length,2)
  await a.stop()
  await a.start()
  let calls=0
  a.current.serviceFetch=(...args)=>{calls++;return fixture(...args)}
  const after=await packages()
  assert.deepEqual(after.installed,before.installed)
  assert.deepEqual(after.linked,before.linked)
  const links=await request('connectors')
  assert.deepEqual(links.providers.find(p=>p.id==='asana').checked,asana)
  const fresh=links.providers.find(p=>p.id==='listmonk')
  assert.ok(fresh.configured&&!fresh.checked)
  assert.equal(calls,0)
  revision=after.revision
  const revised=await link('listmonk','verify',{})
  assert.equal(revised.metric.value,1)
  assert.equal(revised.prior,undefined)
  assert.equal(calls,1)
  await a.stop()
  await a.start()
  const restarted=(await request('connectors')).providers.find(p=>p.id==='listmonk')
  assert.deepEqual(restarted.checked,revised)
})
