import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {dispatch} from './dispatch.mjs'
test('Independent worker and partner links accept only their report, lose access on revoke and reject ambient sessions',async t=>{
  const context=await rooms(t),{a,owner,configure}=context
  await configure()
  const {change}=await dispatch(context)
  const act=(worker,uri,body,headers={})=>a.query(worker?'/api/worker-order':'/api/core/client-portal',
    {body,headers:{authorization:'Bearer '+uri.hash.slice(1),...headers}})
  const job=await change(true),partner=await change(false)
  assert.equal((await act(true,job)).data?.status,'assigned')
  assert.equal((await act(false,partner)).data?.version,0)
  assert.equal((await act(false,job)).status,404)
  assert.equal((await act(true,partner)).status,404)
  assert.equal((await act(true,job,null,{cookie:owner.cookie})).status,404)
  assert.equal((await act(false,partner,null,{'x-crm-tab':'unexpected'})).status,404)
  assert.equal((await act(true,job,{status:'completed',revision:1,requestId:id(),report:'test'})).status,409)
  const request={status:'in_progress',revision:1,requestId:id(),report:''}
  for(let i=0;i<2;i++){
    const started=await act(true,job,request)
    assert.equal(started.status,200)
    assert.equal(started.data.revision,2)
  }
  const end=await act(true,job,{status:'completed',revision:2,requestId:id(),report:'Test report'})
  assert.equal(end.data.status,'completed')
  assert.equal(end.data.ticket,null)
  const answer=await act(false,partner,{status:'contacted',version:0,requestId:id()})
  assert.equal(answer.status,200,answer.data?.code)
  assert.equal(answer.data.outcome,'contacted')
  await change(false,1,'revoke')
  assert.equal((await act(false,partner)).status,404)
  assert.equal((await act(true,job)).status,200)
  await change(true,1,'revoke')
  assert.equal((await act(true,job)).status,404)
})
