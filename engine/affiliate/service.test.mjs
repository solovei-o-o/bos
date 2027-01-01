import {workerOrigin} from '../../tools/worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as file} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {fixture} from '../edge/test/harness.mjs'
import {host} from '../managed/test/harness.mjs'
import {session} from '../edge/relay/session.mjs'

const build=process.env.BOS_SYNTHETIC_DESTINATION
const hex=()=>randomBytes(32).toString('hex')
const sha=value=>createHash('sha256').update(value).digest('hex')
test('Isolated partner Worker and office RPC: locked machine route, owner visibility, buyer minimization, finance denied',{skip:!build},async t=>{
  const origin=workerOrigin('stub-connector','example'),api=hex(),pass=hex()
  const c={origin,officeOrigin:host,office:hex(),label:'Example',company:'Studio',destinationId:'9901',ip:'192.0.2.1',key:hex(),
    privacy:hex(),token:randomUUID(),apiHash:sha(api),passHash:sha(pass),mode:'hold'}
  const bindings={BOS_DESTINATION:JSON.stringify(c)}
  const service={name:'destination',modules:[{type:'ESModule',path:'destination.mjs',contents:file(join(build,'destination.mjs'),'utf8')},
      {type:'CompiledWasm',path:'affiliate.wasm',contents:file(join(build,'affiliate.wasm'))}],
    compatibilityDate:'2026-12-18',compatibilityFlags:['nodejs_compat'],
    durableObjects:{RECEIPTS:{className:'Receipts',useSQLite:true}},bindings,
    outboundService:()=>{throw new Error('test has no network')}}
  const wasm=new WebAssembly.Module(service.modules[1].contents)
  assert.ok(!WebAssembly.Module.exports(wasm).some(e=>e.name==='begin'||e.name==='invalid_origin'))
  assert.throws(()=>session(wasm))
  const tls=session(wasm,true)
  assert.equal(tls.verified(),false)
  assert.throws(()=>tls.send(Buffer.from('test')))
  const first=tls.outgoing()
  assert.ok(first.includes(Buffer.from('test-clientzone.dataconect.com')))
  assert.ok(!first.includes(Buffer.from('flexcard.cards')))
  const lab=await fixture({serviceBindings:{AIO_DESTINATION_0:{name:'destination',entrypoint:'DestinationStatus'}},services:[service]})
  t.after(lab.close)
  await lab.pin()
  const partner=await lab.mf.getWorker('destination')
  const headers={'Content-Type':'application/json','x-api-key':api,'x-trackbox-password':pass,'x-trackbox-username':'aio-en'}
  const visit=async (url,extra={})=>partner.fetch(url,{method:'POST',headers:{...headers,...extra},body:'{}'})
  assert.equal((await visit(origin+'/api/signup/procform')).status,423)
  assert.equal((await visit(origin+'/api/signup/procform',{'x-api-key':hex()})).status,404)
  assert.equal((await visit(origin+'/info')).status,404)
  assert.equal((await visit(origin+'/read')).status,404)
  const rpc=(await lab.mf.getBindings('company')).AIO_DESTINATION_0
  assert.equal(await rpc.read(lab.bindings.BOS_INTAKE_OFFICE,host),null)
  c.office=lab.bindings.BOS_INTAKE_OFFICE
  bindings.BOS_DESTINATION=JSON.stringify(c)
  await lab.pin()
  await lab.all()
  const read=(id,app='aio',status=200)=>lab.request(id,'/api/bos/work',{action:'outside',app,requestId:randomUUID()},status)
  const owner=await read('owner')
  assert.deepEqual(owner.destinations[0],{label:'Example',company:'Studio',id:'9901',mode:'hold',language:'EN',ip:c.ip,created:0,review:0,rejected:0,approval:0})
  assert.deepEqual((await lab.request('owner','/api/bos/connectors')).destinations[0],owner.destinations[0])
  await lab.request('buyer','/api/bos/connectors',null,403)
  assert.deepEqual((await read('buyer')).destinations[0],{label:'Example',company:'Studio',id:'9901',mode:'hold',language:'EN'})
  assert.equal((await read('owner','adspower')).destinations,undefined)
  await read('finance','aio',403)
  for(const s of [api,pass,c.token,c.privacy,c.key,c.apiHash,c.passHash,c.origin,c.office])assert.ok(!JSON.stringify(owner).includes(s))
})
