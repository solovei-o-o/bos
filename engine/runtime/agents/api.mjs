import {usage} from './usage.mjs'
import {privateJson as json} from '../private-response.mjs'
import {command,isId,rate,one,permit,requireThat as check,current} from '../rooms/base.mjs'
import {strict,fields} from '../erp/policy.mjs'
import {principal,validate,recent} from './context.mjs'
import {collect,watch} from './watches.mjs'
import {inbox,assign,transition} from './delegation.mjs'
import {history,read,queue,cancel,forget} from './jobs.mjs'
import {catalog} from './providers.mjs'
import {inventory,inspectProvider,tokenFor,configure,transport,revision} from './registry.mjs'

const VERSION='1'
function home(ctx,line){
  return {version:VERSION,...(line?{}:{cursor:ctx.instance.coreAgents.updates.cursor(ctx)}),owner:ctx.owner,key:ctx.key,edit:ctx.edit,areas:ctx.areas,...inventory(ctx),
    jobs:history(ctx,line),requests:line?[]:inbox(ctx)}
}
function get(ctx,url){
  const q=Object.fromEntries(url.searchParams)
  check(Object.keys(q).length===url.searchParams.size)
  if(q.view==='home'){
    fields(q,q.line?['view','line']:['view'])
    return home(ctx,q.line)
  }
  if(q.view==='usage'){
    fields(q,['view','days'])
    return usage(ctx,q.days)
  }
  fields(q,['view','id'])
  if(q.view==='run')return read(ctx,q.id)
  check(q.view==='memory')
  permit(inventory(ctx).agents.some(a=>a.id===q.id&&a.mine&&a.link==='current'))
  return {history:recent(ctx,q.id,60)}
}
async function preview(ctx,b){
  permit(ctx.owner)
  fields(b,['action','id','kind','token'])
  const key=b.kind==='openrouter'?'':tokenFor(ctx,b)
  const result=await catalog(transport(ctx),b.kind,key)
  await validate(ctx)
  return result
}
function change(ctx,b,req){
  if(b.action==='watch')return watch(ctx,b,req)
  if(b.action==='forget')return forget(ctx,b)
  if(b.action==='run')return queue(ctx,b)
  if(b.action==='cancel')return cancel(ctx,b)
  if(b.action==='assign'||b.action==='dispatch')return assign(ctx,b)
  if(one(b.action,['recall','decline','share']))return transition(ctx,b)
  check(one(b.action,['install','provider','switch','remove','group','bundle']))
  return configure(ctx,b)
}
export async function hub(req,instance,auth){
  const ctx=await principal(req,instance,auth),url=new URL(req.url),runner=instance.coreAgents
  check(runner,503,'ai_interrupted')
  runner.purge()
  const seat={db:ctx.db,person:'agents/'+ctx.subject}
  rate(seat,'ai',240)
  if(req.method==='GET'&&url.searchParams.get('view')==='updates'){
    check(url.searchParams.size===2&&url.searchParams.has('cursor'))
    const changed=await runner.updates.wait(ctx,url.searchParams.get('cursor'),req.signal)
    await validate(ctx)
    return json({changed})
  }
  if(req.method==='GET')return json(get(ctx,url))
  check(req.method==='POST'&&!url.search,405,'method')
  const b=await req.json().catch(()=>null)
  check(b&&typeof b==='object'&&typeof b.action==='string')
  await validate(ctx)
  if(b.action==='sample'){
    rate(seat,'ai.sample',12)
    return json(await collect(ctx,b))
  }
  if(b.action==='models'||b.action==='provider'){
    permit(ctx.owner)
    rate(seat,'ai.install',24)
    if(b.action==='models')return json(await preview(ctx,b))
    check(isId(b.requestId))
    // A lost save response may be retried after the provider has changed.
    // Verify a matching prior receipt before another key check or HTTP call.
    if(ctx.db.prepare('SELECT 1 FROM bos_commands WHERE principal=? AND request_id=?').get(seat.person,b.requestId??null)){
      const previous=command(seat,b,'ai.provider',()=>check(false))
      return json({...previous,version:VERSION})
    }
    current(revision(ctx)===b.revision)
    await inspectProvider(ctx,b)
    await validate(ctx)
  }
  if(b.action==='run')rate(seat,'ai.execute',18)
  const result=ctx.db.transaction(()=>command(seat,b,'ai.'+b.action,()=>change(ctx,b,req))).immediate()
  if(!result.replayed){
    runner.updates.commit(ctx)
    if(b.action==='run')runner.enqueue(ctx,b,result.id)
    if(b.action==='cancel')runner.cancel(result.id)
  }
  return json({...result,version:VERSION})
}
