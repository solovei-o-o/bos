import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
const base=Math.ceil(Date.now()/3600000+26)*3600000
const at=m=>new Date(base+m*60000).toISOString()
const options=(room,minutes=30)=>({room,subject:'TEST · consultation',slots:[at(0),at(120)],minutes})
const day={from:at(-180),end:at(1200)}
const calendar=(a,seat,body)=>a.query('/api/team/calendar'+(body?'':'?from='+at(-180).slice(0,10)+'&to='+at(1200).slice(0,10)),
  {headers:{cookie:seat.cookie},body})
const reserve=(guest,offer,index=0,status)=>guest('bookTime',{id:offer.id,revision:offer.revision,index},status)

test('A shared time reserves a busy block, appears once on the correct agenda, and is cancelled from the conversation',async t=>{
  const {a,configure,start,owner}=await rooms(t)
  await configure()
  const visitor=await start(),room=visitor.room,propose=options(room)
  await visitor('offerTime',propose,403)
  await owner('offerTime',{...propose,slots:[at(-4800),at(0)]},422)
  await owner('offerTime',{...propose,slots:[at(0),at(15)]},422)
  await owner('offerTime',{...propose,minutes:0},422)
  const offer=await owner('offerTime',propose)
  assert.equal((await owner('agenda',day)).items.length,0)
  assert.equal((await visitor('state')).appointment.subject,propose.subject)
  assert.equal((await calendar(a,owner)).data.rows.length,0)
  await owner('bookTime',{...offer,room,index:1},403)
  await reserve(visitor,offer,2,422)
  const cmd={id:offer.id,revision:offer.revision,index:1,requestId:id()}
  const booked=await visitor('bookTime',cmd)
  assert.equal((await visitor('bookTime',cmd)).replayed,true)
  assert.equal(booked.state,'booked')
  await reserve(visitor,offer,0,409)
  const view=(await visitor('state')).appointment
  assert.equal(view.starts,at(120));assert.equal(view.ends,at(150))
  assert.equal(view.host,undefined)
  assert.equal(view.member,undefined)
  const items=(await owner('agenda',day)).items
  assert.equal(items.length,1)
  assert.equal(items[0].id,room);assert.equal(items[0].starts,at(120))
  assert.equal(items[0].booking,true)
  const block=a.db.prepare("SELECT * FROM lg_team_meetings WHERE provider='customer'").get()
  assert.equal(block.member_id,'@owner')
  assert.equal(block.starts,view.starts)
  assert.ok(!JSON.stringify(block).includes(propose.subject))
  assert.equal((await calendar(a,owner,{action:'delete',id:block.id})).status,403)
  const clash={action:'create',event:{id:id(),title:'TEST other',starts:at(130),ends:at(160),link:null,guests:[]}}
  assert.equal((await calendar(a,owner,clash)).status,409)
  const reason='TEST different day'
  await visitor('cancelTime',{id:offer.id,revision:offer.revision,reason},409)
  await visitor('cancelTime',{id:offer.id,revision:booked.revision,reason})
  assert.equal((await visitor('state')).appointment,null)
  assert.equal((await owner('state',{room})).events.at(-1).body.text,reason)
  assert.equal((await owner('agenda',day)).items.length,0)
  assert.equal((await calendar(a,owner,clash)).status,200)
})

test('Conflicting offers are rechecked at confirmation without exposing other titles or allowing cross-room choices',async t=>{
  const {a,configure,start,owner}=await rooms(t)
  await configure()
  const one=await start(),two=await start('B · TEST')
  const offer=await owner('offerTime',options(one.room))
  const another=await owner('offerTime',options(two.room))
  await reserve(one,another,1,404)
  const pair=await Promise.all([one,two].map((guest,i)=>a.query('/api/bos/client',{headers:{cookie:guest.cookie},
    body:{action:'bookTime',id:i?another.id:offer.id,index:0,room:guest.room,requestId:id(),revision:1}})))
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409])
  const loser=pair[0].status===409?one:two
  const selected=loser===one?offer:another
  const other=(await loser('state')).appointment
  assert.deepEqual(other.available,[false,true])
  const meeting={action:'create',event:{id:id(),title:'TEST OTHER PRIVATE EVENT',starts:at(149),ends:at(180),link:null,guests:[]}}
  assert.equal((await calendar(a,owner,meeting)).status,200)
  await reserve(loser,selected,1,409)
  const now=await loser('state')
  assert.equal(JSON.stringify(now).includes(meeting.event.title),false)
  assert.deepEqual(now.appointment.available,[false,false])
  assert.equal((await owner('agenda',day)).items.length,1)
})

test('Reassignment clears outstanding operator slots and reclaimed dates require a fresh current offer',async t=>{
  const {configure,start,owner,member}=await rooms(t)
  await configure()
  const one=await member('manager','One'),two=await member('manager','Two'),guest=await start(),room=guest.room
  await one('assign',{room,manager:one.uid,leadRevision:1})
  const old=await one('offerTime',options(room))
  await owner('assign',{room,manager:two.uid,leadRevision:(await one('state',{room})).case.leadRevision})
  await reserve(guest,old,0,404)
  await one('offerTime',options(room),404)
  const current=await two('offerTime',options(room))
  await reserve(guest,current)
  const v=await two('state',{room})
  assert.equal(v.appointment.starts,at(0))
  assert.equal((await one('agenda',day)).items.length,0)
  assert.equal((await two('agenda',day)).items.length,1)
  await owner('access',{room,disabled:true,revision:v.case.revision})
  assert.equal((await two('agenda',day)).items.length,0)
  await guest('state',{},401)
  assert.equal((await owner('state',{room})).appointment,null)
})

test('The personal assistant proposes future work hours from the staff calendar without writing or revealing private calendar data',async t=>{
  const {a,configure,start,owner,member}=await rooms(t)
  await configure()
  const visitor=await start(),room=visitor.room,body={room,minutes:45}
  const events=()=>a.db.prepare('SELECT count(*) n FROM bos_events').get().n
  const before=events()
  const manager=await member('manager','Other')
  await visitor('suggestTime',body,403)
  await manager('suggestTime',body,403)
  const hint=await owner('suggestTime',body)
  assert.deepEqual(Object.keys(hint),['slots'])
  assert.equal(hint.slots.length,2)
  const [a1,b1]=hint.slots
  assert.ok(Date.parse(a1)>Date.now()&&Date.parse(b1)-Date.parse(a1)>=45*60000)
  assert.equal(events(),before)
  const local=new Intl.DateTimeFormat('en-GB',{weekday:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Kyiv',hourCycle:'h23'})
  for(const slot of hint.slots){
    const label=local.format(new Date(slot))
    assert.doesNotMatch(label,/Sat/)
    const h=Number(label.split(' ').at(-1).split(':')[0])
    const [start,end]=label.startsWith('Fri')?[12,16]:label.startsWith('Sun')?[14,20]:[10,18]
    assert.ok(h>=start&&h<end,label)
  }
  await calendar(a,owner,{action:'create',event:{id:id(),title:'TEST SENSITIVE',starts:a1,
    ends:new Date(Date.parse(a1)+45*60000).toISOString(),link:null,guests:[]}})
  const again=await owner('suggestTime',body)
  assert.equal(again.slots.includes(a1),false)
  assert.equal(JSON.stringify(again).includes('TEST SENSITIVE'),false)
  assert.equal((await visitor('state')).appointment,null)
  assert.equal(events(),before)
})
