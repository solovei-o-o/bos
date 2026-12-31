import test from 'node:test'
import {listen} from '../../dist/runtime/http.mjs'
import {assistants} from './agent-fixture.mjs'
import {assert,id} from './fixture.mjs'
import {acl,limited} from './access-fixture.mjs'
import {localWorker} from '../../dist/runtime/local-model.mjs'
import {agentCatalog} from '../../dist/runtime/core.mjs'
const first=(row,k)=>row.steps[0].facts.items.find(m=>m.key===k)

test('Core · orchestration, real scoped aggregates, encrypted history and forgetting',async t=>{
  const {a,owner,member,get,add,perform,act,run,status,put}=await assistants(t)
  const me=await get()
  assert.equal(me.owner,true)
  assert.deepEqual(me.agents.map(r=>r.id),['core'])
  assert.deepEqual(me.areas,[...agentCatalog.modules])
  const children=[]
  for(const key of me.areas)children.push((await add('Desk '+key,key)).id)
  const before=await perform(owner,{agent:children[6]})
  assert.equal(first(before,'active').value,0)
  const amy=await member('worker','Amy')
  const after=await perform(owner,{agent:children[6]})
  assert.deepEqual(first(after,'active'),{key:'active',value:1,before:0})
  assert.equal((await get(owner,'memory&id='+children[6])).history.length,2)
  await run(owner,{children},422)
  const report=await perform(owner,{children:children.slice(0,6)})
  assert.equal(report.steps.length,7)
  const result=report.steps.at(-1)
  assert.equal(result.subtotals.length,6)
  assert.equal(result.facts.items[0].value,6)
  assert.equal(report.active,7)
  assert.ok(report.steps.every(s=>s.phase==='ready'&&s.message===''))
  assert.doesNotMatch(JSON.stringify(report),/TEST Amy|example\.test/)
  for(const table of ['bos_ai_memory','bos_commands','bos_ai_runs','bos_ai_steps','lg_core_action_log'])
    assert.doesNotMatch(JSON.stringify(a.db.prepare('select * from '+table).all()),/TEST pending work|"before":0/)
  await status(amy,report.id,403)
  await get(amy,'memory&id='+children[6],403)
  await run(amy,{children:[children[6]]},403)
  await add('bad','tasks',{},403,amy)
  await run(amy,{text:'My password: credentials'},422)
  const r=await perform(amy,{agent:children[0]})
  assert.equal(first(r,'total').before,undefined)
  await act(owner,'forget',{agent:children[0]})
  assert.ok((await status(amy,r.id)).state==='ready')
  await status(owner,report.id,403)
  assert.equal((await get(owner,'memory&id='+children[0])).history.length,0)
  await put('switch',{what:'agent',id:children[0],enabled:false})
  await run(amy,{agent:children[0]},403)
  await put('remove',{what:'agent',id:children[0]})
  assert.ok(!(await get()).agents.some(v=>v.id===children[0]))
})
test('Personal delegation · separate authorizations for assignment, work and sharing',async t=>{
  const {a,owner,member,add,act,put,get,status,run,perform,rule}=await assistants(t)
  const amy=await member('worker','Amy'),sam=await member('worker','Sam')
  const target={kind:'employee',member:amy.member}
  await add('Test','ledger',target,403)
  const agent=(await add('Individual','tasks',target)).id
  assert.ok((await get(amy)).agents.some(a=>a.id===agent&&a.mine))
  assert.ok(!(await get(sam)).agents.some(a=>a.id===agent))
  await run(owner,{agent},403)
  await run(sam,{agent},403)
  const text='TEST do something'
  const {id:flow}=await put('assign',{agent,text})
  assert.equal((await get(sam)).requests.length,0)
  assert.equal((await get(amy)).requests[0].text,text)
  assert.doesNotMatch(JSON.stringify(a.db.prepare('select * from bos_ai_assignments').all()),/TEST do/)
  const data={agent,flow,text,version:1}
  await run(amy,{...data,text:'change'},409)
  await act(sam,'decline',{id:flow,version:1},403)
  const r=await perform(amy,data)
  await status(owner,r.id,403)
  const current=(await get()).requests[0]
  assert.equal(current.run,undefined)
  assert.equal(current.state,'review')
  assert.equal(current.shared,undefined)
  const result={id:flow,version:3,text:'Prepared by Amy'}
  await act(owner,'share',result,403)
  await act(amy,'share',result)
  assert.equal((await get()).requests[0].shared,result.text)
  await act(amy,'share',result,409)
  const saved=await put('assign',{agent,text})
  const denied=acl.selected()
  denied.rights.tasks=0
  denied.rights.agents=2
  await rule('member',amy.member,denied)
  await status(amy,r.id,403)
  await run(amy,{...data,flow:saved.id},403)
  await put('assign',{agent,text},403)
  assert.ok(!(await get(amy)).agents.some(r=>r.id===agent))
  await put('remove',{what:'agent',id:agent},409)
  await act(owner,'recall',{id:saved.id,version:1})
  await put('remove',{what:'agent',id:agent})
  await rule('member',amy.member,acl.selected())
  await run(amy,{},403)
})
test('Local Qwen · uses the installed model, without leaking a server address or a credential',async t=>{
  const {a,owner,perform,run,add}=await assistants(t)
  await add('Node','tasks',{provider:'local'},409)
  const seen=[]
  a.current.agent=localWorker({model:'bos-x-35b',processor:{type:'server',model:'35b'},exchange:async p=>{
    seen.push(p)
    return {choices:[{message:{role:'assistant',content:'TEST reply'},finish_reason:'stop'}],
      usage:{prompt_tokens:120,completion_tokens:10}}
  }})
  await add('bOS Core','core',{id:'core',provider:'local',kind:'core',skill:'plan'})
  await run(owner,{},409)
  const out=await perform(owner,{paid:true})
  assert.equal(out.steps.at(-1).message,'TEST reply')
  assert.equal(out.tokens,130)
  assert.equal(seen.length,1)
  assert.equal(seen[0].model,'bos-x-35b')
  const [system,user]=seen[0].messages
  assert.equal(system.role,'system')
  assert.match(system.content,/read-only bOS work analyst/)
  assert.equal(user.role,'user')
  const input=JSON.parse(user.content)
  assert.equal(input.question,'TEST pending work')
  assert.equal(system.content.includes(input.question),false)
  assert.equal(input.observation.area,'core')
  assert.ok(!input.modules)
  assert.doesNotMatch(JSON.stringify(seen),/TEST Company|@example|userId|personId|contextId|127\.0\.0\.1/)
})

test('Core · visible team defaults follow effective grants, never spawn hidden or personal agents',async t=>{
  const {a,owner,member,run,get,add,put,act,inspect,rule}=await assistants(t)
  const bob=await member('worker','Bob')
  const shared=(await add('Schedule','tasks')).id
  const restricted=(await add('Reviewer','ledger')).id
  const personal=(await add('Staff','tasks',{kind:'employee',member:bob.member})).id
  await put('group',{members:[personal]},403)
  await put('group',{members:[shared,shared]},422)
  await put('group',{members:[shared]},403,bob)
  await put('group',{members:[shared,restricted]})
  assert.deepEqual((await get()).team,[shared,restricted])
  const theirs=await get(bob)
  assert.deepEqual(theirs.team,[shared])
  await run(bob,{children:[restricted]},403)
  assert.equal((await inspect(bob,(await run(bob,{children:theirs.team})).id)).total,2)
  const {id:flow}=await put('assign',{agent:personal,text:'Test for Bob'})
  const limitedToReports=limited()
  limitedToReports.rights.tasks=0
  await rule('member',bob.member,limitedToReports)
  const hidden=await get(bob)
  assert.deepEqual(hidden.team,[])
  assert.deepEqual(hidden.requests,[])
  await act(owner,'recall',{id:flow,version:1})
  await put('remove',{what:'agent',id:shared})
  assert.equal(a.db.prepare('select count(*) n from bos_ai_group where agent=?').get(shared).n,0)
})
test('Core · model access is independent from reading and editing data and is checked before transport',async t=>{
  const {a,member,run,get,add,put,role,rule,send,browse}=await assistants(t)
  const peer=await member('worker','Kai')
  const token='sk-or-v1-'+id().replaceAll('-',''),calls=[]
  a.current.aiTransport=async (url,params)=>{
    calls.push(url)
    return Response.json(url.endsWith('/models')?{data:[{id:'qwen/test'}]}:{data:{}})
  }
  const install={action:'provider',kind:'openrouter',token,model:'qwen/test',id:null,name:'Cloud Demo',limit:5,
    requestId:id(),revision:(await get()).revision}
  const {id:provider}=await send(undefined,'agents',install)
  assert.equal((await send(undefined,'agents',install)).replayed,true)
  assert.equal(calls.length,2)
  const {id:agent}=await add('Analyst','tasks',{provider})
  await put('group',{members:[agent]})
  assert.deepEqual((await get(peer)).team,[agent])
  const narrow=limited()
  narrow.fields=narrow.fields.filter(f=>f!=='remoteAI')
  await rule('member',peer.member,narrow)
  const viewer=await get(peer)
  assert.deepEqual(viewer.team,[])
  assert.deepEqual(viewer.outbound,[])
  assert.equal(viewer.agents.find(r=>r.id===agent).available,false)
  await run(peer,{children:[agent],paid:true},403)
  await add('for staff','tasks',{provider,member:peer.member,kind:'employee'},403)
  assert.equal(calls.length,2)
})

test('Core · install several module or personal agents atomically without starting an inference',async t=>{
  const {a,owner,member,get,act,put,run,perform,rule}=await assistants(t)
  const amy=await member('worker','Amy'),sam=await member('worker','Sam')
  const item=(module,member='')=>({name:'TEST '+module,member,module,skill:'review'})
  const modules={items:[item('tasks'),item('registry'),item('studio')],days:30,provider:'metrics',useByDefault:true}
  const before=await get()
  const requestId=id()
  const save={revision:before.revision,requestId,...modules}
  await act(owner,'bundle',save)
  assert.ok((await act(owner,'bundle',save)).replayed)
  const current=await get()
  assert.equal(current.team.length,3)
  assert.equal(current.agents.length,4)
  assert.equal(current.jobs.length,0)
  assert.equal(current.providers.every(p=>p.used===0),true)
  await put('bundle',modules,403,amy)
  await put('bundle',{...modules,items:[item('leads'),item('tasks')]},409)
  assert.equal((await get()).agents.length,4)
  assert.equal((await perform(owner,{children:current.team})).steps.length,4)
  const assistantsForTeam={...modules,useByDefault:false,items:[item('tasks',amy.member),item('tasks',sam.member)]}
  await put('bundle',{...assistantsForTeam,items:[item('tasks',amy.member),item('ledger',sam.member)]},403)
  assert.equal((await get()).agents.length,4)
  await put('bundle',assistantsForTeam)
  const staff=await get(amy)
  const own=staff.agents.find(n=>n.member===amy.member)
  assert.ok(own)
  assert.deepEqual(staff.categories,[])
  assert.ok(!staff.agents.some(n=>n.member===sam.member))
  await run(owner,{agent:own.id},403)
  await run(sam,{agent:own.id},403)
  assert.equal((await perform(amy,{agent:own.id})).steps.length,1)
  await rule('member',amy.member,acl.selected())
  assert.equal((await get(amy)).remoteAI,false)
  assert.equal((await get()).agents.find(n=>n.id===own.id).link,'restricted')
  assert.equal(a.db.prepare('select count(*) n from bos_ai_assignments').get().n,0)
})

test('Core · private thread summaries never merge between accounts, threads or generations',async t=>{
  const {a,owner,member,get,run,perform,act}=await assistants(t)
  const amy=await member('worker','Amy')
  const line='12'.repeat(32),other='56'.repeat(32)
  const request=await perform(owner,{line})
  await perform(owner,{line:other})
  await perform(owner,{})
  const visible=(await get(owner,'home&line='+line)).jobs
  assert.deepEqual(visible.map(q=>q.id),[request.id])
  assert.equal((await get(amy,'home&line='+line)).jobs.length,0)
  assert.equal((await get(amy,'home&line='+other)).jobs.length,0)
  await run(owner,{line:'raw-name'},422)
  await run(owner,{line:null},422)
  await get(owner,'home&line=invalid',422)
  assert.equal(a.db.prepare('select count(*) n from bos_ai_threads').get().n,2)
  await act(owner,'forget',{agent:'*'})
  assert.equal(a.db.prepare('select count(*) n from bos_ai_threads').get().n,0)
})

test('Module subscriptions · record only changed counts and keep collection outside model execution',async t=>{
  const {a,owner,member,get,send,act,put,add,perform,rule}=await assistants(t)
  const {db}=a
  const p=(await add('People','people')).id
  const watch=(id,person=owner,want=200,previous=null)=>put('watch',{id,previous},want,person)
  const sample=(person=owner,status=200)=>send(person,'agents',{action:'sample'},status)
  let calls=0
  a.current.aiTransport=async()=>{calls++;throw Error('offline')}
  await watch('core',owner,422)
  const active=await watch(p)
  await watch(p,owner,409)
  const pair=await Promise.all([sample(),sample()])
  assert.equal(pair[0].changed+pair[1].changed,1)
  const amy=await member('worker','Amy')
  await watch(p,amy,403)
  const personal=(await add('Assigned','tasks',{kind:'employee',member:amy.member})).id
  await watch(personal,owner,403)
  const authorized=await watch(personal,amy)
  assert.equal((await get(owner)).agents.find(a=>a.id===personal).watch,undefined)
  await watch(personal,amy,409,id())
  assert.equal((await sample(amy)).changed,1)
  const view=()=>get(owner,'memory&id='+p)
  assert.equal((await sample()).changed,0)
  const tick=()=>db.prepare('update bos_ai_watches set checked_at=null where id=?').run(active.id)
  tick()
  assert.equal((await sample()).changed,1)
  tick()
  assert.deepEqual(await sample(),{sampled:1,changed:0})
  assert.deepEqual((await view()).history.map(r=>r.items[0].value),[1,0])
  assert.equal(db.prepare('select count(*) n from bos_ai_steps').get().n,0)
  assert.equal(db.prepare('select count(*) n from bos_ai_usage').get().n,0)
  assert.equal(calls,0)
  await watch(p,owner,200,active.id)
  assert.equal((await sample()).sampled,0)
  await watch(p)
  await act(owner,'forget',{agent:p})
  assert.equal((await view()).history.length,0)
  assert.equal((await sample()).sampled,0)
  assert.equal((await get(amy)).agents.find(a=>a.id===personal).watch.id,authorized.id)
  await rule('member',amy.member,acl.selected())
  await sample(amy,403)
  assert.equal((await get(amy)).agents.find(a=>a.id===personal)?.watch,undefined)
  await put('switch',{what:'agent',enabled:false,id:personal})
  assert.equal(db.prepare('select count(*) n from bos_ai_watches').get().n,0)
  const local=await perform(owner,{})
  assert.equal(local.steps.at(-1).facts.area,'tasks')
})

test('Core dispatch · atomic handoff, no implicit AI calls and no disclosure of other recipients or personal runs',async t=>{
  const {a,owner,member,add,act,put,get,status,perform,rule}=await assistants(t)
  const first=await member('worker','Julia'),second=await member('worker','Jo')
  const personal=async(p,name)=>(await add(name,'tasks',{member:p.member,kind:'employee'})).id
  const agent=await personal(first,'First'),other=await personal(second,'Second'),extra=await personal(first,'Extra')
  const text='TEST dispatch quarterly review'
  const data={text,agents:[agent,other]}
  const requestId=id(),revision=(await get()).revision
  await put('dispatch',data,403,second)
  await put('dispatch',{text,agents:[agent,extra]},422)
  await put('dispatch',{text,agents:[agent,agent]},422)
  await put('dispatch',{text,agents:[agent,id()]},403)
  await rule('member',second.member,acl.selected())
  await act(owner,'dispatch',{...data,revision},409)
  await put('dispatch',data,403)
  assert.equal((await get(first)).requests.length,0)
  await rule('member',second.member,null)
  const sent=await put('dispatch',{...data,requestId})
  assert.equal((await put('dispatch',{...data,requestId})).replayed,true)
  const view=async()=> (await get()).requests
  assert.ok((await view()).every(q=>q.dispatch===sent.id&&q.participants===2))
  assert.equal((await view()).length,2)
  assert.equal(a.db.prepare('select count(*) n from bos_ai_runs').get().n,0)
  const [self]= (await get(first)).requests
  const [peer]= (await get(second)).requests
  assert.ok(self&&peer&&self.id!==peer.id)
  assert.equal(self.dispatch,undefined)
  assert.equal(self.participants,undefined)
  assert.ok(!JSON.stringify(await get(first)).includes(other))
  await act(first,'decline',{id:peer.id,version:1},403)
  const job=await perform(first,{agent,flow:self.id,text,version:self.version})
  await status(owner,job.id,403)
  assert.equal((await view()).find(q=>q.id===self.id).shared,undefined)
  const report='TEST shared only'
  await act(first,'share',{id:self.id,version:3,text:report})
  await act(second,'decline',{id:peer.id,version:1})
  assert.equal((await view()).find(q=>q.id===self.id).shared,report)
  assert.equal((await view()).find(q=>q.id===peer.id).state,'declined')
  assert.ok(!JSON.stringify(await get(second)).includes(report))
  assert.doesNotMatch(JSON.stringify(a.db.prepare('select * from bos_ai_assignments').all()),/TEST dispatch|TEST shared/)
  a.db.prepare('DELETE FROM bos_ai_assignments WHERE id IN (?,?)').run(self.id,peer.id)
  assert.equal(a.db.prepare('select count(*) n from bos_ai_dispatches').get().n,0)
})

test('Core · preinstall before pairing, intersection of provider and module on a single authorized device',async t=>{
  const {a,member,get,add,put,rule,device,manage,relog,attach}=await assistants(t)
  const bob=await member('worker','Bob')
  const target={kind:'employee',member:bob.member}
  const state=async()=> (await get()).people.find(p=>p.id===bob.member)
  await rule('member',bob.member,{...acl.native(),verified:true})
  const {id:agent}=await add('Desk','tasks',target)
  assert((await state()).pending)
  const config=async()=> (await get()).agents.find(n=>n.id===agent)
  assert.equal((await config()).link,'device')
  assert.equal((await config()).available,false)
  const text='Test task for a registered browser'
  await put('assign',{agent,text},403)
  const approve=async(p,rule)=>{
    const row=await (await device()).register(p)
    await manage({action:'approve',id:row.pendingId,code:row.deviceCode,rule})
    return row.pendingId
  }
  const offline=limited()
  offline.fields=offline.fields.filter(f=>f!=='remoteAI')
  const other=limited('focus')
  other.rights.tasks=0
  const desk=await approve(bob,offline)
  const spare=await approve(await relog(bob),other)
  assert.equal((await state()).pending,false)
  assert.equal((await config()).available,true)
  await put('assign',{agent,text})
  const flags=await state()
  assert(flags.modules.includes('tasks')&&flags.cloud.includes('studio'))
  assert(!flags.cloud.includes('tasks'))
  const calls=[]
  a.current.aiTransport=async url=>{
    calls.push(url)
    return Response.json(url.endsWith('/models')?{data:[{id:'qwen/test'}]}:{data:{}})
  }
  const provider=(await attach()).id
  await add('Remote','tasks',{...target,provider},403)
  await rule('device',desk,limited())
  assert((await state()).cloud.includes('tasks'))
  const remote=(await add('Remote','tasks',{...target,provider})).id
  await manage({action:'revoke',id:desk})
  assert.equal((await config()).link,'restricted')
  await put('assign',{agent:remote,text},403)
  await manage({action:'revoke',id:spare})
  assert.equal((await config()).link,'device')
  assert.equal(calls.length,2,'no model request during setup')
})

test('Server sampling · survives restart, follows the original browser and never calls a model',async t=>{
  const {a,member,owner,add,put,get,act,manage,rule}=await assistants(t)
  const p=(await add('Snapshots','people')).id
  const enable=(id,hours,want=200,user=owner)=>put('watch',{id,hours,previous:null},want,user)
  for(const hours of [0,2,12,-1,'8',null])await enable(p,hours,422)
  const receipt=await enable(p,4)
  const active=async()=> (await get()).agents.find(n=>n.id===p).watch
  const count=()=>a.db.prepare('select count(*) n from bos_ai_sampling').get().n
  assert.equal((await active()).until,receipt.until)
  assert.equal(count(),1)
  assert(Math.abs(Date.parse(receipt.until)-Date.now()-4*3600000)<10000)
  const sealed=a.db.prepare('select * from bos_ai_sampling').get()
  assert(!JSON.stringify(sealed).includes(owner.cookie.split('=').at(-1)))
  assert(!sealed.proof.includes('session'))
  await a.stop();await a.start()
  let calls=0
  a.current.aiTransport=async()=>{calls++;throw Error('Network disabled for tests')}
  const tick=async()=>{
    a.db.prepare('UPDATE bos_ai_watches SET checked_at=NULL').run()
    await Promise.all([a.current.coreAgents.tick(),a.current.coreAgents.tick()])
  }
  const memory=async()=> (await get(owner,'memory&id='+p)).history
  await tick()
  assert.equal((await memory()).length,1)
  const bob=await member('worker','Bob')
  await tick()
  await tick()
  const after=await memory()
  assert.equal(after.length,2)
  assert.equal(after[0].items.find(i=>i.key==='active').value,1)
  const privateAgent=(await add('Research','tasks',{kind:'employee',member:bob.member})).id
  await enable(privateAgent,8,200,bob)
  assert.equal(count(),2)
  await manage({action:'signOut',id:bob.member})
  await tick()
  assert.equal(count(),1)
  assert.equal(a.db.prepare('SELECT count(*) n FROM bos_ai_memory WHERE agent=?').get(privateAgent).n,0)
  const ana=await member('worker','Ana')
  const shared=(await add('Task feed','tasks')).id
  await enable(shared,1,200,ana)
  await rule('member',ana.member,acl.selected())
  await tick()
  assert.equal(count(),1)
  assert.equal(a.db.prepare('SELECT count(*) n FROM bos_ai_memory WHERE agent=?').get(shared).n,0)
  a.db.prepare('UPDATE bos_ai_sampling SET expires=?').run(new Date(Date.now()+1e6).toISOString())
  await tick()
  assert.equal(count(),0,'changing the expiry invalidates the grant')
  assert.equal((await active()).until,null)
  await put('watch',{id:p,previous:receipt.id})
  await enable(p,1)
  a.db.prepare("UPDATE bos_ai_sampling SET expires='2000-01-01'").run()
  await tick()
  assert.equal(count(),0)
  await enable(shared,1)
  await act(owner,'forget',{agent:'*'})
  assert.equal(count(),0)
  assert.equal(calls,0)
})

test('Core · a leased GPU requires external access, a fresh route and a distinct usage record',async t=>{
  const {a,owner,member,get,add,run,perform,input,act,put,rule}=await assistants(t)
  const amy=await member('worker','Amy')
  const seen=[]
  const connect=type=>localWorker({model:'bos-x-9b',processor:{type,model:'9b'},exchange:async p=>{
    seen.push(type)
    return {choices:[{message:{role:'assistant',content:'TEST reply'},finish_reason:'stop'}],
      usage:{prompt_tokens:120,completion_tokens:10}}
  }})
  a.current.agent=connect('server')
  const {id:worker}=await add('Desk','tasks',{provider:'local'})
  await put('group',{members:[worker]})
  const offline=limited()
  offline.fields=offline.fields.filter(f=>f!=='remoteAI')
  await rule('member',amy.member,offline)
  const saved=await get(amy)
  assert.deepEqual(saved.team,[worker])
  const request={agent:worker,paid:true}
  await perform(amy,request)
  assert.deepEqual(seen,['server'])
  a.current.agent=connect('vast')
  await act(amy,'run',{...input(request),revision:saved.revision},409)
  const locked=await get(amy)
  assert.deepEqual(locked.team,[])
  const find=r=>r.providers.find(row=>row.kind==='local')
  assert.equal(find(locked).compute,'vast')
  assert.equal(find(locked).ready,false)
  assert.equal(locked.agents.find(r=>r.id===worker).available,false)
  await run(amy,request,403)
  await add('for staff','tasks',{kind:'employee',member:amy.member,provider:'local'},403)
  assert.deepEqual(seen,['server'])
  const pre=await get()
  assert.match(find(pre).model,/Vast.ai/)
  assert.equal(find(pre).used,0)
  assert.ok(!JSON.stringify(pre).includes(a.current.agent.route))
  a.current.agent=connect('vast')
  await act(owner,'run',{...input(request),revision:pre.revision},409)
  await rule('member',amy.member,limited())
  await perform(amy,request)
  assert.deepEqual(seen,['server','vast'])
  assert.equal(find(await get()).tokens,130)
  const {total}=await get(owner,'usage&days=7')
  assert.equal(total.local,1)
  assert.equal(total.remote,1)
  assert.equal(total.vast,1)
  assert.equal(total.retired,0)
  assert.equal(total.tokens,260)
})

test('Core updates · scoped inbox, no missed notifications or text in the long poll',async t=>{
  const {owner,member,add,put,act,get,run,inspect,rule}=await assistants(t)
  const amy=await member('worker','Amy'),sam=await member('worker','Sam')
  const agent=(await add('Personal','tasks',{kind:'employee',member:amy.member})).id
  const read=async p=>(await get(p)).cursor
  const updates=(p,c,want)=>get(p,'updates&cursor='+c,want)
  const others=await read(sam),before=await read(amy)
  assert.match(before,/^[a-f0-9]{64}$/)
  await updates(amy,'INVALID',422)
  await updates(amy,before+'&member=Sam',422)
  await updates(amy,before+'&cursor='+others,422)
  const waiting=updates(amy,before)
  const sent=await put('assign',{agent,text:'TEST private task'})
  assert.deepEqual(await waiting,{changed:true})
  assert.deepEqual(await updates(amy,before),{changed:true})
  const after=await read(amy),manager=await read(owner)
  assert.notEqual(after,before)
  await act(sam,'decline',{id:sent.id,version:1},403)
  assert.equal(await read(amy),after)
  const running=await run(amy,{agent,flow:sent.id,text:'TEST private task',version:1})
  await inspect(amy,running.id)
  assert.deepEqual(await updates(owner,manager),{changed:true})
  const receipt=await get(owner)
  assert.equal(receipt.requests[0].state,'review')
  assert.equal(receipt.requests[0].shared,undefined)
  await act(amy,'share',{id:sent.id,text:'TEST checked',version:3})
  assert.deepEqual(await updates(owner,receipt.cursor),{changed:true})
  assert.equal(await read(sam),others)
  const allow=acl.selected()
  allow.rights.agents=0
  const last=await read(amy)
  await rule('member',amy.member,allow)
  await updates(amy,last,403)
})
test('Core updates · drop parked requests on disconnect, stop or limit, even across device scopes',async()=>{
  const {updates,touched}=await import('../../dist/runtime/agents/updates.mjs')
  const feed=updates(),one={binding:'A',scope:'laptop',areas:['tasks']},two={...one,scope:'review',areas:['people']}
  const cursor=feed.cursor(one),other=feed.cursor(two)
  const c=new AbortController(),wait=()=>feed.wait(one,cursor,c.signal)
  const active=Array.from({length:4},wait)
  assert.throws(wait,e=>e.status===429)
  c.abort()
  assert.deepEqual(await Promise.all(active),[false,false,false,false])
  const wake=feed.wait(one,cursor,new AbortController().signal)
  const quiet=feed.wait(two,other,new AbortController().signal)
  const sender={scope:'account'}
  touched(sender,{recipient:'A',module:'tasks',sender:'manager'})
  assert.equal(feed.cursor(one),cursor)
  feed.commit(sender)
  assert.equal(await wake,true)
  assert.equal(feed.cursor(two),other)
  feed.close()
  assert.equal(await quiet,false)
  assert.throws(wait,e=>e.status===503)
})

test('Another private listener cannot restart a running module, replace its model or double charge',{timeout:15000},async t=>{
  const {a,owner,run,inspect,add}=await assistants(t)
  const started=Promise.withResolvers(),release=Promise.withResolvers()
  let calls=0
  a.current.agent=localWorker({model:'bos-x-4b',processor:{type:'server',model:'4b'},exchange:async()=>{
    calls++
    started.resolve()
    await release.promise
    return {choices:[{message:{role:'assistant',content:'TEST · one response'},finish_reason:'stop'}],
      usage:{prompt_tokens:120,completion_tokens:10}}
  }})
  await add('Core','core',{id:'core',provider:'local',kind:'core',skill:'plan'})
  const {coreAgents,agent}=a.current
  const {id}=await run(owner,{paid:true})
  try{
    await started.promise
    await assert.rejects(listen(a.current,{disableJobs:true}),{code:'EADDRINUSE'})
    await assert.rejects(listen(a.current,{port:0,model:{}}),/replace the office model/)
    const view=await listen(a.current,{port:0,disableJobs:true})
    assert.equal(a.current.coreAgents,coreAgents)
    assert.equal(a.current.agent,agent)
    await view.stop()
  }finally{release.resolve()}
  const out=await inspect(owner,id)
  assert.equal(out.steps.at(-1).message,'TEST · one response')
  assert.equal(out.tokens,130)
  assert.equal(calls,1)
})

test('Core · separate active, planned, employee and historical counts, retain missing and zero independently',async()=>{
  const {prompt}=await import('../../dist/runtime/agents/context.mjs')
  const at='2026-12-25T10:00:00Z',prior='2026-12-24T10:00:00Z'
  const facts={area:'core',at,items:[{key:'agents',value:2},{key:'modules',value:2}]}
  const children=[
    {area:'tasks',at,prior,items:[{key:'active',value:0,before:2},{key:'planned',value:3,before:0},{key:'total',value:3}]},
    {area:'people',at,items:[{key:'active',value:4}]}
  ]
  const question='TEST · How many active tasks?'
  const {prompt:payload,instruction}=prompt(question,'en','brief',facts,children)
  assert.deepEqual(JSON.parse(payload),{question,observation:{area:'core',at,now:{agents:2,modules:2}},modules:[
    {area:'tasks',at,prior,now:{active:0,planned:3,total:3},before:{active:2,planned:0}},
    {area:'people',at,now:{active:4}}
  ]})
  assert.equal(instruction.includes(question),false)
  assert.match(instruction,/planned means not started/)
  assert.match(instruction,/enabled staff accounts/)
  assert.doesNotMatch(instruction,/Lead|ledger|approval/)
})
