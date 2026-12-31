import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'
import {products} from '../../app/lib/product-suite.ts'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {schemaChecks,readiness} from '../dist/runtime/readiness.mjs'

const url='/api/bos/readiness'
test('The company owner can inspect the installed modules without exposing records or enabling integrations',async t=>{
  const {a,owner,member}=await rooms(t)
  const headers={cookie:owner.cookie}
  const staff=await member('finance')
  const x=await a.query(url,{headers})
  assert.equal(x.status,200)
  assert.match(x.h['cache-control'],/no-store/)
  const d=x.data
  assert.deepEqual(d.modules.map(m=>m.name),products)
  assert.equal(d.version,workspaceVersion)
  assert.ok(d.structureOK&&d.certificate&&d.bundles.web&&d.bundles.server&&d.bundles.agents)
  assert.ok(d.modules.every(m=>m.total>=4&&m.passed===m.total))
  assert.equal(d.maintenance,null)
  for(const secret of [a.dir,a.origin,a.input.email,a.input.company,a.input.password,staff.uid,'lg_leads','bos_identity'])assert.equal(x.raw.includes(secret),false)
  const denied=await a.query(url,{headers:{cookie:staff.cookie}})
  assert.equal(denied.status,403)
  assert.equal(denied.data?.modules,undefined)
  assert.equal((await a.query(url)).status,401)
  assert.equal((await a.query(url+'?x=1',{headers})).status,400)
  assert.equal((await a.query(url,{headers,body:{}})).status,405)
})
test('Structural diagnostics detect an absent field and report only verified copies, without provider calls',async t=>{
  const {a}=await rooms(t)
  const schema={prepare(q){
    assert.match(q,/^SELECT .* WHERE 0$/)
    return a.db.prepare(q.replace('t."task_id"','t."missing_field"'))
  }}
  assert.deepEqual(schemaChecks(schema).filter(m=>m.passed!==m.total).map(m=>m.name),['Workspace'])
  const care={view:()=>({verified:Date.now(),count:0,active:['key','disk'],enabled:true,automatic:true,history:[{endpoint:'private'}]})}
  const d=readiness({...a.current,env:{DB:{handle:schema}},care})
  assert.equal(d.structureOK,false)
  assert.equal(d.maintenance.verified,null)
  assert.equal(d.maintenance.alerts,2)
  assert.ok(!JSON.stringify(d).includes('private'))
  assert.deepEqual(readiness({...a.current,care:{view(){throw Error('private')}}}).maintenance,{unavailable:true})
  assert.equal(readiness({...a.current,c:{}}).structureOK,false)
})
