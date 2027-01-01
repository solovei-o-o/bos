import {workerOrigin} from '../../tools/worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {fixture} from '../edge/test/harness.mjs'
import {host} from '../managed/test/harness.mjs'
import {make} from './build-inbox.mjs'

const hex=()=>randomBytes(32).toString('hex')
const sha=value=>createHash('sha256').update(value).digest('hex')
test('One destination, owner-only partner assignment and no retroactive or live delivery',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-central-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const folder=join(dir,'receiver')
  await make(folder,'central-inbox','1'.repeat(32),'central')
  const origin=workerOrigin('central-inbox','demo'),api=hex(),pass=hex()
  const c={origin,officeOrigin:host,office:hex(),label:'Studio',company:'Studio',destinationId:'002',ip:'192.0.2.1',central:true,
    partners:[{key:'one',label:'Network Alpha',state:'held'},{key:'two',label:'Dr Tracker 12345',state:'rejected',result:'404'}],
    campaign:'1',privacy:hex(),seal:hex(),apiHash:sha(api),passHash:sha(pass),mode:'inbox'}
  const bindings={BOS_INBOX:JSON.stringify(c)}
  let requests=0
  const service={name:'hub',modules:[{type:'ESModule',path:'inbox.mjs',contents:readFileSync(join(folder,'inbox.mjs'),'utf8')}],
    compatibilityDate:'2026-12-18',compatibilityFlags:['nodejs_compat'],
    durableObjects:{INBOX:{className:'Inbox',useSQLite:true}},bindings,
    outboundService:()=>{requests++;throw new Error('test has no network')}}
  let reports=0
  const outboundService=async req=>{
    assert.equal(req.url,'https://tracker.rekwork.work/repost.php?act=get_leads_status')
    assert.equal(req.method,'POST')
    assert.deepEqual([...new URLSearchParams(await req.text()).keys()],['ApiKey','ApiPassword','DateFrom','DateTo','Grouped'])
    reports++
    return Response.json({ret_code:'200',ret_valid:true,ret_message:[]})
  }
  const lab=await fixture({outboundService,serviceBindings:{AIO_DESTINATION_0:{name:'hub',entrypoint:'DestinationStatus'}},services:[service]})
  t.after(lab.close);await lab.pin();await lab.all();await lab.join('assistant')
  const rpc=(await lab.mf.getBindings('company')).AIO_DESTINATION_0
  assert.equal(await rpc.read(lab.bindings.BOS_INTAKE_OFFICE,host),null)
  c.office=lab.bindings.BOS_INTAKE_OFFICE
  lab.bindings.BOS_RECEIPT_REPORT=JSON.stringify({office:c.office,campaign:'12345',key:'synthetic',password:'stub'})
  bindings.BOS_INBOX=JSON.stringify(c)
  await lab.pin()
  const client=await lab.mf.getWorker('hub')
  const headers={'Content-Type':'application/json','x-api-key':api,'x-trackbox-password':pass,'x-trackbox-username':'aio-1'}
  const x={ai:1,ci:1,gi:'1',lg:'fr',sub:randomUUID(),MPC_1:'FR',MPC_2:'012345',MPC_3:randomUUID(),userip:'192.0.2.19',
    firstname:'Test',lastname:'Review',email:'synthetic@example.test',phone:'+447700900234'}
  const send=(b=x,h={})=>client.fetch(origin+'/api/signup/procform',{method:'POST',headers:{...headers,...h},body:JSON.stringify(b)})
  const call=(b,code=200,who='owner')=>lab.request(who,'/api/bos/routing',b,code)
  const info={action:'overview',page:0}
  const map={action:'assign',campaign:x.MPC_2,rev:'',target:'two'}
  for(const a of ['buyer','finance','assistant'])for(const action of [info,map])await call(action,403,a)
  assert.equal((await send(x,{'x-api-key':hex()})).status,404)
  assert.equal((await send({...x,gi:42})).status,400)
  const r=await send({...x,target:'one',partner:'two',url:'https://example.test'})
  assert.equal(r.status,202)
  assert.deepEqual(await r.json(),{status:false,code:'received_internally'})
  assert.equal((await send()).status,202)
  const before=await call(info)
  assert.equal(before.received,1)
  assert.equal(before.rows[0].target,'')
  assert.equal(before.partners.length,2)
  assert.ok(!JSON.stringify(before).includes(x.email))
  await call({...map,campaign:'https://bad.invalid'},400)
  await call({...map,target:'another'},400)
  assert.equal((await call(map)).ok,true)
  await call({...map,target:'one'},409)
  assert.equal((await send()).status,202)
  assert.equal((await send({...x,sub:randomUUID()})).status,409)
  const next={...x,comment:'QA · перевірка\nПовторне відкриття',phone:'+447700900235',email:'other@example.test',sub:randomUUID()}
  assert.equal((await send(next)).status,202)
  const after=await call(info)
  assert.equal(after.rows.length,2)
  assert.equal(after.rows.find(r=>r.visit===before.rows[0].visit).target,'')
  assert.equal(after.rows.find(r=>r.visit!==before.rows[0].visit).target,'two')
  const inspect={action:'lead',visit:after.rows.find(r=>r.visit!==before.rows[0].visit).visit}
  assert.ok(!JSON.stringify(after).includes('перевірка'))
  for(const who of ['buyer','finance','assistant'])await call(inspect,403,who)
  assert.equal(reports,0)
  for(let i=0;i<2;i++){
    const inspected=await call(inspect)
    assert.equal(inspected.lead.comment,next.comment)
    assert.equal(inspected.report.state,'missing')
  }
  assert.equal(reports,1)
  const read={action:'lead',visit:before.rows[0].visit}
  assert.equal((await call(read)).lead.comment,undefined)
  await call(read,403,'buyer')
  assert.equal((await call(read)).lead.email,x.email)
  assert.equal((await call({...map,rev:after.routes[0].rev,target:''})).ok,true)
  const get=who=>lab.request(who,'/api/bos/work',{action:'outside',app:'aio',requestId:randomUUID()})
  const owner=await get('owner'),buyer=await get('buyer')
  assert.equal(owner.destinations.length,1)
  assert.equal(owner.destinations[0].received,2)
  assert.equal(owner.destinations[0].mode,'central')
  assert.equal(buyer.destinations[0].received,undefined)
  assert.ok(!JSON.stringify(buyer).includes('Network'))
  // The buyer uses one pre-approved public link, not an AIO login.
  const action=(role,op,status=200)=>lab.request(role,'/api/bos/aio-links',op,status)
  const cuuid=randomUUID(),launcher=randomUUID(),suuid=randomUUID()
  const url='https://publisher.example.test?creative=&suuid='+suuid+'&launcher='+launcher+'&cuuid='+cuuid
  const base={rev:0,destination:c.destinationId}
  const config={...base,action:'configure',url,campaign:x.MPC_2,qa:true}
  const makeLink={...base,action:'generate',creative:'id_story_01'}
  assert.deepEqual(buyer.destinations[0].placement,{rev:0,ready:false})
  for(const name of ['finance','assistant','buyer'])await action(name,config,403)
  for(const name of ['finance','assistant'])await action(name,makeLink,403)
  await action('buyer',makeLink,409)
  for(const fake of ['http://localhost','https://guest@site.test','https://127.0.0.1','https://example.test/x','https://app.test:55']){
    await action('owner',{...config,url:fake+'?'+url.split('?')[1]},422)
  }
  for(const fake of [url+'&access_token=secret',url+'&cuuid='+cuuid,url+'#x',url.replace(launcher,'invalid'),url.replace('creative','password')]){
    await action('owner',{...config,url:fake},422)
  }
  const {placement}=await action('owner',config)
  assert.deepEqual(placement,{rev:1,ready:true,campaign:x.MPC_2,domain:'publisher.example.test',qa:true})
  const office=await get('buyer')
  assert.deepEqual(office.destinations[0].placement,placement)
  assert.ok(!JSON.stringify(office).includes(launcher))
  await action('owner',config,409)
  await action('buyer',makeLink,409)
  const tag={...makeLink,rev:1}
  await action('buyer',{...tag,destination:'999'},409)
  for(const edit of [{url:'https://bad.invalid'},{campaign:'99'},{creative:'a&suuid=1'},{creative:'test@example.test'},{creative:''},{creative:'x'.repeat(65)}]){
    await action('buyer',{...tag,...edit},422)
  }
  const generated=await action('buyer',tag)
  const expected=new URL(url)
  expected.searchParams.set('creative',tag.creative)
  assert.deepEqual(generated,{url:expected.href,qa:true})
  assert.deepEqual(await action('buyer',tag),generated)
  const disable={action:'disable',destination:tag.destination,rev:1}
  await action('buyer',disable,403)
  assert.equal((await action('owner',disable)).placement.ready,false)
  await action('buyer',tag,409)
  await action('buyer',{...tag,rev:2},409)
  assert.equal((await call(info)).received,after.received)
  assert.equal(requests,0)
})
