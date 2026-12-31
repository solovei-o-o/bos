import test from 'node:test'
import assert from 'node:assert/strict'
import {buildQueue,ChangedQueue,resolveBriefs,queuePath,transitions} from '../../../app/components/team/space/dot-queue.ts'
import {validCounts,threadFlow} from '../dot-flow.mjs'
import {statusText} from '../thread-card.mjs'
const ac=new AbortController(),s=ac.signal
const now=Date.now()-400000
const brief=(n,status='open',values={})=>({seq:n,id:'item-'+n,at:now+n,status,text:'Synthetic private question',...values})
const fixture=(arr,head={},user='staff')=>({
  head:{seq:arr[0]?.seq??0,me:{id:user,role:'buyer'},briefs:arr.slice(0,26),more:{brief:arr.length>26},...head},
  page:async before=>{
    const i=arr.findIndex(q=>q.seq<before)
    if(i===-1)return {list:[],more:false}
    return {list:arr.slice(i,i+40),more:i+40<arr.length}
  }
})
const yes=async()=>true
const never=async()=>assert.fail('unexpected history read')
const rows=n=>Array.from({length:n},(_,i)=>brief(n-i))
test('Dot · exact count on 10,037 legacy rows in one initial scan, then bounded incremental reads',async()=>{
  const values=rows(10037),f=fixture(values)
  let calls=0
  const queue=await buildQueue(f.head,undefined,async before=>{calls++;return f.page(before)},yes,s)
  assert.equal(calls,Math.ceil((values.length-26)/40))
  assert.equal(queue.stats.pending,10037)
  assert.equal(queue.open.length,10037)
  assert.ok(!JSON.stringify([...queue.marks.values()]).includes('private'))
  assert.equal(await buildQueue(f.head,queue,never,never,s),queue)
  const updated=fixture([brief(10040,'forgotten',{id:'item-3'}),brief(10039,'closed',{id:'item-1'}),
    brief(10038,'answered',{id:'item-2',answered:now+20000,proposal:{type:'task',title:'Private'}}),...values.slice(0,-3)])
  const next=await buildQueue(updated.head,queue,never,never,s)
  assert.deepEqual(next.stats,{pending:10034,answered:0,review:1,applied:0})
  assert.equal(queue.stats.pending,10037)
  assert.deepEqual(queuePath(next),{phase:'review',at:now+10038,answered:now+20000})
  const done=await buildQueue(fixture([brief(10041,'answered',{id:'item-2',answered:now+20000,proposal:true,applied:{at:now+20010,id:'private'}}),...updated.head.briefs.slice(1)]).head,next,never,never,s)
  assert.deepEqual(done.stats,{pending:10034,answered:0,review:0,applied:1})
  assert.deepEqual(queuePath(done),{phase:'applied',at:now+10041,answered:now+20000,applied:now+20010})
  const other=await buildQueue(fixture([brief(10041)],{},'other').head,done,never,never,s)
  assert.equal(other.marks.size,1)
  assert.equal(other.stats.pending,1)
  const rewind=await buildQueue(fixture([]).head,done,never,never,s)
  assert.equal(rewind.marks.size,0)
})
test('Dot · cursor holes, duplicate identities, bad totals, concurrent updates and abort never look complete',async()=>{
  const f=fixture(rows(50))
  const run=(page=f.page,after=yes,head=f.head,signal=s)=>buildQueue(head,undefined,page,after,signal)
  await assert.rejects(run(async()=>({list:[],more:true})),/page/)
  await assert.rejects(run(async before=>({list:[brief(before)],more:false})),/cursor/)
  await assert.rejects(run(async()=>({list:[brief(1,'open',{id:'item-36'})],more:false})),/duplicate/)
  await assert.rejects(run(async()=>({list:[brief(1,'bogus')],more:false})),/brief/)
  await assert.rejects(run(f.page,yes,{...f.head,waiting:49}),ChangedQueue)
  await assert.rejects(run(f.page,async()=>false),ChangedQueue)
  const a=new AbortController()
  await assert.rejects(run(before=>{a.abort();return f.page(before)},yes,f.head,a.signal),{name:'AbortError'})
})
test('Dot · sparse, scoped pages retrieve only the five selected records',async()=>{
  const ids=[787,444,220,12,1],records=rows(790)
  records.forEach(q=>{if(!ids.includes(q.seq)){q.status='answered';q.answered=q.at+1}})
  const f=fixture(records),idx=await buildQueue(f.head,undefined,f.page,yes,s)
  assert.deepEqual(idx.open,ids)
  const cursors=[]
  const result=await resolveBriefs(idx.open,f.head.briefs,async n=>{cursors.push(n);return f.page(n)},yes,s)
  assert.deepEqual(cursors,[445,221,13])
  assert.deepEqual(result.map(q=>q.seq),ids)
  await assert.rejects(resolveBriefs([2],[],f.page,async()=>false,s),ChangedQueue)
  await assert.rejects(resolveBriefs([9999],[],f.page,yes,s),ChangedQueue)
  await assert.rejects(resolveBriefs([1,2,3,4,5,6],[],never,never,s))
})
const baseline={tasks:45670,expenses:0,pending:10037,review:1,answered:19,applied:2,
  latest:{phase:'review',at:now,answered:now+100},more:false,partial:false}
test('Dot · the real task reference is scoped and work counts cannot disagree with the open total',()=>{
  const task=(i,status,id='only-visible-task')=>({id,status,updated:new Date(now+200+i).toISOString()})
  let history=transitions([task(0,'planned')])
  for(const [i,status] of ['active','active','blocked','done'].entries())history=transitions([task(i+1,status)],history)
  const list=history.get(task(0).id)
  assert.deepEqual(list.map(s=>s.phase),['planned','active','blocked','done'])
  const stats={...baseline,work:{planned:45600,active:69,blocked:1},latest:{
    ...baseline.latest,phase:'applied',applied:now+199,task:list.at(-1),history:list.slice(0,-1)}}
  assert.ok(validCounts(stats,true))
  assert.equal(transitions([task(5,'active','other')],history).has(task(0).id),false)
  assert.equal(validCounts({...stats,tasks:45671},true),false)
  for(const history of [[...list,{at:now+205,phase:'blocked'}],[{...list[0],id:'secret'}],list.toReversed()]){
    assert.equal(validCounts({...stats,latest:{...stats.latest,history}},true),false)
  }
})
test('Dot · exact receipts have no suffix and no free-form field or partial fallback',async()=>{
  assert.equal(validCounts(baseline,true),true)
  const note=statusText(baseline,[{phase:'verified',at:now}])
  assert.match(note,/10[0-9]{3}/);assert.doesNotMatch(note,/\+/)
  for(const patch of [{more:true},{partial:true},{pending:-1},{expenses:3.5},{tasks:Number.MAX_SAFE_INTEGER+1},{review:0},
    {latest:{...baseline.latest,answered:now-50}},{response:'x'},{latest:{...baseline.latest,text:'Private'}}]){
    assert.equal(validCounts({...baseline,...patch},true),false)
  }
})
test('Dot · restore rapid transitions, strip non-state fields and reject stale or unrelated trails',()=>{
  const trail=['planned','active','blocked','done'].map((phase,i)=>({phase,at:now+i+200,private:'x'}))
  const row={id:'a',status:'done',updated:new Date(now+250).toISOString(),trail}
  const log=transitions([row]).get(row.id)
  assert.deepEqual(log,trail.map(({phase,at})=>({phase,at})))
  for(const invalid of [trail.slice(0,-1),[...trail,trail[3]],[trail[1],trail[0],trail[3]],
    [{phase:'other',at:now},trail[3]],[{phase:'done',at:now+600}]]){
    assert.deepEqual(transitions([{...row,trail:invalid}]).get(row.id),[{phase:'done',at:now+250}])
  }
  const counts={...baseline,latest:{phase:'applied',at:now,answered:now+10,applied:now+20,task:log[3],history:log.slice(0,-1)}}
  assert.equal(validCounts(counts,true),true)
  const room=threadFlow()
  const cursor=room.complete('seat',3,{status:'verified',...counts,latest:{...counts.latest,history:[]}},[])
  assert.equal(room.sync('seat',3,counts),true)
  return room.follow(cursor).then(result=>{
    assert.equal(result.status,'verified')
    assert.deepEqual(result.latest.history,log.slice(0,-1))
    room.stop()
  })
})
test('Dot · following the visible receipt cannot mutate the source or move it backwards',async()=>{
  const room=threadFlow()
  assert.equal((await room.follow(12)).status,'expired')
  const after=room.complete('seat',6,{status:'verified',...baseline},[])
  const next=room.follow(after)
  assert.equal(room.visible('wrong'),false)
  assert.equal(room.sync('wrong',9,baseline),false)
  assert.equal(room.sync('seat',5,baseline),false)
  assert.equal(room.sync('seat',6,baseline),true)
  assert.equal(room.sync('seat',7,{...baseline,pending:10038}),true)
  const frame=await next
  assert.ok(frame.cursor>after)
  assert.equal(frame.pending,10038)
  const last=room.follow(frame.cursor)
  room.stop()
  assert.deepEqual(await last,{status:'expired'})
  assert.equal(room.sync('seat',10,baseline),false)
})
