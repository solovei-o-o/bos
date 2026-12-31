import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import {localProfile} from '../dist/agents/local-profile.mjs'
import {testModel} from './queue-model.mjs'
import {rooms,id} from './rooms.mjs'
import {localWorker,modelSettings} from '../dist/runtime/local-model.mjs'

async function open(t){
  const {a,owner,member}=await rooms(t)
  const call=person=>async(path,body,status=200)=>{
    const r=await a.query(path.startsWith('/')?path:'/api/bos/desk/'+path,{headers:{cookie:person.cookie},body})
    assert.equal(r.status,status,[path,r.data?.code,r.status,status].join(' '))
    return r.data
  }
  return {a,me:call(owner),member,call,owner}
}
const query=view=>({name:'bos_my_work',input:{view}})
const ask=text=>({action:'ask',text,context:false,op:id()})
const floor='/api/bos/priorities?view=space'
test('One local seat, the same role-filtered office projections, a durable private thread and a real task',async t=>{
  const {a,me,owner}=await open(t)
  const res=await me('me',{})
  assert.equal(res.me.role,'owner')
  assert.equal(res.host.model,false)
  assert.equal(res.waiting,0)
  assert.equal((await me(floor)).totals.tasks,0)
  for(const name of ['leads','traffic','finance','standards','priorities']){
    const b=await me('tool',query(name))
    assert.equal(b.source,name==='standards'?'bOS':'workspace')
  }
  const input=ask('#bOS/plan\nThis draft is private')
  const saved=await me('act',input)
  assert.equal((await me('act',input)).repeated,true)
  await me('act',{...input,text:'Unrelated'},409)
  assert.equal((await me('me',{})).waiting,1)
  assert.equal((await me('me',{seq:saved.seq,user:res.me.id})).status,'same')
  assert.doesNotMatch(JSON.stringify(a.db.prepare('select * from bos_desk_items').all()),/This draft/)
  const history=await me('history',{before:saved.seq+1,kind:'brief',states:true})
  assert.equal(history.list.length,1)
  assert.equal(history.list[0].text,undefined)
  await a.stop()
  await a.start()
  const draft=(await me('me',{})).briefs[0]
  assert.equal(draft.text,input.text)
  assert.equal(draft.delivery,'draft')
  await me('act',{action:'forget',op:id(),id:saved.id})
  assert.equal((await me('me',{})).waiting,0)
  const create={action:'task',title:'TEST · Check inventory',priority:'normal',op:id()}
  const job=await me('act',create)
  assert.equal((await me('act',create)).id,job.id)
  const plan=await me(floor)
  assert.equal(plan.totals.tasks,1)
  assert.equal(plan.tasks[0].title,create.title)
  assert.equal(plan.tasks[0].id,job.id)
  const closed=await a.query('/api/bos/desk/act',{body:ask('No cookie')})
  assert.ok([401,403].includes(closed.status),String(closed.status))
  assert.equal((await a.query('/api/bos/desk/act',{headers:{cookie:owner.cookie,origin:'https://another.example'},body:ask('No CSRF')})).status,403)
})
test('Fresh browser seats, no device setup, no ambient MCP grants or cross-seat reads',async t=>{
  const {me,a,call,owner}=await open(t)
  const privateMessage=await me('act',ask('Only for the owner'))
  for(const track of ['meta','finance','assistant']){
    const login=track+'@example.test',password=id()
    const {project,source}=(await me('/api/bos/crew')).options.find(x=>x.track===track)
    const invitation=await me('/api/bos/crew',{action:'invite',track,name:'TEST '+track,login,project,source})
    const token=new URL(invitation.link).hash.slice(1)
    const {code}=await me('/api/bos/crew-join',{action:'claim',login,password,token})
    await me('/api/bos/crew',{action:'activate',code,id:invitation.id})
    const signed=await a.query('/api/leadgen/auth/login',{body:{login,password}})
    const reader=call(signed)
    const state=await reader('me',{})
    assert.equal(state.me.role,track==='meta'?'buyer':track)
    assert.equal(state.briefs.length,0)
    assert.equal((await reader(floor)).source,'workspace')
    await reader('act',{action:'forget',id:privateMessage.id,op:id()},404)
    await reader('act',{action:'reply',id:privateMessage.id,op:id(),answer:'Spoof'},422)
    await reader('tool',query('leads'),403)
    await reader('tool',query(track==='finance'?'traffic':'finance'),403)
    await reader('act',ask('#bOS/leads\nTEST'),403)
    if(track==='assistant'){
      await reader('tool',query('traffic'),403)
      await reader('act',ask('#bOS/finance\nTEST'),403)
      await reader('/api/bos/finance',undefined,403)
    }else{
      const view=track==='finance'?'finance':'traffic'
      assert.equal((await reader('tool',query(view))).view,view)
    }
    await reader('act',{action:'message',op:id(),to:state.people.find(p=>p.role==='owner').id,text:'TEST · Hello'})
    assert.equal((await reader('act',ask('my own draft'))).seq,2)
    a.db.prepare("UPDATE lg_members SET status='disabled',revision=revision+1 WHERE id=?").run(invitation.id)
    assert.ok([401,403].includes((await a.query('/api/bos/desk/me',{headers:{cookie:signed.cookie},body:{}})).status))
  }
  assert.equal((await me('me',{})).waiting,1)
})
test('The model ID and separate port accepted by an adapter work in the signed host',()=>{
  const address='https://localhost:8864'
  for(const name of ['lab/office+small:4bit','n2','a'.repeat(118)]){
    for(const port of ['1024','65535','8081']){
      const active=localProfile('openclaw',name,port,address,['bos_pair'])
      assert.deepEqual(modelSettings({BOS_LOCAL_MODEL:name,BOS_LOCAL_PORT:port},8864),{model:name,port:Number(port),key:undefined})
      assert.equal(active.model,name)
    }
  }
  for(const [name,port] of [['qa','8864'],['qa','65536'],['qa','80'],['q\na','1024'],['#','8080']]){
    assert.throws(()=>localProfile('openclaw',name,port,address,[]))
    assert.throws(()=>modelSettings({BOS_LOCAL_MODEL:name,BOS_LOCAL_PORT:port},8864))
  }
  assert.equal(modelSettings({BOS_LOCAL_MODEL:'./qa/legacy',BOS_LOCAL_PORT:'8081'}).model,'./qa/legacy')
})
test('Loopback-only text model, scoped counts opt in, no command dispatch or prompt replay',async t=>{
  const {a,me,call,member}=await open(t)
  assert.throws(()=>modelSettings({BOS_LOCAL_PORT:'80',BOS_LOCAL_MODEL:'untrusted'}))
  assert.equal(modelSettings({}),undefined)
  const received=[]
  const api=createServer(async(req,res)=>{
    let b=''
    for await(const buf of req)b+=buf
    received.push({body:JSON.parse(b),path:req.url})
    const action=received.length===2
    res.writeHead(200,{'Content-Type':'application/json'})
    res.end(JSON.stringify({choices:[{message:action?{tool_calls:[{}]}:{role:'assistant',content:'Synthetic answer'}}]}))
  })
  await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve))
  t.after(()=>api.close())
  a.current.agent=localWorker(modelSettings({BOS_LOCAL_PORT:String(api.address().port),BOS_LOCAL_MODEL:'test'}))
  const run=async(body)=>{
    const {id}=await me('act',body)
    for(let i=0;i<60;i++){
      const v=(await me('me',{})).briefs.find(q=>q.id===id)
      if(!['processing','queued'].includes(v?.delivery))return v
      await delay(50)
    }
    assert.fail('Timed out')
  }
  const b=ask('#bOS/plan\nfirst synthetic')
  const answer=await run(b)
  assert.equal(answer.answer,'Synthetic answer')
  assert.equal(answer.via,'local')
  await me('act',b)
  assert.equal(received[0].path,'/v1/chat/completions')
  assert.equal(received[0].body.messages[1].content,'first synthetic')
  assert.doesNotMatch(JSON.stringify(received[0]),/visible counts|@example|#bOS|cookie/i)
  const q=await run({...ask('second synthetic'),context:true})
  assert.equal(q.delivery,'interrupted')
  assert.equal(q.answer,undefined)
  assert.doesNotMatch(JSON.stringify(received[1]),/first synthetic|Synthetic answer/)
  assert.match(JSON.stringify(received[1]),/visible counts/)
  assert.equal((await me(floor)).totals.tasks,0)
  assert.equal((await run({action:'retry',op:id(),id:q.id})).delivery,'done')
  assert.equal(received.length,3)
  const reply={...ask('#bOS/plan\ncontinue'),replyTo:answer.id}
  const other=call(await member('finance'))
  await other('act',reply,409)
  await me('act',{...reply,text:'#bOS/standards\ncontinue'},409)
  await me('act',{...reply,text:'#bOS/plan\n#thread/'+id()+'\ncontinue'},409)
  await me('act',{...reply,replyTo:'unknown'},422)
  assert.equal(received.length,3)
  const follow=await run(reply)
  assert.equal(follow.delivery,'done')
  assert.deepEqual(received[3].body.messages.slice(1),[
    {role:'user',content:'first synthetic'},{role:'assistant',content:'Synthetic answer'},{role:'user',content:'continue'}])
  await run({...ask('#bOS/plan\nonly one context'),replyTo:follow.id})
  assert.doesNotMatch(JSON.stringify(received[4]),/first synthetic|second synthetic|#bOS|visible counts/)
  await me('act',{action:'forget',op:id(),id:answer.id})
  await me('act',{...reply,op:id()},409)
  assert.equal(received.length,5)
})

test('Local watch has isolated, revision-bound cursors, selective wake and no content',async t=>{
  const {me,call,member,a,owner}=await open(t)
  const other=await member('finance')
  const person=call(other)
  const input=(since='')=>({op:'follow',since,client:id().replaceAll('-','')})
  const follow=async (seat,since='',navigation=false)=>{
    const v=await seat('follow',input(since))
    assert.deepEqual(Object.keys(v).sort(),navigation?['checkedAt','cursor','journalOnly']:['checkedAt','cursor'])
    assert.equal(v.journalOnly,navigation||undefined)
    assert.match(v.cursor,/^[a-f0-9]{64}$/)
    assert.ok(Number.isSafeInteger(v.checkedAt))
    return v.cursor
  }
  await me('follow',{...input(),role:'owner'},422)
  await me('follow',input('untrusted'),422)
  await me('follow',{...input(),client:'not_an_id'},422)
  assert.equal((await a.query('/api/bos/desk/follow',{body:{...input(),msg:'x'.repeat(256)},headers:{cookie:owner.cookie}})).status,413)
  const [wide,narrow]=await Promise.all([follow(me),follow(person)])
  assert.notEqual(wide,narrow)
  assert.equal(await follow(person,wide),narrow)
  let ownReturn=false,staffReturn=false
  const w1=follow(me,wide,true).then(v=>{ownReturn=true;return v})
  const p1=follow(person,narrow).then(v=>{staffReturn=true;return v})
  await delay(80)
  await person('act',ask('Private text only in this tab and account'))
  const pc=await p1
  assert.notEqual(narrow.slice(0,32),pc.slice(0,32))
  assert.equal(narrow.slice(32),pc.slice(32))
  await delay(50)
  assert.equal(ownReturn,false)
  assert.equal(staffReturn,true)
  const stamp=performance.now()
  await person('/api/bos/work',{action:'record',event:'planning.open',requestId:id()})
  const wc=await w1
  assert.ok(performance.now()-stamp<3000,'must not wait for fallback')
  assert.equal(wide.slice(0,32),wc.slice(0,32))
  assert.notEqual(wide.slice(32),wc.slice(32))
  const p2=await follow(person,pc,true)
  let peer=false
  const w2=follow(person,p2,true).then(v=>{peer=true;return v})
  await delay(45)
  await me('/api/bos/work',{action:'record',event:'team.open',requestId:id()})
  await me('act',ask('Private to owner'))
  await delay(150)
  assert.equal(peer,false)
  await person('/api/bos/work',{action:'record',event:'team.open',requestId:id()})
  assert.notEqual((await w2).slice(32),p2.slice(32))
  // Lost a pulse or changed the visible work in another client. The
  // navigation optimisation must not cause the receiver to miss a task.
  const baseline=await follow(me,wc)
  const task=await me('act',{action:'task',title:'TEST work pulse',priority:'normal',due:'2090-10-10',op:id()})
  assert.ok(task.id)
  const changed=await follow(me,baseline)
  await me('/api/bos/work',{action:'record',event:'calendar.open',requestId:id()})
  const cursor=await follow(me,changed,true)
  assert.equal(await follow(me,baseline),cursor)
  // Two navigation events without a read between them take the full path.
  await me('/api/bos/work',{action:'record',event:'work.open',requestId:id()})
  await me('/api/bos/work',{action:'record',event:'standards.open',requestId:id()})
  await follow(me,cursor)
})
test('Each follow rechecks the signed session after a long read',async t=>{
  const {me,a,owner}=await open(t)
  const path='/api/bos/desk/follow'
  const body={op:'follow',client:id().replaceAll('-',''),since:''}
  body.since=(await me('follow',body)).cursor
  const follow=a.query(path,{body,headers:{cookie:owner.cookie}})
  await delay(90)
  const response=await a.query('/api/leadgen/auth/logout',{headers:{cookie:owner.cookie},body:{}})
  assert.ok(response.status<300,String(response.status))
  const {refreshDesk}=await import('../dist/runtime/rooms/updates.mjs')
  refreshDesk(a.db,'team/'+a.db.prepare("select workspace_id ws from lg_core_nodes where id='core'").get().ws)
  const r=await follow
  assert.ok([401,403].includes(r.status),String(r.status))
  assert.equal(r.data?.cursor,undefined)
})

test('The approved person sees only private agent cues, no teammate timing or repeated approval after revocation',async t=>{
  const {assistant}=await import('./mcp-test-client.mjs')
  const {me,call,member,a,owner}=await open(t)
  const peer=call(await member('finance'))
  const check=(seat,since='')=>seat('follow',{op:'follow',since,client:id().replaceAll('-','')})
  const [before,their]=await Promise.all([check(me),check(peer)])
  const fresh=await assistant(a,'openclaw')
  const control=body=>a.query('/api/team/frontier',{headers:{cookie:owner.cookie},body})
  assert.equal((await control({action:'allow',code:fresh.code,areas:['work'],allowReview:true,minutes:5})).status,200)
  const [grant]=(await control()).data.grants
  let woke=false
  const mine=check(me,before.cursor),other=check(peer,their.cursor).then(r=>{woke=true;return r})
  await delay(55)
  const at=performance.now()
  assert.equal((await fresh.call('bos_my_day')).area,'work')
  const first=await mine
  assert.ok(performance.now()-at<2000)
  assert.equal(first.cursor.slice(32),before.cursor.slice(32))
  assert.equal(first.receipts?.length,1)
  assert.deepEqual(first.receipts[0],{at:first.receipts[0].at,client:'openclaw',area:'work',review:false})
  assert.equal((await check(me)).receipts,undefined)
  await delay(340)
  await fresh.call('bos_request_review',{area:'work',choice:'tasks'})
  const saved=await check(me,first.cursor)
  assert.equal(saved.receipts.at(-1)?.review,true)
  assert.equal(woke,false)
  await peer('act',ask('only my own data'))
  assert.equal((await other).receipts,undefined)
  assert.equal((await control({action:'close',id:grant.id})).status,200)
  await fresh.call('bos_my_day')
  assert.equal((await check(me)).cursor,saved.cursor)
})

test('Each seat sees only its jobs. Stops release a waiting slot, block late results and never retransmit silently',{timeout:24000},async t=>{
  const {a,me,call,member}=await open(t)
  const peer=call(await member('finance'))
  const {reached,reply,received}=await testModel(t,a)
  const submit=async(person,text)=>(await person('act',ask('#bOS/plan\n'+text))).id
  const stop=idOf=>({action:'stop',op:id(),id:idOf})
  const status=async(person,idOf,state)=>{
    for(let i=0;i<60;i++){
      const v=(await person('me',{})).briefs.find(q=>q.id===idOf)
      if(v?.delivery===state)return v
      await delay(25)
    }
    assert.fail('Timed out waiting for '+state)
  }
  const first=await submit(me,'first')
  const second=await submit(peer,'second')
  assert.deepEqual((await reached(2)).sort(),['first','second'])
  const next=await submit(me,'third')
  const queued=await submit(me,'never dispatch')
  const forget=await submit(me,'forget in queue')
  await me('act',ask('exceeds four'),429)
  const owner=await me('me',{}),employee=await peer('me',{})
  assert.deepEqual(owner.host.jobs.map(j=>j.phase),['processing','queued','queued','queued'])
  assert.deepEqual(employee.host.jobs,[{id:second,phase:'processing'}])
  assert.ok(!JSON.stringify(owner).includes(second))
  assert.ok(!JSON.stringify(employee).includes(first))
  assert.equal(owner.briefs.find(q=>q.id===next).delivery,'queued')
  await peer('act',stop(first),404)
  await me('act',{action:'retry',op:id(),id:queued},409)
  const cancel=stop(queued)
  await me('act',cancel)
  assert.ok((await me('act',cancel)).repeated)
  await me('act',{action:'forget',op:id(),id:forget})
  assert.equal((await status(me,queued,'stopped')).answer,undefined)
  await me('act',stop(first))
  assert.equal((await reached(3))[2],'third')
  await status(me,next,'processing')
  reply('first')
  reply('third')
  reply('second')
  assert.equal((await status(me,next,'done')).answer,'Synthetic answer to third')
  assert.equal((await status(peer,second,'done')).answer,'Synthetic answer to second')
  await me('act',stop(next),409)
  assert.equal((await status(me,first,'stopped')).answer,undefined)
  assert.equal(received.length,3)
  assert.equal((await me('me',{})).host.jobs.length,0)
  assert.equal((await peer('me',{})).host.jobs.length,0)
  await me('act',{action:'retry',op:id(),id:queued})
  assert.equal((await reached(4))[3],'never dispatch')
  reply('never dispatch')
  await status(me,queued,'done')
})

test('The local inference check is an explicit, fixed, owner-only exchange. Work has priority.',async t=>{
  const {a,me,call,member}=await open(t)
  const check=()=>me('check-model',{})
  assert.deepEqual(await check(),{status:'unconfigured'})
  const staff=call(await member('finance'))
  const {received,reply,reached}=await testModel(t,a)
  await staff('check-model',{},403)
  await me('check-model',{prompt:'QA'},422)
  await me('check-model',{port:9999},422)
  const before=await me('me',{})
  assert.equal(received.length,0)
  const pending=check()
  const [text]=await reached(1)
  assert.equal(text,'Return only the word OK.')
  reply(text)
  assert.deepEqual(await pending,{status:'ready'})
  assert.deepEqual((await me('me',{})).briefs,before.briefs)
  const second=check()
  await reached(2)
  await me('act',ask('QA · Work first'))
  await reached(3)
  assert.deepEqual(await second,{status:'busy'})
  assert.deepEqual(await check(),{status:'busy'})
  reply('QA · Work first')
  await me('check-model',{},429)
  assert.equal(received.length,3)
})

test('The personal display uses the first earned date, real Kyiv midnights, and only the active holder',async t=>{
  const {personalResults}=await import('../dist/runtime/core.mjs')
  const {a,me}=await open(t)
  const idOfTask=(await me('act',{action:'task',title:'TEST synthetic achievement',priority:'normal',op:id()})).id
  const {workspace_id:workspace,node_id:node}=a.db.prepare('select * from lg_core_plan_entries where id=?').get(idOfTask)
  const seat={db:a.current.env.DB,workspace,actor:{appRole:'owner'}}
  a.db.prepare("UPDATE lg_core_plan_entries SET status='done' WHERE id=?").run(idOfTask)
  const publicView=await me('/api/bos/priorities')
  assert.equal('week' in publicView.progress,false)
  const today=(await me(floor)).progress
  assert.deepEqual([today.done,today.xp],[1,10])
  const at=d=>personalResults(seat,[node],new Date(d))
  for(const [stamp,now,column] of [
    ['2026-03-28T21:59:59.999Z','2026-03-29T20:59:59.999Z',5],
    ['2026-03-28T22:00:00.000Z','2026-03-29T20:59:59.999Z',6],
    ['2026-03-29T20:59:59.999Z','2026-03-29T21:00:00.000Z',5],
    ['2026-03-29T21:00:00.000Z','2026-03-29T21:00:00.000Z',6],
    ['2026-10-24T21:00:00.000Z','2026-10-25T21:59:59.999Z',6],
    ['2026-10-25T21:59:59.999Z','2026-10-25T22:00:00.000Z',5],
    ['2026-10-24T21:00:00.000Z','2026-10-31T12:00:00.000Z',0],
    ['2026-10-24T20:59:59.999Z','2026-10-31T12:00:00.000Z',-1],
    [null,'2026-10-25T22:00:00.000Z',-1]
  ]){
    a.db.prepare('UPDATE lg_astra_grades SET closed_at=? WHERE task_id=?').run(stamp,idOfTask)
    const result=await at(now)
    assert.deepEqual([result.done,result.xp],[1,10])
    assert.deepEqual(result.week.days,Array.from({length:7},(_,i)=>i===column?{done:1,xp:10}:{done:0,xp:0}),String(stamp))
  }
  assert.equal((await personalResults(seat,[])).done,0)
  a.db.prepare("UPDATE lg_astra_grades SET closed_at=?,subject='different holder' WHERE task_id=?").run(new Date().toISOString(),idOfTask)
  const denied=(await me(floor)).progress
  assert.equal(denied.xp,0)
  assert.equal(denied.done,0)
  assert.ok(denied.week.days.every(d=>!d.done&&!d.xp))
})
