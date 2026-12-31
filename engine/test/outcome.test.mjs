import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'

async function choice(owner,client){
  const room=client.room
  const made=await owner('propose',{room,question:'Which plan?',choices:['20 minute call','40 minute call']})
  await client('choose',{...made,choice:1})
  return {room,id:made.id,revision:2}
}
async function issue(owner,client){
  const room=client.room
  const draft=await owner('draft',{room,title:'Plan',body:'TEST-only approved scope',revision:0})
  const doc=await owner('issue',{room,...draft,replace:null,confirm:true})
  return {kind:'document',id:doc.id,hash:doc.hash}
}
async function signed(client,link){
  const {id,hash}=link
  await client('sign',{id,hash,name:'TEST Guest',confirm:true,consent:true,revision:1})
}
test('Result evidence is independent of customer approval. The same sealed document is checked on both actions',async t=>{
  const {a,owner,configure,start,member}=await rooms(t)
  await configure()
  const client=await start(),other=await start('TEST other'),seat=await member('manager','Advisor')
  const step=await choice(owner,client)
  const {room,id}=step
  const link=await issue(owner,client),foreign=await issue(owner,other)
  await signed(other,foreign)
  const msg={...step,text:'TEST approved plan',link}
  await owner('deliver',msg,409)
  await owner('deliver',{...msg,link:foreign},404)
  await signed(client,link)
  await owner('deliver',{...msg,link:{...link,hash:'xyz'}},409)
  await client('deliver',msg,403)
  await owner('deliver',msg)
  const check=async()=> (await client('state')).decisions[0]
  const v=await check()
  assert.equal(v.state,'review')
  assert.equal(v.link.id,link.id)
  assert.equal(v.link.name,'Plan')
  assert.equal(v.link.hash,link.hash)
  assert.equal(v.link.kind,'document')
  assert.equal(v.link.revision,1)
  const yes={id,approve:true,text:'Done',rate:5,revision:3,checked:link.id}
  await client('review',{...yes,checked:null},409)
  const {db}=a
  const doc=db.prepare('SELECT receipt FROM bos_documents_issued WHERE id=?').get(link.id)
  const update=db.prepare('UPDATE bos_documents_issued SET receipt=? WHERE id=?')
  update.run('{}',link.id)
  await client('review',yes,409)
  assert.equal((await check()).state,'review')
  update.run(doc.receipt,link.id)
  await client('review',yes)
  assert.equal((await check()).state,'accepted')
  const question={room,id,revision:4,verdict:'helpful'}
  const seq=db.prepare('SELECT max(seq) seq FROM bos_events').get().seq
  await owner('assess',question)
  assert.equal((await owner('state',{room})).decisions[0].assessment,'helpful')
  assert.equal((await check()).assessment,undefined)
  await client('assess',{...question,verdict:'improve'})
  assert.equal((await check()).assessment,'improve')
  assert.equal((await owner('state',{room})).decisions[0].assessment,'helpful')
  assert.equal(db.prepare('SELECT max(seq) seq FROM bos_events').get().seq,seq)
  await owner('assess',{...question,verdict:'clear'})
  assert.equal((await owner('state',{room})).decisions[0].assessment,undefined)
  await owner('assess',{...question,verdict:'TEST invalid'},422)
  await owner('assign',{room,manager:seat.uid,leadRevision:(await owner('state',{room})).case.leadRevision})
  assert.equal((await seat('state',{room})).decisions[0].assessment,undefined)
})

test('A cancelled meeting cannot be accepted as a valid result, and a corrected proposal remains possible',async t=>{
  const {owner,configure,start}=await rooms(t)
  await configure()
  const client=await start(),step=await choice(owner,client),{room,id}=step
  const slots=[140,340].map(m=>new Date((Math.ceil(Date.now()/60000)+m)*60000).toISOString())
  const offer=await owner('offerTime',{room,slots,minutes:30,subject:'Visit'})
  const link={kind:'meeting',id:offer.id,revision:2}
  const proposal={...step,text:'Arranged call',link}
  await owner('deliver',proposal,409)
  await client('bookTime',{...offer,index:0})
  await owner('deliver',{...proposal,link:{...link,id:step.id}},404)
  await owner('deliver',proposal)
  assert.equal((await client('state')).decisions[0].link.starts,slots[0])
  await owner('cancelTime',{room,id:offer.id,revision:2,reason:'TEST change'})
  assert.equal((await client('state')).decisions[0].link.cancelled,true)
  const acceptance={id,revision:3,approve:true,text:'Done',rate:5}
  await client('review',{...acceptance,checked:link.id},409)
  await client('review',{...acceptance,approve:false,text:'Please correct'})
  await owner('deliver',{...step,revision:4,text:'TEST corrected'})
  assert.equal((await client('state')).decisions[0].link,undefined)
  await client('review',{...acceptance,revision:5})
})
