import {workerOrigin} from './worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {provision} from './workspace-delivery.mjs'

const secret=()=>randomBytes(32).toString('base64')
const project={plan:'d'.repeat(64),version:'test',workspace:'https://test.demo.chatgpt.site/crm?view=space&mode=cloud',
  office:{name:'office-test',origin:workerOrigin('office-test','example')}}
function session(){
  const initial={BOS_INSTANCE:secret(),BOS_EDGE_LINK:secret(),BOS_MASTER:secret()}
  const state={uploaded:0,versions:[],checks:0,created:0,subdomain:'example',percentage:100}
  const worker={id:'a'.repeat(32),name:project.office.name}
  let binding
  const port={
    async request(path,body){
      if(path==='subdomain')return {subdomain:state.subdomain}
      if(path==='workers'){
        assert.deepEqual(body,{name:worker.name})
        state.created++
        if(state.taken)throw Error('name in use')
        return worker
      }
      if(path==='workers/'+worker.id)return state.wrong?{...worker,name:'someone-else'}:worker
      if(path==='workers/'+worker.id+'/versions')return [...state.versions]
      if(path==='scripts/'+worker.name+'/deployments')return {deployments:[{versions:[{version_id:'live',percentage:state.percentage}]}]}
      throw Error('Unexpected call')
    },
    previous:()=>binding,bind:data=>{binding=data},
    validate(){state.checks++;if(state.modified)throw Error('changed during upload')},
    upload(entries){
      if(state.network)throw Error('network')
      assert.deepEqual(Object.keys(entries).sort(),['BOS_EDGE_LINK','BOS_INSTANCE'])
      assert.equal(entries.BOS_EDGE_LINK,initial.BOS_EDGE_LINK)
      state.uploaded++;state.versions.push({id:'live'})
    }
  }
  return {state,initial,run:(plan=project.plan,creds=initial)=>provision(project,plan,creds,port),get:port.previous}
}
test('A fresh Worker is create-only, identified, version checked and never presented as a completed Site',async()=>{
  const s=session()
  const result=await s.run()
  assert.equal(result.office,'deployed')
  assert.equal(result.site,'needs-private-delivery')
  assert.equal(s.state.uploaded,1)
  assert.equal(s.state.checks,1)
  for(const secret of Object.values(s.initial))assert(!JSON.stringify([s.get(),result]).includes(secret))
  await assert.rejects(s.run(),/already has a version/)
  assert.equal(s.state.uploaded,1)
  assert.equal(s.state.created,1)
})
test('Provisioning stops for other accounts, existing workers, plan changes and invalid operator keys',async()=>{
  for(const [condition,reason] of [[{taken:true},/name in use/],[{subdomain:'other'},/subdomain/],
    [{versions:[{id:'prev'}]},/already has/],[{wrong:true},/Unconfirmed/],[{modified:true},/changed during/]]){
    const s=session()
    Object.assign(s.state,condition)
    await assert.rejects(s.run(),reason)
    assert.equal(s.state.uploaded,0)
  }
  const s=session()
  await assert.rejects(s.run('c'.repeat(64)),/Review/)
  for(const key of ['invalid',s.initial.BOS_INSTANCE,'x\n'+secret()])
    await assert.rejects(s.run(project.plan,{...s.initial,BOS_EDGE_LINK:key}),/keys/)
  assert.equal(s.state.created,0)
})
test('A network retry uses only its own empty reservation. An unconfirmed split never retries an upload.',async()=>{
  const s=session()
  s.state.network=true
  await assert.rejects(s.run(),/network/)
  s.state.network=false
  s.state.percentage=50
  await assert.rejects(s.run(),/traffic/)
  await assert.rejects(s.run(),/already has/)
  assert.equal(s.state.created,1)
  assert.equal(s.state.uploaded,1)
})
