import {workerOrigin} from '../../tools/worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {submission,wire,policy,fingerprint} from './adapter.mjs'
import {ingress,deliver,redeem,tables,status,expire} from './dispatch.mjs'
import {framing} from '../edge/relay/http.mjs'

const random=()=>randomBytes(32).toString('hex')
const sha=value=>createHash('sha256').update(value).digest('hex')
const base=workerOrigin('stub-connector','example'),path='/api/signup/procform',host='synthetic-clientzone.dataconect.com'
const testLead=()=>({email:'synthetic@example.test',phone:'44 (7700) 900-123',firstname:"Test",lastname:"O’Brien",lg:'en',ai:'1',ci:1,gi:'1',sub:randomUUID(),
  userip:'192.0.2.123',MPC_1:'gb',MPC_2:randomUUID(),MPC_3:randomUUID(),password:'discarded',other:'not for delivery'})
const setup=(t,mode='live',exchange=async()=>new Response(null,{status:400}))=>{
  const api=random(),pass=random(),db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  let deliveries=0,next=null,synced=false
  const sql={exec(q,...params){const rows=db.prepare(q).all(...params);return {toArray:()=>rows,[Symbol.iterator]:()=>rows[Symbol.iterator]()}}}
  const store={sql,sync:async()=>{synced=true},getAlarm:async()=>next,setAlarm:async value=>{next=value}}
  tables(sql)
  const c={origin:base,officeOrigin:'https://test.example',office:random(),destinationId:'002',label:'SYNTHETIC',ip:'192.0.2.1',key:random(),privacy:random(),
    token:randomUUID(),apiHash:sha(api),passHash:sha(pass),mode,allowlistedAt:Date.now()-4000,tagConfirmedAt:Date.now()-3000,
    readBackAt:Date.now()-2000,removedAt:Date.now()-1000,releasedAt:Date.now(),testProof:random()}
  const obj=()=>({deliver:lead=>deliver(store,c,lead,host,(...args)=>{assert.equal(synced,true);deliveries++;return exchange(...args)}),redeem:ticket=>redeem(sql,c,ticket)})
  const headers={'Content-Type':'application/json','x-api-key':api,'x-trackbox-password':pass,'x-trackbox-username':'aio-en'}
  const call=(value,h={},where=path,method='POST',browser=false)=>ingress(new Request(base+where,{headers:{...(browser?{}:headers),...h},body:method==='POST'?JSON.stringify(value):undefined,method}),{BOS_DESTINATION:JSON.stringify(c)},obj)
  return {c,db,store,call,status:()=>status(sql,c),deliveries:()=>deliveries,next:()=>next}
}
test('Closed until approval, no queue, no browser/foreign access or open proxy',async t=>{
  const {call,db,c,deliveries}=setup(t,'hold')
  const lead=testLead()
  assert.equal((await call(lead)).status,423)
  for(const h of [{'x-trackbox-password':random()},{'x-api-key':random()},{'x-trackbox-username':'other'},{Origin:base},{Cookie:'secret'},{'Sec-Fetch-Site':'same-origin'},{'Content-Type':'text/plain'}]){
    assert.equal((await call(lead,h)).status,404)
  }
  for(const p of ['/','/continue','/redeem',path+'?retry=true','/api/pull/customers','/api/v1/affiliate/token/lead']){
    assert.equal((await call(lead,{},p)).status,404)
  }
  assert.equal(db.prepare('select count(*) n from receipt').get().n,0)
  assert.equal(deliveries(),0)
  for(const patch of [{mode:'open'},{mode:'live',removedAt:null},{mode:'test',allowlistedAt:null},{mode:'test',testProof:''},{mode:'live',destinationId:null}]){
    assert.throws(()=>policy({BOS_DESTINATION:JSON.stringify({...c,...patch})}))
  }
})
test('Only the precise test payload is admitted, even with a valid inbound key, and never counted as live',async t=>{
  const {call,c,deliveries,status}=setup(t,'test')
  const lead=testLead()
  const check=submission(lead,{...c,mode:'live'})
  c.testProof=fingerprint(c,'test',JSON.stringify(check.payload))
  for(const altered of [{email:'other@example.test'},{phone:'+15005550006'},{userip:'198.51.100.20'},{sub:randomUUID()},{firstname:'Other'}]){
    assert.equal((await call({...lead,...altered})).status,400)
  }
  assert.equal(deliveries(),0)
  assert.equal((await call(lead)).status,400)
  assert.equal(deliveries(),1)
  assert.equal((await call(lead)).status,409)
  assert.equal(status().totals.rejected,0)
  c.mode='live'
  assert.equal((await call(lead)).status,400)
})
test('Maps a synthetic form and keeps confidential fields out of storage, responses and logs',async t=>{
  const lead=testLead(),id=randomUUID(),password='A& +?#%/ß='
  const {call,c,status,db,deliveries,next}=setup(t,'live',async(config,bytes)=>{
    const [head,raw]=bytes.toString().split('\r\n\r\n')
    assert.ok(head.startsWith('POST /api/v1/affiliate/token/lead?affiliateToken='+config.token+' HTTP/1.1\r\nHost: '+host+'\r\n'))
    assert.ok(head.includes('Content-Length: '+Buffer.byteLength(raw)))
    assert.deepEqual(JSON.parse(raw),{firstName:'Test',lastName:'O’Brien',phone:'+447700900123',email:lead.email,clientIp:lead.userip,country:'GB',sourceId:lead.MPC_3,utmCampaign:lead.MPC_2,subSourceId:lead.sub})
    return Response.json({id,email:lead.email,password},{status:201})
  })
  const r=await call(lead)
  const result=await r.json()
  assert.equal(r.status,200)
  assert.equal(result.status,true)
  assert.match(r.headers.get('cache-control'),/no-store/)
  const ticket=result.data.split('#')[1]
  assert.match(ticket,/^[a-f0-9]{64}$/)
  assert.equal(result.data,base+'/continue#'+ticket)
  assert.ok(next()>Date.now())
  const rows=JSON.stringify(['receipt','once_only'].map(n=>db.prepare('SELECT * FROM '+n).all()))
  for(const value of [password,id,lead.email,lead.firstname,lead.phone,lead.sub,c.token,lead.userip,'autologin']){
    assert.ok(!JSON.stringify(result).includes(value)&&!rows.includes(value))
  }
  assert.ok(!rows.includes(ticket))
  const cont=await call(null,{},'/continue','GET',true)
  assert.match(cont.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/)
  assert.ok(!(await cont.text()).includes(password))
  const redeemWith=origin=>call({ticket},{Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'},'/redeem','POST',true)
  assert.equal((await redeemWith('https://other.invalid')).status,404)
  const target=new URL((await (await redeemWith(base)).json()).url)
  assert.equal(target.origin,'https://client.onetwomarket.org')
  assert.equal(target.search,'')
  assert.equal(new URLSearchParams(target.hash.split('?')[1]).get('password'),password)
  assert.equal((await redeemWith(base)).status,404)
  assert.equal(deliveries(),1)
  assert.equal(status().totals.created,1)
  assert.throws(()=>wire(c,lead,'other.invalid'))
})
test('Parallel submission, duplicate email, duplicate phone and uncertain outcome each avoid a second outbound call',async t=>{
  const {call,deliveries,status}=setup(t,'live',async()=>{throw Error('timeout')})
  const lead=testLead()
  const first=await Promise.all([call(lead),call(lead)])
  assert.deepEqual(first.map(r=>r.status).sort(),[409,502])
  for(const dup of [{sub:randomUUID(),phone:'+15005550006',email:lead.email.toUpperCase()},{sub:randomUUID(),email:'another@example.test',phone:'+447700900123'}]){
    assert.equal((await call({...lead,...dup})).status,409)
  }
  assert.equal(deliveries(),1)
  assert.equal(status().totals.review,1)
})
test('Invalid fields, server address, oversized body and template placeholders fail before egress',async t=>{
  const {call,c,deliveries}=setup(t)
  for(const patch of [{phone:'1234'},{userip:c.ip},{userip:'10.0.1.1'},{userip:'::1'},{userip:'n/a'},{email:'invalid'},
    {MPC_1:'XX'},{lg:'de'},{firstname:'{{aio.visit.fields.first_name}}'},{sub:'{click}'},{firstname:'A'.repeat(301)},{ai:'0'},{extra:'A'.repeat(13000)}]){
    assert.equal((await call({...testLead(),...patch})).status,400)
  }
  assert.equal(deliveries(),0)
})
test('Approval, unknown results and rejected leads cannot be confused with a successful login',async t=>{
  for(const [code,fields,expected,label] of [[201,{id:5,source:'affiliate'},202,'awaiting_approval'],[201,{},502,'review_required'],[403,{password:'hidden'},502,'review_required'],[400,{error:'duplicate'},400,'rejected'],[500,{},502,'review_required'],[302,{},502,'review_required'],[201,{id:'6',loginToken:'private'},200,'created']]){
    const {call,deliveries}=setup(t,'live',async()=>Response.json(fields,{status:code}))
    const lead=testLead(),r=await call(lead),out=await r.json()
    assert.equal(r.status,expected)
    assert.equal(out.code,label)
    assert.ok(!out.data&&!JSON.stringify(out).includes('private'))
    assert.equal((await call(lead)).status,409)
    assert.equal(deliveries(),1)
  }
})
test('Expired one-time links are removed without touching receipts',async t=>{
  const {call,store,db}=setup(t,'live',async()=>Response.json({id:42,email:'synthetic@example.test',password:'fake'},{status:201}))
  await call(testLead())
  db.prepare('UPDATE once_only SET expires=0').run()
  await expire(store)
  assert.equal(db.prepare('select count(*) n from once_only').get().n,0)
  assert.equal(db.prepare('select count(*) n from receipt').get().n,1)
})
test('201 JSON parsed across fragmented HTTP frames without forwarding arbitrary headers',async()=>{
  for(const kind of ['Content-Length: 2\r\n\r\n{}','Transfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n0\r\n\r\n']){
    const b=Buffer.from('HTTP/1.1 201 Created\r\nSet-Cookie: x=1\r\nContent-Type: application/json\r\n'+kind)
    const decode=framing()
    assert.equal(decode([b.subarray(0,17)],17),undefined)
    const r=decode([b],b.length)
    assert.equal(r.status,201)
    assert.equal(r.headers.get('set-cookie'),null)
    assert.deepEqual(await r.json(),{})
  }
})
