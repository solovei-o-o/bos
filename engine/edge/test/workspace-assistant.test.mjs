import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture} from './harness.mjs'
import {destinations,menuPages,resolvePage} from '../../../app/lib/team-navigation.ts'

test('personal assistant workspace follows the signed active seat on every request',async t=>{
  const f=await fixture()
  t.after(f.close)
  const people=await f.all(),a=await f.join('assistant')
  const session='/api/leadgen/session',overview='/api/bos/workspace-overview?view=',lab='/api/bos/development'
  const send=(path,body,status)=>f.request('assistant',path,body,status)
  const outside=app=>({action:'outside',app,requestId:randomUUID()})
  const pages=s=>destinations(s,{buyer:false,owner:false,wallets:false,buying:[]})
  const views=['crm','traffic','projects','team','cash']
  async function denied(){
    const s=await send(session)
    assert.equal(s.workspaceAssistant,undefined)
    assert.ok(!pages(s).some(p=>views.includes(p.id)||['aio','adspower','development'].includes(p.id)))
    await send(overview+'cash',null,403)
    await send(lab,null,403)
    await send('/api/bos/work',outside('aio'),403)
  }
  await denied()
  for(const id of [a.id.slice(0,-1),randomUUID(),people.buyer.id,a.id]){
    f.bindings.BOS_WORKSPACE_ASSISTANT_ID=id
    await f.pin()
    if(id!==a.id)await denied()
    assert.equal((await f.request('buyer',session)).workspaceAssistant,undefined)
  }
  const s=await send(session)
  assert.equal(s.workspaceAssistant,true)
  assert.equal(s.appRole,'worker')
  assert.equal(s.membershipRole,'project_manager')
  for(const other of ['buyer','finance']){
    await f.request(other,overview+'cash',null,403)
    assert.equal((await f.request(other,session)).workspaceAssistant,undefined)
  }
  assert.equal((await send(overview+'team')).rows.length,4)
  const nav=menuPages(pages(s))
  for(const id of [...views,'aio','adspower','development']){
    assert.equal(resolvePage(nav,new URL('/crm?view='+id,'https://test.invalid'))?.id,id)
  }
  assert.ok(!pages(s).some(p=>['access','rights','accounts','channels','control','tools'].includes(p.id)))
  for(const view of views){
    const {rows}=await send(overview+view)
    assert.ok(rows.length,view)
    for(const row of rows)assert.ok(Object.keys(row).every(k=>['name','role','sources','leads','valid','campaigns','visits','incoming','outgoing','closing'].includes(k)))
  }
  for(const app of ['aio','adspower'])assert.equal((await send('/api/bos/work',outside(app))).allowed,true)
  const file='space',get={action:'source',file}
  const {text,base}=await send(lab,get)
  const before=text.split('\n').find(line=>line.length>12&&text.split(line).length===2)
  const edit={file,base,previous:'',proposal:{summary:'Improve layout',edits:[{before,after:'// Synthetic proposal\n'+before}]}}
  const {receipt}=await send(lab,{...edit,action:'review'})
  await send(lab,{...edit,action:'stage',receipt,confirm:true})
  assert.equal((await send(lab,get)).text,text)
  assert.equal((await f.request('owner',lab,get)).draft,null)
  for(const file of ['finance','provider','guide','__proto__'])await send(lab,{...get,file},403)
  for(const path of ['/api/bos/finance?currency=USD','/api/bos/protection','/api/bos/connectors','/api/leadgen/admin-desk?view=dashboard']){
    assert.ok([403,404,405].includes((await f.call('assistant',path)).status),path)
  }
  for(const action of ['approve','pay'])await send('/api/bos/finance',{action},403)
  await send('/api/bos/studio?review=1',{action:'publish',requestId:randomUUID()},403)
  await send('/api/bos/routing',{action:'assign'},403)
  const proof='Synthetic '+randomUUID(),locker='/api/bos/locker'
  await f.request('owner','/api/bos/step-up',{confirm:true,proof})
  await f.request('owner',locker,{action:'create',requestId:randomUUID(),proof,app:'aio',
    label:'Private profile',login:'fixture@example.org',secret:randomUUID()})
  assert.deepEqual((await send(locker,{action:'list',requestId:randomUUID()})).items,[])
  await f.act('assistant','issue',{role:'buyer',previous:0},403)
  await send(overview+'cash',{action:'pay'},403)
  await send('/api/bos/aio-links',{action:'configure'},403)
  await f.act('assistant','revoke',{id:people.buyer.id},403)
  const office=f.bindings.BOS_INTAKE_OFFICE
  f.bindings.BOS_INTAKE_OFFICE='0'.repeat(64)
  await f.restart()
  await denied()
  f.bindings.BOS_INTAKE_OFFICE=office
  delete f.bindings.BOS_WORKSPACE_ASSISTANT_ID
  await f.restart()
  await denied()
  f.bindings.BOS_WORKSPACE_ASSISTANT_ID=a.id
  await f.restart()
  await f.act('owner','revoke',{id:a.id})
  await send(overview+'cash',null,403)
  await send(lab,get,403)
})
