import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './harness.mjs'

test('Release lab checks syntax, role, receipt, stale tabs and isolation from running code',async t=>{
  const f=await fixture()
  t.after(f.close)
  await f.all()
  const path='/api/bos/development',file='space'
  const get={action:'source',file}
  for(const who of ['finance','buyer','visitor','']){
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
