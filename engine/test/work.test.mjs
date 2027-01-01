import test from 'node:test'
import {createHmac} from 'node:crypto'
import {identify} from '../dist/runtime/work/events.mjs'
import assert from 'node:assert/strict'
import {id,rooms} from './rooms.mjs'
export function call(a,person,path='work'){
  return async(action,fields={},status=200)=>{
    const result=await a.query('/api/bos/'+path,{body:{action,requestId:id(),...fields},headers:{cookie:person.cookie}})
    assert.equal(result.status,status,action+' '+(result.data?.code||''))
    return result.data
  }
}
test('Replay ties events to the current seat, limits sources and hides customer data',async t=>{
  const {a,configure,start,member,owner}=await rooms(t)
  await configure()
  const client=await start('TEST secret customer'),room=client.room
  const agent=await member('manager','Sasha'),buyer=await member('buying_head','Jo')
  const mine=call(a,owner),selling=call(a,agent),buying=call(a,buyer),guest=call(a,client)
  await guest('replay',{},401)
  await agent('assign',{room,leadRevision:1,manager:agent.uid})
  await selling('record',{event:'customer.open',room})
  await selling('record',{event:'customer.open',room})
  await selling('record',{event:'customer.open',room:id()},404)
  await agent('message',{room,text:'TEST customer privacy'})
  const partition=(await buying('outside',{app:'aio'})).profile
  assert.match(partition,/^[0-9a-f]{64}$/)
  const {c,env}=a.current
  const w=a.db.prepare('SELECT workspace_id w FROM lg_members WHERE id=?').get(buyer.member).w
  const subject=identify({membershipId:buyer.member,userId:buyer.uid,workspaceId:w})
  const handle='external-storage/aio/v1'
  const previous=createHmac('sha256',Buffer.from(c.service.ASTRA_DATA_KEY,'hex'))
    .update(JSON.stringify(['bos/grant/1',c.id,handle,subject])).digest('hex')
  assert.equal(partition,previous,'the previous device profile remains usable')
  assert.equal(env.BOS_AGENT_STAMP(handle,subject),null,'storage labels do not mint grants')
  assert.equal((await buying('outside',{app:'aio'})).profile,partition)
  const alternate=call(a,await member('buying_head','Kit'))
  assert.notEqual((await alternate('outside',{app:'aio'})).profile,partition)
  assert.equal((await buying('outside',{app:'adspower'})).profile,undefined)
  await buying('outside',{app:'aio',profile:partition},422)
  await selling('outside',{app:'adspower'},403)
  await buying('record',{event:'customer.open'},403)
  await selling('record',{event:'tracker.copied'},403)
  await buying('record',{event:'tracker.copied',url:'https://example.test/test'},422)
  await mine('record',{event:'customer.reply'},422)
  await mine('record',{event:'adspower.open',source:'server'},422)
  const trace=['tracker.open','tracker.copied','aio.campaigns','adspower.open','ads.meta']
  for(const event of trace)await buying('record',{event})
  const one=await buying('replay')
  assert.equal(one.team,false)
  assert.equal(one.people,undefined)
  await buying('replay',{stream:'sample'},403)
  await mine('replay',{stream:'sample'},403)
  assert.ok(one.events.every(e=>e.person===buyer.member&&e.mine))
  assert.deepEqual(one.events.map(e=>e.event),trace)
  assert.equal(one.events.at(-1).source,'declared')
  assert.deepEqual((await selling('replay')).events.map(e=>[e.event,e.source]),[['customer.open','app'],['customer.reply','server']])
  const all=await mine('replay')
  assert.equal(all.team,true);assert.equal(all.events.length,7)
  assert.equal((await mine('replay',{who:buyer.member})).events.length,5)
  await buying('replay',{who:agent.member},403)
  await buying('replay',{from:0,end:Date.now()},422)
  assert.equal(JSON.stringify(all.events).includes(room),false)
  assert.ok(!a.db.prepare('SELECT * FROM bos_work_events').all().some(e=>JSON.stringify(e).includes('customer privacy')))
  a.db.prepare("UPDATE lg_members SET status='inactive' WHERE id=?").run(agent.member)
  const visible=await mine('replay')
  assert.equal(visible.events[0].label,null)
  assert(!JSON.stringify(visible.people).includes('Sasha'))
  assert.equal((await mine('replay',{who:visible.events[0].person})).events.length,2)
  assert.equal((await mine('replay',{who:agent.member})).events.length,0)
})
test('The timeline has stable cursors over simultaneous events and a 30-day horizon',async t=>{
  const {a,owner,member}=await rooms(t)
  const send=call(a,owner)
  const agent=await member('manager','Lina')
  await call(a,agent)('record',{event:'crm.open'})
  await send('record',{event:'work.open'})
  const row=a.db.prepare("SELECT * FROM bos_work_events WHERE person='@owner'").get()
  const inject=a.db.prepare('INSERT INTO bos_work_events(workspace,person,identity,role,event,source,at)VALUES(?,?,?,?,?,?,?)')
  for(let i=0;i<510;i++)inject.run(row.workspace,row.person,row.identity,row.role,'planning.open','app',row.at)
  inject.run(row.workspace,row.person,row.identity,row.role,'finance.secret','app',row.at-31*86400000)
  const first=await send('replay')
  assert.equal(first.events.length,500)
  assert.equal(first.people.length,2)
  assert.equal(first.events.filter(e=>e.person===agent.member).length,0)
  const account=await send('replay',{who:agent.member})
  assert.equal(account.events.length,1)
  assert.equal(account.events[0].event,'crm.open')
  const second=await send('replay',{before:first.next,from:first.from,end:first.end})
  assert.equal(second.events.length,12)
  assert.equal(new Set([...first.events,...second.events].map(x=>x.seq)).size,512)
})

test('A confirmed lead action and a completed task appear in owner playback, with no customer, note or task content',async t=>{
  const {a,owner,configure,start}=await rooms(t)
  await configure();await start('DEMO · customer-private')
  const lead=a.db.prepare('SELECT lead FROM bos_rooms').get().lead
  const send=(path,params)=>a.query('/api/'+path,{headers:{cookie:owner.cookie},body:{requestId:id(),...params}})
  const packet={requestId:id(),body:'DEMO · private-note'}
  await send('leadgen/leads/'+lead+'/comments',{...packet,body:''})
  assert.equal(a.db.prepare("SELECT count(*) n FROM bos_work_events WHERE event='lead.comment'").get().n,0)
  for(let i=0;i<2;i++){
    const res=await send('leadgen/leads/'+lead+'/comments',packet)
    assert.equal(res.status,200,res.data?.code)
  }
  const day=new Date().toISOString().slice(0,10)
  const create=await send('core/planning',{action:'create_entry',kind:'task',nodeId:'core',title:'DEMO · private-task',
    assigneeId:'@owner',startDate:day,endDate:day})
  assert.equal(create.status,201,create.data?.code)
  const done=await send('core/planning',{action:'update_task',id:create.data.id,revision:1,status:'done',progress:'done'})
  assert.equal(done.status,201,done.data?.code)
  const rows=(await call(a,owner)('replay')).events
  assert.deepEqual(rows.map(e=>e.event),['lead.comment','task.created','task.done'])
  assert(rows.every(e=>e.source==='server'))
  const value=JSON.stringify(rows)
  for(const key of ['private',lead,packet.requestId,create.data.id])assert(!value.includes(key))
})
