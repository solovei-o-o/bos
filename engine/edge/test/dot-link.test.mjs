import test from 'node:test'
import {strict as assert} from 'node:assert'
import {connect,response} from './dot-client.mjs'
import {fixture,edgeHost,credentials} from './harness.mjs'
const path='/api/bos/dot-live'
test('Only this workspace’s registered plugin can be offered for account setup',async t=>{
 const id='plugin_asdk_app_'+'f'.repeat(32)
 const {connectionSettings}=await import('../../../app/lib/chatgpt-workspace.mjs')
 for(const v of [undefined,'https://evil.invalid',id+'/check',id+'?user',id+'#frag','openid',id+'\\n',true]){
   assert.equal(connectionSettings(v),'https://chatgpt.com/plugins')
 }
 const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture',BOS_CHATGPT_PLUGIN_ID:id}})
 t.after(f.close);await f.pin();await f.all()
 const member=await f.request('buyer',path,{op:'connection'})
 assert.equal(member.linked,false)
 assert.equal(connectionSettings(member.plugin),'https://chatgpt.com/settings/plugins-settings/'+id)
 await connect(f)
 assert.equal((await f.request('owner',path,{op:'connection'})).plugin,id)
 assert.deepEqual(await f.request('buyer',path,{op:'status'}),{linked:false})
})
test('Cloud 3D · unique ChatGPT callback and issuer are pinned per company',async t=>{
 const callback='https://chatgpt.com/connector/oauth/testAB123456'
 const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture',BOS_DOT_CALLBACK:callback}})
 t.after(f.close);await f.pin();await f.all()
 const rpc=await connect(f,'owner',callback)
 assert.equal((await rpc('tools/list')).status,200)
})
test('Cloud 3D · OAuth authorizes a live counter check for exactly the linked member',async t=>{
 const f=await fixture({bindings:{...credentials(),BOS_DOT_OFFICE:'fixture'}})
 t.after(f.close);await f.pin();await f.all()
 assert.equal((await f.mf.dispatchFetch(edgeHost+'/mcp',{method:'POST',body:'{}'})).status,401)
 const rpc=await connect(f)
 assert.ok((await f.request('owner',path,{op:'status'})).linked)
 assert.equal((await f.request('buyer',path,{op:'status'})).linked,false)
 const available=await response(await rpc('tools/list'))
 assert.deepEqual(available.result.tools.map(t=>t.name),['bos_cloud_focus','bos_dot_follow','bos_workspace_activity','bos_dot_take','bos_dot_save'])
 const publicTools=available.result.tools.filter(t=>!t.securitySchemes?.[0]?.scopes?.includes('dot:assist'))
 assert.equal(publicTools.length,3)
 assert.ok(publicTools.every(t=>t.annotations.readOnlyHint&&!t.annotations.destructiveHint))
 assert.equal(available.result.tools.find(t=>t.name==='bos_dot_save').annotations.readOnlyHint,false)
 assert.ok((await response(await rpc('tools/call',{name:'bos_dot_reply'}))).error)
 const query=()=>rpc('tools/call',{name:'bos_cloud_focus',arguments:{}})
 const request=query()
 const {run}=await f.request('owner',path,{op:'watch',after:''})
 assert.ok(run)
 assert.equal((await f.request('buyer',path,{op:'watch',after:''})).run,undefined)
 const counts={tasks:2,expenses:1,pending:3,partial:false,more:false}
 const action={op:'receipt',run,counts}
 assert.deepEqual(await f.request('buyer',path,action),{linked:false})
 assert.equal((await f.call('owner',path,{...action,counts:{...counts,content:'never forward'}})).status,400)
 assert.equal((await f.call('owner',path,{...action,run:'0'.repeat(48)})).status,409)
 await f.request('owner',path,action)
 const reply=JSON.parse((await response(await request)).result.content[0].text)
 assert.ok(reply.at)
 assert.deepEqual(reply,{status:'verified',...counts,at:reply.at})
 assert.deepEqual(await f.request('owner',path,action),{ok:true})
 assert.equal((await f.call('owner',path,{...action,counts:{...counts,tasks:12}})).status,409)
 assert.equal((await f.call('owner',path,{...action,counts:null})).status,409)
 assert.equal((await f.call('owner',path,{...action,counts:{...counts,extra:1}})).status,400)
 await f.request('owner',path,{op:'disconnect'})
 assert.deepEqual(await f.request('owner',path,action),{linked:false})
 assert.equal((await query()).status,403)
})
test('Cloud 3D link is disabled until explicitly enabled in the right deployment',async t=>{
 const f=await fixture();t.after(f.close);await f.pin();await f.all()
 assert.equal((await f.mf.dispatchFetch(edgeHost+'/mcp')).status,404)
 assert.equal((await f.call('owner',path,{op:'enroll'})).status,404)
})
