import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture} from './harness.mjs'

const space='/api/bos/priorities?view=space'
const day=new Date().toISOString().slice(0,10)
const create=(f,assigneeId,title,card={})=>f.request('owner','/api/core/planning',{action:'create_entry',
  requestId:randomUUID(),nodeId:'core',kind:'task',title,assigneeId,card,startDate:day,endDate:day},201)
const expense=(f,who,title)=>f.act(who,'cost',{title,amount:'4.75',currency:'USD',category:'media',due:day})

test('Space · only actual accessible tasks, request authors and both visible endpoints of an edge count',async t=>{
  const f=await fixture();t.after(f.close)
  const {buyer,finance}=await f.all()
  const run=who=>f.request(who,space)
  assert.deepEqual((await run('owner')).relations,{tasks:0,mine:0,assigned:0,blocks:0,parent:0,expenses:0,requested:0,submitted:0})
  const parent=await create(f,buyer.id,'SYN parent')
  const pre=await create(f,finance.id,'SYN restricted')
  const first=await create(f,buyer.id,'SYN child',{parent:parent.id,blockers:[pre.id]})
  await create(f,'@owner','SYN mine',{blockers:[pre.id]})
  await expense(f,'owner','SYN owner-only')
  await expense(f,'buyer','SYN paid creative')
  const s=await run('owner')
  assert.deepEqual(s.relations,{tasks:4,mine:1,assigned:3,blocks:2,parent:1,expenses:2,requested:1,submitted:1})
  for(const name of ['owner','buyer','finance']){
    const {relations}=await run(name)
    for(const [key,n] of Object.entries(relations)){
      const part=await f.request(name,space+'&part='+key+'&page=0')
      assert.equal(part.total,n)
      assert.equal(part.rows.length,n)
      if(name==='buyer')assert.doesNotMatch(JSON.stringify(part),/SYN restricted|SYN owner-only|SYN mine/)
    }
  }
  const b=await run('buyer')
  assert.equal(b.relations.blocks,0)
  assert.equal(b.relations.parent,1)
  assert.equal(b.relations.assigned,0)
  assert.equal(b.relations.requested,1)
  const p=await f.request('buyer',space+'&part=parent&page=0')
  assert.deepEqual(p.rows.map(r=>[r.id,r.target]),[[first.id,parent.id]])
  assert.equal(p.rows[0].other,'SYN parent')
  const plain=await f.api('owner','tool',{name:'bos_my_work',input:{view:'priorities'}})
  assert.equal('relations' in plain,false)
  for(const r of [...plain.expenses,...plain.tasks]){
    assert.equal('id' in r||'person' in r||'target' in r,false)
  }
  await f.request('owner','/api/core/planning',{action:'update_task',id:pre.id,revision:1,status:'done',progress:'Synthetic test',requestId:randomUUID()},201)
  assert.equal((await run('owner')).relations.blocks,0)
  assert.equal((await run('owner')).relations.tasks,3)
  for(const q of ['&part=mine&page=-1','&part=tasks&page=2&page=0','&member=me','&page=3','&part=arb&page=0'])
    await f.request('owner',space+q,undefined,400)
})

test('Space · 67 tasks and 51 open costs fit a fixed-size display with stable pages and exact totals',async t=>{
  const f=await fixture();t.after(f.close)
  const {buyer}=await f.all()
  for(let i=0;i<67;i++)await create(f,i%2?buyer.id:'@owner','SYN same title')
  for(let i=0;i<51;i++)await expense(f,i%2?'buyer':'owner','SYN expense '+i)
  const s=await f.request('owner',space)
  assert.equal(s.truncated,true)
  assert.deepEqual(s.totals,{tasks:67,expenses:51})
  assert.deepEqual(s.work,{planned:67,active:0,blocked:0})
  assert.equal(s.tasks.length,45)
  assert.equal(s.expenses.length,45)
  assert.equal(s.relations.mine,34)
  assert.equal(s.relations.assigned,33)
  assert.equal(s.relations.requested,26)
  assert.equal(s.relations.submitted,25)
  for(const [kind,total] of Object.entries(s.totals)){
    const ids=[]
    for(let i=0;i<Math.ceil(total/5);i++){
      const part=await f.request('owner',space+'&part='+kind+'&page='+i)
      assert.equal(part.total,total)
      assert.ok(part.rows.length<=5)
      ids.push(...part.rows.map(r=>r.id))
    }
    assert.equal(ids.length,total)
    assert.equal(new Set(ids).size,total)
    assert.deepEqual(ids.slice(0,45),s[kind].map(r=>r.id))
  }
  const other=await f.request('buyer',space)
  assert.deepEqual(other.totals,{tasks:33,expenses:25})
})

test('Space · the private queue counts past the first timeline and returns no content in count-only mode',async t=>{
  const f=await fixture();t.after(f.close)
  await f.all()
  const count=who=>f.api(who,'tool',{name:'bos_dot_inbox',input:{countOnly:true}})
  const rpc=async(name,args)=>(await f.rpc('owner','/mcp',{jsonrpc:'2.0',method:'tools/call',id:53,params:{name,arguments:args}})).result
  await f.act('buyer','ask',{text:'Synthetic private request',context:false})
  for(let i=0;i<32;i++)await f.act('owner','ask',{text:'Synthetic private '+i,context:false})
  const s=await f.me('owner')
  assert.equal(s.briefs.length,26)
  assert.equal(s.more.brief,true)
  assert.equal(s.waiting,32)
  assert.deepEqual(await count('owner'),{pending:32,more:false})
  assert.deepEqual(await count('buyer'),{pending:1,more:false})
  assert.deepEqual(await count('finance'),{pending:0,more:false})
  assert.equal((await rpc('bos_dot_inbox',{countOnly:true})).isError,true)
  const older=await f.api('owner','history',{kind:'brief',before:s.briefs.at(-1).seq,waiting:true})
  assert.equal(older.list.length,6)
  const states=await f.api('owner','history',{kind:'brief',before:s.briefs.at(-1).seq,states:true})
  assert.deepEqual(states.list.map(q=>q.id),older.list.map(q=>q.id))
  assert.doesNotMatch(JSON.stringify(states),/Synthetic|private|author|text|context|title|answer/)
  assert.equal(older.more,false)
  assert.equal((await rpc('bos_dot_reply',{id:older.list[0].id,answer:'Synthetic answer'})).isError,undefined)
  assert.equal((await f.me('owner')).waiting,31)
  assert.equal((await f.api('owner','history',{kind:'brief',before:s.briefs.at(-1).seq,waiting:true})).list.length,5)
  assert.deepEqual(await count('buyer'),{pending:1,more:false})
})

test('Task receipt resolves one open personal task and never falls back to another title match',async t=>{
  const f=await fixture();t.after(f.close)
  const {buyer,finance}=await f.all()
  const mine=await create(f,buyer.id,'SYN repeated')
  const other=await create(f,finance.id,'SYN repeated')
  const own=await create(f,'@owner','SYN repeated')
  const target=(who,id)=>f.request(who,space+'&entry='+id)
  const row=await target('buyer',mine.id)
  assert.deepEqual(row,{source:'workspace',task:{id:mine.id,title:'SYN repeated',due:day,status:'planned',assignedToMe:true,priority:'normal'}})
  const absent={source:'workspace',task:null}
  assert.deepEqual(await target('buyer',other.id),absent)
  assert.deepEqual(await target('buyer',randomUUID()),absent)
  assert.deepEqual(await target('owner',mine.id),absent)
  assert.equal((await target('owner',own.id)).task.id,own.id)
  await f.request('owner','/api/core/planning',{action:'update_task',id:mine.id,revision:1,status:'done',progress:'Complete',requestId:randomUUID()},201)
  assert.deepEqual(await target('buyer',mine.id),absent)
  for(const entry of ['',mine.id+'&part=tasks&page=0',mine.id+'&entry='+other.id,'SYN%20repeated'])
    await f.request('buyer',space+'&entry='+entry,undefined,400)
})
