import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,credentials} from './harness.mjs'

test('assistant Finance uses safe company projections and keeps raw actions and private data isolated',async t=>{
  const log=[]
  const f=await fixture({bindings:{...credentials(),BOS_FLEXCARD_KEY:randomUUID()},outboundService:async req=>{
    log.push([req.method,new URL(req.url).pathname,new URL(req.url).searchParams.get('id__in')])
    return Response.json({count:2,results:[{id:2,daily_limit:'99999',masked_number:'PRIVATE'},{id:1,status:'ACTIVE',daily_limit:'123.00',currency:'USD',balance:'42.50',otp:'PRIVATE',
      masked_number:'PRIVATE',available_amount:'37.50',nickname:'PRIVATE',number:'PRIVATE'}]})
  }})
  t.after(f.close)
  await f.all()
  const a=await f.join('assistant'),day=new Date().toISOString().slice(0,10)
  const path='/api/bos/finance-overview?view=',read=(view,body,status)=>f.request('assistant',path+view,body,status)
  await read('journal',null,403)
  f.bindings.BOS_WORKSPACE_ASSISTANT_ID=a.id
  await f.pin()
  const account={action:'account',node:'core',currency:'USD',day,ref:'PRIVATE entry',peer:'PRIVATE bank',amount:12345,requestId:randomUUID()}
  await f.request('owner','/api/bos/finance',account)
  await f.act('buyer','cost',{title:'PRIVATE expense',amount:'43.02',currency:'USD',category:'media',due:day})
  await f.act('assistant','cost',{title:'Own expense',amount:'15',currency:'USD',category:'media',due:day})
  const other=(await f.request('owner','/api/team/finance')).rows.find(row=>row.amount==='4302')
  await f.request('owner','/api/team/finance',{action:'decide',state:'approved',id:other.id,revision:other.revision})
  await f.request('assistant','/api/team/finance',{action:'decide',state:'approved',id:other.id,revision:other.revision},409)
  const own=await f.request('assistant','/api/team/finance')
  assert.match(JSON.stringify(own),/Own expense/)
  assert.doesNotMatch(JSON.stringify(own),/PRIVATE/)
  const flex='/api/bos/flexcard'
  assert.deepEqual((await read('flexcard')).rows,[])
  assert.equal(log.length,0)
  const cards=await f.request('owner',flex)
  const ref=cards.rows[1].ref
  await f.request('owner',flex,{ref,share:true,revision:cards.revision})
  log.length=0
  for(const view of ['summary','queue','journal','reports','cashflow','limits','reconcile','liquidity','payables',
    'published','core-budget','core-growth','core-finance','wallets','flexcard','register','movements']){
    const data=await read(view)
    assert.doesNotMatch(JSON.stringify(data),/PRIVATE|otp|masked_number|requester|address|accountId|nickname|peer|ref|note/)
    if(view==='journal')assert.equal(data.rows[0].amount,12345)
    if(view==='summary')assert.equal(data.rows[0].cash,12345)
    if(view==='liquidity')assert.equal(data.rows[0].closing,12345-4302)
    if(view==='payables')assert.ok(data.rows.some(r=>r.amount==='4302'))
    if(view==='flexcard')assert.deepEqual(data.rows,[{labelKey:ref,state:'ACTIVE',daily:'123.00',dailyUsed:null,lifetime:null}])
    await f.request('buyer',path+view,null,403)
    await read(view,{action:'pay'},403)
  }
  for(const action of ['approve','paid','transfer','account'])await f.request('assistant','/api/bos/finance',{...account,action},403)
  await f.request('assistant','/api/bos/flexcard',{share:true},403)
  await f.request('assistant','/api/bos/flexcard?view=transactions',null,403)
  await read('flexcard&otp=1',null,422)
  await read('otp',null,403)
  for(const view of ['flexAccounts','flexWallets','transactions'])await read(view,null,403)
  for(const view of ['accounts','wallets','cards','otp'])await f.request('assistant',flex+'?view='+view,null,403)
  assert.deepEqual(log,[['GET','/api/v1/cards/cards/','1']])
  const latest=await f.request('owner',flex)
  await f.request('owner',flex,{ref,share:false,revision:latest.revision})
  log.length=0
  assert.deepEqual((await read('flexcard')).rows,[])
  f.bindings.BOS_WORKSPACE_ASSISTANT_ID=randomUUID()
  await f.restart()
  await read('flexcard',null,403)
  delete f.bindings.BOS_WORKSPACE_ASSISTANT_ID
  await f.restart()
  await read('summary',null,403)
  f.bindings.BOS_WORKSPACE_ASSISTANT_ID=a.id
  await f.restart()
  await f.act('owner','revoke',{id:a.id})
  await read('journal',null,403)
  assert.deepEqual(log,[])
})
