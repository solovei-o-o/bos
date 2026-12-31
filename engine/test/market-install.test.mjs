import test from 'node:test'
import assert from 'node:assert/strict'
import {rooms,id} from './rooms.mjs'
import {tenant} from './tenant.mjs'
import {appPackages,products,appModule,foundations,serviceIds,selection,selectable,packagePresets,
  full,combine,compact,without,changes,moduleApps,resolveSelection} from '../../app/lib/package-catalog.ts'
import {inactive} from '../dist/runtime/market/policy.mjs'
import {makeInventory} from '../dist/runtime/market/inventory.mjs'

test('One catalogue, round-trippable individual packages, no executable extensions',()=>{
  assert.equal(appPackages.length,new Set(appPackages.map(x=>x[0])).size)
  assert.equal(appModule.size,appPackages.length)
  assert.deepEqual(products.flatMap(moduleApps).sort(),[...selectable].sort())
  assert.equal(new Set([...selectable,...foundations,...serviceIds]).size,appPackages.length+serviceIds.length)
  const base=resolveSelection(selection())
  assert.deepEqual(base,{apps:[],connectors:[]})
  const allowed=resolveSelection(full())
  assert.deepEqual(allowed,{apps:[...selectable],connectors:[]})
  for(const item of [...Object.values(packagePresets()),...products.map(p=>selection([p])),
    ...serviceIds.map(c=>selection([],[],[c])),...selectable.map(p=>selection([],[p]))]){
    const target=resolveSelection(JSON.parse(JSON.stringify(item)))
    assert.deepEqual(resolveSelection(compact(target)),target)
    assert.deepEqual(combine(base,target),target)
    assert.deepEqual(combine(target,target),target)
    for(const id of item.apps)assert.ok(target.apps.includes(id))
  }
  for(const bad of [{},null,1,[full()],{...full(),url:'https://example.test'},{...full(),format:'bos.pack/2'},
    selection(['Team','Team']),selection([],['plan','plan']),selection([],['profile']),selection(['unknown']),
    selection([],['__proto__']),selection([],[],['unknown']),selection([],[],['asana','asana']),
    {...full(),connectors:[{id:'bitly',token:'forbidden'}]},JSON.parse('{"__proto__":{},"modules":[],"apps":[],"connectors":[]}')]){
    assert.throws(()=>resolveSelection(bad))
  }
  const studio=resolveSelection(selection([],['studio']))
  assert.ok(studio.apps.includes('campaigns'))
  assert.deepEqual(without(studio.apps,['campaigns']),[])
  assert.deepEqual(changes(studio,base).removed,studio.apps)
  const track=makeInventory({packages:selection([],['traffic'])})
  assert.equal(inactive(track,'/api/leadgen/buying/campaigns','GET'),false)
  for(const method of ['POST','PATCH','DELETE'])assert.equal(inactive(track,'/api/leadgen/buying/campaigns',method),true)
  const finance=makeInventory({packages:selection([],['finance'])})
  assert.equal(inactive(finance,'/api/team/treasury','GET'),false)
  assert.equal(inactive(finance,'/api/team/treasury','POST'),true)
  const off=makeInventory({packages:selection()})
  for(const route of ['team/chat-file','team/google-docs','team/finance','core/planning','bos/studio','bos/clients','team/workflows']){
    assert.ok(inactive(off,'/api/'+route,'POST'))
    assert.ok(!inactive(makeInventory({}),'/api/'+route,'POST'))
  }
})
test('Legacy office keeps the full catalogue. Authenticated owner selects components once across devices.',async t=>{
  const {a,owner,member}=await rooms(t)
  const manager=await member('manager')
  const call=(path,body,seat=owner)=>a.query('/api/'+path,{headers:{cookie:seat.cookie},body})
  const inventory=async()=> (await call('bos/packages')).data
  const get=await inventory()
  assert.deepEqual(get.installed,resolveSelection(full()))
  const password=a.input.password
  const payload=(packages=selection())=>({revision:get.revision,packages,password})
  const apply=(...args)=>call('bos/packages',...args)
  assert.notEqual((await a.query('/api/bos/packages')).status,200)
  assert.equal((await apply(undefined,manager)).status,403)
  assert.equal((await apply(payload(),manager)).status,403)
  assert.equal((await apply({...payload(),password:id()})).status,403)
  assert.equal((await apply({...payload(),role:'owner'})).status,422)
  assert.equal((await apply(payload(selection([],['other'])))).status,422)
  const act='bos/desk/act'
  const first=await call(act,{action:'task',title:'TEST retained after reinstall',op:id(),priority:'normal'})
  assert.equal(first.status,200)
  const later=await apply(payload())
  assert.equal(later.status,200,later.data.code)
  assert.notEqual(later.data.revision,get.revision)
  assert.deepEqual((await apply(payload(full()))).data,{code:'stale_settings'})
  const desk=async seat=>(await call('team/desk',undefined,seat)).data
  for(const who of [owner,manager]){
    const d=await desk(who)
    assert.deepEqual(d.installed.sort(),[...foundations].sort())
    assert.deepEqual(d.rooms,[])
    assert.deepEqual((await call('bos/clients',{action:'signals'},who)).data,{rooms:0,unread:0,unclaimed:0,due:0,signing:0,call:null})
    assert.deepEqual(d.meetings,[])
    assert.equal(d.finance,null)
    assert.deepEqual((await call('team/workflows',undefined,who)).data,{runs:[],more:false})
    for(const path of ['team/task','team/calendar','bos/locker','bos/studio','bos/finance','bos/clients','team/chat-file']){
      assert.equal((await call(path,path==='bos/clients'?{action:'list'}:{},who)).data.code,'package_inactive',path)
    }
    assert.equal((await call(act,{action:'task',title:'TEST disabled',op:id(),priority:'normal'},who)).status,403)
  }
  assert.equal((await call('bos/priorities?view=space')).data.totals.tasks,0)
  await a.stop()
  await a.start()
  assert.deepEqual((await inventory()).installed,resolveSelection(selection()))
  const newPackages=selection([],['studio','plan','tools','finance','wallets'])
  const install=await apply({...payload(newPackages),revision:(await inventory()).revision})
  assert.equal(install.status,200)
  const d=await desk()
  for(const id of ['studio','campaigns','plan','finance','wallets'])assert.ok(d.installed.includes(id),id)
  const staff=(await desk(manager)).installed
  assert.ok(!staff.includes('studio')&&!staff.includes('wallets')&&!staff.includes('tools'))
  const tasks=(await call('bos/priorities?view=space')).data.tasks
  assert.equal(tasks.length,1)
  assert.equal(tasks[0].id,first.data.id)
  const log=a.db.prepare("SELECT operation FROM lg_core_action_log WHERE phase='ok' AND operation LIKE 'bos.install.%'").all()
  assert.equal(log.length,install.data.installed.apps.length)
  assert.ok(log.some(x=>x.operation==='bos.install.studio'))
})
test('Only one of two concurrent changes on the same inventory can win',async t=>{
  const {a,owner}=await rooms(t)
  const query=body=>a.query('/api/bos/packages',{headers:{cookie:owner.cookie},body})
  const {revision}= (await query()).data
  const results=await Promise.all(['Team','CRM'].map(p=>query({password:a.input.password,revision,packages:selection([p])})))
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const winner=results.find(r=>r.status===200)
  assert.deepEqual((await query()).data,winner.data)
})
test('A newly provisioned office boots directly into its chosen services',async t=>{
  const packages=selection(['Trading'],['calendar'],['openproject'])
  const a=await tenant(t,{packages})
  assert.deepEqual(a.current.inventory.state(),resolveSelection(packages))
  assert.equal(a.current.inventory.binding('openproject'),undefined)
  await a.stop()
  await a.start()
  assert.deepEqual(a.current.inventory.state(),resolveSelection(packages))
})
