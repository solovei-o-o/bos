import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID as uid} from 'node:crypto'
import {fixture,credentials} from './harness.mjs'

const work='/api/bos/finance-work',book='/api/bos/finance',requests='/api/team/finance',ap='/api/team/payables',records='/api/bos/finance-records'
const day=new Date().toISOString().slice(0,10)
const entry=(action,fields)=>({action,requestId:uid(),currency:'USD',day,ref:uid(),...fields})
async function setup(t){
  const calls=[]
  const f=await fixture({bindings:{...credentials(),BOS_FLEXCARD_KEY:uid()},outboundService:async req=>{
    calls.push([req.method,new URL(req.url).pathname])
    return Response.json({count:2,results:[{id:1,daily_limit:'10'},{id:2,daily_limit:'20'}]})
  }})
  t.after(f.close)
  await f.all()
  const a=await f.join('assistant')
  f.bindings.BOS_WORKSPACE_ASSISTANT_ID=a.id
  await f.pin()
  return {...f,a,calls,send:(path,body,status)=>f.request('assistant',path,body,status)}
}

test('Requests and AP record the assistant as reviewer and maker, never approve their own request',async t=>{
  const {request,send,act,a,calls}=await setup(t)
  const expense={title:'Synthetic private text',amount:'38',currency:'USD',category:'media',due:day}
  await act('buyer','cost',expense)
  await act('assistant','cost',{...expense,title:'Mine'})
  const rows=(await send(requests)).rows
  const other=rows.find(r=>!r.mine),mine=rows.find(r=>r.mine)
  const approve=r=>({action:'decide',id:r.id,state:'approved',revision:r.revision})
  assert.equal(mine.review,false)
  assert.equal(other.review,true)
  assert.doesNotMatch(JSON.stringify(rows),/Synthetic private/)
  await send(requests,approve(mine),409)
  const revise={action:'revise',id:mine.id,category:mine.category,currency:'USD',amount:'50',purpose:'Updated',due:day,revision:1}
  await send(requests,{...revise,id:other.id},409)
  await send(requests,revise)
  await send(requests,revise,409)
  await send(requests,approve(other))
  const saved=(await request('owner',requests)).rows.find(r=>r.id===other.id)
  assert.equal(saved.reviewerName,a.name)
  assert.equal(saved.state,'approved')
  const item=ap+'?item='+other.id
  const current=await send(item)
  assert.equal(current.canFile,true)
  const bill={vendor:'Synthetic',invoice:'INV-123',order:'PO-123',issued:day,received:day,receipt:'R-123',invoiceAmount:'38',
    receivedAmount:'38',currency:'USD',beneficiary:'PRIVATE bank',costCenter:'Sales',invoiceFile:null,receiptFile:null,memo:'Example'}
  await send(ap,{action:'submit',id:other.id,askRevision:saved.revision,revision:0,nonce:uid(),bill})
  const filed=await send(item)
  assert.equal(filed.invoice.maker.key,a.id)
  assert.equal(filed.invoice.beneficiary,'')
  assert.equal(filed.canDecide,false)
  assert.equal(filed.stage,'hold')
  await send(ap,{action:'accept',id:other.id,revision:1,askRevision:saved.revision,nonce:uid(),confirmed:true,booked:day},403)
  assert.deepEqual(calls,[])
})

test('Ledger approval and internal payment posting keep authorship and never contact a payment provider',async t=>{
  const {request,send,calls}=await setup(t)
  const owner=b=>request('owner',book,b)
  const bank=await owner(entry('account',{peer:'PRIVATE bank',node:'core',amount:100000}))
  const bill=await send(work,entry('bill',{peer:'Vendor',node:'core',due:day,amount:5500}))
  const order=entry('settle',{target:bill.id,account:bank.id,due:day,amount:3000})
  const mine=await send(work,order)
  const approve=target=>({action:'approve',target,currency:'USD',day,requestId:uid()})
  await send(work,approve(mine.id),403)
  await send(work,entry('paid',{target:mine.id}),409)
  const other=await owner(entry('settle',{target:bill.id,account:bank.id,due:day,amount:2500}))
  await send(work,approve(other.id))
  const paid=entry('paid',{target:other.id})
  await send(work,paid)
  await send(work,paid)
  await send(work,entry('paid',{target:other.id}),409)
  const actual=await request('owner',book)
  assert.equal(actual.balance.cash,97500)
  const history=actual.journal.items.filter(r=>r.target===other.id&&['paid','approve'].includes(r.kind))
  assert.equal(history.length,2)
  assert.ok(history.every(r=>r.role==='worker'&&r.author))
  assert.doesNotMatch(JSON.stringify(await send(work)),/PRIVATE bank/)
  for(const action of ['account','limit','publish','send','withdraw'])await send(work,entry(action,{}),403)
  assert.deepEqual(calls,[])
})

test('Finance edits require the same current seat and a current FlexCard grant',async t=>{
  const {send,request,bindings,restart,calls,a,act}=await setup(t)
  const path='/api/bos/flexcard',cards=await request('owner',path)
  const [yes,no]=cards.rows.map(r=>r.ref)
  await request('owner',path,{ref:yes,share:true,revision:cards.revision})
  calls.length=0
  const card={kind:'card',id:yes,revision:0,data:{category:'media'}}
  await send(records,{...card,id:no},403)
  await send(records,{...card,data:{category:'media',otp:'PRIVATE'}},422)
  await send(records,card)
  await send(records,card,409)
  assert.equal((await send(records+'?card='+yes)).data.category,'media')
  const catalog=await send(records)
  const report={kind:'report',id:uid(),revision:0,data:{from:day,to:day,topupDay:day,topupMinor:5000,feeMinor:0,setupMinor:0,
    fundingId:catalog.funding[0].id,timeZone:'America/Los_Angeles',lines:[]}}
  await send(records,report)
  await send(records,{...report,revision:1,data:{...report.data,topupMinor:6000}})
  assert.equal((await send(records)).rows[0].data.topupMinor,6000)
  assert.deepEqual(calls,[])
  const revision=(await request('owner',path)).revision
  await request('owner',path,{revision,ref:yes,share:false})
  await send(records,{...card,revision:1},403)
  await send(records+'?card='+yes,null,403)
  const bill=entry('bill',{peer:'Test',due:day,node:'core',amount:100})
  for(const [url,b] of [[work,bill],[records,report],[records,card]])await request('buyer',url,b,403)
  delete bindings.BOS_WORKSPACE_ASSISTANT_ID
  await restart()
  await send(work,bill,403)
  await send(records,report,403)
  await send(ap,null,403)
  bindings.BOS_WORKSPACE_ASSISTANT_ID=a.id
  await restart()
  await act('owner','revoke',{id:a.id})
  await send(work,bill,403)
  await send(records,report,403)
})

test('AP evidence is internal, cannot be verified by its author and remains private to other seats',async t=>{
  const {request,send,act,a,calls,call}=await setup(t)
  await act('buyer','cost',{title:'Example',amount:'38',currency:'USD',category:'media',due:day})
  const {id,revision}= (await send(requests)).rows[0]
  await send(requests,{action:'decide',id,revision,state:'approved'})
  const url=ap+'?item='+id,document='/api/team/ap-document'
  const file=async(person,kind)=>{
    const data=Buffer.from('%PDF-1.4\nSynthetic '+kind+'\n%%EOF').toString('base64')
    return (await request(person,document,{request:id,id:uid(),kind,name:kind+'.pdf',type:'application/pdf',data})).id
  }
  const invoiceFile=await file('finance','invoice'),receiptFile=await file('finance','receipt')
  const askRevision=revision+1
  const step=(person,action,revision,values,status)=>request(person,ap,{action,revision,askRevision,id,nonce:uid(),...values},status)
  await step('finance','submit',0,{bill:{vendor:'PRIVATE',invoice:'INV-451',order:'PO-123',issued:day,received:day,receipt:'R-123',
    invoiceAmount:'38',receivedAmount:'38',currency:'USD',beneficiary:'PRIVATE bank',costCenter:'Sales',invoiceFile,receiptFile,memo:'PRIVATE'}})
  const before=await send(url)
  assert.equal(before.canDecide,true)
  assert.doesNotMatch(JSON.stringify(before),/PRIVATE/)
  assert.deepEqual(before.documents,[])
  assert.ok([403,404].includes((await call('assistant',document+'?request='+id+'&id='+invoiceFile)).status))
  await step('assistant','accept',1,{confirmed:true,booked:day})
  const payment=await file('assistant','payment')
  await step('assistant','attach',2,{proof:{method:'bank',day,amount:'38',currency:'USD',reference:'Receipt 42',beneficiary:'PRIVATE bank',file:payment}})
  const pending=await send(url)
  assert.equal(pending.stage,'verify')
  assert.equal(pending.canVerify,false)
  await step('assistant','confirm',3,{confirmed:true},403)
  await step('owner','confirm',3,{confirmed:true})
  const saved=await request('owner',url)
  assert.equal(saved.invoice.submittedBy.key,a.id)
  assert.equal(saved.stage,'settled')
  assert.deepEqual(calls,[])
})

test('Ad reports reconcile a published version without delegating publication or buyer access',async t=>{
  const {request,send}=await setup(t)
  const fundingId=uid(),reportId=uid(),prefix='/api/leadgen/buying/'
  await request('buyer',prefix+'finance?channel=meta',{action:'createFunding',id:fundingId,name:'Synthetic funding'},201)
  const date=new Date(Date.now()-86400000).toISOString().slice(0,10)
  const path=prefix+'traffic-reports?channel=meta'
  const draft={action:'draft',reportId,expectedId:null,requestId:uid(),data:{from:date,to:date,topupDay:date,
    timeZone:'America/Los_Angeles',fundingId,topupMinor:5000,feeMinor:0,setupMinor:0,lines:[]}}
  await request('buyer',path,draft)
  const publish={action:'publish',reportId,expectedId:draft.requestId,requestId:uid()}
  await request('buyer',path,publish)
  const view='/api/bos/finance-overview?view=published&month='+date.slice(0,7)
  const [row]=(await send(view)).rows
  assert.equal(row.reportId,reportId)
  assert.equal(row.reviewed,0)
  const review={action:'review',reportId,expectedId:row.eventId,requestId:uid()}
  await send(records,{...review,action:'publish'},422)
  await send(records,review)
  assert.equal((await send(view)).rows[0].reviewed,1)
  await send(path,draft,403)
})
