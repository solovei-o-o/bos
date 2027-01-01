// The tool still works as JSON without iframe or stream support. A client
// receives progress only for the request it made. No room, session, work id
// or free-form text is sent back to the chat renderer.
import {deny} from './bridge.mjs'
import {officeTime as stamp} from '../../app/lib/workspace-clock.mjs'
import {markup} from './thread-view.mjs'

const uri='ui://bos/cloud-check-v7.html',mimeType='text/html;profile=mcp-app'
const ui={prefersBorder:true,csp:{connectDomains:[],resourceDomains:[],frameDomains:[]}}
export const threadCard={
  resource:{name:'bos-cloud-check',title:'Dot · Cloud 3D',uri,mimeType,_meta:{ui}},
  content:{uri,mimeType,text:markup,_meta:{ui,'openai/widgetPrefersBorder':true,
    'openai/widgetDescription':'Exact private queue, review, task and expense counts. Shows verified Dot transitions while the scene is active. Checking a queue does not complete a task.'}}
}
export const threadMeta={
  ui:{resourceUri:uri,visibility:['model','app']},
  'openai/ui':{preferredModelDisplayMode:'inline'},
  'openai/outputTemplate':uri,'openai/widgetAccessible':true,
  'openai/toolInvocation/invoking':'Dot · перевіряю пріоритети й чергу',
  'openai/toolInvocation/invoked':'Dot · стан перевірки'
}
const progress={
  queued:[1,'Dot · перевірка в черзі'],
  reading:[2,'3D · перевіряю завдання та запити на витрати'],
  inbox:[3,'Dot · звіряю запити в черзі'],
  verified:[4,'Dot · підсумок отримано']
}

const report={queued:'Запит на перевірку',reading:'Завдання й витрати',inbox:'Черга Dot',verified:'Звірено'}
export function statusText(value,steps){
  const {pending,review,tasks,expenses,answered,applied,latest:q}=value
  const rows=['Dot · у черзі '+pending+(review!==undefined?' · на перевірку '+review:''),
    'Завдання '+tasks+' · запити на витрати '+expenses]
  if(value.work)rows.push('Заплановано '+value.work.planned+' · у роботі '+value.work.active+' · заблоковано '+value.work.blocked)
  if(knownNumber(answered)&&knownNumber(applied))rows.push('З відповіддю '+answered+' · застосовано '+applied)
  if(q){
    const path=['Запит '+stamp.format(q.at)]
    if(q.answered)path.push('відповідь '+stamp.format(q.answered))
    if(q.phase==='pending')path.push('у черзі')
    if(q.phase==='review')path.push('чекає рішення')
    if(q.applied)path.push('застосовано '+stamp.format(q.applied))
    if(q.task)for(const step of [...(q.history??[]),q.task]){
      path.push(({planned:'заплановано',active:'в роботі',blocked:'заблоковано',done:'виконано'})[step.phase]+' '+stamp.format(step.at))
    }
    rows.push('Останній оновлений запит · '+path.join(' → '))
  }
  rows.push('Перевірка 3D · Київ · '+steps.map(s=>report[s.phase]+' '+stamp.format(s.at)).join(' → '))
  return rows.join('\n')
}
const knownNumber=n=>Number.isSafeInteger(n)&&n>=0
export function progressText(data){
  if(data.status==='verified')return statusText(data,data.steps)
  if(data.status==='checking'){
    const step=data.steps.at(-1)
    return progress[step.phase][1]+' · '+stamp.format(step.at)+' Київ'
  }
  return ({busy:'Dot · перевірка вже триває',same:'Dot · без змін',expired:'Dot · сеанс завершено',
    panel_required:'Dot · потрібна відкрита приватна 3D-сцена'})[data.status]||'Dot · немає підтвердження'
}
export function liveResult(data){
  const content=[{type:'text',text:progressText(data)}]
  if(data.pickup)content.push({type:'text',text:progressText({status:'checking',steps:[data.pickup]})})
  return {content,structuredContent:data}
}
// Send a progress message with the actual frame, never a timer. The final
// JSON-RPC result is also usable by clients with no progress UI.
export function canStream(req,token){
  return (Number.isSafeInteger(token)||typeof token==='string'&&token.length>0&&token.length<=160)&&
    !!req.headers.get('Accept')?.split(',').some(t=>t.trim().split(';')[0]==='text/event-stream'&&!/;\s*q=0(?:\.0*)?(?:\s*;|\s*$)/.test(t))
}
export function renderFrame({id,token,data}){
  const result=liveResult(data)
  const out=[]
  for(const last of [data.steps?.at(-1),data.pickup]){
    if(!last||!progress[last.phase]||!['checking','verified'].includes(data.status))continue
    const [n,label]=progress[last.phase]
    out.push({jsonrpc:'2.0',method:'notifications/progress',params:{progressToken:token,
      progress:n,total:4,message:label+' · '+stamp.format(last.at)+' Київ'}})
  }
  out.push({jsonrpc:'2.0',id,result})
  const body=out.map(x=>'event: message\ndata: '+JSON.stringify(x)+'\n\n').join('')
  return new Response(body,{headers:{...headers,'Content-Type':'text/event-stream; charset=utf-8'}})
}
function payload({value,steps,cursor},open){
  const verified=value.status==='verified',needsPanel=value.status==='panel_required'
  const counts=verified?value:{status:value.status,...(needsPanel?{verified:false}:{}),open}
  const content=[{type:'text',text:JSON.stringify(counts)}]
  if(verified)content.push({type:'text',text:statusText(value,steps)})
  return {isError:!(verified||needsPanel),content,
    structuredContent:verified?{...counts,steps,...(cursor?{cursor}:{})}:counts}
}
const headers={'Cache-Control':'private, no-store, no-transform','X-Content-Type-Options':'nosniff'}
export async function renderResult({req,id,token,open,start,authorized}){
  const result=check=>({jsonrpc:'2.0',id,result:payload(check,open)})
  if(!canStream(req,token)){
    const check=await start(()=>{})
    if(!await authorized())return deny(403)
    return Response.json(result(check),{headers})
  }
  let gone=false
  const stream=new ReadableStream({
    start(controller){
      const encoder=new TextEncoder()
      function emit(data){
        if(!gone)controller.enqueue(encoder.encode('event: message\ndata: '+JSON.stringify(data)+'\n\n'))
      }
      const fail=()=>emit({jsonrpc:'2.0',id,error:{code:-32001,message:'Check unavailable'}})
      const phase=(name,at,summary)=>{
        const [n,message]=progress[name]
        emit({jsonrpc:'2.0',method:'notifications/progress',params:{progressToken:token,progress:n,total:4,
          message:message+(at?' · '+stamp.format(at)+' Київ':'')+(summary?' · у черзі '+summary.pending+(summary.review!==undefined?' · на перевірку '+summary.review:''):'')}})
      }
      // Cancelling one stream never cancels a read shared with another client.
      void start(step=>{if(step.phase!=='verified')phase(step.phase,step.at)}).then(async check=>{
        if(!await authorized())return fail()
        if(check.value.status==='verified')phase('verified',check.steps.at(-1)?.at,check.value)
        emit(result(check))
      }).catch(fail).finally(()=>{if(!gone)controller.close()})
    },
    cancel(){gone=true}
  })
  return new Response(stream,{headers:{...headers,'Content-Type':'text/event-stream; charset=utf-8'}})
}
