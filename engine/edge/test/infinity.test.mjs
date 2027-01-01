import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture} from './harness.mjs'
import {workspaceVersion} from '../../../app/lib/workspace-version.mjs'
import {newer,releaseWindow} from '../../../app/lib/release-window.ts'
import {version,supportsOffice} from '../../managed/seats.mjs'

test('Infinity · 4 ChatGPT seats, assistant can coordinate without inheriting administration or account data',async t=>{
  const f=await fixture()
  t.after(f.close)
  const {request,api,act}=f
  const p=await f.all()
  const snapshots=await f.me('owner')
  const original=await f.code('assistant')
  await api('visitor','stage',{code:original})
  await act('visitor','join',{role:'finance'},410)
  await act('owner','cancelInvite',{role:'assistant',previous:snapshots.invites.assistant})
  await act('visitor','join',{role:'assistant'},410)
  await act('owner','issue',{role:'assistant',previous:0})
  const a=await f.join('assistant')
  assert.equal((await f.me('owner')).people.filter(p=>p.active).length,4)
  assert.equal((await f.me('assistant')).invites,undefined)
  await api('visitor','stage',{code:original})
  await act('visitor','join',{role:'assistant'},410)
  for(const [name,role] of [['owner','owner'],['buyer','affiliate'],['finance','finance'],['assistant','worker']]){
    const session=await request(name,'/api/leadgen/session?device=1')
    assert.equal(session.appRole,role)
    assert.equal(session.managed,true)
    assert.equal(session.chatgptLinked,true)
    const response=await f.call(name,'/api/bos/core?identity')
    assert.equal(response.status,200)
    assert.equal(response.headers.get('x-bos-version'),version)
    assert.equal(response.headers.get('x-bos-release'),version)
    assert.equal(response.headers.get('x-bos-web-release'),workspaceVersion)
    assert.equal((await response.json()).release,workspaceVersion)
  }
  assert.equal((await request('assistant','/api/leadgen/session?device=1')).membershipRole,'project_manager')
  await act('owner','task',{title:'QA coordination',assignee:a.id,due:'2026-12-24'})
  await act('buyer','cost',{title:'QA private supplier',amount:'7',currency:'USD',category:'media',due:'2026-12-24'})
  const priorities=await api('assistant','tool',{name:'bos_my_work',input:{}})
  assert.equal(priorities.tasks.find(e=>e.title==='QA coordination').assignedToMe,true)
  assert.deepEqual(priorities.expenses,[])
  await act('assistant','message',{text:'QA handoff',to:p.owner.id})
  assert.ok(JSON.stringify(await request('owner','/api/core/comms?kind=chat&peer='+a.id)).includes('QA handoff'))
  for(const view of ['finance','traffic','leads'])await api('assistant','tool',{name:'bos_my_work',input:{view}},403)
  await api('assistant','link',{role:'buyer'},403)
  await act('assistant','issue',{role:'buyer',previous:0},403)
  await act('assistant','revoke',{id:p.finance.id},403)
  await act('assistant','launch',{app:'aio'},403)
  await request('assistant','/api/bos/work',{action:'outside',app:'adspower',requestId:randomUUID()},403)
  for(const path of ['/api/bos/finance?currency=USD','/api/bos/connectors','/api/bos/protection','/api/bos/development','/api/bos/finance/schema.json']){
    const r=await f.call('assistant',path)
    assert.ok([403,404,405].includes(r.status),path+' '+r.status)
  }
  await act('owner','revoke',{id:a.id})
  await request('assistant','/api/leadgen/session',null,403)
  await api('assistant','tool',{name:'bos_my_work',input:{}},403)
  assert.equal((await request('finance','/api/leadgen/session')).appRole,'finance')
  assert.equal((await request('buyer','/api/leadgen/session')).appRole,'affiliate')
  assert.equal((await request('owner','/api/bos/core?identity')).owner,true)
})

test('Infinity · compatible stable releases can advance independently without accepting an unverified protocol',()=>{
  const compatible=(protocol,release)=>supportsOffice(new Headers({'X-bOS-Version':release,...(protocol?{'X-bOS-Protocol':protocol}:{})}),version)
  assert.equal(compatible('1','8.1.4'),true)
  assert.equal(compatible('2',version),false)
  assert.equal(compatible(undefined,'7.7.7'),true)
  assert.equal(compatible(undefined,'9.0.0'),false)
  assert.equal(newer('8.10.2','8.9.9'),true)
  for(const candidate of [undefined,'8.0.0','7.7.7','bogus','9.0.0-beta.1','https://invalid','8.9.0\n']){
    assert.equal(newer(candidate,'8.0.0'),false)
  }
})

test('The web release is separate from signed bridge compatibility and survives legacy responses',()=>{
  let updates=0
  const stop=releaseWindow.listen(()=>updates++)
  const see=(web,legacy=version,status=200)=>releaseWindow.observe(new Response(null,{status,headers:{
    'x-bos-release':legacy,...(web===undefined?{}:{'x-bos-web-release':web})}}))
  see(workspaceVersion,'99.0.0')
  see(undefined,'99.0.0')
  // Derive a future version from the actual web build, including the 9 → 10 transition.
  const [major,minor,patch]=workspaceVersion.split('.').map(Number)
  const future=[major,minor,patch+1].join('.')
  assert.equal(newer('10.0.0','9.9.9'),true)
  assert.equal(newer('9.9.9','10.0.0'),false)
  see(future,version,403)
  see(future+'-alpha')
  assert.equal(releaseWindow.get(),'')
  see(future)
  see(future)
  see(undefined)
  assert.equal(releaseWindow.get(),future)
  assert.equal(updates,1)
  see(workspaceVersion)
  assert.equal(releaseWindow.get(),'')
  assert.equal(updates,2)
  stop()
})
