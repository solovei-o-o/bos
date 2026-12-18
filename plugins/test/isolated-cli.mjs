import {bootstrap,identity} from '../setup.mjs'
import {openServer} from '../app-server.mjs'
import assert from 'node:assert/strict'
import {basename,join} from 'node:path'
import {readdirSync,realpathSync,mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
process.umask(0o077)
const cli=process.argv[2]
const dir=realpathSync(process.cwd())
assert.ok(basename(dir).startsWith('bos-personal-cli-')&&readdirSync(dir).length===0)
assert.equal(process.env.CODEX_HOME,join(dir,'.codex'))
assert.equal(homedir(),dir)
mkdirSync(process.env.CODEX_HOME,{mode:0o700})
assert.equal((await bootstrap(cli,'inspect','')).signedIn,false)
// The clean signed-out test does not log in to any user. Fixture only the
// account descriptor. All plugin and thread calls run in this empty HOME.
const fake={account:{type:'chatgpt',planType:'pro',email:'test@company.example',workspaceName:'TEST Studio'},userId:'TEST'}
const profile=identity(fake)
const fixture=async (bin,cwd)=>{
 const s=await openServer(bin,cwd)
 return {close:s.close,call:(name,params)=>{
   if(name==='account/read')return fake
   assert.ok(['threadSection/list','threadSection/create','thread/list','thread/start','thread/name/set','thread/section/move'].includes(name))
   return s.call(name,params)
 }}
}
const a=await bootstrap(cli,'setup',profile.owner,dir,fixture)
assert.deepEqual(a.installed,['bos-work','bos-connect'])
assert.equal(a.count,4)
const b=await bootstrap(cli,'setup',profile.owner,dir,fixture)
assert.deepEqual(a,b)
// Observe the fresh status from the actual local plugin registry and threads.
// Simulate the provider, including return after OAuth and a switched workspace.
let refreshed=0,switched=false
const catalog=async (bin,cwd)=>{
 const client=await fixture(bin,cwd)
 let account=fake
 return {close:client.close,call:(name,params)=>{
   if(name==='account/read')return account
   if(name==='app/installed'){
     assert.equal(params.forceRefresh,true)
     refreshed++
     if(switched)account={...fake,userId:'another-account'}
     return {apps:[{id:'connector_2128aebfecb84f64a069897515042a44',enabled:true,callable:refreshed>1}]}
   }
   assert.ok(['thread/list','threadSection/list'].includes(name))
   return client.call(name,params)
 }}
}
const probe=()=>bootstrap(cli,'connections',profile.owner,dir,catalog)
const initial=await probe()
assert.equal(initial.connectors.gmail,'limited')
assert.equal(initial.count,4)
assert.deepEqual(initial.installed,a.installed)
assert.equal(initial.thread,a.thread)
assert.equal((await probe()).connectors.gmail,'available')
switched=true
await assert.rejects(probe(),/changed/)
assert.equal(refreshed,3)
// Exercise the installed CLI's real empty-thread resume policy, summaries and
// safe settings. Intercept only the profile and the model boundary.
let sent=0
const withGreeting=async (bin,cwd,opts)=>{
 const s=await openServer(bin,cwd,opts)
 return {close:s.close,call:(name,params)=>{
   if(name==='account/read')return fake
   if(name==='turn/start'){
     assert.equal(params.threadId,a.thread)
     assert.equal(params.input[0].text.includes('Test@company.example'),false)
     assert.equal(params.sandboxPolicy.networkAccess,false)
     sent++
     const turn={id:'fixture-turn',status:'completed',items:[{type:'agentMessage',text:'Welcome!'}]}
     opts.notify('turn/completed',{threadId:a.thread,turn})
     return {turn}
   }
   assert.ok(['threadSection/list','thread/list','thread/turns/list','thread/resume','mcpServerStatus/list'].includes(name))
   return s.call(name,params)
 }}
}
const intro={thread:a.thread,lang:'uk'}
const opened=await bootstrap(cli,'welcome',profile.owner,dir,withGreeting,intro)
assert.equal(opened.greeting,'answered')
assert.equal((await bootstrap(cli,'welcome',profile.owner,dir,withGreeting,intro)).greeting,'uncertain')
assert.equal(sent,1)
const {resolveTopics,profileKey,createWork}=await import('../../macOS/work-chat.mjs')
assert.equal(profileKey(fake),profile.owner)
const service=await openServer(cli,dir)
try{
 const ids=await resolveTopics(service.call,join(dir,'Library','Application Support','bOS','Standalone','Work','bos',profile.owner))
 assert.equal(ids.length,3)
 assert.ok(!ids.includes(a.thread))
 // Exercise the shipping native reader against the same persistent threads
 // as setup. No model output or company permission is necessary.
 let current=fake
 const start=async()=>({call:(name,params)=>{
   if(name==='account/read')return current
   assert.ok(['threadSection/list','thread/list','thread/read','thread/turns/list'].includes(name))
   return service.call(name,params)
 },close:()=>{}})
 const reader=createWork(await start())
 const seat='c'.repeat(64)
 const view=await reader.run({id:1,kind:'view',topic:0,seat})
 assert.equal(view.connected,false)
 const ready=await reader.run({id:2,kind:'link',topic:0,view:view.view,seat})
 assert.ok(ready.connected)
 for(let topic=0;topic<3;topic++){
   const page=await reader.run({id:topic+3,kind:'view',topic,seat})
   assert.ok(page.connected)
   assert.deepEqual(page.messages,[])
 }
 const request={topic:3,seat,expected:profile.owner,installId:a.thread}
 const unbound=await reader.run({...request,id:6,kind:'view'})
 assert.equal(unbound.connected,false)
 assert.equal(unbound.messages,undefined)
 const linked=await reader.run({...request,id:7,kind:'link',view:unbound.view})
 assert.ok(linked.connected)
 assert.equal(linked.owner,profile.owner)
 assert.equal(linked.thread,a.thread)
 assert.deepEqual(linked.messages,[])
 const reopened=await createWork(await start()).run({...request,id:8,kind:'view'})
 assert.equal(reopened.thread,a.thread)
 assert.ok(reopened.connected)
 await assert.rejects(reader.run({...request,expected:'e'.repeat(24),id:9,kind:'view'}),/changed/)
 const {relay}=await import('../../macOS/mirror.mjs')
 const {createHash}=await import('node:crypto')
 const pin=createHash('sha256').update(['Workspace bOS/6.4',fake.userId,fake.account.email,fake.account.workspaceName].join('\0')).digest('hex')
 const feed=relay({start,owner:()=>pin})
 const since=Date.now()-60000
 assert.deepEqual(await feed.run({op:'check',seat}),{ok:true})
 assert.deepEqual(await feed.run({op:'poll',seat,since,after:since}),{ok:true,items:[]})
 current={...fake,account:{...fake.account,workspaceName:'TEST Other'}}
 await assert.rejects(feed.run({op:'check',seat}))
 await assert.rejects(reader.run({id:9,kind:'view',topic:0,seat}),/changed/)
 await feed.stop()
 await reader.stop()
}finally{await service.close()}
console.log('Verified: 2 plugins, 4 threads, 0 model turns')
