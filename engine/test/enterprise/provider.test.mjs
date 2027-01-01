import test from 'node:test'
import {assistants} from './agent-fixture.mjs'
import {assert,id} from './fixture.mjs'
import {limited} from './access-fixture.mjs'
import {agentCatalog} from '../../dist/runtime/core.mjs'
import {catalog,inspect,infer} from '../../dist/runtime/agents/providers.mjs'
import {setTimeout as delay} from 'node:timers/promises'

const token='sk-or-v1-'+id().replaceAll('-','')
const model='qwen/test'
const complete=(message='TEST answer')=>Response.json({choices:[{message:{role:'assistant',content:message},finish_reason:'stop'}],
    usage:{prompt_tokens:120,completion_tokens:10,cost:0.000123456}})
const wire=(arr,serve=(url,options)=>complete())=>async(url,o)=>{
  arr.push({url,headers:o.headers,body:o.body,redirect:o.redirect})
  if(url.endsWith('/key'))return Response.json({data:{label:'Must not leak'}})
  if(url.endsWith('/models'))return Response.json({data:[
    {id:model,name:'Synthetic Qwen'},{id:model+':online'},{id:'invalid'},{id:'a/b',architecture:{output_modalities:['image']}}]})
  return serve(url,o)
}
test('OpenRouter · install, inspect, key isolation, explicit paid consent, idempotency, privacy options, usage and quota',async t=>{
  const {a,owner,member,get,put,act,add,run,status,attach,browse,input,inspect}=await assistants(t)
  const another=await member('worker','Ami')
  const seen=[]
  a.current.aiTransport=wire(seen)
  await browse(another,'openrouter',token,403)
  await browse(owner,'not-a-provider',token,422)
  assert.equal(seen.length,0)
  const preview=await browse(owner,'openrouter','')
  assert.deepEqual(preview.models,[{id:model,name:'Synthetic Qwen'}])
  assert.equal(seen[0].headers.Authorization,undefined)
  await attach({model:model+':online'},422)
  await attach({model:'other/test'},422)
  const x=await attach({token,limit:2})
  assert.equal(seen.at(-2).url,'https://openrouter.ai/api/v1/key')
  assert.equal(seen.at(-2).headers.Authorization,'Bearer '+token)
  assert.equal(seen.at(-1).headers.Authorization,undefined)
  assert.ok(a.db.prepare('select credential from bos_ai_providers').get().credential.startsWith('ym1.'))
  const {id:child}=await add('Desk','tasks',{provider:x.id})
  await add('Core','core',{id:'core',kind:'core',provider:x.id,days:0})
  const data=input({requestId:id(),children:[child],revision:(await get()).revision,text:'Check open work'})
  const start=seen.length
  await act(owner,'run',data,409)
  assert.equal(seen.length,start,'no call without confirmation')
  data.paid=true
  const receipt=await act(owner,'run',data)
  const duplicate=await act(owner,'run',data)
  assert.equal(duplicate.id,receipt.id)
  assert.equal(duplicate.replayed,true)
  const r=await inspect(owner,receipt.id)
  assert.equal(r.steps.length,2)
  assert.equal(r.tokens,260)
  const calls=seen.slice(start)
  assert.equal(calls.length,2)
  for(const row of calls){
    assert.equal(row.url,'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(row.headers.Authorization,'Bearer '+token)
    assert.equal(row.redirect,'error')
    const payload=JSON.parse(row.body)
    assert.deepEqual(payload.provider,{data_collection:'deny',zdr:true})
    assert.equal(payload.model,model)
    assert.equal(payload.tools,undefined)
    assert.doesNotMatch(row.body,/TEST answer|TEST Company|@example|secret|TEST Ami|sk-or-v1-|userId|personId|127\.0\.0\.1/i)
  }
  assert.ok(JSON.parse(JSON.parse(calls.at(-1).body).messages.at(-1).content).modules.length===1)
  await run(owner,{paid:true},429)
  const office=await get()
  const profile=office.providers.find(p=>p.id===x.id)
  assert.equal(profile.used,2)
  assert.equal(profile.tokens,260)
  assert.equal(profile.priced,2)
  assert.equal(profile.costNano,246912)
  assert.equal((await get(another)).providers.find(p=>p.id===x.id)?.costNano??null,null)
  assert.equal((await status(owner,receipt.id)).steps[0].costNano,123456)
  assert.equal(profile.reported,2)
  assert.equal(office.agents.find(n=>n.id==='core').memory,0)
  assert.equal(office.agents.find(n=>n.id===child).memory,1)
  for(const table of ['bos_ai_memory','bos_commands','bos_ai_runs','bos_ai_steps','bos_ai_providers','lg_core_action_log'])
    assert.doesNotMatch(JSON.stringify(a.db.prepare('select * from '+table).all()),/TEST answer|Check open work|Must not leak|sk-or-v1-|TEST Ami/)
  assert.ok(!JSON.stringify([office,r,await get(another)]).includes(token))
  await put('remove',{what:'provider',id:x.id},409)
  await put('switch',{what:'provider',id:x.id,enabled:false})
  await run(owner,{paid:true},409)
  await put('remove',{what:'agent',id:child})
  await add('Core','core',{id:'core',kind:'core'})
  await put('remove',{what:'provider',id:x.id})
  assert.equal(a.db.prepare('select count(*) n from bos_ai_providers').get().n,0)
  await status(another,r.id,403)
})
test('Runner · no writes after permission changes, cancellation and safe interruption across a restart',async t=>{
  const {a,owner,member,status,add,run,attach,inspect,get,act,rule,relog}=await assistants(t)
  const amy=await member('worker','Ami')
  const revoke=limited()
  revoke.rights.agents=0
  const stage=(hang=false)=>{
    let ok,reply
    const entered=new Promise(resolve=>{ok=resolve})
    const pause=new Promise(resolve=>{reply=resolve})
    a.current.aiTransport=wire([],async(url,o)=>{
      ok()
      o.signal.addEventListener('abort',()=>reply(),{once:true})
      if(hang)await pause
      o.signal.throwIfAborted()
      return complete('DEMO private answer')
    })
    return {reply,entered}
  }
  const lock=stage(true)
  const x=await attach({token})
  const {id:agent}=await add('Desk','tasks',{provider:x.id})
  const work=await run(amy,{agent,paid:true})
  await lock.entered
  assert.equal((await status(amy,work.id)).steps[0].phase,'thinking')
  await rule('member',amy.member,revoke)
  lock.reply()
  await delay(50)
  await get(amy,'home',403)
  assert.equal(a.db.prepare('select count(*) n from bos_ai_memory').get().n,0)
  assert.equal(a.db.prepare('select packet from bos_ai_steps').get().packet,'')
  await rule('member',amy.member,null)
  await inspect(amy,work.id,'failed')
  const next=stage(true)
  const job=await run(owner,{agent,paid:true})
  await next.entered
  await act(amy,'cancel',{id:job.id},403)
  await act(owner,'cancel',{id:job.id})
  await inspect(owner,job.id,'cancelled')
  const final=stage(true)
  const interrupt=await run(amy,{agent,paid:true})
  await final.entered
  await a.stop()
  await a.start()
  const p=await relog(amy)
  await inspect(p,interrupt.id,'interrupted')
  assert.equal((await get(p)).agents.find(a=>a.id===agent).memory,0)
})
test('API contracts · OpenAI Responses, Anthropic Messages, fixed endpoints, refuse tool payloads and bad responses',async()=>{
  for(const kind of ['openai','anthropic']){
    const anthropic=kind==='anthropic',key='test-synthetic-value-fake'
    const fn=async(url,o)=>{
      assert.equal(o.redirect,'error')
      assert.equal(o.headers[anthropic?'x-api-key':'Authorization'],anthropic?key:'Bearer '+key)
      if(o.method==='GET'){
        assert.equal(url,anthropic?'https://api.anthropic.com/v1/models?limit=100':'https://api.openai.com/v1/models')
        return Response.json({data:[{id:'sample'}]})
      }
      const payload=JSON.parse(o.body)
      assert.equal(payload.model,'sample')
      assert.equal(payload.tools,undefined)
      const usage={input_tokens:33,output_tokens:5}
      if(anthropic){
        assert.equal(url,'https://api.anthropic.com/v1/messages')
        assert.equal(o.headers['anthropic-version'],'2023-06-01')
        assert.equal(payload.messages[0].content,'TEST')
        return Response.json({role:'assistant',stop_reason:'end_turn',content:[{type:'text',text:'Hi'}],usage})
      }
      assert.equal(url,'https://api.openai.com/v1/responses')
      assert.equal(payload.store,false)
      return Response.json({status:'completed',output:[{type:'reasoning'},{type:'message',role:'assistant',
        content:[{type:'output_text',text:'Hi'}]}],usage})
    }
    const cat=await inspect(fn,kind,key)
    assert.equal(cat.models[0].id,'sample')
    const data=await infer(fn,{kind,model:'sample'},key,{instruction:'TEST',prompt:'TEST'})
    assert.deepEqual(data,{message:'Hi',input:33,output:5})
  }
  for(const response of [
    complete(token),Response.redirect('https://example.test/'),new Response('Hello'),new Response('bad token '+token,{status:401}),
    Response.json({choices:[{message:{role:'assistant',content:'Looks normal',tool_calls:[{}]},finish_reason:'stop'}]}),
    Response.json({choices:[{message:{role:'assistant',content:'Too long'.repeat(99999)},finish_reason:'stop'}]})
  ])await assert.rejects(infer(async()=>response,{kind:'openrouter',model},token,{instruction:'TEST',prompt:'x'}),
      e=>e.name==='RequestDenied'&&!e.message.includes(token))
})

test('OpenRouter · base rate comparison and incomplete accounting never infer a zero charge',async()=>{
  const models=await inspect(async()=>Response.json({data:[
    {id:'a/one',pricing:{prompt:'0.00000065',completion:'0.000002',request:'0.0001'}},
    {id:'a/zero',pricing:{prompt:'0',completion:'0'}},
    {id:'a/other',pricing:{prompt:'-1',completion:'-1',request:'0'}},
    {id:'a/tricky',pricing:{prompt:'NaN',completion:'1',request:'bad'}}
  ]}),'openrouter','')
  const rows=Object.fromEntries(models.models.map(m=>[m.id,m.rates]))
  assert.deepEqual(rows['a/one'],{input:0.65,output:2,request:.0001})
  assert.deepEqual(rows['a/zero'],{input:0,output:0,request:0})
  assert.equal(rows['a/other'],undefined)
  assert.equal(rows['a/tricky'],undefined)
  const prices=[]
  const ask=(cost,reason='stop')=>infer(async()=>Response.json({choices:[{
    message:{role:'assistant',content:'Test only'},finish_reason:reason
  }],usage:{cost}}),{kind:'openrouter',model},token,{instruction:'a',prompt:'b'},undefined,p=>prices.push(p))
  for(const cost of [undefined,null,'0',-1,999999])assert.equal((await ask(cost)).costNano,undefined)
  assert.equal((await ask(0)).costNano,0)
  await assert.rejects(ask(.000001,'length'))
  assert.deepEqual(prices,[0,1000])
})

test('Core accounting · UTC windows distinguish model calls from local counters, exclude personal messages and retain reported costs',async t=>{
  const {a,owner,member,get,add,attach,perform}=await assistants(t)
  const other=await member('worker','Test role')
  a.current.aiTransport=wire([])
  await get(other,'usage&days=7',403)
  await get(owner,'usage&days=92',422)
  const provider=(await attach({token})).id
  const planner=(await add('SECRET · synthetic employee','tasks',{provider})).id
  const job=await perform(owner,{text:'PRIVATE NOTE',children:[planner],paid:true})
  const {db}=a
  const delta=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
  const input=db.prepare('INSERT INTO bos_ai_usage VALUES(?,?,?,?,?,?)')
  const w=db.prepare('select workspace from bos_ai_usage limit 1').get().workspace
  input.run('elsewhere',provider,delta(0),100,1,1)
  input.run(w,provider,delta(-6),2,0,0)
  input.run(w,'local',delta(-7),4,2,99)
  input.run(w,'retired',delta(-29),5,0,0)
  input.run(w,'local',delta(-30),6,1,3)
  input.run(w,'local',delta(-90),7,1,4)
  input.run(w,'local',delta(1),8,1,4)
  db.prepare('insert into bos_ai_costs values(?,?,?,?,?)').run(w,'retired',delta(-29),1,0)
  const week=await get(owner,'usage&days=7'),report=JSON.stringify(week)
  for(const p of [job.id,planner,token,'PRIVATE NOTE','SECRET','example.test','TEST answer'])assert.ok(!report.includes(p))
  assert.equal(week.days.length,7)
  assert.deepEqual(week.total,{local:0,remote:3,vast:0,counters:1,reported:1,tokens:130,priced:1,credits:'0.000123456',router:3,retired:0})
  assert.equal(week.days[0].remote,2)
  assert.equal(week.days[0].credits,null)
  const month=await get(owner,'usage&days=30')
  assert.equal(month.days[0].credits,'0.000000000')
  assert.equal(month.total.retired,5)
  assert.equal(month.total.priced,2)
  assert.equal(month.total.local,4)
  assert.equal((await get(owner,'usage&days=90')).total.local,10)
})

test('OpenRouter · public routing directory, exact model sizes and unavailable routing data',async()=>{
  const models=['qwen3-235b-a22b','qwen3-480b-a35b','qwen4-35b-a3b','qwen3.6-35b-a3b','qwen3.6-0.5b']
    .map(id=>({id:'qwen/'+id,name:'Qwen '+id}))
  const fetcher=routes=>async(url,params)=>{
    assert.equal(params.headers.Authorization,undefined)
    assert.equal(params.method,'GET')
    if(url.endsWith('/models'))return Response.json({data:models})
    assert.equal(url,'https://openrouter.ai/api/v1/endpoints/zdr')
    return routes?Response.json({data:routes}):new Response('unavailable',{status:503})
  }
  const known={model_id:'qwen/qwen4-35b-a3b',address:'not returned'}
  const {models:list}=await catalog(fetcher([known,known,{model_id:'missing'},{bad:true}]),'openrouter',token)
  const find=(text,flag)=>agentCatalog.findModels(list,text,flag).map(row=>[row.id,row.zdr])
  assert.deepEqual(find('Qwen 35B'),[['qwen/qwen3.6-35b-a3b',0],[known.model_id,2]])
  assert.deepEqual(find('35 B qwen',true),[[known.model_id,2]])
  assert.deepEqual(find('Qwen 5b'),[])
  assert.deepEqual(find('0.5b'),[['qwen/qwen3.6-0.5b',0]])
  assert.deepEqual(find('3b'),[])
  assert.deepEqual(find('A35B'),[['qwen/qwen3-480b-a35b',0]])
  assert.ok(!JSON.stringify(list).includes('not returned'))
  for(const unavailable of [undefined,[],[{unknown_id:known.model_id}]]){
    const unknown=await catalog(fetcher(unavailable),'openrouter','')
    assert.ok(unknown.models.every(m=>m.zdr===undefined))
  }
})
