import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'

test('Service quality measures the first shared answer after the question and keeps the cohort and staff scope',async t=>{
  const {a,configure,owner,start,member}=await rooms(t)
  await configure()
  const m=await member('manager','Responsible'),other=await member('manager','Next')
  const db=a.db,now=Date.now()-800000
  const iso=offset=>new Date(now+offset*1000).toISOString()
  const row=async(offset,stage='working',who=m)=>{
    const {room}=await start('TEST · '+offset)
    await owner('assign',{room,leadRevision:1,manager:who.uid})
    db.prepare('UPDATE bos_rooms SET stage=?,created=? WHERE id=?').run(stage,iso(offset),room)
    db.prepare('DELETE FROM bos_events WHERE room=?').run(room)
    return room
  }
  const event=(room,side,sec,kind='message',visibility='shared')=>db.prepare(
    "INSERT INTO bos_events(room,side,visibility,author,label,kind,body,at) VALUES(?,?,?,'test','synthetic',?,'{}',?)").run(room,side,visibility,kind,iso(sec))
  const rate=(room,value)=>db.prepare(`INSERT INTO bos_decisions(id,room,author,initiator,question,choices,state,rate,revision,created,updated)
     VALUES(?,?,'staff','staff','TEST','[]','accepted',?,1,?,?)`).run(id(),room,value,iso(0),iso(0))
  const one=await row(0,'resolved'),two=await row(1,'closed'),three=await row(2),four=await row(3)
  const five=await row(-10*86400,'working',other)
  event(one,'staff',1)
  event(one,'client',4)
  event(one,'client',5)
  event(one,'staff',6,'message','staff')
  event(one,'staff',7,'note')
  event(one,'staff',110)
  event(one,'staff',14,'proposed')
  event(two,'client',6)
  event(two,'staff',26)
  event(three,'client',3)
  event(four,'staff',7)
  event(five,'client',1)
  event(five,'staff',31)
  rate(one,4);rate(one,3);rate(five,5)
  const metrics=async(actor,days)=>{
    const {asOf,since,...value}=await actor('quality',{days})
    assert.equal(asOf-Date.parse(since),days*86400000)
    return value
  }
  const base={days:7,opened:4,asked:3,answered:2,medianSeconds:15,resolved:2,accepted:2,ratings:2,stars:3.5}
  assert.deepEqual(await metrics(owner,7),base)
  assert.deepEqual(await metrics(m,7),base)
  assert.deepEqual(await metrics(other,7),{days:7,opened:0,asked:0,answered:0,medianSeconds:null,resolved:0,accepted:0,ratings:0,stars:null})
  assert.deepEqual(await metrics(owner,30),{...base,days:30,opened:5,asked:4,answered:3,medianSeconds:20,accepted:3,ratings:3,stars:4})
  db.prepare('UPDATE lg_leads SET is_test=1 WHERE id=(SELECT lead FROM bos_rooms WHERE id=?)').run(five)
  assert.deepEqual(await metrics(owner,30),{...base,days:30})
  await owner('assign',{room:one,leadRevision:2,manager:other.uid})
  assert.deepEqual(await metrics(m,7),{...base,opened:3,asked:2,answered:1,medianSeconds:20,resolved:1,accepted:0,ratings:0,stars:null})
})

test('Polling shares only aggregate counts and expires on a deadline, reassignment, new message or scope change',async t=>{
  const {a,configure,owner,start,member}=await rooms(t)
  await configure()
  const m=await member('manager','First'),next=await member('manager','Next')
  const guest=await start(),room=guest.room
  await owner('assign',{room,leadRevision:1,manager:m.uid})
  const {db}=a
  const now=Date.now()
  db.prepare('UPDATE bos_rooms SET follow_at=? WHERE id=?').run(new Date(now+10000).toISOString(),room)
  const initial={call:null,rooms:1,unread:1,due:0,unclaimed:0,signing:0}
  assert.deepEqual(await m('signals'),initial)
  assert.deepEqual(await m('signals'),initial)
  assert.equal((await next('signals')).rooms,0)
  const latest=(await m('state',{room})).events.at(-1).seq
  await m('read',{room,seq:latest})
  assert.equal((await m('signals')).unread,0)
  assert.equal((await owner('signals')).unread,1)
  await guest('message',{text:'TEST · new message'})
  assert.deepEqual(await m('signals'),initial)
  t.mock.timers.enable({apis:['Date'],now})
  try{
    t.mock.timers.setTime(now+9999)
    assert.equal((await m('signals')).due,0)
    t.mock.timers.setTime(now+10000)
    assert.equal((await m('signals')).due,1)
    t.mock.timers.setTime(now)
    assert.equal((await m('signals')).due,0)
  }finally{t.mock.timers.reset()}
  await owner('assign',{room,leadRevision:2,manager:next.uid})
  assert.equal((await m('signals')).rooms,0)
  assert.equal((await next('signals')).rooms,1)
  db.prepare('UPDATE lg_operator_grants SET active=0 WHERE user_id=?').run(next.uid)
  assert.equal((await next('signals')).rooms,0)
})

test('The normal inbox omits unrelated leads and the link picker fetches them on demand',async t=>{
  const {a,configure,owner,start}=await rooms(t)
  await configure()
  await start()
  const db=a.db,lead=db.prepare('SELECT * FROM lg_leads LIMIT 1').get()
  const keys=Object.keys(lead)
  assert.ok(keys.every(key=>/^[a-z0-9_]+$/.test(key)))
  const other=id()
  db.prepare('INSERT INTO lg_leads('+keys.join(',')+') VALUES('+keys.map(k=>'@'+k).join(',')+')')
    .run({...lead,id:other,external_id:other,submission_key:other,payload_hash:other,first_name:'UNRELATED'})
  const regular=await owner('list',{includeLeads:false})
  assert.equal(regular.cases.length,1)
  assert.equal(regular.moreLeads,false)
  assert.deepEqual(regular.leads,[])
  assert.doesNotMatch(JSON.stringify(regular),/UNRELATED/)
  assert.equal((await owner('list',{includeLeads:true})).leads[0].id,other)
  assert.equal((await owner('list')).leads[0].id,other)
  assert.equal((await owner('list',{inquiry:other,includeLeads:false})).origin.lead.id,other)
  await owner('list',{includeLeads:'false'},422)
})

test('Presence alone can reuse counters, but cannot hide a grant change, trigger write or external commit',async t=>{
  const {a,configure,member,start,owner}=await rooms(t)
  await configure()
  const manager=await member('manager','Presence')
  const customer=await start(),room=customer.room
  await manager('assign',{room,manager:manager.uid,leadRevision:1})
  const db=a.db,tab=id(),sql=db.prepare.bind(db)
  const reset=()=>sql('UPDATE bos_rooms SET seen=0 WHERE id=?').run(room)
  const access=n=>sql('UPDATE lg_operator_grants SET active=? WHERE user_id=?').run(n,manager.uid)
  let aggregate=0
  db.prepare=function(q){
    if(q.includes('count(*) rooms,count(*) FILTER'))aggregate++
    return sql(q)
  }
  t.after(()=>{delete db.prepare})
  const pulse=()=>customer('pulse',{tab,visible:true})
  const counts=()=>manager('signals')
  reset()
  const before=await counts()
  assert.equal(before.rooms,1)
  assert.equal(aggregate,1)
  await pulse()
  assert.equal((await owner('list',{group:'online'})).cases.length,1)
  assert.deepEqual(await counts(),before)
  assert.equal(aggregate,1,'a presence-only update must not rescan every room')
  reset()
  await counts()
  access(0)
  await pulse()
  assert.equal((await counts()).rooms,0)
  access(1)
  reset()
  db.exec('CREATE TEMP TRIGGER test_role_change AFTER UPDATE OF seen ON main.bos_rooms BEGIN UPDATE lg_operator_grants SET active=0; END;')
  assert.equal((await counts()).rooms,1)
  await pulse()
  assert.equal((await counts()).rooms,0)
  db.exec('DROP TRIGGER temp.test_role_change')
  access(1)
  reset()
  assert.equal((await counts()).rooms,1)
  const {connect}=await import('../dist/runtime/sql.mjs')
  const key=Buffer.from(a.current.c.db,'hex')
  const path=(await import('node:path')).join(a.dir,'workspace.db')
  const other=connect(path,key)
  try{other.handle.prepare('UPDATE lg_operator_grants SET active=0 WHERE user_id=?').run(manager.uid)}
  finally{key.fill(0);other.handle.close()}
  await pulse()
  assert.equal((await counts()).rooms,0)
})
