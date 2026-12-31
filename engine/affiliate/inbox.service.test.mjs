import {workerOrigin} from '../../tools/worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {join} from 'node:path'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {make} from './build-inbox.mjs'
import {fingerprint} from './adapter.mjs'
import {registration} from './doctor.mjs'
import {normalizeInbound,bind} from './intake.mjs'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {fixture} from '../edge/test/harness.mjs'
import {host} from '../managed/test/harness.mjs'
import {destinationCards} from '../edge/destinations.mjs'

const build=process.env.BOS_SYNTHETIC_INBOX
const hex=()=>randomBytes(32).toString('hex')
const sha=value=>createHash('sha256').update(value).digest('hex')
test('Single RPC never falls back to another destination or relays private fields',async()=>{
  const id=hex()
  let calls=0
  const env={BOS_PUBLIC_URL:host,
    AIO_DESTINATION_0:{async read(){throw Error('sensitive')}},
    AIO_DESTINATION_1:{async read(i,url){
      calls++
      assert.equal(i,id)
      assert.equal(url,host)
      return {company:'Studio',label:'Example',language:'EN',mode:'hold',destinationId:'002',ip:'192.0.2.1',token:'hidden',
        totals:{created:0,review:0,rejected:0,approval:0,leads:['secret']}}
    }},
    AIO_DESTINATION_2:{async read(){return null}}}
  assert.deepEqual(await destinationCards(env,id,true),[{mode:'offline'}])
  assert.equal(calls,0)
  assert.equal(await destinationCards({...env,AIO_DESTINATION_0:null},id,true),undefined)
  assert.equal(calls,0)
  const cards=await destinationCards({...env,AIO_DESTINATION_0:env.AIO_DESTINATION_1},id,true)
  assert.equal(calls,1)
  assert.deepEqual(cards,[{company:'Studio',label:'Example',mode:'hold',id:'002',language:'EN',ip:'192.0.2.1',
    created:0,review:0,rejected:0,approval:0}])
})
test('Real bundled inbox stores only once, reports to one signed office, zero network and no contacts via RPC',{skip:!build},async t=>{
  const origin=workerOrigin('stub-receiver','example'),api=hex(),pass=hex()
  const c={origin,officeOrigin:host,office:hex(),label:'Dr Tracker',company:'Studio',destinationId:'09902',ip:'192.0.2.1',
    campaign:'17234',privacy:hex(),seal:hex(),apiHash:sha(api),passHash:sha(pass),mode:'inbox'}
  const bindings={BOS_INBOX:JSON.stringify(c)}
  let requests=0
  const service={name:'inbox',modules:[{type:'ESModule',path:'inbox.mjs',contents:file(join(build,'inbox.mjs'),'utf8')}],
    compatibilityDate:'2026-12-18',compatibilityFlags:['nodejs_compat'],
    durableObjects:{INBOX:{className:'Inbox',useSQLite:true}},bindings,
    outboundService:()=>{requests++;throw new Error('test has no network')}}
  const lab=await fixture({serviceBindings:{AIO_DESTINATION_0:{name:'inbox',entrypoint:'DestinationStatus'}},services:[service]})
  t.after(lab.close)
  await lab.pin()
  const rpc=(await lab.mf.getBindings('company')).AIO_DESTINATION_0
  assert.equal(await rpc.read(lab.bindings.BOS_INTAKE_OFFICE,host),null)
  assert.equal(await rpc.read(c.office,'https://foreign.example'),null)
  c.office=lab.bindings.BOS_INTAKE_OFFICE
  bindings.BOS_INBOX=JSON.stringify(c)
  await lab.pin()
  const client=await lab.mf.getWorker('inbox')
  const headers={'Content-Type':'application/json','x-api-key':api,'x-trackbox-password':pass,'x-trackbox-username':'aio-17234'}
  const visit={ai:1,ci:1,gi:'17234',lg:'fr',sub:randomUUID(),MPC_1:'FR',MPC_2:randomUUID(),MPC_3:randomUUID(),
    userip:'192.0.2.19',firstname:'Synthetic',lastname:'Example',email:'synthetic@example.test',phone:'+447700900234'}
  const send=(b=visit,extra={},path='/api/signup/procform')=>client.fetch(origin+path,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(b)})
  for(const path of ['/info','/read','/deliver','/repost.php?act=register'])assert.equal((await send(visit,{},path)).status,404)
  assert.equal((await send(visit,{'x-api-key':hex()})).status,404)
  assert.equal((await send(visit,{'x-trackbox-username':'aio-en'})).status,404)
  assert.equal((await send({})).status,400)
  const batch=await Promise.all(Array.from({length:8},()=>send()))
  for(const r of batch){
    assert.equal(r.status,202)
    assert.deepEqual(await r.json(),{code:'received_internally',status:false})
  }
  assert.equal((await send({...visit,sub:randomUUID()})).status,409)
  await lab.all()
  const read=(id,app='aio',status=200)=>lab.request(id,'/api/bos/work',{action:'outside',app,requestId:randomUUID()},status)
  const owner=await read('owner')
  const base={company:'Studio',label:'Dr Tracker',mode:'inbox',campaign:c.campaign,id:c.destinationId,language:'auto'}
  assert.equal(owner.destinations.length,1)
  const [route]=owner.destinations
  assert.ok(Number.isSafeInteger(route.lastReceived)&&route.lastReceived>0)
  assert.deepEqual(route,{...base,received:1,lastReceived:route.lastReceived})
  assert.deepEqual((await lab.request('owner','/api/bos/connectors')).destinations,[route])
  assert.deepEqual((await read('buyer')).destinations,[base])
  await lab.request('buyer','/api/bos/connectors',null,403)
  await read('finance','aio',403)
  assert.equal((await read('owner','adspower')).destinations,undefined)
  for(const s of [api,pass,c.seal,c.privacy,c.passHash,c.apiHash,c.origin,c.office,visit.email,visit.phone,visit.sub])assert.ok(!JSON.stringify(owner).includes(s))
  assert.equal(requests,0)
})

test('The disposable check permits exactly one sealed synthetic packet and keeps office counts unchanged',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'inbox-qa-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const folder=join(dir,'worker')
  await make(folder,'qa-receiver','1'.repeat(32),'verification')
  const origin=workerOrigin('stub-check','example'),api=hex(),pass=hex(),token=hex()
  const c={origin,officeOrigin:host,office:hex(),label:'Dr Tracker',company:'Studio',destinationId:'002',ip:'192.0.2.1',
    campaign:'17234',privacy:hex(),seal:hex(),apiHash:sha(api),passHash:sha(pass),mode:'inbox'}
  const x={ai:1,ci:1,gi:c.campaign,lg:'en',sub:randomUUID(),MPC_1:'US',MPC_2:randomUUID(),MPC_3:randomUUID(),
    userip:'192.0.2.19',firstname:'Test',lastname:'Ignore',email:'test-please-ignore-qa@example.com',phone:'+12025550152'}
  const {visit,payload}=normalizeInbound(x,c)
  const stamp=fingerprint(c,'retry',bind(c,visit)+'/'+JSON.stringify(payload))
  c.verification={stamp,keyHash:sha(token),expires:Date.now()+240000}
  const bindings={BOS_INBOX:JSON.stringify(c)}
  let requests=0
  const service={name:'qa',modules:[{type:'ESModule',path:'inbox.mjs',contents:file(join(folder,'inbox.mjs'),'utf8')}],
    compatibilityDate:'2026-12-18',compatibilityFlags:['nodejs_compat'],
    durableObjects:{INBOX:{className:'Inbox',useSQLite:true}},bindings,
    outboundService:()=>{requests++;throw new Error('test has no network')}}
  const lab=await fixture({serviceBindings:{AIO_DESTINATION_0:{name:'qa',entrypoint:'DestinationStatus'}},services:[service]})
  t.after(lab.close);await lab.pin()
  const client=await lab.mf.getWorker('qa')
  const headers={'Content-Type':'application/json','x-api-key':api,'x-trackbox-password':pass,'x-trackbox-username':'aio-'+c.campaign}
  const send=(b=x,k=token)=>client.fetch(origin+'/api/signup/procform',{method:'POST',headers:{...headers,'x-bos-verify':k},body:JSON.stringify(b)})
  for(const [b,k] of [[x,''],[x,hex()],[{...x,phone:'+12025550133'},token],[{...x,sub:randomUUID()},token]]){
    const res=await send(b,k)
    assert.equal(res.status,409)
    assert.equal((await res.json()).row,undefined)
  }
  const replies=await Promise.all(Array.from({length:6},()=>send()))
  const success=replies.filter(r=>r.status===202)
  assert.equal(success.length,1)
  assert.equal((await send()).status,409)
  const data=await success[0].json()
  assert.equal(data.code,'synthetic_receipt');assert.equal(data.status,false)
  for(const field of [x.email,x.sub,x.phone,x.userip,pass,api,token])assert.ok(!JSON.stringify(data).includes(field))
  const form=registration(data.row,c,{...c,origin:'https://test.invalid',apiKey:'example',password:'example'},stamp)
  assert.equal(new URLSearchParams(form.body).get('ClickID'),x.sub)
  const rpc=(await lab.mf.getBindings('company')).AIO_DESTINATION_0
  assert.deepEqual((await rpc.read(c.office,host)).totals,{received:0,lastReceived:null})
  assert.equal(requests,0)
})
