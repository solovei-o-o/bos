import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {identity,workThreads,topics,section} from '../setup.mjs'
const folder='/tmp/bos-fixture'
const who={userId:'TEST-1',account:{type:'chatgpt',workspaceName:'TEST Studio',email:'Test@company.example'}}
test('Profile key is scoped to account and work context',()=>{
 const user=identity(who)
 assert.equal(user.email,'test@company.example')
 assert.equal(user.organization,'TEST Studio')
 assert.notEqual(identity({...who,userId:'TEST-2'}).owner,user.owner)
 assert.notEqual(identity({...who,account:{...who.account,workspaceName:'TEST Other'}}).owner,user.owner)
 assert.equal(identity({account:{type:'apiKey'}}),null)
 assert.throws(()=>identity({account:{type:'chatgpt',email:'missing'}}))
})
test('Named sections are private to one account folder and retry is idempotent',async()=>{
 const existing={id:randomUUID(),cwd:'/elsewhere',name:topics[0]}
 const rows=[existing],calls=[]
 let group
 const call=async(method,params)=>{
   calls.push(method)
   if(method==='threadSection/list')return {data:group?[group]:[]}
   if(method==='threadSection/create'){group={id:randomUUID(),name:params.name};return {section:group}}
   if(method==='thread/list'){assert.equal(params.cwd,folder);return {data:rows}}
   if(method==='thread/start'){
     assert.equal(params.sandbox,'read-only')
     const thread={id:randomUUID(),cwd:params.cwd}
     rows.push(thread)
     return {thread}
   }
   const thread=rows.find(row=>row.id===params.threadId)
   if(method==='thread/name/set')thread.name=params.name
   else if(method==='thread/section/move')thread.section=params.sectionId
   else throw Error('Not a setup method')
 }
 const ids=await workThreads(call,folder,true)
 assert.equal(group.name,section)
 assert.equal(ids.length,4)
 assert.ok(!ids.includes(existing.id))
 assert.deepEqual(ids,await workThreads(call,folder,true))
 assert.equal(calls.filter(s=>s==='thread/start').length,4)
 assert.equal(rows[0],existing)
 rows.push({...rows.at(-1),id:randomUUID()})
 await assert.rejects(workThreads(call,folder,true),/duplicate/)
 assert.ok(!calls.includes('turn/start')&&!calls.includes('thread/read'))
})
test('Changed work account stops setup before creating the section',async()=>{
 await assert.rejects(workThreads(async name=>{
   assert.equal(name,'threadSection/list');return {data:[]}
 },folder,true,async()=>{throw Error('changed')}),/changed/)
})

test('Vendor CLI, disposable profile, two plugins, four empty chats and persistence after restart',
 {skip:!process.env.BOS_TEST_CODEX,timeout:125000},t=>{
  const cwd=realpathSync(mkdtempSync(join(tmpdir(),'bos-personal-cli-')))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const binary=process.env.BOS_TEST_CODEX
  if(process.platform==='darwin')
    execFileSync('/usr/bin/codesign',['--verify','--strict','-R','=anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2" and identifier "codex"',binary],{stdio:'ignore'})
  const verified=execFileSync(process.execPath,[join(import.meta.dirname,'isolated-cli.mjs'),binary],{
    cwd,encoding:'utf8',timeout:115000,
    env:{HOME:cwd,CODEX_HOME:join(cwd,'.codex'),XDG_CONFIG_HOME:join(cwd,'.config'),XDG_CACHE_HOME:join(cwd,'.cache'),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8'}
  })
  assert.ok(verified.includes('Verified: 2 plugins, 4 threads, 0 model turns'))
})
