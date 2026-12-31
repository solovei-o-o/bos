import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'

test('Core views keep their permissions, GET filters, receipt and method errors',async t=>{
  const {a,owner,member}=await rooms(t)
  const finance=await member('finance'),buyer=await member('buying_head')
  async function view(who,path,status=200,code,body){
    const r=await a.query('/api/core/'+path,{headers:who?{cookie:who.cookie}:{},body})
    assert.equal(r.status,status,path)
    assert.equal(r.data?.code,code,path)
    assert.match(r.h['cache-control'],/no-store/)
    return r.data
  }
  for(const path of ['audit','feed','growth','aios/job','aios/availability']){
    await view(null,path,401,'site_signin_required')
  }
  for(const seat of [owner,finance]){
    assert.ok(Array.isArray((await view(seat,'growth')).bySource))
    await view(seat,'growth?unexpected=test',422,'growth_invalid')
    await view(seat,'growth',405,'growth_method',{})
  }
  await view(buyer,'growth',403,'growth_forbidden')
  await view(buyer,'growth',403,'growth_forbidden',{})
  assert.ok(Array.isArray((await view(owner,'audit')).entries))
  await view(owner,'audit?extra=true',422,'audit_input')
  await view(owner,'audit',405,'audit_method',{})
  assert.ok(Array.isArray((await view(buyer,'feed')).events))
  await view(buyer,'feed',422,'core_input',{})
  assert.deepEqual(await view(buyer,'feed',200,undefined,{keys:['DEMO/absent']}),{ok:true})
  await view(buyer,'aios/job',422,'aios_input')
  await view(buyer,'aios/job',422,'aios_input',{})
  await view(buyer,'aios/availability',405,'aios_method',{})
})
