import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,credentials} from './harness.mjs'
import {provider} from '../flexcard-provider.mjs'

const secret=randomUUID()
const path='/api/bos/flexcard'
const sample=[{id:1,masked_number:'XXXX XXXX XXXX 1122',daily_limit:'340',nickname:'private in source',status:'ACTIVE',account:111},
  {id:2,masked_number:'XXXX XXXX XXXX 2233',daily_limit:'50',nickname:'not shared',status:'CLOSED',account:111}]
const payload=(data,more=false)=>Response.json({results:data,count:data.length,next:more?'https://not-a-provider.invalid':null})
test('FlexCard limits access per company, role and shared card, including a replacement finance seat',async t=>{
  const log=[]
  let simulated=0
  const outboundService=async req=>{
    const url=new URL(req.url)
    log.push([url.pathname,url.search,req.method,url.origin,req.headers.get('x-api-key')===secret])
    if(simulated)return new Response('never display provider body or '+secret,{status:simulated})
    if(url.pathname==='/api/v1/cards/cards/'){
      if(url.searchParams.get('offset')==='50')return payload([{...sample[0],id:5,masked_number:'XXXX XXXX XXXX 4455'}])
      // A provider ignoring one of our filters still can't expose another card.
      if(url.searchParams.has('id__in'))return payload([...sample,{...sample[0],id:5,masked_number:'XXXX XXXX XXXX 4455'}],true)
      return payload(sample,true)
    }
    if(url.pathname==='/api/v1/finance/accounts/')return payload([{id:111,currency:'USD',balance:'35.00',user_label:'private in source'},{id:111,currency:'USD',balance:'35.00'}])
    if(url.pathname==='/api/v1/coins/wallets/')return payload([{id:411,currency:'EUR',balance:22,available_amount:12,number:'private in source'}])
    if(url.pathname==='/api/v1/finance/transactions/')return payload([[{id:121,card:1,account_currency:'USD',amount:'-5.50',description:'private in source'},{id:122,card:2,account_currency:'GBP',amount:'-2.00'}]],true)
    return new Response(null,{status:403})
  }
  const f=await fixture({bindings:{...credentials(),BOS_FLEXCARD_KEY:secret},outboundService})
  t.after(f.close)
  const p=await f.all()
  await f.join('assistant')
  await f.request('owner',path,null,404)
  await f.pin()
  for(const a of ['assistant','buyer'])await f.request(a,path,null,403)
  await f.request('finance',path+'?view=accounts',null,403)
  await f.request('finance',path+'?view=wallets',null,403)
  for(const query of ['view=sensitive','view=otp','view=cards&url=https%3A%2F%2Fexample.invalid','view=cards&view=wallets','page=-1','page=1000','card=1'])await f.request('owner',path+'?'+query,null,422)
  assert.deepEqual((await f.request('finance',path)).rows,[])
  assert.equal(log.length,0)
  const cards=await f.request('owner',path)
  assert.equal(cards.error,undefined,JSON.stringify([cards.error,log]))
  assert.deepEqual(cards.rows.map(r=>r.last4),['1122','2233'])
  const ref=cards.rows[0].ref
  const view=path+'?view=transactions&card='+ref
  await f.request('finance',view,null,403)
  await f.request('finance',path,{ref,share:true,revision:cards.revision},403)
  await f.request('owner',path,{ref,share:true,revision:cards.revision})
  await f.request('owner',path,{ref,share:true,revision:cards.revision},409)
  const scoped=await f.request('finance',path)
  assert.deepEqual(scoped.rows.map(r=>r.last4),['1122'])
  assert.equal(scoped.more,false)
  assert.ok(log.at(-1)[1].endsWith('&id__in=1'))
  const later=await f.request('owner',path+'?page=1')
  const shareLate={ref:later.rows[0].ref,share:true,revision:later.revision}
  await f.request('owner',path+'?page=1',shareLate)
  const unified=await f.request('finance',path)
  assert.ok(log.at(-1)[1].endsWith('&id__in=1%2C5'))
  assert.deepEqual(unified.rows.map(r=>r.last4),['1122','4455'])
  assert.equal(unified.more,false)
  const calls=log.length
  assert.deepEqual((await f.request('finance',path+'?page=1')).rows,[])
  assert.equal(log.length,calls)
  const tx=await f.request('finance',view)
  assert.equal(tx.rows.length,1)
  assert.equal(tx.rows[0].amount,'-5.50')
  assert.equal(tx.more,true)
  const balances=await f.request('owner',path+'?view=accounts')
  const wallets=await f.request('owner',path+'?view=wallets')
  assert.equal(balances.rows.length,1)
  assert.equal(wallets.rows[0].available,'12')
  assert.doesNotMatch(JSON.stringify({cards,scoped,tx,balances,wallets}),new RegExp('private in source|not shared|not-a-provider|'+secret))
  const now=await f.request('owner',path)
  await f.request('owner',path,{ref,share:false,revision:now.revision})
  await f.request('finance',view,null,403)
  await f.request('owner',path,{ref,share:true,revision:(await f.request('owner',path)).revision})
  await f.act('owner','revoke',{id:p.finance.id})
  await f.request('finance',path,null,403)
  await f.act('owner','issue',{role:'finance',previous:0})
  await f.join('finance','new-finance')
  assert.deepEqual((await f.request('new-finance',path)).rows,[])
  simulated=403
  const refused=await f.request('owner',path)
  assert.equal(refused.error,'restricted')
  assert.equal(JSON.stringify(refused).includes(secret),false)
  assert.ok(log.length>6&&log.every(([,,method,origin,valid])=>method==='GET'&&origin==='https://flexcard.cards'&&valid))
  assert.ok(log.some(([path,query])=>path.endsWith('/transactions/')&&query.endsWith('&card=1')))
})

test('Gateway egress is pinned to one tenant and never follows pagination or sends to arbitrary URLs',async()=>{
  let called=0
  const env={BOS_FLEXCARD_KEY:secret,BOS_PUBLIC_URL:'https://tenant.example.test',BOS_FLEXCARD_OFFICE:'tenant',FLEXCARD_EGRESS:{async fetch(u,options){
    called++
    assert.equal(options.redirect,'manual')
    assert.equal(u,'https://flexcard.cards/api/v1/cards/cards/?limit=50&offset=0')
    return payload(sample,true)
  }}}
  assert.equal(provider(env,'other',env.BOS_PUBLIC_URL),undefined)
  assert.equal(provider(env,'tenant','https://other.example.test'),undefined)
  const p=provider(env,'tenant',env.BOS_PUBLIC_URL)
  assert.equal(p.route,'gateway')
  assert.equal((await p.list('cards')).more,true)
  assert.equal((await p.list('cards/sensitive')).error,'input')
  assert.equal((await p.list('cards',0,undefined,['123'])).error,'input')
  assert.equal((await p.list('wallets',0,undefined,[1])).error,'input')
  assert.equal(called,1)
})
