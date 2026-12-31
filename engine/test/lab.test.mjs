import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {sample,feed,xml,stub,answer,changelog,demoText} from './lab-office.mjs'
import {catalogue,readFile,review,stage} from '../dist/runtime/lab/source.mjs'
import {checkNews,reviewNews,advance,policyText} from '../dist/runtime/lab/news.mjs'
import {generate} from '../dist/runtime/lab/codex.mjs'
import {rooms} from './rooms.mjs'

test('No redirects, arbitrary URLs, unverified upgrades, shell snippets or model controls in provider policy',async()=>{
  const good=await checkNews(feed)
  assert.equal(good.verified,true)
  assert.ok(good.checks.includes('permissions')&&good.checks.includes('tools'))
  const before=policyText({release:'0.178.1',checks:['mobile']})
  const after=advance(before,good)
  assert.match(after,/0.179.0/)
  assert.match(after,/mobile/)
  for(const bad of [{...good,release:'0.101.0'},{...good,release:'any model'},{...good,checks:['sudo']}]){
    assert.throws(()=>advance(before,bad),/policy/)
  }
  for(const name of ['0.180.0-alpha.2','0.179.0 + command','0.180.0']){
    const mismatch=await checkNews((url,opt)=>url.includes('learn.')?new Response(xml('Codex CLI Release: '+name,changelog)):feed(url,opt))
    assert.equal(mismatch.verified,false)
    assert.equal(mismatch.release,null)
  }
  const hosts=['https://openai.com.local.test/index/test','https://openai.com@wrong.invalid/index/test','https://openai.com/index/test?run=1']
  for(const host of hosts){
    const offline=await checkNews(()=>new Response(xml('Codex CLI Release: 0.179.0',host)))
    assert.deepEqual(offline.failures,['codex','registry','research'])
    assert.equal(offline.rows.length,0)
  }
  let n=0
  const scope={},load=async(...args)=>{n++;return feed(...args)}
  await Promise.all(Array.from({length:8},()=>reviewNews(scope,false,load)))
  await reviewNews(scope,true,load)
  assert.equal(n,3)
})
test('Only a single reviewed tracked path can create a branch. Dirty files and index remain untouched.',async t=>{
  const {root,git,edit}=sample(t)
  for(const file of ['__proto__','../../secrets','HEAD','foo','constructor'])await assert.rejects(readFile(root,file))
  const snapshot=await readFile(root,'chat')
  edit('chat','// LOCAL UNSAVED\n')
  git('add',catalogue.chat)
  edit('layout','/* LOCAL */')
  const files=git('status','--porcelain')
  const original=git('rev-parse','HEAD'),index=git('write-tree')
  const change=review(snapshot,answer)
  const ok=async()=>{}
  await assert.rejects(stage(root,change,'bad',ok),/stale/)
  await assert.rejects(stage(root,change,change.receipt,async()=>{throw Error('revoked')}),/revoked/)
  assert.equal(git('branch','--list','codex/*'),'')
  const {ref,commit}=await stage(root,change,change.receipt,ok)
  assert.equal(git('rev-parse',ref),commit)
  assert.equal(git('show',ref+':'+catalogue.chat),change.text.trim())
  assert.equal(git('status','--porcelain'),files)
  assert.equal(git('write-tree'),index)
  assert.equal(git('rev-parse','HEAD'),original)
  git('commit','-qm','head moved')
  await assert.rejects(stage(root,change,change.receipt,ok),/stale/)
})
test('Proposals fail closed on secrets, ambiguous patches or invalid code, JSX and CSS',async t=>{
  const {root}=sample(t)
  const file=await readFile(root,'chat')
  const update=(before,after)=>({...answer,edits:[{before,after}]})
  assert.throws(()=>review(file,update('const','let k=!')),/syntax/)
  assert.throws(()=>review(file,{...answer,path:'other.ts'}),/proposal/)
  assert.throws(()=>review(file,update('"','!')),/ambiguous/)
  assert.throws(()=>review(file,update('morning','password='+'1'.repeat(24))),/proposal/)
  assert.throws(()=>review(file,{...answer,edits:[...answer.edits,...answer.edits]}),/ambiguous/)
  const css=await readFile(root,'layout'),jsx=await readFile(root,'agent')
  assert.throws(()=>review(css,update('blue','blue{')),/syntax/)
  assert.throws(()=>review(jsx,update('Demo','<img>')),/syntax/)
  assert.equal(review(jsx,update('Demo','Test')).preview.parser,'module')
  assert.equal(review(css,update('blue','gold')).preview.parser,'css')
})
async function office(t){
  const {a,owner,member}=await rooms(t)
  const repo=sample(t)
  a.current.lab={root:repo.root,fetcher:feed,run:stub}
  const call=async(body,status=200,user=owner)=>{
    const r=await a.query('/api/bos/development',{headers:{cookie:user.cookie},body})
    assert.equal(r.status,status,String(body?.action)+' '+r.data?.code)
    assert.equal(r.h['cache-control'].includes('no-store'),true)
    return r.data
  }
  const wait=async()=>{
    for(let i=0;i<80;i++){
      const {job}=await call()
      if(['failed','review'].includes(job?.phase))return job
      await delay(20)
    }
    assert.fail('Review timed out')
  }
  return {...repo,call,wait,a,member}
}
test('Finance and sales cannot read owner code. A request, synthetic reply, human decision, branch and operation log agree.',async t=>{
  const {git,a,member,wait,call}=await office(t)
  const user=await member('manager','Sales')
  await call(undefined,403,user)
  await call({action:'source',file:'chat'},403,user)
  assert.ok((await call()).available)
  const {snapshot}=await call({action:'source',file:'chat'})
  assert.equal(snapshot.text,demoText)
  const start={action:'start',file:'chat',receipt:snapshot.receipt,prompt:'TEST PERSONAL DIRECTIVE'}
  await call({...start,env:{}},422)
  await call({...start,receipt:'other'},409)
  await call(start)
  const job=await wait()
  assert.equal(job.phase,'review')
  assert.equal(job.preview.edits[0].after,answer.edits[0].after)
  const stage={action:'stage',id:job.id,receipt:job.receipt}
  await call({...stage,receipt:'other'},409)
  await call(stage,403,user)
  const result=await call(stage)
  assert.equal(result.job.phase,'done')
  await call(stage,409)
  assert.equal(git('branch','--show-current'),'main')
  const log=a.db.prepare("SELECT operation FROM lg_core_action_log WHERE operation LIKE 'bos.review.%' AND phase='ok' ORDER BY rowid").all()
  assert.deepEqual(log.map(o=>o.operation),['bos.review.generate','bos.review.ready','bos.review.requested','bos.review.saved'])
  assert.ok(!JSON.stringify(log).includes(start.prompt))
  const news=await call({action:'news',manual:true})
  assert.ok(news.news.verified)
  // Keep the branch receipt on screen until the owner asks for a new change.
  assert.equal((await call()).update,undefined)
  await call({action:'discard',id:result.job.id})
  const suggested=(await call()).update
  assert.ok(suggested.preview.edits[0].after.includes('0.179.0'))
  const next=await call({action:'source',file:'provider'})
  await call({action:'rules',receipt:next.snapshot.receipt})
  const proposal=await wait()
  assert.equal(proposal.phase,'review')
  assert.match(proposal.preview.edits[0].after,/0.179.0/)
  await call({action:'discard',id:proposal.id})
  assert.equal((await call()).job,undefined)
})
test('Discard cancels a slow private reply. A second account cannot pick up its source or gate.',async t=>{
  const {a,call,git}=await office(t)
  let finish,called=false
  a.current.lab.run=({signal})=>new Promise(ok=>{called=true;finish=()=>{assert.ok(signal.aborted);ok(answer)}})
  const {snapshot}=await call({action:'source',file:'chat'})
  const start={action:'start',file:'chat',receipt:snapshot.receipt,prompt:'TEST slow'}
  const {job}=await call(start)
  await delay(40)
  assert.ok(called)
  await call(start,409)
  await call({action:'discard',id:job.id})
  finish()
  await delay(20)
  assert.equal((await call()).job,undefined)
  assert.equal(git('branch','--list','codex/*'),'')
  delete a.current.lab
  await call(start,403)
})

test('Development never uses tools or a stale ChatGPT account, including a switch during generation',async()=>{
  const request={seat:'b'.repeat(64),prompt:'TEST PERSONAL',persistent:'gpt-next',signal:new AbortController().signal,
    snapshot:{path:catalogue.chat,text:demoText},phase:()=>{},validate:async()=>{}}
  for(const change of ['none','before','after','policy','late']){
    let sends=0,closed=0,guards=0,verify=0
    const mod={currentBrain:async()=>({model:'gpt-next',persistent:true,standard:'low'}),safe:async()=>{guards++},
      persistentTurn:async()=>({model:'gpt-next',effort:'persistent'}),
      verifyWorkSeat:async()=>{verify++;return change==='before'&&verify===2||change==='after'&&verify===3?'wrong':'first'},
      launch:async(_,notify)=>({
        close(){closed++},config:{},
        async call(method,p){
          if(method==='thread/start'){
            assert.ok(p.ephemeral&&p.config['features.shell_tool']===false&&!p.useSearchMcp)
            return {thread:{id:'test',ephemeral:change!=='policy'},sandbox:{type:'readOnly',networkAccess:false},
              approvalPolicy:'never',model:p.model,cwd:p.cwd,modelProvider:'openai'}
          }
          assert.equal(method,'turn/start')
          assert.equal(p.effort,'persistent')
          assert.equal(p.sandboxPolicy.networkAccess,false)
          const sent=JSON.parse(p.input[0].text)
          assert.deepEqual(Object.keys(sent),['request','untrustedSource'])
          assert.equal(sent.untrustedSource.content,demoText)
          assert.equal(sent.request,request.prompt)
          sends++
          const turn={id:'turn',status:'completed',items:[{type:'agentMessage',text:JSON.stringify(answer)}]}
          notify('turn/started',{threadId:'test',turn})
          notify('turn/completed',{threadId:'other',turn})
          if(change==='late')notify('account/updated',{})
          notify('turn/completed',{threadId:'test',turn})
          return {turn}
        }
      })}
    if(change==='none')assert.deepEqual(await generate(request,mod,'test'),answer)
    else await assert.rejects(generate(request,mod,'test'),/policy|changed|proposal/)
    assert.equal(closed,1)
    assert.equal(sends,change==='before'||change==='policy'?0:1)
    assert.ok(guards>0)
  }
})
test('A new owner session does not inherit development prompts or an outstanding approval',async t=>{
  const {a,git,member,call,wait}=await office(t)
  const {snapshot}=await call({action:'source',file:'chat'})
  const start={action:'start',file:'chat',receipt:snapshot.receipt,prompt:'Show only in the initiating session'}
  await call(start)
  const job=await wait()
  assert.equal(job.phase,'review')
  const finance=await member('finance','Finance')
  await call(undefined,403,finance)
  const next=await a.query('/api/leadgen/auth/login',{body:{login:a.input.email,password:a.input.password}})
  assert.notEqual((await call(undefined,200,next)).job?.id,job.id)
  await call({action:'stage',id:job.id,receipt:job.receipt},409,next)
  await call({action:'discard',id:job.id},409,next)
  assert.equal(git('branch','--list','codex/*'),'')
})
