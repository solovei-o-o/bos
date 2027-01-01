// No account, external traffic or actual GPU is used in this suite.
import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {randomBytes,randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,statSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {powerStore} from '../dist/runtime/x/power-store.mjs'
import {powerControl} from '../dist/runtime/x/power.mjs'
import {instanceAPI} from '../dist/runtime/x/vast.mjs'
import {localWorker} from '../dist/runtime/local-model.mjs'

const secret=()=>randomBytes(32).toString('hex')
const contract={id:113,machine:912,label:'bos-x-abcdef12345678901234'}
const check=async fn=>{
  for(let n=0;n<240;n++){
    if(await fn())return
    await delay(5)
  }
  assert.fail('Timed out waiting for a GPU transition')
}
function fixture(t,initial='stopped',overrides={}){
  const key=secret()
  let target=initial,actual=initial,ready=initial==='running',value={key,minutes:5,machine:912}
  const actions=[],reads=[]
  const state={actions,reads,handshake:false,hold:false}
  const call=async(url,params)=>{
    assert.equal(url,'https://console.vast.ai/api/v0/instances/113/')
    assert.equal(params.headers.authorization,'Bearer '+key)
    assert.equal(params.redirect,'error')
    if(state.invalid)return Response.json({msg:'Never display this text'},{status:403})
    if(params.method==='GET'){
      assert.equal(params.body,undefined)
      reads.push(Date.now())
      if(state.beforeRead)await state.beforeRead()
      return Response.json({instances:{id:113,machine_id:912,label:contract.label,
        actual_status:actual,intended_status:target,...state.identity}})
    }
    const {state:action}=JSON.parse(params.body)
    assert.equal(params.method,'PUT')
    assert.ok(['stopped','running'].includes(action))
    assert.deepEqual(JSON.parse(params.body),{state:action})
    actions.push(action)
    if(action==='stopped'&&state.failStop){
      --state.failStop
      return Response.json({error:'upstream'},{status:503})
    }
    if(action==='running'&&state.lag){
      setTimeout(()=>{actual=target='running'},state.lag)
      throw Error('acknowledgement lost')
    }
    target=action
    if(action==='stopped'&&state.hold)await state.hold
    actual=action==='running'&&state.scheduled?'scheduling':target
    ready=actual==='running'&&state.handshake
    if(action==='running'&&state.uncertain)throw Error('dropped')
    return Response.json({success:true})
  }
  const store={contract,load:()=>value,save:row=>(value=row),remove:()=>{value=null}}
  const relay={pause(){ready=false},resume(){},availability:()=>ready?'ready':'offline'}
  const power=powerControl(store,relay,{minute:12,tick:2,checkEvery:7,retryBase:12,settle:26,
    bootLimit:600,capacityLimit:33,...overrides,call})
  t.after(()=>power.close())
  return Object.assign(state,{power,call,key,relay,ready(){ready=true},
    acquire:(ac=new AbortController())=>power.acquire(ac.signal)})
}

test('GPU power API accepts only its own contract and two target states',async()=>{
  let sends=0
  for(const changed of [{id:114},{label:'other'},{machine_id:911},{machine_id:null}]){
    const provider=instanceAPI(contract,secret(),async()=>{
      ++sends
      return Response.json({instances:{id:113,label:contract.label,machine_id:912,...changed}})
    })
    await assert.rejects(provider.read(),{issue:'identity'})
    await assert.rejects(provider.set('deleted'),{issue:'format'})
  }
  assert.equal(sends,4)
  assert.throws(()=>instanceAPI({...contract,id:'../113'},secret()))
})
test('Concurrent approved turns share one wake. Polls do not extend the idle period',async t=>{
  const f=fixture(t)
  await check(()=>f.power.state()==='sleeping')
  assert.deepEqual(f.actions,[])
  const a=f.acquire(),b=f.acquire()
  await check(()=>f.actions.length)
  assert.deepEqual(f.actions,['running'])
  assert.equal(f.power.state(),'waking')
  f.ready()
  const [one,two]=await Promise.all([a,b])
  one()
  await delay(95)
  assert.deepEqual(f.actions,['running'])
  two()
  await delay(12)
  const three=await f.acquire()
  await delay(95)
  assert.equal(f.power.state(),'ready')
  three()
  await check(()=>f.power.state()==='sleeping')
  assert.deepEqual(f.actions,['running','stopped'])
  const n=f.reads.length
  await delay(40)
  assert.equal(f.reads.length,n)
})
test('A request arriving during the idle check cancels the stop before PUT',async t=>{
  const f=fixture(t,'running')
  await check(()=>f.power.state()==='ready')
  const gate=Promise.withResolvers()
  let entered=false
  f.beforeRead=async()=>{entered=true;await gate.promise}
  await check(()=>entered)
  const job=f.acquire()
  gate.resolve()
  const release=await job
  assert.deepEqual(f.actions,[])
  release()
  await check(()=>f.power.state()==='sleeping')
  assert.deepEqual(f.actions,['stopped'])
})
test('A new turn midway through a stop waits for a confirmed stop and one restart',async t=>{
  const f=fixture(t,'running')
  const gate=Promise.withResolvers()
  f.hold=gate.promise
  f.handshake=true
  await check(()=>f.actions.length)
  const a=f.acquire(),b=f.acquire()
  gate.resolve()
  const [one,two]=await Promise.all([a,b])
  assert.deepEqual(f.actions,['stopped','running'])
  one();two()
  await check(()=>f.power.state()==='sleeping')
  assert.deepEqual(f.actions,['stopped','running','stopped'])
})
test('Cancelling one cold turn preserves another. Cancelling all returns to stopped',async t=>{
  const f=fixture(t)
  const a=new AbortController(),b=new AbortController()
  const first=assert.rejects(f.acquire(a)),second=assert.rejects(f.acquire(b))
  await check(()=>f.actions.length)
  a.abort()
  await first
  await delay(34)
  assert.deepEqual(f.actions,['running'])
  b.abort()
  await second
  await check(()=>f.actions.length===2)
  assert.deepEqual(f.actions,['running','stopped'])
})
test('Scheduling cannot create an orphaned wake or a second contract',async t=>{
  const f=fixture(t)
  f.scheduled=true
  await assert.rejects(f.acquire())
  await check(()=>f.actions.includes('stopped'))
  assert.deepEqual(f.actions,['running','stopped'])
  assert.equal(f.power.state(),'gpuBusy')
  f.scheduled=false;f.handshake=true
  const settle=await f.acquire()
  assert.equal(f.power.state(),'ready')
  settle()
})
test('A lost start acknowledgement does not replay a paid operation',async t=>{
  const f=fixture(t)
  f.uncertain=true;f.handshake=true
  const end=await f.acquire()
  assert.equal(f.power.state(),'ready')
  end()
  await check(()=>f.power.state()==='sleeping')
  assert.deepEqual(f.actions,['running','stopped'])
})
test('A failed idle stop is never reported as sleeping and is reconciled',async t=>{
  const f=fixture(t,'running',{retryBase:40})
  f.failStop=1
  await check(()=>f.power.state()==='stopFailed')
  await check(()=>f.power.state()==='sleeping')
  assert.deepEqual(f.actions,['stopped','stopped'])
})
test('A missing key or changed identity cannot operate another container',async t=>{
  const f=fixture(t)
  await check(()=>f.power.state()==='sleeping')
  f.identity={label:'other'}
  await assert.rejects(f.acquire())
  await check(()=>f.power.state()==='gpuKey')
  assert.deepEqual(f.actions,[])
  await assert.rejects(f.acquire())
  assert.deepEqual(f.actions,[])
})
test('Busy local queue prevents a pause. A health check never wakes a GPU',async t=>{
  const f=fixture(t,'running')
  let pending=true
  f.power.busyWhile(()=>pending)
  await delay(120)
  assert.deepEqual(f.actions,[])
  pending=false
  assert.equal(await f.power.configure({action:'pause'},async()=>{}),'ok')
  let calls=0
  const worker=localWorker({power:f.power,processor:{type:'vast',model:'35b'},model:'test',
    availability:f.power.state,exchange(){calls++;throw Error()}})
  assert.equal(await worker.check(),'sleeping')
  assert.equal(calls,0)
  assert.deepEqual(f.actions,['stopped'])
  worker.stop()
})
test('An expired session is validated again after cold start, before sending content',async t=>{
  const f=fixture(t)
  let calls=0,expired=false
  const worker=localWorker({power:f.power,processor:{type:'vast',model:'35b'},model:'test',
    availability:f.power.state,exchange(){calls++;throw Error()}})
  const done=Promise.withResolvers()
  worker.start({k:'test',t:{validate(){if(expired)throw Error('expired')}}},{text:'Private draft',id:'1'},
    async response=>done.resolve(response),()=>[])
  await check(()=>f.actions.length)
  expired=true;f.ready()
  assert.equal(await done.promise,undefined)
  assert.equal(calls,0)
  await check(()=>f.power.state()==='sleeping')
  worker.stop()
})
test('A model that never polls times out and releases the machine',async t=>{
  const f=fixture(t,'stopped',{bootLimit:80})
  await assert.rejects(f.acquire())
  await check(()=>f.actions.includes('stopped'))
  assert.deepEqual(f.actions,['running','stopped'])
})
test('A late provider start after cancellation is found and stopped even when the first read was stale',async t=>{
  const f=fixture(t,'stopped',{settle:95,capacityLimit:250})
  f.lag=48
  const stop=new AbortController()
  const interrupted=assert.rejects(f.acquire(stop))
  await check(()=>f.actions.length)
  stop.abort()
  await interrupted
  await check(()=>f.actions.length===2)
  assert.deepEqual(f.actions,['running','stopped'])
})
test('A wedged cold start releases the contract even before the hard deadline',async t=>{
  const f=fixture(t,'stopped',{stallLimit:70})
  await assert.rejects(f.acquire())
  await check(()=>f.actions.length===2)
  assert.deepEqual(f.actions,['running','stopped'])
})
test('An idle active contract is released on graceful shutdown. Manual power is unaffected',async t=>{
  const managed=fixture(t,'running',{minute:100})
  await check(()=>managed.power.state()==='ready')
  await managed.power.close({pauseOnExit:true})
  await managed.power.close({pauseOnExit:true})
  assert.deepEqual(managed.actions,['stopped'])
  const manual=fixture(t,'running',{minute:100})
  await check(()=>manual.power.state()==='ready')
  assert.equal(await manual.power.configure({action:'configure',approve:true,minutes:0},async()=>{}),'ok')
  await manual.power.close({pauseOnExit:true})
  assert.deepEqual(manual.actions,[])
})
test('The sealed key is bound to the approved office, machine and model. Unreadable state never issues requests',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-gpu-key-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const office={files:secret(),id:randomUUID(),origin:'https://test.example.org'}
  const record={gpu:{...contract,receipt:'accepted'},model:'35b',compute:'vast',id:office.id}
  const store=powerStore(dir,office,record)
  const value={minutes:2,key:secret(),machine:contract.machine}
  store.save(value)
  const sealed=join(dir,'vast.bos'),bytes=readFileSync(sealed)
  assert.equal(statSync(sealed).mode&0o777,0o600)
  assert.ok(!bytes.includes(value.key))
  assert.deepEqual(powerStore(dir,office,record).load(),value)
  assert.throws(()=>powerStore(dir,{...office,id:randomUUID()},record))
  assert.throws(()=>powerStore(dir,{...office,files:secret()},record).load())
  assert.throws(()=>powerStore(dir,office,{...record,model:'9b'}).load())
  for(const wrong of [{id:534},{machine:327},{label:'bos-x-'+secret().slice(0,20)}]){
    assert.throws(()=>powerStore(dir,office,{...record,gpu:{...record.gpu,...wrong}}).load())
  }
  writeFileSync(sealed,bytes.subarray(0,27))
  let calls=0
  const p=powerControl(store,{availability:()=> 'ready'},{call:()=>{calls++}})
  assert.equal(p.state(),'gpuKey')
  await assert.rejects(p.acquire(t.signal),{issue:'key'})
  await p.close({pauseOnExit:true})
  assert.equal(calls,0)
})
