import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {estimatedZones} from '../dist/runtime/rooms/area-zones.mjs'

test('Only geographic US estimates, preserving multi-zone ambiguity',()=>{
  assert.deepEqual(estimatedZones('+1 (310) 555-0198 ext. 43'),['America/Los_Angeles'])
  assert.deepEqual(estimatedZones('001 850 555 0123'),['America/New_York','America/Chicago'])
  for(const other of ['3105550','+380675550100','+4105550198','+1 800 555 0182','+1 416 555 0111','+1 310 055 1200','+1 310 555 0192 ABC',null])assert.deepEqual(estimatedZones(other),[])
})
test('Client time is scoped to a lead, a manual override wins until cleared, no raw number in service API',async t=>{
  const {a,member,start,owner,configure}=await rooms(t)
  await configure()
  const customer=await start(),room=customer.room
  const lead=(await owner('state',{room})).case.lead
  const first=await member('manager','Baker'),next=await member('manager','Park')
  const phone='+13105550198'
  a.db.prepare('UPDATE lg_leads SET phone=? WHERE id=?').run(phone,lead)
  await first('contactTime',{lead},403)
  await first('assign',{room,leadRevision:1,manager:first.uid})
  const before=await first('contactTime',{lead})
  assert.deepEqual(before.estimate,['America/Los_Angeles'])
  assert.ok(!JSON.stringify(before).includes(phone))
  const edit={lead,room,record:before.record,version:0,zone:'Asia/Tokyo',requestId:id()}
  await next('contactTime',{lead},404)
  await first('changeZone',{...edit,zone:'Invalid/Zone'},422)
  await first('changeZone',{...edit,secret:'TEST'},422)
  await first('changeZone',{...edit,room:id()},409)
  assert.equal((await first('changeZone',edit)).revision,1)
  assert.equal((await first('changeZone',edit)).replayed,true)
  await owner('changeZone',{...edit,requestId:id(),zone:'UTC'},409)
  assert.equal((await owner('state',{room})).clock.zone,'Asia/Tokyo')
  assert.equal((await customer('state')).clock,undefined)
  await customer('changeZone',edit,422)
  const after=(await owner('state',{room})).case
  await owner('assign',{room,manager:next.uid,leadRevision:after.leadRevision})
  await first('changeZone',edit,404)
  const view=await next('contactTime',{lead})
  await next('changeZone',{lead,record:view.record,version:1,zone:null})
  assert.equal((await next('contactTime',{lead})).zone,null)
})

test('Desk view includes a scoped colleague without clients. A seller cannot enumerate others. Revocation is immediate.',async t=>{
  const {a,owner,member,start,configure}=await rooms(t)
  await configure()
  const first=await member('manager','Alice'),second=await member('manager','Bob'),head=await member('sales_head','Head')
  const {room}=await start('DEMO one')
  await owner('assign',{room,manager:first.uid,leadRevision:1})
  const watch=await head('list',{directory:true,includeLeads:false})
  assert.deepEqual(watch.directory.map(i=>i.id),[first.uid,second.uid])
  assert.equal(watch.cases.length,1)
  assert.deepEqual((await owner('list',{advisor:second.uid})).cases,[])
  assert.equal((await first('list',{directory:true})).directory,undefined)
  assert.equal((await head('list',{advisor:first.uid,group:'waiting'})).waiting.count,1)
  await first('list',{advisor:second.uid},403)
  await owner('list',{order:'x'},422)
  await owner('list',{archive:'x'},422)
  await owner('list',{advisor:id()},404)
  a.db.prepare("UPDATE bos_rooms SET stage='resolved' WHERE id=?").run(room)
  assert.deepEqual((await owner('list',{archive:'open'})).cases,[])
  assert.deepEqual((await head('list',{archive:'history'})).cases.map(c=>c.id),[room])
  a.db.prepare('UPDATE lg_operator_grants SET active=0 WHERE user_id=?').run(second.uid)
  assert.equal((await owner('list',{directory:true})).directory.some(p=>p.id===second.uid),false)
  await head('list',{advisor:second.uid},404)
})
test('Customer signup order is evaluated across the whole inbox before pages of 60, including ties',async t=>{
  const {workload}=await import('./workload.mjs')
  const {a,owner,close}=await workload(240)
  t.after(close)
  const exp=a.db.prepare('SELECT r.id FROM bos_rooms r JOIN lg_leads l ON r.lead=l.id ORDER BY l.created_at DESC,l.id DESC').all().map(r=>r.id)
  assert.ok(exp.length>=120)
  const seen=[]
  for(let offset=0;offset<120;offset+=60){
    const part=await owner('list',{order:'registration',offset,includeLeads:false})
    seen.push(...part.cases.map(r=>r.id))
  }
  assert.deepEqual(seen,exp.slice(0,120))
})
