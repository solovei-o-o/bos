import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './harness.mjs'
import {randomUUID} from 'node:crypto'

test('Release lab checks syntax, role, receipt, stale tabs and isolation from running code',async t=>{
  const f=await fixture()
  t.after(f.close)
  await f.all()
  const path='/api/bos/development',file='space'
  const get={action:'source',file}
  for(const who of ['buyer','visitor','']){
    for(const payload of [undefined,get])assert.equal((await f.call(who,path,payload)).status,who?403:401)
  }
  const send=(body,code=200)=>f.request('owner',path,body,code)
  const {files}=await send()
  assert.ok(files.space.endsWith('space/layout.ts'))
  assert.ok(!Object.hasOwn(files,'provider'))
  for (const name of Object.keys(files)) {
    const item=await send({action:'source',file:name})
    assert.equal(item.path,files[name])
    assert.ok(item.text.length>0)
  }
  for (const name of ['../.env','__proto__','provider'])assert.ok((await f.call('owner',path,{...get,file:name})).status>=400)
  const {text,base,draft}=await send(get)
  assert.equal(draft,null)
  const propose=after=>({file,action:'review',base,previous:'',proposal:{summary:'Synthetic edit',edits:[{before:text,after}]}})
  assert.equal((await send(propose('const = 1'),422)).code,'syntax')
  const after='// Synthetic revision\n'+text
  const proposal=propose(after)
  const checked=await send(proposal)
  assert.equal(checked.preview.edits[0].after,after)
  const stage={...proposal,action:'stage',confirm:true,receipt:checked.receipt}
  await send({...stage,confirm:false},409)
  await send({...stage,base:'changed'},409)
  await send({...stage,proposal:propose(after+' ').proposal},409)
  const {draft:saved}=await send(stage)
  const recovered=await send(get)
  assert.equal(recovered.text,text)
  assert.equal(recovered.draft.text,after)
  assert.equal(recovered.draft.stamp,saved.stamp)
  await send(stage,409)
  await send({...stage,action:'discard'},409)
  await send({...stage,action:'discard',previous:saved.stamp})
  assert.equal((await send(get)).draft,null)
})

test('Finance can work on ledger views in a private draft, without access to server files or publishing',async t=>{
  const f=await fixture()
  t.after(f.close)
  const users=await f.all()
  await f.join('assistant')
  const path='/api/bos/development',send=(body,status=200)=>f.request('finance',path,body,status)
  const {files}=await send()
  assert.deepEqual(Object.keys(files).sort(),['core','liquidity','payments','reports'])
  for(const file of Object.keys(files)){
    const item=await send({action:'source',file})
    assert.match(item.path,/^app\/components\/team\/ledger\//)
  }
  for(const file of ['finance','chat','space','provider','../.env','__proto__','constructor']){
    for(const action of ['source','review','stage','discard'])await send({action,file},403)
  }
  const file='reports',get={action:'source',file}
  const {text,base}=await send(get)
  const before=text.split('\n').find(line=>line.length>12&&text.split(line).length===2)
  const after='// Synthetic finance proposal\n'+before
  const edit={file,base,previous:'',proposal:{summary:'Improve reports',edits:[{before,after}]}}
  const {receipt}=await send({...edit,action:'review'})
  const stage={...edit,action:'stage',receipt,confirm:true}
  const {draft}=await send(stage)
  assert.equal((await send(get)).draft.stamp,draft.stamp)
  assert.equal((await send(get)).text,text)
  assert.equal((await f.request('owner',path,get)).draft,null)
  await send(stage,409)
  await send({...stage,action:'deploy',previous:draft.stamp},422)
  await f.request('assistant',path,get,403)
  const proposal={action:'send',kind:'chat',requestId:randomUUID(),recipientId:'@owner',body:'bOS Finance · Synthetic request'}
  for(const status of [201,200])await f.request('finance','/api/core/comms',proposal,status)
  const thread='/api/core/comms?kind=chat&peer='+users.finance.id
  const {messages}=await f.request('owner',thread)
  assert.equal(messages.filter(m=>m.body===proposal.body).length,1)
  await f.request('buyer',thread,undefined,404)
  await f.act('owner','revoke',{id:users.finance.id})
  await send(get,403)
})
