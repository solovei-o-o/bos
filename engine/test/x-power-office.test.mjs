import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {rooms,id} from './rooms.mjs'
import {simulated,until} from './x-power-fixture.mjs'

async function open(t,options){
  const {a,owner,member}=await rooms(t,{strictHybrid:true})
  const staff=await member('project_manager')
  const sim=await simulated(t,a,options)
  const call=person=>async(path,body={},status=200)=>{
    const r=await a.query('/api/bos/desk/'+path,{headers:{cookie:person.cookie},body})
    assert.equal(r.status,status,[path,r.data?.code,r.status,status].join(' '))
    assert.ok(!JSON.stringify(r.data).includes(sim.token))
    return r.data
  }
  const me=call(owner),other=call(staff)
  const {host}=await me('me')
  const ask=(text,extra)=>({action:'ask',op:id(),text,context:false,route:host.route,...extra})
  const setup=(minutes,extra)=>({action:'configure',approve:true,route:host.route,minutes,...extra})
  const pause={action:'pause',route:host.route}
  const last=(who,q,delivery='done')=>until(async()=>{
    const row=(await who('me')).briefs.find(v=>v.id===q.id)
    return row?.delivery===delivery&&row
  })
  return {...sim,me,other,ask,host,last,setup,pause}
}

test('Two seats share a cold start, a local calculation costs no GPU time and a later request resumes the same contract',async t=>{
  const {me,other,ask,host,last,writes,worker,packets,calls,pause}=await open(t,{boot:420})
  assert.equal(host.idleMinutes,5)
  assert.equal(host.compute,'sleeping')
  assert.equal((await me('check-model')).status,'sleeping')
  await me('act',ask('Missing approval',{route:null}),409)
  await me('act',ask('Private note',{mode:'draft'}))
  const math=await me('act',ask('What is 4 * (10 + 3)? Reply with only the result.'))
  assert.equal((await last(me,math)).answer,'52')
  assert.deepEqual(calls,['GET'])
  const [one,two]=await Promise.all([me('act',ask('First turn')),other('act',ask('Separate turn'))])
  await until(()=>worker.state===47)
  assert.equal((await me('gpu-control',pause)).status,'busy')
  assert.equal((await me('me')).host.compute,47)
  assert.equal((await other('me')).host.compute,47)
  await Promise.all([last(me,one),last(other,two)])
  assert.deepEqual(packets.map(p=>p.messages.at(-1).content).sort(),['First turn','Separate turn'])
  assert.deepEqual(writes,['running'])
  await until(()=>worker.state==='sleeping')
  assert.deepEqual(writes,['running','stopped'])
  const answer=await last(other,await other('act',ask('After pause')))
  assert.equal(answer.answer,'Тестова відповідь')
  assert.equal((await me('gpu-control',pause)).status,'ok')
  assert.deepEqual(writes,['running','stopped','running','stopped'])
})
test('Cancelling one cold turn does not break the other seat or transmit the cancelled prompt',async t=>{
  const gate=Promise.withResolvers()
  t.after(()=>gate.resolve())
  const {me,other,ask,last,writes,worker,packets}=await open(t,{hold:gate.promise})
  const one=await me('act',ask('Never send this'))
  const two=await other('act',ask('Keep only this request'))
  await until(()=>worker.state===47)
  await me('act',{action:'stop',id:one.id,op:id()})
  await last(me,one,'stopped')
  await delay(800)
  assert.deepEqual(writes,['running'])
  gate.resolve()
  await last(other,two)
  await until(()=>worker.state==='sleeping')
  assert.deepEqual(writes,['running','stopped'])
  assert.equal(packets.length,1)
  assert.doesNotMatch(JSON.stringify(packets),/Never send this/)
})
test('An existing office remains manual until the owner enables the exact instance. Revoking removes the credential',async t=>{
  const {me,other,setup,pause,host,token,store,worker,writes,calls}=await open(t,{legacy:true,minutes:0})
  assert.equal(host.idleMinutes,0)
  assert.equal(store.load(),null)
  await other('gpu-control',setup(5,{key:token}),403)
  await other('gpu-control',pause,403)
  await me('gpu-control',setup(5,{key:token,route:'changed'}),409)
  await me('gpu-control',setup(5,{key:token,id:999}),422)
  assert.equal((await me('gpu-control',setup(7,{key:token}))).status,'invalid')
  assert.equal((await me('gpu-control',setup(5,{key:token,approve:false}))).status,'invalid')
  assert.deepEqual(calls,[])
  assert.equal((await me('gpu-control',setup(5,{key:token+'x'}))).status,'key')
  assert.equal(store.load(),null)
  assert.equal((await me('gpu-control',setup(5,{key:token}))).status,'ok')
  assert.equal((await me('gpu-control',setup(10))).idleMinutes,10)
  assert.equal(worker.state,'sleeping')
  assert.equal(store.load().machine,222)
  assert.equal(store.load().minutes,10)
  assert.equal((await me('gpu-control',setup(0))).idleMinutes,0)
  assert.equal(store.load(),null)
  assert.deepEqual(writes,[])
})
