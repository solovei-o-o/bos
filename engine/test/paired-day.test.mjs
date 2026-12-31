import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {tenant} from './tenant.mjs'

test('Standalone owners explicitly enable, receive, reply and pause a single company Work feed',async t=>{
  const app=await tenant(t)
  const auth=await app.query('/api/leadgen/auth/login',{body:{login:app.input.email,password:app.input.password}})
  assert.equal(auth.status,200)
  const request=async(body,status=200,extra='')=>{
    const r=await app.query('/api/team/connected-agent'+extra,{headers:{cookie:auth.cookie},body})
    assert.equal(r.status,status,(body?.action??'read')+' '+r.status+' '+(r.data?.code??''))
    return r.data
  }
  const initial=await request(undefined,200,'?view=link')
  assert.equal(initial.owner,true);assert.equal(initial.pinned,true)
  assert.equal(initial.device,null)
  const registered={device:randomUUID(),secret:'a'.repeat(64)}
  await request({action:'attach',...registered,replace:null,engines:['codex'],work:true})
  const pulse={action:'pulse',...registered}
  const check=await request(pulse)
  assert.ok(check.since>0)
  await request({...pulse,secret:'b'.repeat(64)},403)
  const imported={action:'mirror',...registered,since:check.since,id:randomUUID(),started:check.since+1,finished:check.since+2,prompt:'TEST from Work',answer:'TEST first'}
  await request(imported);await request(imported)
  const item={action:'ask',engine:'codex',device:registered.device,id:randomUUID(),prompt:'TEST to Work',context:''}
  await request(item);await request(item)
  assert.equal((await request(pulse)).task.id,item.id)
  assert.equal((await request(pulse)).task,null)
  await request({action:'complete',...registered,id:item.id,answer:'TEST second',model:'qa-test',input:10,output:4,cached:1})
  const answers=await request()
  assert.equal(answers.work,'auto')
  assert.deepEqual(answers.messages.map(r=>r.answer),['TEST first','TEST second'])
  await request({action:'work',device:registered.device,enabled:false})
  await request({...imported,id:randomUUID()},403)
  assert.equal((await request()).work,'paused')
  await request({action:'disconnect',device:registered.device})
  await request(pulse,403)
})


test('Two employees with their own Macs share no task, work history, secret or answer. Owner sees totals only',async t=>{
  const {rooms}=await import('./rooms.mjs')
  const {a,owner,member}=await rooms(t)
  const person=async user=>{
    const request=async(body,expected=200,suffix='')=>{
      const result=await a.query('/api/team/connected-agent'+suffix,{headers:{cookie:user.cookie},body})
      assert.equal(result.status,expected,body?.action??'history')
      return result.data
    }
    const profile=await request(undefined,200,'?view=link')
    const proof={device:randomUUID(),secret:randomUUID().replaceAll('-','').repeat(2)}
    const call=(action,data={},expected)=>request({action,...proof,...data},expected)
    return {profile,proof,request,call}
  }
  const first=await person(await member('manager','Alex'))
  const other=await person(await member('manager','Jill'))
  const account=await person(owner)
  assert.equal(first.profile.owner,false)
  assert.notEqual(first.profile.seat,other.profile.seat)
  const attach={engines:['codex','research'],work:true,replace:null}
  await first.call('attach',attach);await other.call('attach',attach)
  const pulse=await first.call('pulse')
  const one={action:'ask',device:first.proof.device,id:randomUUID(),engine:'codex',prompt:'TEST PRIVATE BRIEF',context:''}
  await other.request(one,409)
  await first.request(one)
  await other.call('pulse',first.proof,403)
  assert.equal((await other.call('pulse')).task,null)
  assert.equal((await first.call('pulse')).task.id,one.id)
  await other.call('complete',{id:one.id,answer:'WRONG',model:'qa'},409)
  await first.call('complete',{id:one.id,answer:'TEST PRIVATE ANSWER',model:'qa',input:99,output:13})
  await first.call('mirror',{since:pulse.since,id:randomUUID(),started:pulse.since+1,finished:pulse.since+2,prompt:'PRIVATE FEED',answer:'TEST FEED'})
  const rows=(await first.request()).messages
  assert.equal(rows.length,2)
  assert.ok(rows.some(r=>r.answer==='TEST PRIVATE ANSWER'))
  assert.equal((await other.request()).messages.length,0)
  assert.equal((await account.request()).messages.length,0)
  await first.request(undefined,403,'?view=usage')
  const usage=JSON.stringify(await account.request(undefined,200,'?view=usage'))
  assert.match(usage,/99/);assert.doesNotMatch(usage,/PRIVATE|TEST FEED/)
  await first.request({action:'disconnect',device:first.proof.device})
  await first.call('pulse',{},403)
  assert.ok((await other.call('pulse')).since)
})

test('An explicit Persistent turn is bound to the latest connected model, hidden while queued and consumed once',async t=>{
  const a=await tenant(t)
  const auth=await a.query('/api/leadgen/auth/login',{body:{login:a.input.email,password:a.input.password}})
  const call=async(body,status=200)=>{
    const result=await a.query('/api/team/connected-agent',{headers:{cookie:auth.cookie},body})
    assert.equal(result.status,status,body?.action??'read')
    return result.data
  }
  const key={device:randomUUID(),secret:'d'.repeat(64)}
  const attach={action:'attach',...key,engines:['codex'],work:true,replace:null}
  const model='gpt-6.3-astra',brain={model,persistent:true}
  const question={action:'ask',engine:'codex',id:randomUUID(),device:key.device,prompt:'Test one approved change',context:'',persistent:model}
  const pulse={action:'pulse',...key}
  await call(attach)
  attach.replace=key.device
  await call(question,409)
  await call({...attach,brain})
  assert.deepEqual((await call()).brain,brain)
  await call({...question,persistent:'gpt-unavailable'},409)
  await call(question)
  await call(question)
  await call({...question,persistent:undefined},409)
  assert.equal((await call()).messages.at(-1).model,null)
  await call({...pulse,secret:'e'.repeat(64)},403)
  const first=await call(pulse)
  assert.equal(first.task.persistent,model)
  assert.equal((await call(pulse)).task,null)
  await call({action:'complete',...key,id:question.id,model,answer:'Synthetic reply'})
  assert.equal((await call()).messages.at(-1).model,model)
  await call({...question,id:randomUUID()})
  await call({...attach,brain:{model,persistent:false}})
  assert.equal((await call(pulse)).task,null)
  assert.equal((await call()).messages.at(-1).state,'cancelled')
  await call({...question,id:randomUUID()},409)
  await call({action:'work',device:key.device,enabled:false})
  assert.equal((await call()).brain,undefined)
})
