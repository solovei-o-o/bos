// An explicit, local cross-release test. The previous installation remains
// read-only. Only a new throwaway tenant ever sees either server.
import {test} from 'node:test'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {inspect} from '../../verify.mjs'
import {rooms} from '../rooms.mjs'
import {assert,id,spec} from './fixture.mjs'

const {BOS_TEST_PREVIOUS_DISTRIBUTION:base,BOS_TEST_PREVIOUS_PIN:pin}=process.env
assert.ok(base&&/^[a-f0-9]{64}$/.test(pin||''),'Set BOS_TEST_PREVIOUS_DISTRIBUTION and BOS_TEST_PREVIOUS_PIN')
const status=inspect(pin,resolve(base))
assert.ok(status.verifiedPin&&status.release==='10.3.1')
const read=path=>import(pathToFileURL(resolve(base,'runtime',path)).href)
const previous={...await read('instance.mjs'),...await read('http.mjs')}

test('10.3.1 → 10.4.0 · preserve the original installation, principals, connector, activation and private Studio drafts',async t=>{
  const {a,owner,member}=await rooms(t,{previous})
  const alex=await member('worker','Alex')
  const office=async(path,body=null,p=owner,expected=200)=>{
    const response=await a.query('/api/bos/'+path,{headers:{cookie:p.cookie},body})
    assert.equal(response.status,expected,[path,response.data?.code].join(' '))
    return response.data
  }
  const install=async packages=>office('packages',{revision:(await office('packages')).revision,password:a.input.password,packages})
  const setup={format:'bos.pack/1',modules:['CRM'],apps:['plan'],connectors:['listmonk']}
  const prior=await install(setup)
  let calls=0
  a.current.serviceFetch=async url=>{
    calls++
    assert.equal(url,'https://shop.example.org/api/lists/123')
    return Response.json({data:{id:123,subscriber_count:7,subscriber_statuses:{confirmed:3,unconfirmed:4}}})
  }
  const fields={server:'shop.example.org',record:'123',user:'synthetic',accessKey:id()}
  const linked=await office('connectors',{revision:prior.revision,password:a.input.password,id:'listmonk',fields,action:'save'})
  const installed=await office('packages')
  const saved=linked.providers.find(p=>p.id==='listmonk').checked
  assert.equal(saved.metric.value,3)
  assert.equal(calls,1)
  await a.stop()
  const upgrade=async()=>{
    await a.start()
    a.current.serviceFetch=a.current.aiTransport=async()=>{calls++;throw Error('Network calls forbidden')}
    assert.equal((await office('access?view=me',null,alex)).id,alex.member)
    const directory=await office('access?view=directory')
    assert.equal(directory.users.length,2)
    assert.equal(directory.users.find(u=>u.id===alex.member).role,'worker')
    assert.equal(directory.rules.length,0)
    const current=(await office('connectors')).providers.find(p=>p.id==='listmonk')
    assert.ok(current.configured)
    assert.deepEqual(current.checked,saved)
    assert.equal(calls,1)
  }
  await upgrade()
  const latest=await office('packages')
  assert.deepEqual(latest.installed,installed.installed)
  assert.deepEqual(latest.linked,installed.linked)
  const agents='agents?view=home',erp='enterprise?view=home'
  await office(agents,null,owner,404)
  await office(erp,null,owner,404)
  const extra={...setup,apps:['plan','agentHub','processStudio']}
  const active=await install(extra)
  assert.ok(active.installed.apps.includes('erp'))
  assert.ok((await office(erp,null,alex)).canDesign)
  assert.equal((await office(agents)).providers.filter(p=>p.kind==='openrouter').length,0)
  const draft=await office('enterprise',{action:'save',requestId:id(),id:null,revision:0,body:spec('funnel')},alex)
  const path='enterprise?view=design&id='+draft.id
  await office(path,null,owner,403)
  await install(setup)
  await office(path,null,alex,404)
  await a.stop()
  await upgrade()
  await install(extra)
  assert.deepEqual((await office(path,null,alex)).body,spec('funnel'))
  await office(path,null,owner,403)
  assert.equal(calls,1)
})
