import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {tenant} from './tenant.mjs'
import {authorizeDevice,broker} from '../dist/runtime/x/relay.mjs'
import {question} from '../dist/runtime/x/runner.mjs'
import {connect,work,officeOrigin} from '../dist/runtime/x/device.mjs'
import {workerPath} from '../dist/runtime/x/wire.mjs'
import {publicIPv4} from '../dist/runtime/x/address.mjs'
import {site} from '../dist/runtime/instance.mjs'
import {destination,publicIPv4 as standalone} from '../../macOS/frontier-mcp.mjs'
const key=()=>randomBytes(32).toString('hex')
const model='9b'
const reply=text=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:text}}]})

test('X uses a canonical public address for direct browser, agent and detached GPU access',()=>{
  assert.equal(standalone.toString(),publicIPv4.toString())
  for(const name of ['10.0.0.1','0.0.0.0','127.2.3.4','192.0.2.1','203.0.113.1','100.64.1.1','192.168.1.1',
    '169.254.169.254','198.51.100.10','224.1.2.3','1.2.3.456','255.0.1.1','172.31.0.5','2.3.4.5:443','08.2.3.4','134744072']){
    const origin='https://'+name
    assert.throws(()=>site(origin),name)
    assert.throws(()=>destination(origin,'public'),name)
    assert.throws(()=>officeOrigin(origin),name)
  }
  for(const address of ['8.8.8.8','172.32.0.1','staff.example.org']){
    const origin='https://'+address
    assert.equal(site(origin).origin,origin)
    assert.equal(destination(origin,'public'),origin)
    assert.equal(officeOrigin(origin),origin)
  }
})
async function setup(t,now){
  const office=await tenant(t,{strictHybrid:true})
  const root=mkdtempSync(join(tmpdir(),'bos-x-'))
  const ticket=authorizeDevice(root,model,now)
  const service=broker(root,model)
  office.current.relay=service.handle
  const using=secret=>async(body,signal)=>{
    const resp=await office.query(workerPath,{server:true,headers:{authorization:'Bearer '+secret},body:{...body,model},signal})
    return {code:resp.status,body:resp.data}
  }
  const access=key()
  t.after(()=>{service.stop();rmSync(root,{recursive:true,force:true})})
  return {root,office,ticket,service,access,using,register:using(ticket),post:using(access)}
}

test('X connects a single company GPU and works without exposing browser or provider credentials',{timeout:20000},async t=>{
  const {root,office,ticket,service,access,using,register,post}=await setup(t)
  const signal=AbortSignal.timeout(14000)
  const pair={op:'pair',key:access,model},headers={authorization:'Bearer '+ticket}
  assert.equal((await office.query(workerPath,{body:pair,headers})).status,403)
  assert.equal((await office.query(workerPath,{server:true,body:pair,headers:{...headers,cookie:'x=y'}})).status,403)
  assert.equal((await using(key())(pair)).code,401)
  assert.equal(service.availability(),'pairing')
  await connect(post,register,access,signal)
  assert.equal((await post({op:'warmup',progress:101})).code,400)
  assert.equal((await post({op:'warmup',progress:17})).code,200)
  assert.equal(service.availability(),17)
  assert.throws(()=>service.exchange(question(model),signal))
  assert.equal((await post({op:'warmup'})).code,200)
  assert.equal(service.availability(),'starting')
  await connect(post,null,access,signal)
  assert.equal((await register({op:'pair',key:key()})).code,401)
  const stored=readFileSync(join(root,'device.json'),'utf8')
  assert.ok(!stored.includes(ticket)&&!stored.includes(access))
  assert.equal((await register({op:'poll'})).code,401)
  const session=new AbortController()
  const seen=[]
  const running=work({model,post,signal:session.signal,exchange:async data=>{
    seen.push(data)
    return {...reply('Draft OK'),providerNote:'Private upstream metadata'}
  }})
  try{
    let response
    for(let i=0;i<100&&!response;i++){
      await delay(20)
      try{response=service.exchange({...question(model),query:'secret',tools:['shell']},signal)}catch{}
    }
    assert.deepEqual(await response,reply('Draft OK'))
    assert.deepEqual(seen,[question(model)])
    assert.equal((await post({op:'complete',id:key(),reply:reply('late')})).code,410)
  }finally{session.abort();service.stop();await running}
})

test('X ignores a cancelled job and never replays it to another worker',{timeout:8000},async t=>{
  const {post,register,service,access}=await setup(t)
  const ac=new AbortController()
  await connect(post,register,access,ac.signal)
  const q=post({op:'poll'})
  await delay(150)
  const result=service.exchange(question(model),ac.signal)
  const {id,packet}=(await q).body
  assert.deepEqual(packet,question(model))
  ac.abort()
  await assert.rejects(result)
  assert.equal((await post({op:'complete',id,reply:reply('cancelled')})).code,410)
  assert.equal((await post({op:'heartbeat',id})).code,410)
  const next=service.exchange(question(model),AbortSignal.timeout(3000))
  const other=(await post({op:'poll'})).body
  assert.notEqual(other.id,id)
  const handled=assert.rejects(next)
  const result2=await post({op:'complete',id:other.id,reply:{error:{message:'unavailable'}}})
  assert.equal(result2.body.received,false)
  await handled
})

test('X never pairs from an expired claim',async t=>{
  const {register}=await setup(t,Date.now()-3*3600000)
  assert.equal((await register({op:'pair',key:key()})).code,401)
})
