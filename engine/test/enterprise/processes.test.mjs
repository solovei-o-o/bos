import test from 'node:test'
import {assert,graph,office,id,spec,sample} from './fixture.mjs'
import {transition} from './period.mjs'
import {organizationTemplate} from '../../../app/lib/enterprise/organization.ts'

const today=new Date().toISOString().slice(0,10),m=today.slice(0,7)
const value={currency:'USD',amount:13000}
async function flow(t){
  const desk=await office(t)
  const {get,post,release,finance,owner,card,member,a}=desk
  const head=await member('affiliate','TestUser')
  const writer=await member('finance','Alex')
  const {unit,profit}=await desk.seed()
  const party=await card('party','ACME'),project=await card('project','SAAS',profit)
  const service=await card('service','DEV')
  const data={...value,center:profit,project},invoice={...data,due:today,party,service}
  const account=(await finance(owner,{action:'account',node:'core',peer:'Main account · TEST',amount:90000})).id
  const start=async(cycle,inputs,p=owner,def=null)=>{
    const d=def??await release(spec(cycle))
    const b={design:d.id,version:1,subject:'TEST · '+cycle,inputs,code:'T-'+id().slice(0,8)}
    const {id:run}=await post('begin',b,p)
    const read=(person=owner,status=200)=>get('?view=run&id='+run,person,status)
    const move=async(person=owner,args={},status=200)=>{
      const state=await read()
      const op=state.next?.op
      const params={id:run,revision:state.revision,decision:'next',note:'TEST '+op,evidence:'TEST '+op+' '+run.slice(0,8),
        actual:['delivery','bill','receipt'].includes(op)?inputs.amount:null,
        account:['receipt','order'].includes(op)?account:null,...args}
      return post('advance',params,person,status)
    }
    return {read,move,run,b}
  }
  const stat=()=>get('?view=ledger&month='+m+'&currency=USD')
  return {...desk,head,writer,unit,account,profit,stat,start,data,invoice}
}
test('ERP · requisition, three way match, bill, rejection, retry, payment and balanced GL, no external transfer',async t=>{
  const {start,invoice,head,writer,owner,stat,post,a,get,finance,account}=await flow(t)
  const {read,move,run}=await start('purchase',invoice,head)
  const changed=id()
  const first=await move(head,{requestId:changed})
  assert.equal(first.revision,2)
  await move(head,{},403) // request and approval are distinct
  await move(owner)
  await move(writer,{actual:invoice.amount-1},409)
  await move(writer)
  await move(writer,{actual:invoice.amount+1},409)
  assert.equal(a.db.prepare("SELECT count(*) n FROM bos_fin_events WHERE kind='bill'").get().n,0)
  await move(writer)
  const bill=(await read()).results.bill.event
  await finance(writer,{action:'settle',account,target:bill,amount:invoice.amount,due:today},409)
  await post('cancel',{id:run,revision:5,note:'TEST'},owner,409)
  await move(writer)
  const order=(await read()).results.order.event
  await finance(owner,{action:'approve',target:order},409)
  await move(writer,{},403)
  await move(owner,{decision:'decline'})
  assert.equal((await read()).next.op,'order')
  await move(writer);await move(owner)
  const replayId=id(),rev=(await read()).revision
  await move(owner,{},403)
  const b={requestId:replayId,id:run,revision:rev,decision:'next',note:'TEST',evidence:'REF-01',actual:null,account:null}
  const [a1,a2]=await Promise.all([post('advance',b,writer),post('advance',b,writer)])
  assert.equal(+!!a1.replayed + +!!a2.replayed,1)
  await post('advance',{...b,note:'changed'},writer,409)
  assert.equal((await read()).state,'completed')
  assert.equal((await read(head)).steps.at(-1).evidence,'')
  assert.equal((await get('?view=pipeline&filter=completed')).totals.completed,1)
  assert.equal(a.db.prepare("SELECT count(*) n FROM bos_fin_events WHERE kind='paid'").get().n,1)
  assert.equal((await stat()).statement.profit,-invoice.amount)
  assert.equal((await stat()).statement.balanced,true)
  assert.equal(a.db.prepare('SELECT remaining FROM bos_fin_open WHERE id=?').get(bill).remaining,0)
})
test('ERP · prospect to settlement and per-project realized result',async t=>{
  const {start,data,invoice,head,writer,owner,stat}=await flow(t)
  const sale=await start('lead',{...invoice,lead:null},head)
  await sale.move(head);await sale.move(owner);await sale.move(writer)
  await sale.move(writer,{actual:55},409)
  await sale.move(writer)
  assert.equal((await stat()).statement.revenue,invoice.amount)
  const project=await start('project',{...data,cost:3000},head)
  await project.move(head);await project.move(owner);await project.move(head);await project.move(writer)
  const result=(await project.read()).results.profit
  assert.deepEqual(result,{revenue:13000,cost:0,cash:13000,profit:13000,variance:3000})
})
test('ERP · record to report cannot pass until native AP close and endorsement',async t=>{
  const {start,data,writer,owner,a,head}=await flow(t)
  const input={...data,day:today,month:m,lines:[
    {code:'depreciation',debit:data.amount,credit:0},{code:'contra',debit:0,credit:data.amount}]}
  const {move,read}=await start('books',input,writer)
  await read(head,403)
  await move(writer);await move(owner)
  await move(writer,{},409)
  await transition(a,writer,m,'lock')
  await move(writer);await move(owner,{},409)
  await transition(a,owner,m,'endorse')
  await move(owner)
  assert.equal((await read()).results.report.profit,-data.amount)
})
test('ERP · source-traceable forecast, plan decision and actuals do not double count',async t=>{
  const {start,data,writer,owner,stat,get,a}=await flow(t)
  const input={...data,month:m,growth:1500,cost:350,project:null}
  const {move,read}=await start('forecast',input,writer)
  await move(writer);await move(writer);await move(owner)
  const out=await read()
  assert.equal(out.results.predict.points.length,3)
  assert.equal(out.results.predict.observations,0)
  assert.equal(out.results.adopt.revision,1)
  const {plans,statement}=await stat()
  assert.equal(plans[0].variance,-12650)
  assert.equal(statement.revenue,0)
  assert.equal(a.db.prepare("SELECT count(*) n FROM lg_core_budget_versions WHERE status='approved' AND plan_id=?").get(out.results.adopt.plan).n,1)
})
test('ERP · HR lifecycle does not silently provision accounts and requires actual offboarding',async t=>{
  const {get,post,unit,start,card,release,head,owner,a}=await flow(t)
  const employee=await card('employee','ALEX',unit)
  const org=organizationTemplate('Company · TEST',['HR','Ops'])
  org.roles[0].members=[head.member];org.roles[0].grants=['hire']
  await release(org)
  const {move,read}=await start('people',{...value,amount:0,employee,position:'Analyst · TEST'},head)
  await move(head);await move(owner);await move(head)
  const row=(await get('?view=registry&kind=employee')).cards[0]
  assert.equal(row.state,'active')
  await post('saveCard',{id:row.id,kind:'employee',code:row.code,name:row.name,revision:row.revision,
    parent:unit,anchor:head.member})
  await move(head);await move(owner)
  await move(head,{},409)
  // Simulate real revocation; the previous session immediately stops working.
  a.db.prepare("UPDATE lg_members SET status='inactive',revision=revision+1 WHERE id=?").run(head.member)
  await move(owner)
  assert.equal((await read()).state,'completed')
  assert.equal((await get('?view=registry&kind=employee')).cards[0].state,'retired')
})
