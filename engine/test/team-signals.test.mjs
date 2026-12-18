import test from 'node:test'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {setTimeout as pause} from 'node:timers/promises'
import {rooms,id} from './rooms.mjs'

// The internal bus runs behind the normal, role-checked office API.
async function team(t){
  const {owner,a,member}=await rooms(t)
  const finance=await member('finance','Fin')
  const get=(seat,path,body,signal,method)=>a.query('/api/'+path,{headers:{cookie:seat.cookie},body,signal,method})
  const read=async(seat,path,body,method)=>{
    const res=await get(seat,path,body,undefined,method)
    assert.equal(res.status,200,path+' '+res.status+' '+res.data?.code)
    return res.data
  }
  const client=()=>id().replaceAll('-','')
  const wait=(seat,token='',tag=client(),signal)=>get(seat,'team/chat-watch?client='+tag+'&since='+token,undefined,signal)
  const cursor=async(seat,token='')=>{
    const r=await wait(seat,token)
    assert.equal(r.status,200,'watch status '+r.status)
    assert.match(r.data.cursor,/^[a-f0-9]{64}$/)
    assert.deepEqual(Object.keys(r.data),['cursor'])
    assert.equal(r.h['cache-control'],'private, no-store')
    return r.data.cursor
  }
  const say=(seat,room,body='TEST team message')=>read(seat,'team/messages?room='+room,{action:'send',id:id(),body,reply:null})
  const users=()=>read(owner,'leadgen/access/members').then(r=>r.members.find(u=>u.id===finance.member))
  return {member,owner,finance,read,get,say,users,wait,client,cursor}
}

test('Finance gets its own changes promptly, but no hints about a separate department or private group',{timeout:8500},async t=>{
  const {owner,finance,wait,read,say,users,cursor,get}=await team(t)
  assert.equal((await read(finance,'team/desk')).chatEvents,true)
  assert.equal((await wait(finance,'x')).status,422)
  const start=await cursor(finance)
  let done=false
  const pending=cursor(finance,start).then(v=>{done=true;return v})
  await pause(75)
  await say(owner,'tech')
  assert.equal((await get(finance,'team/messages?room=tech')).status,403)
  const {room}=await read(owner,'team/spaces',{action:'create',id:id(),kind:'group',title:'TEST private',accent:'sky',members:[]})
  await say(owner,room)
  await pause(100)
  assert.equal(done,false)
  await say(owner,'finance')
  const next=await pending
  assert.notEqual(next.slice(0,32),start.slice(0,32))
  const result=await read(finance,'team/messages?room=finance')
  assert.equal(result.messages.at(-1).body,'TEST team message')
  const target={peer:finance.member,revision:(await users()).revision}
  const invited=cursor(finance,next)
  await pause(85)
  await read(owner,'team/spaces',{action:'invite',room,revision:1,members:[target]})
  assert.notEqual(await invited,next)
  const after=await cursor(finance)
  assert.equal((await get(finance,'team/messages?room='+room)).status,200)
  const removed=wait(finance,after)
  await pause(85)
  await read(owner,'team/spaces',{action:'remove',room,revision:2,target})
  const ended=await removed
  assert.equal(ended.status,403)
  assert.equal(ended.data?.cursor,undefined)
  assert.equal((await get(finance,'team/messages?room='+room)).status,403)
  assert.equal((await get(finance,'team/messages?room=general')).status,200)
})

test('The server rechecks team membership before it releases a waiting tab',{timeout:7000},async t=>{
  const {owner,finance,wait,read,say,users,cursor}=await team(t)
  const old=await cursor(finance)
  const pending=wait(finance,old)
  await pause(80)
  const m=await users()
  await read(owner,'leadgen/access/members/'+m.id,{name:m.name,appRole:m.appRole,status:'revoked',projectIds:[],revision:m.revision},'PUT')
  await say(owner,'general')
  const revoked=await pending
  assert.ok([401,403].includes(revoked.status))
  assert.equal(revoked.data?.cursor,undefined)
  assert.ok([401,403].includes((await wait(finance)).status))
  assert.notEqual((await cursor(owner)).length,0)
})

test('Private messages and silent typing hints are scoped to participants, including within a shared department',{timeout:8500},async t=>{
  const {finance,member,owner,cursor,read,get,users,say}=await team(t)
  const other=await member('finance','Other')
  const target={peer:finance.member,revision:(await users()).revision}
  const old=await cursor(other)
  let done=false
  const hidden=cursor(other,old).then(tag=>{done=true;return tag})
  const before=await cursor(finance)
  await read(owner,'team/messenger',{action:'typing',to:target,enabled:true})
  const quiet=await cursor(finance,before)
  assert.equal(quiet.slice(0,32),before.slice(0,32))
  assert.notEqual(quiet.slice(32),before.slice(32))
  const message=cursor(finance,quiet)
  await pause(60)
  const r=await get(owner,'core/comms',{action:'send',kind:'chat',requestId:id(),
    recipientId:target.peer,recipientRevision:target.revision,body:'TEST private · colleague'})
  assert.ok([200,201].includes(r.status),r.status+' '+r.data?.code)
  const now=await message
  assert.notEqual(now.slice(0,32),quiet.slice(0,32))
  await pause(90)
  assert.equal(done,false)
  const my=await read(finance,'team/messenger?limit=100'),theirs=await read(other,'team/messenger?limit=100')
  assert.equal(JSON.stringify(my).includes('TEST private · colleague'),true)
  assert.equal(JSON.stringify(theirs).includes('TEST private · colleague'),false)
  await say(owner,'finance')
  assert.notEqual(await hidden,old)
})

test('A disconnected team tab releases its place immediately. Waiting sessions have a finite limit',{timeout:6500},async t=>{
  const {finance,owner,cursor,wait,say,client}=await team(t)
  const current=await cursor(finance)
  const tab=client()
  const abort=new AbortController()
  const first=wait(finance,current,tab,abort.signal)
  const pending=Array.from({length:5},()=>wait(finance,current))
  await pause(120)
  assert.equal((await wait(finance,current)).status,404)
  abort.abort()
  await assert.rejects(first,{name:'AbortError'})
  await pause(120)
  const reopened=wait(finance,current,tab)
  await pause(80)
  await say(owner,'general')
  for(const res of await Promise.all([...pending,reopened])){
    assert.equal(res.status,200)
    assert.notEqual(res.data.cursor,current)
  }
})

test('A selected tab keeps the client disconnect signal through garbage collection',()=>{
  // The browser supplies its selector header for both team and guest
  // waits. If the intermediate Request is collected, cancellation still
  // needs to reach the waiting handler before the office shuts down.
  const source=`
    import {withTabSession} from '${new URL('../dist/runtime/core.mjs',import.meta.url).href}'
    const controller=new AbortController()
    const tab='a'.repeat(32)
    const initial=new Request('https://example.test/api/team/chat-watch',{
      headers:{'x-crm-tab':tab,cookie:'__Host-leadgen_session-'+tab+'=example'},signal:controller.signal})
    await withTabSession(initial,async current=>{
      if(current.headers.get('cookie')!=='__Host-leadgen_session=example')throw Error('wrong session')
      for(let i=0;i<3;i++){await new Promise(ok=>setImmediate(ok));global.gc()}
      controller.abort()
      if(!current.signal.aborted)throw Error('dropped disconnect')
      return new Response(null,{status:204})
    })
  `
  const check=spawnSync(process.execPath,['--expose-gc','--input-type=module'],{input:source,encoding:'utf8',timeout:5000})
  assert.equal(check.status,0,check.stderr)
})
