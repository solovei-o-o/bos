import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture} from './harness.mjs'

const journey='/api/team/assistant',pet='/api/team/companion',plan='/api/core/planning'
const command=(revision,params)=>({lang:'en',revision,nonce:randomUUID(),...params})

test('Infinity · profile, companion, work credit and three full branches share one account ledger',async t=>{
  const f=await fixture()
  t.after(f.close)
  const {request,api}=f,{buyer}=await f.all()
  const mine=()=>request('buyer',pet)
  const status=()=>request('buyer',journey+'?lang=en')
  const start=await mine(),day=start.today
  const magic=(s,talent,enabled=true,code=200)=>request('buyer',journey,command(s.revision,{action:'toggle',talent,enabled}),code)
  const look={color:'sun',skin:'nova'}
  const before=await status()
  assert.equal(before.skills.length,9)
  assert.equal(before.skills.filter(c=>c.eligible).length,0)
  await magic(before,'shield',true,403)
  await request('buyer',pet,{action:'style',revision:start.revision,name:'Nova QA',...look})
  const goals=()=>request('buyer','/api/bos/priorities')
  const results=async (person='buyer')=>(await request(person,'/api/bos/priorities?view=space')).progress
  const initial=await goals()
  assert.equal('week' in initial.progress,false)
  assert.deepEqual(initial.progress.look,{...look,badge:null})
  assert.equal('progress' in await api('buyer','tool',{name:'bos_my_work',input:{}}),false)
  const change=(id,revision,status,requestId=randomUUID(),code=201)=>request('buyer',plan,{action:'update_task',id,revision,status,progress:'QA',requestId},code)
  const create=async n=>{
    const weight={tier:n===0?'routine':n===1?'complex':'standard',urgent:false}
    const {id}=await request('owner',plan,{action:'create_entry',nodeId:'core',kind:'task',requestId:randomUUID(),assigneeId:buyer.id,
      title:'QA '+n,startDate:day,endDate:day,weight},201)
    return id
  }
  for(let n=0;n<10;n++){
    const task=await create(n)
    const step={id:randomUUID(),task,taskRevision:1}
    await request('buyer','/api/team/task',{action:'add',...step,label:'QA review'})
    await request('buyer','/api/team/task',{action:'toggle',...step,revision:1,done:true})
    if(!n)assert.equal((await mine()).progress.xp,0)
    const receipt=randomUUID()
    await change(task,1,'done',receipt)
    if(!n){
      await change(task,1,'done',receipt,200)
      assert.equal((await mine()).progress.xp,5)
      await change(task,2,'planned')
      assert.equal((await mine()).progress.xp,0)
      assert.equal((await results()).done,0)
      await change(task,3,'done')
      assert.deepEqual((await results()).week.days.at(-1),{done:1,xp:5})
      assert.equal((await mine()).progress.xp,5)
    }
  }
  const done=await mine()
  assert.equal(done.progress.xp,105)
  assert.equal(done.progress.level,5)
  assert.equal((await goals()).progress.done,10)
  const personal=await results()
  assert.equal(personal.xp,done.progress.xp)
  assert.equal(personal.done,10)
  assert.deepEqual(personal.week,{day,days:[...Array(6).fill({done:0,xp:0}),{done:10,xp:105}]})
  for(const person of ['owner','finance'])assert.deepEqual((await results(person)).week.days,Array(7).fill({done:0,xp:0}))
  for(const person of ['owner','finance'])assert.equal((await request(person,pet)).progress.xp,0)
  let s=await status()
  assert.equal(s.skills.filter(c=>c.eligible).length,9)
  assert.equal(s.skills.filter(c=>c.selected).length,0)
  await magic(s,'handoff',true,403)
  for(const ability of s.skills)s=await magic(s,ability.id)
  assert.equal(s.skills.filter(c=>c.active).length,9)
  const task=await create(10)
  const focus=await request('buyer',pet,{action:'focus',revision:done.revision,task,minutes:25})
  assert.equal(focus.focus.shield,true)
  const stale=s
  s=await magic(s,'focus',false)
  assert.equal(s.skills.filter(c=>c.active).length,6)
  assert.equal(s.skills.filter(c=>c.selected).length,6)
  assert.equal(!!(await mine()).focus.shield,false)
  await magic(stale,'focus',true,409)
  assert.equal((await request('finance',journey+'?lang=en')).skills.some(c=>c.active||c.eligible),false)
  const privateData=JSON.stringify(await request('finance','/api/bos/priorities'))
  assert.ok(!privateData.includes('QA review')&&!privateData.includes('Nova QA'))
  assert.equal((await mine()).progress.xp,105)

  const perform=(s,params)=>request('buyer',journey,command(s.revision,params))
  const deadline=new Date(Date.parse(day)+5*86400000).toISOString().slice(0,10)
  const review=new Date(Date.parse(day)+4*86400000).toISOString().slice(0,10)
  const draft=await perform(s,{action:'talk',intent:'plan',text:'Prepare QA review materials',share:false})
  assert.ok(draft.draft)
  const active=await perform(draft,{action:'accept',title:'QA end-to-end',deadline,items:['QA first','QA second'],automatic:true})
  const goal=active.goal
  assert.equal(goal.deadline,deadline)
  assert.equal(goal.ids.length,2)
  assert.equal(active.tasks.find(x=>x.id===goal.ids.at(-1)).day,review)
  const compact=journey+'?operation=mastery'
  const view=(seat='buyer')=>request(seat,compact+'&lang=en')
  const waiting=await perform(active,{action:'talk',intent:'talk',text:'pause plan',share:false})
  assert.ok(waiting.instruction)
  const panel=await view()
  assert.deepEqual(panel,{member:waiting.member,revision:waiting.revision,skills:waiting.skills,quest:waiting.quest,
    pet:{pilot:waiting.pet.pilot,revision:waiting.pet.revision,progress:{xp:waiting.pet.progress.xp}}})
  const bytes=v=>Buffer.byteLength(JSON.stringify(v))
  assert.ok(bytes(panel)<bytes(waiting))
  console.log('Growth response bytes (full and scoped)',bytes(waiting),bytes(panel))
  assert.equal((await view('finance')).pet.progress.xp,0)
  assert.ok(!JSON.stringify(await view('finance')).includes('Nova QA'))
  await request('buyer',compact+'&lang=en&lang=uk',undefined,422)
  await request('buyer',compact+'&user=owner',undefined,422)
  await request('buyer',compact,command(panel.revision,{action:'forget'}),422)
  await request('buyer',compact,command(panel.revision,{action:'talk',intent:'plan',text:'QA'}),422)
  const claim=command(panel.revision,{action:'claim',mission:0,day})
  const gift=await request('buyer',compact,claim)
  assert.equal(gift.quest.claimed,true)
  assert.equal(gift.quest.collection.filter(a=>a.owned).length,1)
  assert.deepEqual(await request('buyer',compact,claim),gift)
  await request('buyer',compact,{...claim,nonce:randomUUID()},409)
  assert.deepEqual((await status()).instruction,waiting.instruction)
  assert.deepEqual((await status()).goal,goal)
  assert.equal((await view('finance')).quest.claimed,false)
  for(const id of goal.ids){
    const task=(await status()).tasks.find(x=>x.id===id)
    assert.equal(task.steps.length,2)
    for(const step of task.steps)await request('buyer','/api/team/task',{action:'toggle',task:id,id:step.id,revision:step.revision,taskRevision:task.revision,done:true})
    await change(id,task.revision,'done')
    const tick=await status()
    if(tick.needsSync)await perform(tick,{action:'sync'})
  }
  const end=await status()
  assert.equal(end.goal.finished,true)
  assert.equal(end.goal.report,true)
  assert.ok(end.log.some(e=>e.kind==='handoff'))
  const entries=(await request('buyer',plan+'?from='+day+'&to='+deadline)).entries
  const report=entries.filter(a=>a.kind==='report'&&a.title.includes('QA end-to-end'))
  assert.equal(report.length,1)
  assert.match(report[0].body,/Steps checked 2\/2/)
  assert.equal((await mine()).progress.xp,125)
})
