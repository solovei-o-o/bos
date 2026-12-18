import test from 'node:test'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
test('A new company adds a finance professional, assigns work and revokes access in the same application',async t=>{
  const a=await tenant(t)
  async function signin(login,password){
    const auth=await a.query('/api/leadgen/auth/login',{body:{login,password}})
    assert.equal(auth.status,200)
    return async (path,body,method,status=200)=>{
      const r=await a.query('/api/'+path,{headers:{cookie:auth.cookie},body,method})
      assert.ok([].concat(status).includes(r.status),path+' '+r.status+' '+r.data?.code)
      return r.data
    }
  }
  const owner=await signin(a.input.email,a.input.password)
  const create={email:'test-finance@example.test',name:'TEST Fin',appRole:'finance',projectIds:[]}
  const users='leadgen/access/members'
  const user=(await owner(users,create,'POST',201)).member
  assert.equal(user.status,'pending')
  const pass=crypto.randomUUID()
  await owner(users+'/'+user.id+'/password',{login:create.email,password:pass},'PUT')
  const staff=await signin(create.email,pass)
  assert.equal((await staff('team/desk')).role,'finance')
  assert.equal((await staff('bos/company')).owner,false)
  await staff('bos/company',{...a.input},'POST',403)
  await staff(users,undefined,'GET',403)
  const from=new Date().toISOString().slice(0,10)
  const task={requestId:crypto.randomUUID(),action:'create_entry',nodeId:'core',kind:'task',assigneeId:user.id,
    startDate:from,endDate:from,weight:{tier:'complex',urgent:true},title:'TEST invoice review'}
  const receipt=await owner('core/planning',task,'POST',201)
  assert.ok(receipt.id)
  const loaded=await staff('core/planning?from='+from+'&to='+from)
  assert.ok(JSON.stringify(loaded).includes(task.title))
  const send={action:'send',id:crypto.randomUUID(),body:'TEST first update from finance',reply:null}
  await staff('team/messages?room=finance',send)
  assert.equal((await owner('team/messages?room=finance')).messages[0].body,send.body)
  await staff('team/messages?room=tech',undefined,'GET',403)
  assert.deepEqual((await staff('team/frontier')).areas,['work'])
  for(const extra of ['sales','traffic']){
    await staff('team/frontier?part=report&area='+extra,undefined,'GET',403)
    await staff('team/frontier',{action:'allow',code:'BOS1.codex.'+'A'.repeat(43),areas:[extra],allowReview:false,minutes:5},'POST',403)
  }
  assert.equal((await staff('bos/core')).counts,undefined)
  await staff('bos/core',{action:'identity',mark:'X',tone:'sky',revision:0},'POST',403)
  const member=(await owner(users)).members.find(m=>m.id===user.id)
  assert.equal(member.status,'active')
  await owner(users+'/'+member.id,{name:member.name,appRole:member.appRole,status:'revoked',projectIds:[],revision:member.revision},'PUT')
  await staff('team/desk',undefined,'GET',[401,403])
  await staff('team/messages?room=finance',undefined,'GET',[401,403])
  await staff('bos/company',undefined,'GET',[401,403])
  assert.equal((await a.query('/api/leadgen/auth/login',{body:{login:create.email,password:pass}})).status,401)
})
