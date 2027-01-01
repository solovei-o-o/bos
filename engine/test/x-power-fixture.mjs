// Real bOS office, TLS, job queue, pairing and prompt relay. Only the Vast
// contract and the GPU's completion are simulated. No remote network requests.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {managed} from '../dist/runtime/x/ops.mjs'
import {powerStore} from '../dist/runtime/x/power-store.mjs'
import {authorizeDevice} from '../dist/runtime/x/relay.mjs'
import {connect,work} from '../dist/runtime/x/device.mjs'
import {workerPath} from '../dist/runtime/x/wire.mjs'
import {localWorker} from '../dist/runtime/local-model.mjs'

const secret=()=>randomBytes(32).toString('hex')
export async function until(fn,ms=6000){
  const limit=Date.now()+ms
  do{
    const value=await fn()
    if(value)return value
    await delay(20)
  }while(Date.now()<limit)
  assert.fail('Expected GPU transition did not occur')
}
export async function simulated(t,a,{minutes=5,minute=130,boot=80,reply=40,legacy=false,hold}={}){
  const office=a.current,home=mkdtempSync(join(tmpdir(),'bos-sleep-')),path=join(home,'ai')
  mkdirSync(path,{mode:0o700})
  const gpu={id:1234,label:'bos-x-'+secret().slice(0,20),receipt:'accepted',...legacy?{}:{deferred:true,machine:222}}
  const model='35b',record={id:office.c.id,model,compute:'vast',gpu}
  writeFileSync(join(home,'service.json'),JSON.stringify(record),{mode:0o600})
  const ticket=authorizeDevice(path,model,Date.now()-(legacy?0:86400000),false,!legacy)
  const token=secret(),access=secret(),store=powerStore(path,office.c,record)
  if(minutes)store.save({key:token,minutes,machine:222})
  const using=key=>async(body,signal)=>{
    const resp=await a.query(workerPath,{server:true,headers:{authorization:'Bearer '+key},body:{...body,model},signal})
    return {code:resp.status,body:resp.data}
  }
  const packets=[],writes=[],errors=[],calls=[],runs=[],times=[]
  let device,actual='stopped'
  async function processGPU(signal){
    const post=using(access)
    await connect(post,using(ticket),access,signal)
    assert.equal((await post({op:'warmup',progress:47},signal)).code,200)
    if(hold)await hold
    await delay(boot,undefined,{signal})
    await work({model,post,signal,async exchange(packet,s){
      packets.push(packet)
      await delay(reply,undefined,{signal:s})
      return {choices:[{message:{role:'assistant',content:'Тестова відповідь'},finish_reason:'stop'}]}
    }})
  }
  const call=async(url,{method,headers,body,redirect})=>{
    if(url!=='https://console.vast.ai/api/v0/instances/1234/'||redirect!=='error'||!['GET','PUT'].includes(method)){
      errors.push('Unexpected provider request')
      return new Response(null,{status:400})
    }
    calls.push(method)
    if(headers.authorization!=='Bearer '+token)return new Response(null,{status:403})
    if(method==='GET')return Response.json({instances:{id:1234,machine_id:222,label:gpu.label,actual_status:actual,intended_status:actual}})
    const change=JSON.parse(body)
    assert.deepEqual(Object.keys(change),['state'])
    assert.ok(['stopped','running'].includes(change.state))
    writes.push(change.state)
    times.push(Date.now())
    actual=change.state
    if(actual==='running'){
      const ac=device=new AbortController()
      runs.push(processGPU(ac.signal).catch(e=>{if(!ac.signal.aborted)errors.push(e.message)}))
    }else device?.abort()
    return Response.json({success:true})
  }
  const runtime=await managed({BOS_HOME:home,BOS_DATA_DIR:a.dir,BOS_X_COMPUTE:'vast',BOS_X_MODEL:model},undefined,
    t.signal,office.c,{call,minute,tick:20,checkEvery:120,settle:300,retryBase:150})
  office.agent?.stop()
  const worker=office.agent=localWorker(runtime.config)
  office.relay=runtime.relay
  t.after(async()=>{
    worker.stop()
    device?.abort()
    await runtime.stop()
    await Promise.all(runs)
    rmSync(home,{recursive:true,force:true})
    assert.deepEqual(errors,[])
  })
  if(minutes)await until(()=>worker.state==='sleeping')
  return {worker,store,token,packets,writes,times,calls,errors}
}
