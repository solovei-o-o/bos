import {version,supportsOffice} from './seats.mjs'
import {toOffice} from '../edge/bridge.mjs'
import {check,Problem,uid,date,words,one} from './secure.mjs'
import {participant} from './store.mjs'

// A closed list of operations. No URLs, credentials or identity fields are
// accepted from a model. Only the authenticated human can submit the form.
export const active=env=>!!(env.BOS_EDGE_HOST&&env.BOS_EDGE_LINK)
export function connector(env,service){
  if(!active(env))return
  return async (ctx,path,body)=>{
    const origin=env.BOS_PUBLIC_URL
    const req=new Request(origin+path,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    const response=await toOffice(req,env,ctx,service)
    if(response.status===403)throw new Problem('denied',403)
    if(response.status===409)throw new Problem('stale',409)
    if([400,422].includes(response.status))throw new Problem('invalid',422)
    check(response.ok&&supportsOffice(response.headers,version),'service',503)
    return response.status===204?{}:await response.json()
  }
}
async function requestId(ctx,d){
  // Stable across retries and two browser tabs applying the same draft. The
  // office never sees the private question id, text or previous answers.
  const tag=await ctx.key.tag('confirmed action',ctx.p.id,d.action,uid(d.brief||d.op))
  const raw=atob(tag.replaceAll('-','+').replaceAll('_','/'))
  const id=Array.from(raw,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('')
  return [id.slice(0,8),id.slice(8,12),'4'+id.slice(13,16),'a'+id.slice(17,20),id.slice(20,32)].join('-')
}
const categories={media:'Реклама',services:'Сервіси',ops:'Оплата роботи',other:'Інше'}
const member=(ctx,id)=>participant(ctx.s,id).role==='owner'?'@owner':id
export async function confirm(ctx,d){
  const id=await requestId(ctx,d)
  const line=(text,max)=>words(text??'',max,0)
  const send=(path,input)=>ctx.office(ctx,path,input)
  if(d.action==='task'){
    const x={title:words(d.title,160),assignee:participant(ctx.s,d.assignee||ctx.p.id).id,
      notes:line(d.notes,900),priority:one(d.priority??'normal',['normal','focus','urgent']),due:date(d.due)}
    const owner=ctx.p.role==='owner'
    check(owner||x.assignee===ctx.p.id&&x.priority!=='urgent','denied',403)
    const end=x.due||new Date().toISOString().slice(0,10)
    const result=await send('/api/core/planning',{action:'create_entry',requestId:id,nodeId:'core',
      kind:'task',title:x.title,body:x.notes,startDate:end,endDate:end,assigneeId:member(ctx,x.assignee),
      weight:{tier:x.priority==='focus'&&owner?'complex':'standard',urgent:x.priority==='urgent'}})
    return result.id
  }
  if(d.action==='cost'){
    const purpose=[words(d.title,155),line(d.campaign,72),line(d.notes,570)].filter(Boolean).join('\n')
    check(purpose.length<=800&&Object.hasOwn(categories,d.category))
    await send('/api/team/finance',{action:'request',id,purpose,category:categories[d.category],
      amount:words(d.amount,22),currency:d.currency,due:date(d.due,false)})
    return id
  }
  check(d.action==='message'&&!d.reply&&d.to!==ctx.p.id)
  const body=words(d.text,3200)
  if(d.to)await send('/api/core/comms',{action:'send',kind:'chat',requestId:id,recipientId:member(ctx,d.to),body})
  else await send('/api/team/messages?room=general',{action:'send',id,body,mentions:[],reply:null})
  return id
}
