import {workerOrigin} from '../../tools/worker-origin.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {accept,bind,createInbox,intakeConfig,normalizeInbound,receiptInfo,receive} from './intake.mjs'
import {registration,registrationResult,registrationReceipt,readRejection,reportRequest,matchingRows} from './doctor.mjs'
import {decrypt} from './envelope.mjs'

const random=()=>randomBytes(32).toString('hex')
const sha=s=>createHash('sha256').update(s).digest('hex')
const synthetic=()=>({ai:'1',ci:1,gi:'17234',lg:'EN-gb',firstname:'Synthetic',lastname:'O’Example',
  userip:'192.0.2.21',sub:randomUUID(),email:'example@example.test',phone:'00 44 7700 900123',
  MPC_1:'gb',MPC_2:randomUUID(),MPC_3:randomUUID(),password:'do-not-persist',ApiKey:'DO NOT SEND',redirect:'https://test.invalid'})
const base=workerOrigin('stub-connector','example'),path='/api/signup/procform'
function lab(t){
  const api=random(),pw=random()
  const c={origin:base,officeOrigin:'https://studio.example',office:random(),company:'Studio',label:'Dr Tracker',
    campaign:'17234',ip:'192.0.2.5',privacy:random(),seal:random(),apiHash:sha(api),passHash:sha(pw),mode:'inbox',destinationId:'002'}
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  let syncs=0
  const storage={sql:{exec(q,...params){const rows=db.prepare(q).all(...params);return {toArray:()=>rows}}},sync:async()=>{syncs++}}
  createInbox(storage.sql)
  const headers={'Content-Type':'application/json','x-trackbox-username':'aio-17234','x-api-key':api,'x-trackbox-password':pw}
  const object=()=>({receive(x){assert.ok(!x.password&&!x.ApiKey&&!x.redirect);return receive(storage,c,x)}})
  const post=(x,changes={},p=path,method='POST',service=object)=>accept(new Request(base+p,{headers:{...headers,...changes},method,
    body:method!=='POST'?undefined:typeof x==='string'?x:JSON.stringify(x)}),{BOS_INBOX:JSON.stringify(c)},service)
  const rows=()=>db.prepare('SELECT * FROM inbox').all()
  return {c,post,rows,stats:()=>receiptInfo(storage.sql,c),syncs:()=>syncs}
}
test('Only authenticated AIO input for the selected campaign can be staged',async t=>{
  const {c,post,rows}=lab(t),x=synthetic()
  for(const delta of [{mode:'live'},{mode:'test'},{mode:'off'},{seal:c.privacy},{office:''},{campaign:'0'},{destinationId:'direct'}]){
    assert.throws(()=>intakeConfig({BOS_INBOX:JSON.stringify({...c,...delta})}))
  }
  for(const extra of [{'x-trackbox-username':'aio-en'},{'x-api-key':random()},{'x-trackbox-password':random()},{Origin:base},{Authorization:'key'},
    {Cookie:'x'},{'Sec-Fetch-Site':'same-origin'},{'Content-Type':'text/plain'}])assert.equal((await post(x,extra)).status,404)
  for(const p of ['/','/info','/read','/continue','/redeem','/deliver',path+'?retry=1',path+'/'])assert.equal((await post(x,{},p)).status,404)
  for(const method of ['GET','OPTIONS','PUT'])assert.equal((await post(x,{},path,method)).status,404)
  c.destinationId=null
  assert.equal((await post(x)).status,423)
  c.destinationId='002'
  for(const delta of [{gi:'1'},{ci:0},{ai:[]},{gi:['17234']},{lg:'English'},{lg:'{{aio.visit.language_code}}'},{sub:'id'},
    {userip:c.ip},{userip:'127.0.0.1'},{MPC_1:'00'},{MPC_2:'?email='},{email:'@email'},{phone:'002'},{lastname:'<p>'},{firstname:''}]){
    assert.equal((await post({...x,...delta})).status,400)
  }
  for(const x of ['invalid',null,[],{large:'x'.repeat(12290)}])assert.equal((await post(x)).status,400)
  assert.equal((await post(x,{},path,'POST',()=>({receive(){throw Error('offline')}}))).status,503)
  assert.deepEqual(rows(),[])
})
test('Concurrent retries persist one encrypted row, never a password, supplier key or fake conversion',async t=>{
  const {c,post,rows,stats,syncs}=lab(t),x=synthetic()
  const result=await Promise.all(Array.from({length:16},()=>post(x)))
  for(const r of result){
    assert.equal(r.status,202)
    assert.match(r.headers.get('cache-control'),/no-store/)
    assert.equal(r.headers.get('location'),null)
    assert.deepEqual(await r.json(),{status:false,code:'received_internally'})
  }
  assert.equal(syncs(),16)
  assert.equal(rows().length,1)
  const stored=rows()[0]
  assert.equal(stats().totals.received,1)
  assert.ok(stats().totals.lastReceived>0)
  for(const value of [x.email,x.sub,x.userip,x.MPC_2,x.MPC_3,'+447700900123',x.firstname,x.password,x.ApiKey,x.redirect]){
    assert.ok(!JSON.stringify(stored).includes(value))
    assert.ok(!JSON.stringify(stats()).includes(value))
  }
  const doc=JSON.parse(decrypt(c.seal,bind(c,stored.visit),stored.sealed))
  assert.deepEqual(doc,{firstName:x.firstname,lastName:x.lastname,email:x.email,phone:'+447700900123',country:'GB',clientIp:x.userip,
    subSourceId:x.sub,utmCampaign:x.MPC_2,sourceId:x.MPC_3,language:'en'})
  for(const p of [{office:random()},{campaign:'1'},{destinationId:'003'}]){
    assert.throws(()=>decrypt(c.seal,bind({...c,...p},stored.visit),stored.sealed))
  }
  assert.throws(()=>decrypt(random(),bind(c,stored.visit),stored.sealed))
  assert.equal(normalizeInbound({...x,lg:'uk'},c).payload.language,'uk')
})
test('QA-only comments survive encrypted storage and retries, never the public summary',async t=>{
  const {c,post,rows,stats}=lab(t)
  c.central=true
  c.officeOrigin='https://studio.example.test'
  const note='Перевірка 42\n<em>QA</em> 🌍'
  const x={...synthetic(),comments:'  '+note.replace('\n','\r\n')+' ',answers:['not a comment']}
  for(const comment of [42,{},['invalid'],'a\0b','x'.repeat(1001),'conflicting']){
    assert.equal((await post({...x,comment})).status,400)
  }
  assert.equal(rows().length,0)
  assert.equal((await post(x)).status,202)
  assert.equal((await post({...x,comments:undefined,comment:note})).status,202)
  assert.equal((await post({...x,comments:'changed'})).status,409)
  assert.equal(rows().length,1)
  const [stored]=rows()
  assert.ok(!JSON.stringify([stored,stats()]).includes('Перевірка'))
  const doc=JSON.parse(decrypt(c.seal,bind(c,stored.visit),stored.sealed))
  assert.equal(doc.comment,note)
  assert.equal(doc.answers,undefined)
  assert.equal(normalizeInbound({...x,comments:'  '},c).payload.comment,undefined)
  assert.equal(normalizeInbound(x,{...c,central:false}).payload.comment,undefined)
  assert.equal(normalizeInbound(x,{...c,officeOrigin:'https://studio.example'}).payload.comment,undefined)
  assert.equal(normalizeInbound({...x,email:'qa@example.org'},c).payload.comment,undefined)
})
test('Different data cannot replace an existing visit or replay the same contact as a new lead',async t=>{
  const {post,rows,stats}=lab(t),x=synthetic()
  await post(x)
  const first=rows()
  for(const delta of [{lg:'nl'},{sub:randomUUID(),phone:'+447700900222'},{sub:randomUUID(),email:'other@example.test'},
    {phone:'+447700900222',email:'other@example.test'}]){
    assert.equal((await post({...x,...delta})).status,409)
    assert.deepEqual(rows(),first)
  }
  assert.equal((await post({...x,email:x.email.toUpperCase(),phone:'+447700900123',lg:'en'})).status,202)
  assert.deepEqual(rows(),first)
  assert.equal((await post({...synthetic(),phone:'+447700900222',email:'other@example.test'})).status,202)
  assert.equal(stats().totals.received,2)
})

test('The staged Dr Tracker packet comes from one approved, authenticated receipt, without any real delivery',async t=>{
  const {post,rows,c}=lab(t)
  const x={...synthetic(),email:'name+qa@example.test',gi:17234,lg:'uk-UA',firstname:'Синтетичний',lastname:'Д’Арк',
    CampaignID:123,PhoneNumber:'+000',P1:'ignore',IP:'127.0.0.1',Password:'unsafe'}
  await post(x)
  const [r]=rows()
  const profile={campaign:c.campaign,office:c.office,destinationId:c.destinationId,origin:'https://test.invalid',
    apiKey:'SYNTHETIC+/==',password:'test+&='}
  for(const other of [{campaign:'123'},{office:random()},{destinationId:'0023'},{origin:'https://test.invalid/override'},
    {origin:'https://test.invalid@other.invalid'},{origin:'http://test.invalid'},{password:''}]){
    assert.throws(()=>registration(r,c,{...profile,...other},r.stamp))
  }
  assert.throws(()=>registration(r,c,profile))
  assert.throws(()=>registration({...r,sealed:'bad'},c,profile,r.stamp))
  assert.throws(()=>registration({...r,phone:random()},c,profile,r.stamp))
  const req=registration(r,c,profile,r.stamp)
  assert.equal(req.method,'POST')
  assert.equal(req.redirect,'error')
  assert.equal(req.url,'https://test.invalid/repost.php?act=register')
  assert.equal(req.headers['Content-Type'],'application/x-www-form-urlencoded')
  assert.ok(req.body.includes('PhoneNumber=%2B44'))
  assert.deepEqual(Object.fromEntries(new URLSearchParams(req.body)),{
    ApiKey:profile.apiKey,ApiPassword:profile.password,CampaignID:'17234',ClickID:x.sub,FirstName:x.firstname,LastName:x.lastname,
    Email:x.email,PhoneNumber:'+447700900123',Language:'uk',IP:x.userip,SubSource:x.MPC_3,P1:x.MPC_2,P2:'GB'})
  assert.deepEqual(rows(),[r])
})
test('A provider URL is not an acknowledgement, particularly on a returned failure',()=>{
  const visit=randomUUID(),id='Synthetic^15$Ua'
  const reply={leadid:id,clickid:visit,url:'https://unknown.example/ignore',ret_code:'200'}
  for(const result of ['200',201]){
    assert.deepEqual(registrationResult(200,{...reply,ret_code:result},visit),{state:'registered',id})
    assert.deepEqual(registrationResult(201,{...reply,ret_code:result,clickid:''},visit),{state:'registered',id})
  }
  for(const delta of [{ret_valid:false},{ret_valid:'false'},{clickid:randomUUID()},{leadid:null},{ret_code:500},{leadid:' '}])
    assert.deepEqual(registrationResult(200,{...reply,...delta},visit),{state:'review'})
  assert.deepEqual(registrationResult(200,{...reply,ret_valid:false,ret_code:'404'},visit),{state:'rejected',code:'404',reason:'unclassified'})
  assert.deepEqual(registrationResult(503,reply,visit),{state:'review'})
  assert.deepEqual(registrationResult(401,reply,visit),{state:'unauthorized'})
})
test('Rejects retain private detail without exposing it through the operational summary',()=>{
  const visit=randomUUID(),c={audit:random(),office:'office',campaign:'17234'}
  const body={ret_valid:false,ret_code:404,clickid:visit,ret_message:'ERROR! NO MORE FALLBACKS AVAILABLE'}
  const {summary}=registrationReceipt(200,body,visit,c)
  assert.deepEqual(summary,{state:'rejected',code:'404',reason:'no more fallbacks available'})
  const result=registrationReceipt(200,{...body,ret_message:'Rejected sample@example.test\nhttps://some.example/secret'},visit,c)
  assert.equal(result.summary.reason,'unclassified')
  assert.doesNotMatch(JSON.stringify(result),/Rejected|sample|secret|example/)
  assert.equal(readRejection(result.envelope,c,visit),'Rejected sample@example.test [url]')
  assert.throws(()=>readRejection(result.envelope,c,randomUUID()))
  assert.throws(()=>readRejection(result.envelope,{...c,campaign:'123'},visit))
  assert.throws(()=>readRejection(result.envelope,{...c,audit:random()},visit))
  assert.deepEqual(registrationReceipt(200,body,randomUUID(),c),{summary:{state:'review'}})
  assert.deepEqual(registrationReceipt(500,body,visit,c),{summary:{state:'review'}})
})
test('Status and deposit reconciliation is scoped to confirmed receipts, independent of email and URLs',()=>{
  const id='A08^test$11',visit=randomUUID(),known=new Map([[id,visit]])
  const partner={origin:'https://partner.invalid',apiKey:'synthetic',password:'synthetic'}
  const from='2026-01-01 00:00:00',to='2026-01-02 23:59:59'
  const row={leadid:id,clickid:visit,email:'ignored@example.test',url:'https://test.invalid',status:'Calling',registration_date:from,date_deposited:to,amount:'0'}
  const rows=[row,{...row,leadid:'unregistered'},{...row,clickid:'wrong'},{...row,amount:'1e9',registration_date:'not a date'}]
  const result={ret_valid:true,ret_code:200,ret_message:{leads:rows,deposits:rows}}
  for(const action of ['get_leads_status','get_depositors']){
    const packet=reportRequest(partner,action,from,to)
    assert.equal(packet.url,partner.origin+'/repost.php?act='+action)
    assert.equal(new URLSearchParams(packet.body).get('Grouped'),'0')
    assert.throws(()=>reportRequest(partner,action,from,'2026-05-01 00:00:00'))
    assert.throws(()=>reportRequest(partner,action,from,'2026-02-31 00:00:00'))
    assert.throws(()=>reportRequest(partner,action,to,from))
    assert.throws(()=>matchingRows(action,200,{...result,ret_valid:false},known))
    assert.deepEqual(matchingRows(action,200,{...result,ret_message:[]},known),[])
    assert.throws(()=>matchingRows(action,200,{...result,ret_message:[{}]},known))
  }
  assert.throws(()=>reportRequest(partner,'register',from,to))
  assert.deepEqual(matchingRows('get_leads_status',200,result,known),[{id,status:'Calling',at:from}])
  assert.deepEqual(matchingRows('get_depositors',200,result,known),[{id,amount:'0',at:to}])
})

test('Keep the documented failure category without echoing personal data or redirects',async()=>{
  const {rejectionSummary}=await import('./doctor.mjs')
  assert.equal(rejectionSummary({ret_message:'ERROR! NO MORE FALLBACKS AVAILABLE'}),'no more fallbacks available')
  assert.equal(rejectionSummary({ret_message:'No brand found'}),'no brand found')
  for(const s of ['Invalid email: person@example.com','<img>','Invalid phone +12025550123','https://invalid',[],undefined]){
    assert.equal(rejectionSummary({ret_message:s}),'unclassified')
  }
})
