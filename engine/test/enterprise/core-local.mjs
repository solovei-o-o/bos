// Optional offline inference check. Pass a directory with matching signed
// runner and model files in BOS_CORE_FIXTURE. No external API or data used.
import test from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {runModel,alias} from '../../dist/runtime/x/runner.mjs'
import {localWorker} from '../../dist/runtime/local-model.mjs'
import {assistants} from './agent-fixture.mjs'
import {assert} from './fixture.mjs'

test('Core · local Qwen receives scoped module counters and returns a report',{timeout:305000},async t=>{
  const model=process.env.BOS_CORE_SIZE||'4b'
  const path=process.env.BOS_CORE_FIXTURE
  assert.ok(path)
  const {a,owner,member,get,add,run,status,perform}=await assistants(t)
  const runner=await runModel({path,model,signal:t.signal})
  t.after(()=>runner.stop())
  const sent=[]
  a.current.agent=localWorker({model:alias(model),processor:{type:'server',model},exchange:(payload,signal)=>{
    sent.push(payload)
    return runner.exchange(payload,signal)
  }})
  await member('worker','Synthetic Eva')
  const people=(await add('People','people')).id
  const flow=(await add('Projects','processes')).id
  const first=await perform(owner,{agent:people})
  assert.equal(first.steps[0].facts.items[0].value,1)
  await member('worker','Synthetic Ole')
  await add('Core','core',{id:'core',provider:'local',kind:'core',skill:'brief'})
  const start=Date.now()
  const {id}=await run(owner,{children:[people,flow],paid:true,lang:'uk',
    text:'Скільки активних працівників було та скільки стало? Відповідай українською, скористайся числами з блоку people. Вкажи початкове і поточне значення цифрами.'})
  let job
  while(Date.now()-start<100000){
    job=await status(owner,id)
    if(!['queued','running'].includes(job.state))break
    await delay(350)
  }
  assert.equal(job.state,'ready',job.error)
  assert.equal(sent.length,1)
  assert.doesNotMatch(JSON.stringify(sent),/Synthetic (Eva|Ole)|@example|userId|personId|127\.0\.0\.1/)
  assert.equal(job.steps.length,3)
  const report=job.steps.at(-1),metric=report.subtotals.find(x=>x.area==='people').items[0]
  assert.deepEqual(metric,{key:'active',value:2,before:1})
  console.log(JSON.stringify({model,elapsed:Date.now()-start,tokens:job.tokens,metric,message:report.message}))
  assert.match(report.message,/1/)
  assert.match(report.message,/2/)
  assert.ok(job.tokens>0)
  const totals=(await get(owner,'usage&days=7')).total
  assert.equal(totals.remote,0)
  assert.equal(totals.local,1)
  assert.equal(totals.tokens,job.tokens)
})
