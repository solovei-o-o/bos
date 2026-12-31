import test from 'node:test'
import {identityOffice,acl,limited} from './access-fixture.mjs'
import {assert,graph,office,id,spec,sample} from './fixture.mjs'
import {organizationTemplate} from '../../../app/lib/enterprise/organization.ts'

test('Studio · immutable drafts, approvals, branch tests, replay and restart',async t=>{
  const {a,member,get,post,save,simulate}=await office(t)
  const peer=await member('affiliate','TestUser')
  assert.equal((await get()).canDesign,true)
  const f=spec('funnel'),rid=id()
  const b={body:f,id:null,revision:0,requestId:rid}
  const draft=await post('save',b,peer)
  assert.equal((await post('save',b,peer)).replayed,true)
  const view='?view=design&id='+draft.id
  assert.equal((await get(view,peer)).body.title,f.title)
  assert.equal((await get()).designs.length,0)
  await get(view+'&version=1',undefined,403)
  const d={id:draft.id,revision:1}
  await post('publish',d,peer,403)
  await post('submit',d,peer,409)
  await save(f,peer,draft.id,0,409)
  assert.equal((await simulate(draft,sample,peer)).state,'completed')
  assert.equal((await get(view,peer)).tests[0].result.volume,81)
  assert.equal(a.db.prepare('select count(*) n from bos_fin_events').get().n,0)
  await post('submit',d,peer)
  assert.equal((await get(view)).tests[0].result.volume,81)
  await post('note',{...d,revision:2,text:'Reviewed · TEST'})
  await post('publish',{...d,revision:2})
  const blocked=spec('funnel');blocked.steps[1].next='s1'
  const edit=await save(blocked,peer,draft.id,3)
  assert.equal((await simulate(edit,sample,peer)).state,'invalid')
  await post('submit',{...d,revision:4},peer,409)
  await a.stop();await a.start()
  assert.equal((await get(view)).version,1)
  const saved=await get(view,peer)
  assert.equal(saved.notes.length,1)
  assert.equal(saved.version,2)
  assert.equal(saved.versions.length,2)
  assert.throws(()=>a.db.prepare('DELETE FROM bos_erp_versions').run(),/append_only/)
})
test('Studio · duty union, ceilings, reporting cycles and authorization on next request',async t=>{
  const {get,post,save,member,simulate}=await office(t)
  const buyer=await member('affiliate','Eva')
  const org=organizationTemplate('Company · TEST',['Lead','Buyer','QA'])
  org.roles[0].members=[buyer.member];org.roles[1].members=[buyer.member]
  org.roles[2].grants=['post'];org.roles[2].members=[buyer.member]
  org.roles[0].parent='role2'
  await save(org,buyer,null,0,403)
  const r=await save(org)
  assert.equal((await simulate(r,{})).state,'conflict')
  const v=await get('?view=design&id='+r.id)
  const codes=v.tests[0].result.issues.map(i=>i.code)
  assert.ok(codes.includes('sod')&&codes.includes('manager_loop')&&codes.includes('ceiling'))
  await post('publish',{id:r.id,revision:1},undefined,409)
  org.roles[0].members=[];org.roles[0].parent='';org.roles[2].members=[]
  const clear=await save(org,undefined,r.id,1)
  assert.equal((await simulate(clear,{})).state,'completed')
  await post('publish',{id:r.id,revision:2})
  assert.deepEqual((await get('',buyer)).duties,['request','work'])
  assert.equal((await get('',buyer)).canDesign,false)
  await save(spec('custom'),buyer,null,0,403)
  await get('?view=design&id='+r.id,buyer,403)
  await get('?view=history',buyer,403)
  const inherit=structuredClone(org)
  inherit.roles[1].inherits='role1'
  assert.equal((await simulate(await save(inherit,undefined,r.id,3),{})).state,'conflict')
})
test('ERP · master hierarchy and scoped references',async t=>{
  const {seed,card,get,post,member}=await office(t)
  const {unit,profit}=await seed()
  const customer=await card('party','CUS')
  const service=await card('service','DEV')
  const project=await card('project','X1',profit)
  await card('employee','ALEX',unit)
  assert.ok(customer&&service&&project)
  const buyer=await member('affiliate','Lina')
  assert.equal((await get('?view=registry&search=x1')).count,1)
  assert.ok(!(await get('',buyer)).records.cards.some(c=>c.kind==='employee'))
  await get('?view=registry&kind=employee',buyer,403)
  await post('archiveCard',{id:unit,revision:1},undefined,409)
  await post('saveCard',{kind:'project',id:null,revision:0,code:'X2',name:'X2',parent:customer,anchor:null},undefined,409)
  await post('saveCard',{kind:'party',id:null,revision:0,code:'CUS',name:'X2',parent:null,anchor:null},undefined,409)
  await post('saveCard',{kind:'party',id:null,revision:0,code:'P1',name:'X2',parent:null,anchor:id()},undefined,409)
  await post('saveCard',{kind:'legal',id:null,revision:0,code:'AC',name:'X2',parent:null,anchor:null},buyer,403)
})
test('Blueprints · each controlled route requires its milestones, safe integers and explicit endpoints',()=>{
  for(const kind of graph.cycles){
    const plan=spec(kind)
    assert.equal(graph.simulate(plan,sample).state,'completed')
    if(kind!=='funnel'&&kind!=='custom'){
      const d=structuredClone(plan)
      d.steps[0].next=d.steps.at(-1).id
      assert.equal(graph.simulate(d,sample).state,'invalid')
    }
  }
  const plan=spec('custom')
  const choice=graph.blankStep('start','branch','Value')
  choice.threshold=15000;choice.next='s1';choice.otherwise='s3'
  plan.steps.push(choice);plan.start=choice.id
  assert.equal(graph.simulate(plan,{...sample,amount:14999}).trace.length,2)
  assert.equal(graph.simulate(plan,{...sample,amount:15000}).trace.length,4)
  assert.equal(graph.simulate(plan,{...sample,decline:'s2'}).state,'declined')
  assert.equal(graph.simulate(plan,{...sample,seats:{s1:'same',s2:'same'}}).state,'conflict')
})

test('Studio · role readiness follows current device and data permissions, without disclosing the employee to other designers',async t=>{
  const {get,save,post,release,member,rule,device,manage,simulate}=await identityOffice(t)
  const eva=await member('worker','Eva')
  const org=organizationTemplate('Company · TEST',['Director','Writer'])
  org.roles[1].members=[eva.member]
  await release(org)
  const flow=spec('funnel')
  flow.steps[1].role='role2'
  const edit=await save(flow)
  const design={id:edit.id,revision:1}
  const last=async()=>(await get('?view=design&id='+edit.id)).tests[0]
  assert.equal((await simulate(edit)).state,'completed')
  await rule('member',eva.member,{...acl.native(),front:'focus'})
  assert.equal((await last()).current,true,'a layout preference is not a revocation')
  await rule('member',eva.member,acl.selected())
  assert.equal((await last()).current,false)
  assert.equal((await post('publish',design,undefined,409)).code,'rehearsal_required')
  assert.equal((await simulate(edit)).state,'invalid')
  const report=await last()
  assert.ok(report.result.issues.some(i=>i.code==='access'&&i.step==='s2'))
  assert.ok(!JSON.stringify(report).includes(eva.member))
  await rule('member',eva.member,{...limited(),verified:true})
  const dev=await device()
  const request=await dev.register(eva)
  assert.equal((await simulate(edit)).state,'invalid','pending device is not sufficient')
  await manage({action:'approve',id:request.pendingId,code:request.deviceCode,rule:{...limited(),rights:acl.rights(1)}})
  assert.equal((await simulate(edit)).state,'invalid','read only device cannot advance a case')
  await rule('device',request.pendingId,limited('space'))
  await dev.register(eva,'use')
  assert.equal((await simulate(edit)).state,'completed')
  await post('publish',design)
  const task={design:edit.id,version:1,subject:'TEST · launch',inputs:{amount:0,currency:'USD',volume:1000,funnel:null},code:'SALES1'}
  const run=await post('begin',task)
  const move={action:'advance',id:run.id,decision:'next',note:'TEST',actual:123,account:null,evidence:'TEST'}
  await post('advance',{...move,revision:1})
  await post('advance',{...move,revision:2},eva)
  await manage({action:'revoke',id:request.pendingId})
  assert.equal((await post('begin',{...task,code:'SALES2'},undefined,409)).code,'role_unavailable')
})
test('Studio · independent approval must be possible even when one person holds two roles',async t=>{
  const {save,release,member,simulate,get}=await identityOffice(t)
  const eva=await member('worker','Eva')
  const org=organizationTemplate('Company · TEST',['Director','Writer'])
  org.roles[0].members=org.roles[1].members=[eva.member]
  org.roles[1].grants=['work']
  await release(org)
  const flow=spec('custom')
  flow.steps[0].role='role2'
  flow.steps[1].role='role1'
  const edit=await save(flow)
  assert.equal((await simulate(edit)).state,'invalid')
  const [last]=(await get('?view=design&id='+edit.id)).tests
  assert.ok(last.result.issues.some(i=>i.code==='sod'&&i.step==='s2'))
})
