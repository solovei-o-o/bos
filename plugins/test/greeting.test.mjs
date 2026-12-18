import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {identity,startIntro,connectorSummary,firstMessage,topics,section} from '../setup.mjs'
import {safe} from '../../macOS/work-chat.mjs'
const profile={account:{type:'chatgpt',planType:'pro',email:'synthetic@example.test'},userId:'fixture'}
const owner=identity(profile).owner
function fixture(t,mode){
  const folder=mkdtempSync(join(tmpdir(),'test-bos-intro-'))
  t.after(()=>rmSync(folder,{force:true,recursive:true}))
  const data=topics.map(name=>({name,id:randomUUID(),cwd:folder})),thread=data[0].id
  const counts={sent:0,auth:0}
  const open=async (bin,dir,{notify})=>({close:async()=>{},call:async(m,p)=>{
    if(m==='account/read')return ++counts.auth>1&&mode==='changed'?{...profile,userId:'Other'}:profile
    if(m==='threadSection/list')return {data:[{name:section,id:'workspace'}]}
    if(m==='thread/list')return {data}
    if(m==='mcpServerStatus/list')return {data:mode==='tool'?[{name:'unapproved',tools:{send:{}}}]:[]}
    assert.equal(p.threadId,thread)
    if(m==='thread/turns/list')return {data:mode==='existing'?[{id:'prior'}]:[]}
    if(m==='thread/resume')return {thread:data[0],cwd:folder,modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:mode==='network'}}
    assert.equal(m,'turn/start')
    assert.equal(p.approvalPolicy,'never')
    assert.equal(p.sandboxPolicy.networkAccess,false)
    assert.equal(p.input[0].text,firstMessage('uk'))
    counts.sent++
    const id=randomUUID()
    if(mode==='lost')throw Error('socket')
    const finish=(s)=>notify('turn/completed',{threadId:thread,turn:{id,status:s,items:[]}})
    notify('turn/completed',{threadId:randomUUID(),turn:{id,status:'completed'}})
    if(mode==='badReply')finish('completed')
    if(mode==='answer')setImmediate(()=>{
      notify('item/completed',{threadId:thread,turnId:id,item:{type:'agentMessage',text:'Demo'}})
      finish('completed')
    })
    return {turn:{id}}
  }})
  return {counts,run:()=>startIntro({folder,owner,thread,lang:'uk',options:()=>({flags:[],config:{}}),safe,open,timeout:80})}
}
test('Only an empty installation chat on the same profile, no shell/network/tools',async t=>{
  for(const key of ['changed','network','tool']){
    const x=fixture(t,key)
    await assert.rejects(x.run(),/policy|changed/)
    assert.equal(x.counts.sent,0)
  }
  const prior=fixture(t,'existing')
  assert.equal(await prior.run(),'existing')
  assert.equal(prior.counts.sent,0)
  assert.throws(()=>firstMessage('prefix or arbitrary text'))
  for(const language of ['uk','en','he','ru'])assert.notEqual(firstMessage(language,true),firstMessage(language))
  assert.match(firstMessage('en',true),/existing bOS team/)
})
test('Scheduled setup correlates actual answer, never repeats concurrent or ambiguous turns',async t=>{
  for(const key of ['lost','badReply','answer','timeout']){
    const x=fixture(t,key)
    const result=await Promise.all([x.run(),x.run()])
    assert.equal(result.filter(v=>v==='answered').length,key==='answer'?1:0)
    assert.equal(await x.run(),'uncertain')
    assert.equal(x.counts.sent,1)
  }
})
test('App state is reduced to allowlisted capability labels, without account or tool details',()=>{
  const rows=connectorSummary({apps:[{id:'unknown',runtimeName:'private',enabled:true,callable:true},
    {id:'asdk_app_6abc2a9552748191b465859a06e90da3',enabled:true,callable:false},
    {id:'connector_76869538009648d5b282a4bb21c3d157',enabled:true,callable:true},
    {id:'connector_2128aebfecb84f64a069897515042a44',enabled:false,callable:true}]})
  assert.equal(rows.github,'available')
  assert.equal(rows.gmail,'disabled')
  assert.equal(rows.cloudflare,'limited')
  assert.equal(rows['google-drive'],'unknown')
  assert.equal(Object.keys(rows).length,11)
  assert(!JSON.stringify(rows).includes('private'))
})
