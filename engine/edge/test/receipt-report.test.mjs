import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {receiptReview,reconcile} from '../receipt-report.mjs'
const visit=randomUUID(),campaign='12345',office='qa',received=1700000000000
const profile={campaign,office,key:'synthetic-key',password:'synthetic-pass',archive:[
  {visitHash:createHash('sha256').update(visit).digest('hex'),source:'test',received:received/1000,http:200,code:'404',reason:'brand'}]}
const secret=JSON.stringify(profile)
const data=leads=>({ret_valid:true,ret_code:'200',ret_message:{leads}})
const matchStatus=(...args)=>reconcile(...args).state
const hit={status:'Calling',clickid:visit,leadid:'Synthetic',email:'qa@example.test'}
const read=async op=>op.action==='lead'?{lead:{subSourceId:visit}}:{
  partners:[{key:'qa',label:'Dr Tracker '+campaign}],rows:[{visit:'row',target:'qa',campaign:'test',received}]}
const action={action:'lead',visit:'row'}
test('Status lookup only releases a scoped match, never a registration or personal data',()=>{
  assert.equal(matchStatus(data([hit]),visit,campaign),'matched')
  assert.equal(matchStatus(data([{...hit,clickid:randomUUID()}]),visit,campaign),'missing')
  for(const entry of [{...hit,leadid:'different'},{...hit,leadid:null},{...hit,campaignid:42}]){
    assert.equal(matchStatus(data([hit,entry]),visit,campaign),'ambiguous')
  }
  for(const r of [{...data([]),ret_code:404},{...data([]),ret_valid:false},{...data([]),ret_message:{}}]){
    assert.throws(()=>matchStatus(r,visit,campaign))
  }
})
test('Concurrent owner reads make a single date-only report request and isolate archived outcomes',async()=>{
  let sends=0,request
  const review=receiptReview(async(url,init)=>{sends++;request={url,init};return Response.json(data([hit]))})
  const [a,b]=await Promise.all([review(action,read,secret,office),review(action,read,secret,office)])
  assert.equal(sends,1);assert.deepEqual(a,b)
  assert.equal(request.url,'https://tracker.rekwork.work/repost.php?act=get_leads_status')
  assert.equal(request.init.redirect,'manual')
  assert.deepEqual([...request.init.body.keys()],['ApiKey','ApiPassword','DateFrom','DateTo','Grouped'])
  assert.equal(request.init.body.get('DateFrom'),'2023-11-13 00:00:00')
  assert.equal(a.report.state,'matched')
  assert.equal(a.report.status,'Calling')
  assert.deepEqual(reconcile(data([hit,{...hit,status:'Closed'}]),visit,campaign),{state:'ambiguous'})
  assert.equal(reconcile(data([{...hit,status:'qa@example.test'}]),visit,campaign).status,undefined)
  assert.equal(a.report.archive.reason,'brand')
  assert.doesNotMatch(JSON.stringify(a.report),/Synthetic|@|synthetic-key/)
  const wrong=JSON.stringify({...profile,archive:[{...profile.archive[0],source:'different'}]})
  assert.equal((await review(action,read,wrong,office)).report.archive,undefined)
  await review({action:'overview'},read,secret,office)
  await review(action,read,secret,'another')
  await review({...action,visit:'other'},read,secret,office)
  await review(action,read,JSON.stringify({...profile,campaign:'67890'}),office)
  assert.equal(sends,1)
})
test('Empty reports, errors and timeouts are distinct, and the original receipt stays available',async()=>{
  for(const [request,state] of [
    [async()=>Response.json(data([])),'missing'],
    [async()=>Response.json({...data([]),ret_valid:false}),'unavailable'],
    [async()=>Response.redirect('https://other.invalid/',307),'unavailable'],
    [async()=>new Response('no',{status:503}),'unavailable'],
    [async()=>{throw Error('offline')},'unavailable']]){
    const response=await receiptReview(request)(action,read,secret,office)
    assert.equal(response.report.state,state)
    assert.equal(response.report.archive.code,'404')
  }
})
