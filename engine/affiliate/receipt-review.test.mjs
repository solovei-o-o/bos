import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {reviewReceipt} from '../../app/lib/receipt-review.ts'

const click=randomUUID(),partner='Dr Tracker 12345'
function review(change={},overrides={}){
  const body={clickid:click,ret_code:200,ret_valid:true,leadid:'private-id',...change}
  return reviewReceipt(JSON.stringify({campaign:12345,clickid:click,http:200,body,...overrides}),click,partner)
}
test('An API rejection stays rejected even under HTTP 200 and never echoes private fields',()=>{
  const x={ret_code:'404',ret_valid:false,url:'https://example.test/secret'}
  assert.deepEqual(review({...x,ret_message:'ERROR! NO BRANDS FOUND IN THE CAMPAIGN'}),
    {http:200,code:'404',outcome:'rejected',reason:'brand'})
  assert.equal(review({...x,ret_message:'Default Blocked Country - US'}).reason,'country')
  assert.equal(review({...x,ret_message:'private@example.test'}).reason,undefined)
  assert.doesNotMatch(JSON.stringify(review(x)),/private|example|secret/)
})
test('File claims are strictly local and inconclusive results never become successes',()=>{
  assert.equal(review().outcome,'reported')
  for(const d of [{leadid:''},{leadid:false},{leadid:null},{leadid:0},{ret_valid:'true'},{ret_valid:false},{ret_code:500}]){
    assert.equal(review(d).outcome,'unconfirmed')
  }
  for(const http of [401,403,503])assert.equal(review({},{http}).outcome,'unconfirmed')
  for(const x of [{campaign:12346},{clickid:randomUUID()},{http:777}])assert.throws(()=>review({},x))
  assert.throws(()=>review({clickid:randomUUID()}))
  assert.throws(()=>reviewReceipt('x'.repeat(65537),click,partner))
})
test('Archived TXT requires both matching campaign and click, and unique response fields',()=>{
  const text=['Dr Tracker campaign 12345 | Test','ClickID  '+click,'HTTP 200','ret_code = "404"',
    'ret_valid = false','ret_message = Default Blocked Country - US','CampaignID = 12345','ClickID = '+click].join('\r\n')
  assert.equal(reviewReceipt(text,click,partner).reason,'country')
  assert.throws(()=>reviewReceipt(text+'\nP1 = sourceA',click,partner,'sourceB'))
  assert.equal(reviewReceipt(text+'\nP1 = sourceA',click,partner,'sourceA').reason,'country')
  for(const s of ['HTTP 202','ret_code = 201','ClickID = '+randomUUID(),'CampaignID = 2']){
    assert.throws(()=>reviewReceipt(text+'\n'+s,click,partner))
  }
  assert.throws(()=>reviewReceipt(text,randomUUID(),partner))
  assert.throws(()=>reviewReceipt(text,click,'Dr Tracker 9876'))
})
