import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {productFlows,workflowCatalog} from '../../app/lib/product-flows.ts'
import {slots} from '../../app/server/flow-record.ts'

const path='/api/team/workflows'
const day=()=>new Date().toISOString().slice(0,10)
const create=(flow='daily',language='uk')=>({action:'start',flow,language,day:day(),requestId:id()})
async function setup(t){
  const {a,owner,member}=await rooms(t)
  const call=(who,body,url=path)=>a.query(url,{headers:{cookie:who.cookie},body})
  const request=async(who,body,status=200,url)=>{
    const x=await call(who,body,url)
    assert.equal(x.status,status,[x.data?.code,body?.action,body?.flow].join(' '))
    return x.data
  }
  const task=(who,body,status)=>request(who,body,status,'/api/team/task')
  const runs=async who=>(await request(who)).runs
  return {a,owner,member,request,call,task,runs}
}
const toggle=(run,step,done=true)=>({action:'toggle',task:run.id,taskRevision:run.revision,id:step.id,revision:step.revision,done})
const finish=run=>({action:'finish',flow:run.flow,language:'uk',task:run.id,revision:run.revision,requestId:id()})

test('All templates have stable task slots, localized labels and strictly gated steps',()=>{
  const all=productFlows('en',{[Symbol.iterator]:function*(){yield 'plan';yield 'calendar';yield 'chat';yield 'overview'}})
  assert.deepEqual(all.map(x=>x.id),['daily'])
  assert.deepEqual(productFlows('uk',['plan','chat','overview']),[])
  const pages=['plan','calendar','chat','profile','core-onboarding','resources','overview','campaigns','traffic','quality','adTasks',
    'core-materials','studio','adLeads','insights','spend','finance','leads','callbacks','calls','salesPlan','shiftReview',
    'performance','core-client-handoffs','docs','wallets','core-finance','core-budget','core-growth','core-goals','core-planning',
    'core-inbox','core-updates','staff','assignments','rights','core-audit','projects','jobs','review','core-node-work','suite','tools',
    'integrations','partners','intake','trading','locker','control','assistant','desks','sources','mail','accounts','access','channels',
    'teams','directory','core-community','aio','adspower','core-publishing','service','salesSources','numbers','deskLeads','zapier',
    'accessMap','agentHub','processStudio','erp','shift','core-handoffs']
  const defs=productFlows('uk',pages)
  assert.equal(new Set(defs.map(x=>x.id)).size,30)
  assert.deepEqual(new Set(defs.flatMap(f=>f.steps.map(s=>s.app))),new Set(pages))
  assert.equal(slots.length,new Set(slots).size)
  for(const lang of ['en','uk','ru','he']){
    const other=productFlows(lang,pages)
    assert.deepEqual(other.map(f=>[f.id,...f.steps.map(s=>s.app)]),defs.map(f=>[f.id,...f.steps.map(s=>s.app)]))
    for(const f of other){
      assert.ok(f.name.trim()&&f.steps.length>=3&&f.steps.length<=slots.length)
      assert.equal(new Set(f.steps.map(s=>s.app)).size,f.steps.length)
      for(const s of f.steps){
        assert.ok(s.label.trim()&&s.label.length<200)
        assert.ok(!productFlows(lang,pages.filter(p=>p!==s.app)).some(x=>x.id===f.id))
      }
    }
  }
})

test('One accepted start creates one planner task and checklist, retries share a receipt, stale or incomplete steps cannot close it',async t=>{
  const {a,owner,request,call,task,runs}=await setup(t)
  const input=create('campaign')
  assert.deepEqual(await runs(owner),[])
  const [first,again]=await Promise.all([request(owner,input),request(owner,input)])
  assert.equal(first.id,again.id)
  assert.notEqual(first.replayed,again.replayed)
  await request(owner,{...input,flow:'daily'},409)
  await request(owner,create('campaign'),409)
  const [run]=await runs(owner)
  assert.equal(run.id,first.id)
  assert.deepEqual(run.steps.map(s=>s.app),['campaigns','traffic','quality','adTasks'])
  const read=async()=>request(owner,undefined,200,'/api/team/task?task='+run.id)
  assert.equal((await read()).reference,null)
  assert.deepEqual((await read()).steps,run.steps.map(({app,...s})=>s))
  await request(owner,finish(run),409)
  await Promise.all(run.steps.map(s=>task(owner,toggle(run,s))))
  await task(owner,toggle(run,run.steps[0]),409)
  const extra=id()
  await task(owner,{action:'add',task:run.id,taskRevision:1,id:extra,label:'TEST · Check with me'})
  await request(owner,finish(run),409)
  const row=(await runs(owner))[0].steps.find(s=>s.id===extra)
  assert.ok(row&&!row.app)
  await task(owner,toggle(run,row))
  const done=finish(run)
  assert.ok(!(await request(owner,done)).replayed)
  assert.ok((await request(owner,done)).replayed)
  assert.deepEqual(await runs(owner),[])
  const saved=a.db.prepare('select status,revision from lg_core_plan_entries where id=?').get(run.id)
  assert.equal(saved.status,'done')
  assert.equal(saved.revision,2)
  assert.equal(a.db.prepare('select count(*) n from lg_core_plan_changes where entity_id=?').get(run.id).n,2)
  const journal=a.db.prepare("select * from bos_work_events where event like 'task.%' order by seq").all()
  assert.deepEqual(journal.map(e=>e.event),['task.created',...Array(4).fill('task.checked'),'task.changed','task.checked','task.done'])
  assert.ok(journal.every(e=>e.source==='server'))
  assert.ok(!JSON.stringify(journal).includes('TEST · Check with me'))
  assert.notEqual((await request(owner,create('campaign'))).id,run.id)
  assert.equal((await call(owner,create('daily'),path+'?extra=1')).status,422)
})

test('No write through hidden pages, supplied actor or substituted workflow, no cross-seat runs or deleted-step relabelling',async t=>{
  const {a,owner,member,request,task,runs}=await setup(t)
  const user=await member('finance','ledger')
  await request(user,create('campaign'),404)
  await request(user,{...create(),member:'@owner'},422)
  await request(user,{...create(),steps:[{app:'rights'}]},422)
  await request(user,{...create(),day:'2025-02-29'},422)
  const work=await request(user,create('close','he'))
  assert.deepEqual(await runs(owner),[])
  const [run]=await runs(user)
  assert.equal(run.id,work.id)
  assert.match(run.title,/[א-ת]/)
  await request(owner,finish(run),404)
  await request(user,{...finish(run),flow:'daily'},404)
  const {done,...remove}=toggle(run,run.steps[1])
  await task(user,{...remove,action:'remove'},409)
  const unlink={...finish(run),action:'detach'}
  await request(owner,unlink,409)
  await request(user,{...unlink,revision:2},409)
  await task(user,toggle(run,run.steps[0]))
  const [first,again]=await Promise.all([request(user,unlink),request(user,unlink)])
  assert.notEqual(first.replayed,again.replayed)
  assert.equal(first.id,run.id)
  assert.deepEqual(await runs(user),[])
  const details=await request(user,undefined,200,'/api/team/task?task='+run.id)
  assert.equal(details.steps.length,run.steps.length)
  assert.equal(details.steps[0].done,1)
  assert.equal(details.taskRevision,2)
  assert.ok(!details.workflow)
  await task(user,{...remove,action:'remove'},409)
  await task(user,{...remove,action:'remove',taskRevision:2})
  assert.equal((await request(user,undefined,200,'/api/team/task?task='+run.id)).steps.length,run.steps.length-1)
  assert.equal(a.db.prepare('select status from lg_core_plan_entries where id=?').get(run.id).status,run.status)
  assert.equal(a.db.prepare("select count(*) n from lg_team_task_links where task_id=?").get(run.id).n,0)
  assert.equal(a.db.prepare('select count(*) n from lg_core_plan_entries where id=?').get(run.id).n,1)
  a.db.prepare("UPDATE lg_members SET status='disabled' WHERE id=?").run(user.member)
  const denied=await a.query(path,{headers:{cookie:user.cookie},body:create()})
  assert.ok([401,403].includes(denied.status))
})


test('The standard planner cannot finish an incomplete workflow, reopen a duplicate, or edit a closed checklist',async t=>{
  const {a,owner,call,task,request,runs}=await setup(t)
  const start=await request(owner,create())
  const [run]=await runs(owner)
  const plan=(status,revision=1)=>call(owner,{action:'update_task',requestId:id(),id:start.id,revision,status,progress:'review'},'/api/core/planning')
  const refused=await plan('done')
  assert.equal(refused.status,422,refused.data.code)
  assert.equal((await runs(owner))[0].revision,1)
  await Promise.all(run.steps.map(s=>task(owner,toggle(run,s))))
  const [a1,a2]=await Promise.all([plan('done'),call(owner,finish(run))])
  assert.equal([a1,a2].filter(r=>r.status<300).length,1)
  const raw=await request(owner,undefined,200,'/api/team/task?task='+run.id)
  assert.equal(raw.workflow.closed,true)
  await task(owner,toggle({...run,revision:2},raw.steps[0],false),409)
  assert.equal(a.db.prepare("SELECT count(*) n FROM lg_core_plan_changes WHERE entity_id=?").get(run.id).n,2)
  const next=await request(owner,create())
  assert.equal((await plan('active',2)).status,422)
  assert.deepEqual((await runs(owner)).map(r=>r.id),[next.id])
  await request(owner,{...finish((await runs(owner))[0]),action:'detach'})
  assert.equal((await plan('active',2)).status,201)
  assert.deepEqual((await runs(owner)).map(r=>r.id),[start.id])
})

test('Every published workflow runs in a real permitted seat, retains the right targets and closes exactly once',async t=>{
  const {a,owner,member,request,runs,task}=await setup(t)
  const supervisor=await member('desk_supervisor','desk')
  for(const flow of ['relay','teamshift'])await request(owner,create(flow),404)
  await request(supervisor,create('relay'),404)
  a.db.prepare('UPDATE lg_members SET chatgpt_subject=?,chatgpt_email=? WHERE id=?').run(id(),supervisor.credentials.email,supervisor.member)
  const {options}=await request(owner,undefined,200,'/api/bos/crew')
  const {project,source}=options.find(x=>x.track==='meta')
  const login='media@example.test',password=id()
  const invitation=await request(owner,{action:'invite',login,track:'meta',name:'TEST media',project,source},200,'/api/bos/crew')
  const claim=await a.query('/api/bos/crew-join',{body:{action:'claim',login,password,token:new URL(invitation.link).hash.slice(1)}})
  assert.equal(claim.status,200)
  await request(owner,{action:'activate',code:claim.data.code,id:invitation.id},200,'/api/bos/crew')
  const buyer=await a.query('/api/leadgen/auth/login',{body:{login,password}})
  assert.equal(buyer.status,200)
  const names=new Set()
  let steps=0
  for(const [index,f] of workflowCatalog('uk').entries()){
    const who=['forms','source'].includes(f.id)?buyer:['teamshift','relay'].includes(f.id)?supervisor:owner
    const language=['uk','he','ru','en'][index%4]
    const command=create(f.id,language)
    const started=await request(who,command)
    const [run]=await runs(who)
    assert.equal(run.id,started.id)
    assert.equal(run.title,workflowCatalog(language)[index].name)
    assert.deepEqual(run.steps.map(s=>s.app),f.steps.map(s=>s.app))
    for(const step of run.steps){
      await task(who,toggle(run,step))
      names.add(step.app)
      steps++
    }
    const end=finish(run)
    assert.equal((await request(who,end)).id,run.id)
    assert((await request(who,end)).replayed)
    assert.deepEqual(await runs(who),[])
  }
  assert.equal(names.size,73)
  const count=event=>a.db.prepare("select count(*) n from bos_work_events where event=? and source='server'").get(event).n
  assert.equal(count('task.created'),30)
  assert.equal(count('task.done'),30)
  assert.equal(count('task.checked'),steps)
  t.diagnostic('30 workflows, '+steps+' confirmed steps, '+names.size+' unique applications across three people')
})
