import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'

const queue=(seat,more={})=>seat('list',{group:'waiting',...more})
const entries=async seat=>(await queue(seat)).cases.map(x=>x.id)
test('Waiting begins with the first unanswered line. Read markers and private notes cannot end or restart it',async t=>{
  const {a,owner,start,configure}=await rooms(t)
  await configure()
  const ada=await start('Ada · DEMO'),room=ada.room
  const second=await start('Bea · DEMO')
  const q=await queue(owner)
  assert.equal(q.waiting.count,2)
  const item=q.cases[0]
  assert.equal(item.id,room)
  assert.ok(item.waitingSince)
  assert.equal(item.waitingSince,a.db.prepare("SELECT at FROM bos_events WHERE room=? AND kind='message' ORDER BY seq").get(room).at)
  await owner('read',{room,seq:(await owner('state',{room})).events.at(-1).seq})
  await owner('note',{room,text:'TEST private note'})
  await ada('message',{text:'TEST follow-up'})
  const again=await queue(owner)
  assert.deepEqual(again.cases.map(x=>x.id),[room,second.room])
  assert.equal(again.cases[0].waitingSince,item.waitingSince)
  await owner('read',{room,seq:(await owner('state',{room})).events.at(-1).seq})
  assert.equal((await queue(owner)).cases[0].unread,0)
  assert.equal(JSON.stringify(again.waiting).includes('TEST'),false)
  assert.equal((await queue(owner,{q:'Bea'})).waiting.count,1)
  await owner('message',{room,text:'TEST answer'})
  assert.deepEqual(await entries(owner),[second.room])
  await ada('message',{text:'TEST another question'})
  assert.deepEqual(await entries(owner),[second.room,room])
  await owner('propose',{room,question:'How long?',choices:['20 minute call','40 minute call']})
  assert.deepEqual(await entries(owner),[second.room])
  assert.ok(!(await owner('list')).cases.some(o=>'waitingSince' in o))
})
test('No operator reads an unassigned queue. Disabled, test, transferred or invalid leads are removed',async t=>{
  const {a,owner,start,member,configure}=await rooms(t)
  await configure()
  const first=await member('manager','One'),other=await member('manager','Two'),finance=await member('finance','Finance')
  const {room}=await start()
  assert.deepEqual(await entries(owner),[room])
  await finance('list',{group:'waiting'},403)
  assert.deepEqual(await entries(first),[])
  assert.equal((await queue(first)).waiting.count,0)
  await owner('assign',{room,leadRevision:1,manager:first.uid})
  assert.deepEqual(await entries(first),[room])
  assert.deepEqual(await entries(other),[])
  await owner('assign',{room,leadRevision:2,manager:other.uid})
  assert.deepEqual(await entries(first),[])
  assert.deepEqual(await entries(other),[room])
  const flag=a.db.prepare('UPDATE lg_leads SET is_test=? WHERE id=(SELECT lead FROM bos_rooms WHERE id=?)')
  flag.run(1,room)
  assert.deepEqual(await entries(owner),[])
  flag.run(0,room)
  assert.deepEqual(await entries(owner),[room])
  const revision=a.db.prepare('SELECT revision FROM bos_rooms WHERE id=?').get(room).revision
  await owner('access',{room,disabled:true,revision})
  assert.deepEqual(await entries(owner),[])
  assert.deepEqual(await entries(other),[])
})
test('Resolving a case ends a wait and a new message can still bring it back',async t=>{
  const {a,configure,owner,start}=await rooms(t)
  await configure()
  const c=await start(),room=c.room
  const revision=a.db.prepare('SELECT revision FROM bos_rooms WHERE id=?').get(room).revision
  await owner('track',{room,stage:'resolved',nextStep:'',followAt:null,revision})
  assert.deepEqual(await entries(owner),[])
  await c('message',{text:'TEST New issue'})
  assert.deepEqual(await entries(owner),[room])
  const at=a.db.prepare("SELECT at FROM bos_events WHERE room=? AND kind='message' ORDER BY seq DESC").get(room).at
  assert.equal((await queue(owner)).cases[0].waitingSince,at)
})

test('Waiting intervals cover the entire authorized queue and use one clock at exact boundaries',async t=>{
  const {a,owner,start,configure}=await rooms(t)
  await configure()
  const guest=await Promise.all([start('A TEST'),start('B TEST'),start('C TEST'),start('D TEST')])
  const stamp=Date.now()
  const amend=a.db.prepare("UPDATE bos_events SET at=? WHERE room=? AND kind='message'")
  for(const [k,minutes] of [14,15,60,1440].entries()){
    amend.run(new Date(stamp-minutes*60000).toISOString(),guest[k].room)
  }
  t.mock.timers.enable({apis:['Date'],now:stamp})
  try{
    const {waiting}=await queue(owner)
    assert.deepEqual(waiting,{count:4,asOf:stamp,buckets:[1,1,1,1]})
    assert.deepEqual((await queue(owner,{q:'B TEST'})).waiting.buckets,[0,1,0,0])
    t.mock.timers.setTime(stamp+60000)
    assert.deepEqual((await queue(owner)).waiting.buckets,[0,2,1,1])
  }finally{t.mock.timers.reset()}
})

test('Pagination reads the same scoped age distribution and orders by wait instead of insertion or last update',async t=>{
  const {workload}=await import('./workload.mjs')
  const {a,close,owner,agent}=await workload(270)
  t.after(close)
  const first=await queue(owner),second=await queue(owner,{offset:60})
  assert.equal(first.cases.length,60)
  assert.ok(first.more&&!second.more)
  const union=[...first.cases,...second.cases]
  assert.equal(first.waiting.count,90)
  assert.equal(union.length,90)
  assert.equal(new Set(union.map(c=>c.id)).size,90)
  assert.deepEqual(first.waiting.buckets,second.waiting.buckets)
  assert.equal(first.waiting.buckets.reduce((a,b)=>a+b),90)
  assert.ok(union.every((c,i)=>!i||union[i-1].waitingSince<=c.waitingSince))
  const mine=await queue(agent)
  assert.equal(mine.waiting.count,1)
  assert.deepEqual(mine.leads,[])
  // Force the whole queue (including the page boundary) into a single
  // millisecond. Ranking still uses the first outstanding event, not room ID.
  a.db.prepare("UPDATE bos_events SET at=? WHERE kind='message'").run(new Date().toISOString())
  a.db.exec('ANALYZE')
  const ids=union.map(c=>c.id)
  const order=a.db.prepare(`SELECT room,min(seq) firstSeq FROM bos_events
    WHERE side='client' AND kind='message' AND room IN (${ids.map(()=>'?')})
    GROUP BY room ORDER BY firstSeq`).all(...ids).map(r=>r.room)
  const pages=[...(await entries(owner)),...(await queue(owner,{offset:60})).cases.map(c=>c.id)]
  assert.deepEqual(pages,order)
  assert.equal((await queue(agent)).waiting.count,1)
})
