import test from 'node:test'
import assert from 'node:assert/strict'
import {currentBrain,persistentTurn,validModel} from '../../macOS/work-chat.mjs'
const name='gpt-6.3-astra'
const row=(model=name,levels=['high','persistent'])=>({model,isDefault:true,supportedReasoningEfforts:levels.map(reasoningEffort=>({reasoningEffort}))})
const list=(...data)=>async(method,options)=>{
  assert.equal(method,'model/list')
  assert.equal(options.limit,100)
  return {data}
}
test('No speculative model or effort when the signed provider reports nothing or ambiguous capabilities',async()=>{
  for(const q of [async()=>{throw Error('not available')},list(),list({...row(),hidden:true}),list({...row(),isDefault:false}),list(row(),row('future')),list(row('a\n')),list(row('abcd/123'))]){
    assert.equal(await currentBrain(q),undefined)
    await assert.rejects(persistentTurn(q,name),/policy/)
  }
  for(const value of [null,[],{},'../foo','a'.repeat(81),'@persistent:gpt','gpt-a/','gpt;'])assert.equal(validModel(value),false)
})
test('Recheck the exact model and supported efforts on send, including future defaults',async()=>{
  for(const model of [name,'gpt-next-test.4']){
    const api=list(row(model))
    assert.deepEqual(await currentBrain(api),{model,standard:'high',persistent:true})
    assert.deepEqual(await persistentTurn(api,model),{model,effort:'persistent'})
    assert.deepEqual(await persistentTurn(api,undefined),{})
    await assert.rejects(persistentTurn(api,'other'),/policy/)
    for(const levels of [[],['low'],['persistent'],['standard']]){
      const next=list(row(model,levels))
      assert.equal((await currentBrain(next)).persistent,false)
      await assert.rejects(persistentTurn(next,model),/policy/)
    }
  }
})
