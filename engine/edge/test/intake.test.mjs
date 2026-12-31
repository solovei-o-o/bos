import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,edgeHost} from './harness.mjs'

test('Source-specific traffic goes to the right office with campaign attribution, deduplication, no browser access and immediate revocation',async t=>{
  const f=await fixture()
  t.after(f.close)
  await f.pin()
  await f.all()
  const {request}=f
  const target=edgeHost+'/v1/leads',endpoint='/api/admin/leadgen/intake-keys'
  const zap=await request('buyer','/api/leadgen/buying/zapier?channel=meta')
  assert.equal(zap.endpoint,target)
  const url='/api/leadgen/buying/campaigns?channel=meta'
  const sourceId=(await request('buyer',url)).sources[0].id
  const {campaigns}=await request('buyer',url,{requestId:randomUUID(),name:'TEST synthetic',sourceId,target:'https://example.org/offer'},201)
  const cid=campaigns[0].id
  const access=await request('owner',endpoint,{action:'rotate',sourceId})
  assert.equal(access.endpoint,target)
  const send=(path,data,extra={})=>f.mf.dispatchFetch(edgeHost+'/v1/'+path,{method:'POST',body:JSON.stringify(data),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+access.token,...extra}})
  const visit={cid,visitId:randomUUID(),device:'mobile',utm_source:'test'}
  for(const header of [{Authorization:''},{Origin:edgeHost},{Cookie:'test=1'},{Authorization:'Bearer cdk_'+'a'.repeat(64)}]){
    assert.equal((await send('visits',visit,header)).status,404)
  }
  assert.equal((await send('visits',{...visit,cid:randomUUID()})).status,403)
  assert.equal((await send('visits',visit)).status,201)
  assert.equal((await (await send('visits',visit)).json()).replayed,true)
  const lead={cid,firstName:'TEST',lastName:'Fixture',phone:'+12025550132',zip:'90210',address:'TEST site',
    externalId:'fixture-'+randomUUID(),consent:{allowed:true,capturedAt:new Date().toISOString(),textVersion:'test-only'}}
  assert.equal((await send('leads',lead)).status,201)
  assert.equal((await send('leads',lead)).status,200)
  assert.equal((await send('leads',{...lead,test:true,externalId:randomUUID()})).status,201)
  const report=await request('buyer','/api/leadgen/buying/campaign-performance?channel=meta&days=7')
  assert.equal(report.campaigns[0].visits,1)
  assert.equal(report.campaigns[0].submitted,1)
  assert.ok(!JSON.stringify(report).includes(lead.phone))
  const {totals}=(await request('owner','/api/leadgen/admin-desk?view=dashboard')).report
  assert.equal(totals.leads,1)
  assert.equal(totals.tests,1)
  const summary=(role,view,more={},status=200)=>f.api(role,'tool',{name:'bos_my_work',input:{view,...more}},status)
  const crm=await summary('owner','leads')
  assert.equal(crm.today.leads,1)
  assert.equal(crm.today.testsExcluded,1)
  assert.equal(crm.yesterdayAtSameTime.leads,0)
  const traffic=await summary('buyer','traffic')
  assert.equal(traffic.visits,1)
  assert.equal(traffic.submitted,1)
  assert.ok(!JSON.stringify([traffic,crm]).includes(lead.phone))
  const money=await summary('finance','finance',{currency:'USDT'})
  assert.equal(money.decimals,6)
  assert.equal(money.minorUnits.net,0)
  for(const [role,view] of [['finance','traffic'],['finance','leads'],['buyer','leads'],['buyer','finance']]){
    await summary(role,view,{},403)
    assert.equal((await f.call(role,'/api/bos/summary?view='+view)).status,403)
  }
  await summary('owner','finance',{currency:'USD&view=leads'},422)
  await summary('owner','leads',{url:'https://example.test'},422)
  assert.equal((await f.mf.dispatchFetch(edgeHost+'/api/leadgen/session',{headers:{Authorization:'Bearer '+access.token}})).status,404)
  await request('owner',endpoint,{action:'revoke',sourceId,revision:access.key.revision})
  assert.equal((await send('visits',visit)).status,404)
})
