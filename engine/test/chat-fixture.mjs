// Only copied into the isolated QA bundle. Exercise the shipping turn parser,
// link pins, work directory, IPC framing and projections with synthetic rows.
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {createWork} from './work-chat.mjs'
const folder=mkdtempSync(join(tmpdir(),'bos-native-chats-'))
const profile={account:{type:'chatgpt',planType:'pro',email:'test@company.example',workspaceName:'TEST Studio'},userId:'TEST'}
const names=['Мій день','Робочі матеріали','Рішення й перевірки','bOS · Installation']
const install='18ac3f47-a892-460d-87e9-87eca0de3461'
const chats=names.map((name,i)=>({id:i===3?install:randomUUID(),name,cwd:folder,ephemeral:false,status:{type:'idle'}}))
const history=new Map(chats.map(({id})=>[id,[]]))
const reply=text=>({id:randomUUID(),status:'completed',items:[{id:randomUUID(),phase:'final_answer',type:'agentMessage',text}]})
// Both turns have identical timestamps and intentionally non-chronological IDs.
history.get(install).push({...reply('TEST · Codex to bOS'),startedAt:10,id:'ffffffff-ffff-4fff-abcd-ffffffffffff'})
const output=v=>process.stdout.write(JSON.stringify(v)+'\n')
const api={config:{},call:async(method,p)=>{
  switch(method){
    case 'account/read':return profile
    case 'threadSection/list':return {data:[{name:'bOS · Workspace',id:'workspace'}]}
    case 'thread/list':return {data:chats}
    case 'thread/read':return {thread:chats.find(c=>c.id===p.threadId)}
    case 'thread/resume':return {thread:chats.find(c=>c.id===p.threadId),model:'TEST',approvalPolicy:'never',
      sandbox:{type:'readOnly',networkAccess:false},cwd:folder,modelProvider:'openai'}
    case 'model/list':return {data:[{isDefault:true,model:'gpt-6.3-astra',supportedReasoningEfforts:[{reasoningEffort:'high'},{reasoningEffort:'persistent'}]}]}
    case 'mcpServerStatus/list':return {data:[]}
    case 'thread/turns/list':return {data:history.get(p.threadId).slice(0,p.limit)}
    case 'thread/unsubscribe':return {}
    case 'turn/start':{
      assert.equal(p.threadId,install)
      assert.equal(p.model,'gpt-6.3-astra')
      assert.equal(p.effort,'persistent')
      assert.equal(p.input[0].text,'TEST · bOS to Codex')
      const turn={...reply('TEST · reply'),startedAt:10,id:'00000000-0000-4000-abcd-000000000001'}
      turn.items.unshift({type:'userMessage',id:randomUUID(),content:p.input})
      history.get(install).unshift(turn)
      setTimeout(()=>{
        work.notice('turn/completed',{threadId:install,turn})
        output({refresh:true})
      },125)
      return {turn:{id:turn.id}}
    }
    default:throw Error('unknown')
  }
}}
const work=createWork(api,{folderFor:()=>folder})
try {
  for await (const line of createInterface({input:process.stdin})){
    const cmd=JSON.parse(line)
    try{output({id:cmd.id,topic:cmd.topic,...await work.run(cmd)})}
    catch{output({id:cmd.id,error:'failed'})}
  }
} finally {rmSync(folder,{recursive:true,force:true})}
