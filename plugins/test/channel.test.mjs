import test from 'node:test'
import assert from 'node:assert/strict'
import {openChannel,openServer} from '../app-server.mjs'
import {once,EventEmitter} from 'node:events'
import {fileURLToPath} from 'node:url'
import {messageRequest,containsCredential} from '../../macOS/core-session.mjs'
import {messageRequest as browserMessage} from '../../app/lib/message-request.ts'
import {containsCredential as browserSecret} from '../../app/lib/private-text.ts'
import {incoming} from '../../macOS/mirror.mjs'
import {stopSession} from '../../macOS/codex-transport.mjs'

// A new, disposable local process. No account, workstation folders or MCP servers.
const script=String.raw`
import {createInterface} from 'node:readline'
let starts=0,actions=0
const send=x=>console.log(JSON.stringify(x))
createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params,error}=JSON.parse(line)
  if(method==='initialize'){starts++;send({id,result:true});return}
  if(method==='initialized')return
  if(method==='shutdown'){process.exit(0)}
  if(method==='never')return
  if(method==='prompt'){send({id:0,method:'permission/request'});return}
  if(id===0){send({method:'denied',params:{code:error?.code}});return}
  if(method==='fail'){send({id,error:{code:-32600,message:'fixture'}});return}
  if(method==='turn/start')actions++
  send({id,result:{pid:process.pid,starts,actions}})
})
`
const flags=['--input-type=module','-e',script,'--']
const clientInfo={name:'test',title:'test',version:'1'}
const cwd=fileURLToPath(new URL('.',import.meta.url))
const exited=pid=>assert.throws(()=>process.kill(pid,0),{code:'ESRCH'})

test('Multiple callers share initialization, never repeat a turn and release one process',async t=>{
  let closed=0
  const events=new EventEmitter()
  const channel=openChannel(process.execPath,cwd,{flags,clientInfo,
    methods:new Set(['initialize','read','turn/start','prompt','never']),
    notify:(key,data)=>events.emit(key,data),onClose:()=>closed++})
  t.after(()=>channel.close())
  await Promise.all([channel.ready(),channel.ready()])
  const {pid,starts,actions}=await channel.call('turn/start')
  assert.equal(starts,1)
  assert.equal(actions,1)
  await assert.rejects(channel.call('thread/resume'))
  const denial=once(events,'denied',{signal:AbortSignal.timeout(3000)})
  const pending=channel.call('prompt')
  assert.deepEqual(await denial,[{code:-32601}])
  assert.deepEqual(await channel.call('read'),{pid,starts:1,actions:1})
  const awaiting=assert.rejects(pending,/disconnected/)
  const a=channel.close(),b=channel.close()
  assert.equal(a,b)
  await Promise.all([awaiting,a,b])
  assert.equal(closed,1)
  exited(pid)
  await assert.rejects(channel.call('never'),/disconnected/)
})

test('Setup closes outstanding reads on EOF and preserves provider error codes',async t=>{
  const client=await openServer(process.execPath,cwd,{flags})
  t.after(()=>client.close())
  const {pid}=await client.call('read')
  await assert.rejects(client.call('fail'),{code:-32600})
  await Promise.all(['never','shutdown'].map(method=>assert.rejects(client.call(method),/disconnected/)))
  await client.close()
  exited(pid)
})

test('Desktop and web use the same address and private-text rules',()=>{
  assert.equal(messageRequest,browserMessage)
  assert.equal(containsCredential,browserSecret)
  for(const prompt of ['Напиши Дану: привіт','message finance: TEST','Напиши @Anna: тест','שלח הודעה לצוות: TEST','password: fixture-12345']){
    assert.ok(messageRequest(prompt)||containsCredential(prompt))
    assert.equal(incoming({id:'301f6fc2-abb7-4017-bec8-35c8cd06af2a',status:'completed',startedAt:1,completedAt:2,
      items:[{type:'userMessage',content:[{type:'text',text:prompt}]},{type:'agentMessage',phase:'final_answer',text:'TEST'}]},'test',0),undefined)
  }
})

test('Shutdown interrupts once, also during startup, and reaps only the child it started',async t=>{
 const controller=new AbortController()
 const args=['--input-type=module','-e',`
   process.on('SIGTERM',()=>{})
   setInterval(()=>{},1000)
   process.stdin.on('data',()=>{})
   console.log(JSON.stringify({method:'started',params:{pid:process.pid}}))
 `,'--']
 const events=new EventEmitter()
 const begin=once(events,'started',{signal:AbortSignal.timeout(5000)})
 let closed=0,attempts=0
 const api=openChannel(process.execPath,cwd,{flags:args,clientInfo,
    signal:controller.signal,onClose:()=>closed++,notify:(key,data)=>events.emit(key,data)})
 t.after(()=>api.close())
 const ready=assert.rejects(api.ready(),/disconnected/)
 const [{pid}]=await begin
 await stopSession(controller,()=>{attempts++;return new Promise(()=>{})},api)
 await ready
 assert.equal(closed,1)
 assert.equal(attempts,1)
 exited(pid)
 assert.throws(()=>openChannel(process.execPath,cwd,{flags,clientInfo,signal:controller.signal}),{name:'AbortError'})
})
