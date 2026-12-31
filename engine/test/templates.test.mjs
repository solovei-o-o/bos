import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'

const title='Service plan {{reference}}'
const body='{{company}} · {{subject}}\nPrepared for {{client}} by {{agent}} on {{date}}.\nService {{result}}\nDelivery by {{due}}.'
const input=(room,team=false)=>({room,scope:team?'staff':'mine',title,body,revision:0,...(team?{acknowledge:true}:{})})
const fields={reference:'A-454',date:'2026-12-18',due:'2027-01-22',result:'Book site visit · $& agreed.'}

test('Reusable templates are scoped to a seat or explicitly published by the owner. Only the assigned room can prepare a proposal',async t=>{
  const {a,owner,member,start,configure}=await rooms(t)
  await configure()
  const manager=await member('manager','Anne'),other=await member('manager','Manny')
  const guest=await start('Customer A TEST'),room=guest.room
  await manager('assign',{room,manager:manager.uid,leadRevision:1})
  const privateDoc=await manager('saveTemplate',input(room))
  assert.equal(privateDoc.revision,1)
  await owner('getTemplate',{room,id:privateDoc.id},404)
  assert.equal((await owner('templates',{room})).items.length,0)
  await guest('templates',{},403)
  await guest('getTemplate',{id:privateDoc.id},403)
  await guest('saveTemplate',input(room,true),403)
  await manager('saveTemplate',input(room,true),403)
  await owner('saveTemplate',{...input(room,true),acknowledge:false},422)
  const same=id(),b={...input(room,true),requestId:same}
  const shared=await owner('saveTemplate',b)
  assert.equal((await owner('saveTemplate',b)).id,shared.id)
  const catalogue=await manager('templates',{room})
  assert.equal(catalogue.items.length,2)
  assert.equal(catalogue.publish,false)
  assert.ok(catalogue.items.every(row=>!('body' in row)&&!('author' in row)))
  assert.equal((await manager('getTemplate',{room,id:shared.id})).editable,false)
  await manager('saveTemplate',{...input(room),...shared},403)
  await manager('retireTemplate',{room,...shared,confirm:true},403)
  await other('getTemplate',{room,id:shared.id},404)
  const args={room,...shared,fields}
  const preview=await manager('prepareTemplate',args)
  assert.equal(preview.title,'Service plan A-454')
  assert.ok(preview.body.includes('Customer A TEST')&&preview.body.includes(fields.result))
  assert.ok(!preview.body.includes('{{'))
  assert.equal((await manager('state',{room})).draft,undefined)
  const sent=await guest('state')
  assert.ok(!JSON.stringify(sent).includes('Service plan'))
  assert.equal(sent.documents.length,0)
  await owner('assign',{room,manager:other.uid,leadRevision:(await manager('state',{room})).case.leadRevision})
  await manager('prepareTemplate',args,404)
  await other('getTemplate',{room,id:privateDoc.id},404)
  assert.equal((await other('templates',{room})).items.length,1)
  assert.ok((await other('prepareTemplate',args)).body.includes('Customer A TEST'))
  assert.equal(a.db.prepare('SELECT count(*) AS n FROM bos_doc_templates').get().n,2)
})

test('Filling is literal and bounded. Updating or removing the source never changes saved or accepted versions',async t=>{
  const {a,owner,start,configure}=await rooms(t)
  await configure()
  const guest=await start('Service TEST'),room=guest.room
  for(const bad of ['bad {{accountId}}','bad {{company','bad {{ }}',body+'{{client}}'.repeat(33),body+'}}',
    'example \u202e text'])await owner('saveTemplate',{...input(room),body:bad},422)
  const one=await owner('saveTemplate',input(room))
  const fill={room,...one,fields}
  for(const bad of [{date:'2026-02-29'},{result:'{{client}}'},{result:'\n'},{reference:''},{reference:'x'.repeat(160)},{other:'test'}]){
    await owner('prepareTemplate',{...fill,fields:{...fields,...bad}},422)
  }
  const draft=await owner('prepareTemplate',fill)
  const saved=await owner('draft',{room,...draft,revision:0})
  const revised=await owner('saveTemplate',{...input(room),...one,body:'The new template for {{client}}.'})
  assert.equal(revised.revision,2)
  await owner('prepareTemplate',fill,409)
  await owner('saveTemplate',{...input(room),...one},409)
  await owner('retireTemplate',{room,...one,confirm:true},409)
  assert.equal((await owner('state',{room})).draft.body,draft.body)
  const issued=await owner('issue',{room,...saved,replace:null,confirm:true})
  const old=await guest('document',{id:issued.id})
  await guest('sign',{id:issued.id,revision:old.revision,hash:old.hash,name:'TEST user',consent:true,confirm:true})
  await owner('retireTemplate',{room,...revised,confirm:false},422)
  await owner('retireTemplate',{room,...revised,confirm:true})
  await owner('getTemplate',{room,id:one.id},404)
  assert.equal((await owner('templates',{room})).items.length,0)
  const signed=await guest('document',{id:issued.id})
  assert.equal(signed.status,'signed')
  assert.equal(signed.content.body,draft.body)
  assert.equal(signed.hash,old.hash)
  assert.equal(a.db.prepare('SELECT count(*) n FROM bos_doc_templates').get().n,0)
})
