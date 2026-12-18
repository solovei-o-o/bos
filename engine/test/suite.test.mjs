import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {tenant} from './tenant.mjs'
import {landingURL} from '../dist/runtime/suite.mjs'

async function owner(t,input){
 const company=await tenant(t,input)
 const login=await company.query('/api/leadgen/auth/login',{body:{login:company.input.email,password:company.input.password}})
 assert.equal(login.status,200)
 const client=async(path,body,method)=>{
   const reply=await company.query(path,{headers:{cookie:login.cookie},body,method})
   return reply
 }
 return {company,client}
}
test('Company name and brand are private. Setup is repeatable and audit never contains documents',async t=>{
 const {company:a,client:api}=await owner(t)
 const path='/api/bos/core'
 assert.equal((await a.query(path)).status,401)
 assert.equal((await a.query(path+'?space')).status,401)
 const {data:compact}=await api(path+'?space')
 assert.ok(compact.owner&&compact.counts&&Number.isInteger(compact.configured))
 assert.ok(!('configs' in compact)&&!('activity' in compact))
 const res=await api(path)
 assert.equal(res.status,200)
 assert.equal(res.data.company,a.input.company)
 assert.deepEqual(res.data.counts,{projects:1,sources:5,members:0,leads:0,campaigns:0,sold:0})
 assert.equal(res.data.brand.revision,0)
 const save={action:'identity',tone:'mint',mark:'XY',revision:0}
 assert.equal((await api(path,{...save,tone:'<html>'})).status,422)
 assert.equal((await api(path,save)).status,200)
 assert.equal((await api(path,save)).status,409)
 const profile=(await api(path)).data
 assert.deepEqual(profile.brand,{tone:'mint',mark:'XY',revision:1})
 assert.equal(profile.activity.entries[0].operation,'bos.identity')
 assert.ok(!JSON.stringify(profile.activity).includes('XY'))
 const b=await owner(t,{company:'TEST Next',preset:'empty'})
 assert.equal((await b.client(path)).data.brand.tone,'violet')
 assert.equal((await b.client(path,{action:'prepare',revision:0})).status,200)
 assert.equal((await b.client(path,{action:'prepare',revision:0})).status,409)
 assert.equal((await b.client(path)).data.counts.sources,5)
})
test('Targets allow public HTTPS marketing URLs and reject contacts, keys and ambiguous identifiers',()=>{
 assert.ok(landingURL('https://example.org/starter?utm_source=google'))
 for(const s of ['http://example.com/a','javascript:alert(1)','https://example.com/a?token=1','https://example.com/a?utm_source=user%40test.example',
  'https://localhost/q','https://192.168.1.1/a','https://[::1]/a','https://u:pw@example.com','https://example.com/?cid=x','https://example.com/?ref=h&ref=j'])
   assert.ok(!landingURL(s))
})
test('A separate company links lead, visit and buyer campaign in the existing sales and reporting tables',async t=>{
 const {company:a,client:api}=await owner(t)
 const url='/api/leadgen/buying/campaigns?channel=meta'
 const dir=(await api(url)).data
 assert.equal(dir.sources.length,1)
 assert.equal(dir.campaigns.length,0)
 const sourceId=dir.sources[0].id
 const body={name:'TEST · North',requestId:randomUUID(),target:'https://example.org/path?utm_medium=social',sourceId}
 const add=await api(url,body)
 assert.equal(add.status,201,add.data.code)
 const campaign=add.data.campaigns[0],cid=campaign.id
 assert.equal(new URL(campaign.target).searchParams.get('cid'),cid)
 assert.equal(new URL(campaign.target).searchParams.get('utm_medium'),'social')
 assert.equal((await api(url,body)).data.campaigns.length,1)
 assert.equal((await api(url,{...body,name:'other'})).status,409)
 assert.equal((await api(url.replace('meta','tiktok'),{...body,requestId:randomUUID()})).status,403)
 const keyPath='/api/admin/leadgen/intake-keys'
 const access=await api(keyPath,{sourceId,action:'rotate'})
 assert.equal(access.status,200,access.data?.code)
 const token=access.data.token
 assert.ok(token)
 const send=(path,body,extra={})=>a.query('/v1/'+path,{body,server:true,headers:{authorization:'Bearer '+token,...extra}})
 const visit={cid,visitId:randomUUID(),device:'mobile',utm_source:'Meta'}
 assert.equal((await send('visits',visit,{origin:a.origin})).status,403)
 assert.equal((await send('visits',visit,{cookie:'test=1'})).status,403)
 assert.equal((await send('visits',{...visit,cid:randomUUID()})).status,403)
 assert.equal((await send('visits',{...visit,test:true})).data.recorded,false)
 assert.equal((await send('visits',visit)).status,201)
 assert.equal((await send('visits',visit)).data.replayed,true)
 assert.equal((await send('visits',{...visit,utm_source:'reused'})).status,409)
 const lead={cid,firstName:'TEST',lastName:'Fixture',phone:'+12025550132',zip:'90210',address:'TEST site',
  externalId:'fixture-'+randomUUID(),consent:{allowed:true,capturedAt:new Date().toISOString(),textVersion:'test-only'}}
 assert.equal((await send('leads',{...lead,consent:undefined})).status,422)
 const original=await send('leads',lead)
 assert.equal(original.status,201,original.data?.code)
 assert.equal((await send('leads',lead)).status,200)
 assert.equal((await send('leads',{...lead,test:true,externalId:randomUUID()})).status,201)
 const performance=async()=> (await api('/api/leadgen/buying/campaign-performance?channel=meta&days=7')).data
 const one=await performance()
 assert.equal(one.campaigns.length,1)
 assert.equal(one.campaigns[0].visits,1)
 assert.equal(one.campaigns[0].submitted,1)
 assert.ok(!JSON.stringify(one).includes(lead.phone))
 const live=(await api('/api/leadgen/admin-desk?view=dashboard'))
 assert.equal(live.status,200,live.data?.code)
 assert.equal(live.data.report.totals.leads,1)
 assert.equal(live.data.report.totals.tests,1)
 const pause={id:cid,revision:1,archived:true}
 assert.equal((await api(url,pause,'PATCH')).status,200)
 assert.equal((await api(url,pause,'PATCH')).status,409)
 assert.equal((await send('visits',{...visit,visitId:randomUUID()})).status,403)
 assert.equal((await api(url,{id:cid,revision:2,archived:false},'PATCH')).status,200)
 assert.equal((await api(keyPath,{sourceId,action:'revoke',revision:access.data.key.revision})).status,200)
 assert.equal((await send('visits',{...visit,visitId:randomUUID()})).status,401)
 assert.equal((await send('leads',lead)).status,401)
 const core=(await api('/api/bos/core')).data
 assert.equal(core.counts.leads,1)
 assert.equal(core.counts.campaigns,1)
 assert.equal(core.configs.intake,false)
 assert.equal(a.db.pragma('integrity_check',{simple:true}),'ok')
 assert.deepEqual(a.db.pragma('foreign_key_check'),[])
})
