import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {identity,planAccess,bootstrap,topics,section} from '../setup.mjs'
import {randomUUID} from 'node:crypto'
import {createWork,profileKey} from '../../macOS/work-chat.mjs'
const mock=planType=>({userId:'TEST-A',account:{type:'chatgpt',email:'test@company.example',workspaceName:'Test',planType}})
const dir=t=>{
  const path=realpathSync(mkdtempSync(join(tmpdir(),'test-bos-join-')))
  t.after(()=>rmSync(path,{recursive:true,force:true}))
  return path
}
test('Only supported plans can start a real installation, preserving the account fingerprint across upgrades',()=>{
  for(const tier of ['pro','prolite','promax','enterprise','ent26','self_serve_business_prolite'])assert.equal(planAccess(tier),'create')
  for(const tier of ['go','plus','business','team'])assert.equal(planAccess(tier),'join')
  assert.equal(planAccess('free'),'demo')
  for(const tier of [undefined,null,{},'PRO','nonexistent'])assert.equal(planAccess(tier),'unknown')
  assert.equal(identity(mock('pro')).owner,profileKey(mock('plus')))
  assert.equal(identity(mock('pro')).owner,identity(mock('free')).owner)
})
test('Free and unverified profiles cannot install plugins, send a greeting or probe connections',async t=>{
 const home=dir(t)
 for(const plan of ['free','unknown',undefined]){
   const user=mock(plan)
   for(const op of ['connections','setup','welcome']){
     const fake=async()=>({call:async method=>{assert.equal(method,'account/read');return user},close:async()=>{}})
     await assert.rejects(bootstrap('',op,identity(user).owner,home,fake),/policy/)
   }
 }
 assert.equal(existsSync(join(home,'Library','Application Support','bOS','Standalone','Work')),false)
})
test('Only a confirmed matching fourth conversation can be bound, even after desktop re-entry',async t=>{
 const folder=dir(t),seat='a'.repeat(64)
 let user=mock('plus'),events=0
 const rows=topics.map(name=>({name,id:randomUUID(),cwd:folder}))
 const group=randomUUID()
 const work=()=>createWork({call:async(method,p)=>{
    if(method==='account/read')return user
    if(method==='threadSection/list')return {data:[{id:group,name:section}]}
    if(method==='thread/list')return {data:rows}
    if(method==='thread/read'){events++;return {thread:rows.find(row=>row.id===p.threadId)}}
    if(method==='thread/turns/list')return {data:[]}
    throw Error('Unexpected call')
 }},{folderFor:()=>folder})
 const read=work()
 const request={id:1,topic:3,seat,kind:'view',expected:profileKey(user),installId:rows[0].id}
 await assert.rejects(read.run({...request,profile:'d'.repeat(24)}),/changed/)
 const initial=await read.run(request)
 assert.equal(initial.connected,false)
 assert.equal(events,0)
 await assert.rejects(read.run({...request,id:2,kind:'link',view:initial.view,installId:randomUUID()}),/changed/)
 assert.equal(events,0)
 const result=await read.run({...request,id:3,kind:'link',view:initial.view})
 assert.equal(result.thread,request.installId)
 assert.equal(result.connected,true)
 assert.equal(events,1)
 await assert.rejects(work().run({...request,seat:'b'.repeat(64)}),/locked/)
 const old=rows[0]
 rows[0]={...old,id:randomUUID()}
 await assert.rejects(work().run({...request,installId:rows[0].id}),/locked/)
 rows[0]=old
 rows.push({...old,id:randomUUID()})
 await assert.rejects(work().run(request),/duplicate/)
 rows.pop()
 rows[0]={...old,archived:true}
 await assert.rejects(work().run(request),/setup/)
 const materials=await work().run({kind:'view',topic:1,seat,id:5})
 assert.equal(materials.connected,true)
 user=mock('free')
 await assert.rejects(work().run({kind:'view',topic:1,id:6,seat}),/signedOut/)
 assert.equal(events,2)
})
