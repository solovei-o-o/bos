import test from 'node:test'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {assistants} from './agent-fixture.mjs'
import {assert,id} from './fixture.mjs'
import {limited} from './access-fixture.mjs'
import {backup,restore} from '../../dist/runtime/archive.mjs'
import {open} from '../../dist/runtime/instance.mjs'

test('Recovery · keep configuration and history, retire device proofs, pending work, sampling and model keys',async t=>{
  const {a,owner,member,device,manage,who,get,add,put,attach,relog}=await assistants(t)
  const bob=await member('worker','Bob')
  const d=await device(), p=await d.register(bob)
  await manage({action:'approve',id:p.pendingId,code:p.deviceCode,rule:limited()})
  assert.equal((await d.register(bob,'use')).policy.blocked,'')
  const calls=[]
  const transport=async url=>{
    calls.push(url)
    return Response.json(url.endsWith('/models')?{data:[{id:'qwen/test'}]}:{data:{}})
  }
  a.current.aiTransport=transport
  const provider=(await attach()).id
  const name='TEST Sales'
  const ag=(await add(name,'tasks',{provider})).id
  await put('watch',{id:ag,previous:null,hours:4})
  const agent=(await add('Desk','tasks',{kind:'employee',member:bob.member})).id
  const assigned=await put('assign',{agent,text:'TEST shift handoff'})
  const read=(sql,...args)=>a.db.prepare(sql).get(...args)
  assert.equal(read('SELECT COUNT(*) n FROM bos_ai_sampling').n,1)
  assert.equal(read('SELECT state FROM bos_ai_assignments WHERE id=?',assigned.id).state,'waiting')
  assert.equal(calls.length,2)
  await a.stop()
  const directory=mkdtempSync(join(tmpdir(),'bos-restore-test-'))
  try{
    const archive=join(directory,'encrypted'), dest=join(directory,'restored')
    const recovery=randomBytes(32), master=randomBytes(32)
    backup(a.dir,a.root,archive,recovery)
    restore(dest,master,archive,recovery)
    await a.start({open:()=>open(dest,master)})
    a.current.aiTransport=transport
    for(const table of ['bos_ai_sampling','bos_ai_watches','bos_access_challenges','bos_access_proofs'])
      assert.equal(read('SELECT COUNT(*) n FROM '+table).n,0)
    assert.equal(read('SELECT state FROM bos_access_devices WHERE id=?',p.pendingId).state,'revoked')
    assert.equal(read('SELECT state FROM bos_ai_assignments WHERE id=?',assigned.id).state,'cancelled')
    assert.equal(read('SELECT credential FROM bos_ai_providers WHERE id=?',provider).credential,'')
    await get(owner,'home',401)
    const root=await relog({credentials:a.input})
    const after=await get(root)
    const service=after.providers.find(r=>r.id===provider)
    assert.equal(service.enabled,false)
    assert.equal(service.needsKey,true)
    assert.equal(after.agents.find(r=>r.id===ag).name,name)
    assert.equal(after.agents.find(r=>r.id===ag).available,false)
    const user=await relog(bob)
    assert.equal((await who(user)).policy.blocked,'device')
    const enable=()=>({what:'provider',id:provider,enabled:true})
    await put('switch',enable(),422,root)
    assert.equal(calls.length,2,'no model or provider traffic on recovery')
    await put('provider',{kind:'openrouter',id:provider,token:'sk-or-v1-'+id().replaceAll('-',''),model:'qwen/test',
      name:'New account',limit:5},200,root)
    assert.equal((await get(root)).providers.find(r=>r.id===provider).enabled,false)
    await put('switch',enable(),200,root)
    assert((await get(root)).agents.find(r=>r.id===ag).available)
    assert.equal(calls.length,4)
  }finally{
    await a.stop()
    rmSync(directory,{recursive:true,force:true})
  }
  await a.start()
  assert((await get()).providers.find(r=>r.id===provider).enabled,'source office remains independent')
  assert.equal((await who(bob)).policy.blocked,'')
})
