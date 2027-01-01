import test from 'node:test'
import {strict as assert} from 'node:assert'
import {path,local,app,register,signed,native} from './native-client.mjs'
import {connect,response} from './dot-client.mjs'
import {fixture,credentials} from './harness.mjs'
import {callbackPort} from '../codex-login.mjs'

const setup=async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
  t.after(f.close);await f.pin();await f.all()
  return f
}

test('Codex · only the supported native IP callback can be paired from the owner’s signed workspace',async t=>{
  assert.equal(callbackPort(local),55372)
  for(const uri of [null,local+'#',local+'?x',local+'/',local.replace('55372','443'),local.replace('55372','65536'),
    local.replace('127.0.0.1','localhost'),local.replace('http:','https:'),local.replace('callback','start')]){
    assert.equal(callbackPort(uri),undefined)
  }
  const f=await setup(t)
  assert.equal((await f.call('owner',path,{op:'codex-open'})).status,409)
  const owner=await connect(f,'owner',undefined,false,true)
  const before=await f.request('owner',path,{op:'connection'})
  assert.ok(before.linked&&before.assist)
  assert.equal((await register(f)).status,400)
  for(const op of ['codex-open','codex-close','codex-status']){
    assert.equal((await f.call('buyer',path,{op})).status,403)
  }
  const flow=await signed(f)
  assert.equal((await register(f)).status,400)
  assert.equal((await flow.start()).status,403)
  assert.deepEqual(await f.request('owner',path,{op:'inspect',ref:flow.ref}),
    {host:'127.0.0.1',name:'Codex',port:55372,scope:'focus:read'})
  assert.equal((await f.call('buyer',path,{op:'inspect',ref:flow.ref})).status,403)
  assert.equal((await f.call('owner',path,{op:'allow',ref:flow.ref})).status,403)
  const cli=await native(f,flow)
  assert.deepEqual((await response(await cli('tools/list'))).result.tools.map(t=>t.name),
    ['bos_cloud_focus','bos_dot_follow','bos_workspace_activity'])
  assert.deepEqual((await response(await cli('tools/call',{name:'bos_workspace_activity',arguments:{minutes:60}}))).result.isError,false)
  assert.equal((await response(await cli('tools/call',{name:'bos_dot_take',arguments:{}}))).error.code,-32601)
  assert.equal((await response(await cli('events/list'))).error.code,-32601)
  assert.deepEqual(await f.request('owner',path,{op:'codex-status'}),{connected:true})
  assert.deepEqual(await f.request('owner',path,{op:'connection'}),before)
  assert.equal((await f.call('owner',path,{op:'codex-open'})).status,409)
  assert.deepEqual(await f.request('owner',path,{op:'codex-close'}),{connected:false})
  assert.equal((await cli('ping')).status,403)
  assert.equal((await owner('ping')).status,200)
  assert.equal((await f.request('owner',path,{op:'connection'})).assist,true)
})

test('Codex · a workstation cannot live longer than the ChatGPT link or be enabled by ordinary ChatGPT client enrollment',async t=>{
  const f=await setup(t)
  await connect(f)
  await f.request('owner',path,{op:'enroll'})
  assert.equal((await register(f)).status,400)
  await f.request('owner',path,{op:'codex-open'})
  for(const update of [{application_type:'web'},{client_name:'Application'},{scope:'dot:assist focus:read'},
    {redirect_uris:[local,'https://chatgpt.com/connector_platform_oauth_redirect']}]){
    assert.equal((await register(f,{...app,...update})).status,400)
  }
  const lost=await signed(f)
  await f.request('owner',path,{op:'codex-close'})
  assert.equal((await f.call('owner',path,{op:'allow',ref:lost.ref,local:true})).status,403)
  const current=await native(f,await signed(f))
  await f.request('owner',path,{op:'disconnect'})
  assert.equal((await current('ping')).status,403)
  assert.deepEqual(await f.request('owner',path,{op:'codex-status'}),{connected:false})
})
