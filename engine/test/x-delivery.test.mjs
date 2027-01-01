import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import {rooms,id} from './rooms.mjs'
import {localWorker} from '../dist/runtime/local-model.mjs'

async function open(t){
  const {a,owner,member}=await rooms(t)
  const call=person=>async(path,body={},status=200)=>{
    const r=await a.query('/api/bos/desk/'+path,{headers:{cookie:person.cookie},body})
    assert.equal(r.status,status,[path,r.data?.code,r.status,status].join(' '))
    return r.data
  }
  const me=call(owner)
  const last=async question=>{
    for(let i=0;i<80;i++){
      const row=(await me('me')).briefs.find(v=>v.id===question)
      if(row&&!['queued','processing'].includes(row.delivery))return row
      await delay(20)
    }
    assert.fail('No terminal receipt')
  }
  return {a,me,call,member,last}
}
const ask=text=>({action:'ask',text,context:false,op:id()})
const good=content=>({choices:[{message:{role:'assistant',content},finish_reason:'stop'}]})

test('X never saves a provider failure, a tool call, or a non-assistant envelope as a reply',async t=>{
  const {a,me,last}=await open(t)
  const replies=[
    {choices:[{message:{content:'Synthetic failure',role:'assistant'},finish_reason:'content_filter'}]},
    {choices:[{message:{content:'Synthetic wrong role',role:'user'},finish_reason:'stop'}]},
    {choices:[{message:{content:'Not finished',role:'assistant'},finish_reason:'length'}]},
    {choices:[{message:{content:'Tool not permitted',role:'assistant',tool_calls:[{}]},finish_reason:'stop'}]},
    {...good('Do not echo'),error:{message:'Offline'}},good('An actual reply')
  ]
  const api=createServer(async(req,res)=>{
    for await(const chunk of req)void chunk
    res.writeHead(200,{'Content-Type':'application/json'})
    res.end(JSON.stringify(replies.shift()))
  })
  await new Promise(resolve=>api.listen(0,'127.0.0.1',resolve))
  const worker=a.current.agent=localWorker({model:'fixture',port:api.address().port})
  t.after(()=>{worker.stop();api.closeAllConnections();api.close()})
  for(let i=0;i<6;i++){
    const answer=await last((await me('act',ask('Sample '+i))).id)
    assert.equal(answer.delivery,i===5?'done':'interrupted')
    assert.equal(answer.answer,i===5?'An actual reply':undefined)
  }
})

test('X rechecks the exact compute route on submit, retry, tab resume and reconnect',async t=>{
  const {a,me,last,member,call}=await open(t)
  const original=await me('me')
  const history=ask('#bOS/plan\nPrivate note, written before AI was connected')
  const saved=await me('act',history)
  const incoming=[]
  const connect=type=>{
    a.current.agent?.stop()
    const worker=a.current.agent=localWorker({model:'bos-9b',processor:{type,model:'9b'},
      async exchange(body){incoming.push(body);return good('Test acknowledgement')}})
    t.after(()=>worker.stop())
    return worker
  }
  connect('vast')
  await me('act',ask('Old tab'),409)
  await me('act',{action:'retry',op:id(),id:saved.id},409)
  assert.deepEqual(incoming,[])
  const head=await me('me')
  const {route,processor}=head.host
  assert.ok(route)
  assert.deepEqual(processor,{type:'vast',model:'9b'})
  assert.equal(head.host.compute,'ready')
  const seen={seq:head.seq,user:original.me.id,route}
  assert.equal((await me('me',{...seen,compute:head.host.compute})).status,'same')
  assert.equal((await me('me',{...seen,compute:'offline'})).status,'ready')
  const draft={...ask('A device-only note'),mode:'draft',route}
  const record=await me('act',draft)
  assert.equal((await last(record.id)).delivery,'draft')
  const input={...ask('#bOS/plan\nDraft a short message.'),route}
  const receipt=await me('act',input)
  assert.equal((await me('act',input)).repeated,true)
  const answer=await last(receipt.id)
  assert.deepEqual(answer.processor,processor)
  assert.equal(answer.answer,'Test acknowledgement')
  assert.equal(incoming.length,1)
  assert.equal(incoming[0].messages.at(-1).content,'Draft a short message.')
  assert.doesNotMatch(JSON.stringify(incoming),/visible counts|device-only|Private note|Old tab|@example|cookie|#bOS/i)
  const sum=await last((await me('act',{...ask('What is 4 * (10 + 3)? Reply with only the result.'),route})).id)
  assert.equal(sum.answer,'52')
  assert.equal(sum.processor.type,'exact')
  assert.equal(incoming.length,1)
  const current=await me('me')
  connect('server')
  const swapped=await me('me',{seq:current.seq,user:original.me.id,route})
  assert.equal(swapped.status,'ready')
  assert.notEqual(swapped.host.route,route)
  assert.equal(swapped.briefs.find(r=>r.id===answer.id).processor.type,'vast')
  await me('act',{...ask('Stale request'),route},409)
  await me('act',{action:'retry',op:id(),id:saved.id,route},409)
  assert.equal(incoming.length,1)
  const other=call(await member('project_manager'))
  assert.equal((await other('me')).briefs.length,0)
  await other('act',{action:'retry',op:id(),id:saved.id,route:swapped.host.route},404)
  const retry=await me('act',{action:'retry',op:id(),id:saved.id,route:swapped.host.route})
  assert.equal((await last(retry.id)).processor.type,'server')
  assert.equal(incoming.length,2)
})
