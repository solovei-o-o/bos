import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'

test('Shared agents report actual scoped dependencies and explicit availability, without private task or contact leaks',async t=>{
  const {a,owner,member}=await rooms(t)
  const fi=await member('finance','Iris'),support=await member('tech','Orbit')
  const api=async(u,path,body,expect=200,method)=>{
    const r=await a.query('/api/'+path,{headers:{cookie:u.cookie},body,method})
    assert.ok([expect].flat().includes(r.status),path+' '+r.status+' '+r.data.code)
    return r.data
  }
  const see=(u,b,expect)=>api(u,'team/spatial',b,expect)
  const day=new Date().toISOString().slice(0,10)
  const task=(title,assigneeId,blockers=[])=>api(owner,'core/planning',{action:'create_entry',requestId:id(),kind:'task',
    title,nodeId:'core',assigneeId,startDate:day,endDate:day,body:'DEMO hidden private body',card:{blockers}},201)
  const x=await task('Test record for a supervisor',support.member)
  const y=await task('Desk review',fi.member,[x.id])
  const rel=await see(owner)
  assert.equal(rel.peers.length,2)
  assert.deepEqual(rel.peers.find(p=>p.id===fi.member).card.waiting,[support.member])
  const who=await see(fi,{beacon:'talk'})
  assert.equal(who.shared,'talk')
  assert.equal(who.mine[0].id,y.id)
  assert.deepEqual(who.mine[0].waiting,[])
  assert.equal(who.peers.find(p=>p.id===support.member).card,undefined)
  assert.doesNotMatch(JSON.stringify(who),/private body|example.test|supervisor/)
  assert.equal((await see(owner)).peers.find(p=>p.id===fi.member).beacon,'talk')
  await see(fi,{beacon:'free',id:support.member},[400,422])
  await see(fi,{beacon:'off'})
  assert.equal((await see(owner)).peers.find(p=>p.id===fi.member).beacon,undefined)
  const mark=await api(support,'core/planning',{action:'update_task',requestId:id(),id:x.id,status:'done',progress:'OK · DEMO',revision:1},[200,201])
  assert.ok(mark)
  assert.deepEqual((await see(owner)).peers.find(p=>p.id===fi.member).card.waiting,[])
  const path='leadgen/access/members'
  const source=(await api(owner,path)).members.find(m=>m.id===support.member)
  await api(owner,path+'/'+source.id,{name:source.name,appRole:source.appRole,status:'revoked',projectIds:[],revision:source.revision},200,'PUT')
  await see(support,undefined,[401,403])
  assert.ok(!(await see(owner)).peers.find(p=>p.id===support.member))
})
