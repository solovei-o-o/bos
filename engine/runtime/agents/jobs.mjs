// An accepted plan is durable. Authority lives only in the signed-in server
// session, never in the queue. An interrupted paid call is never auto-replayed.
import {agentCatalog as kit} from '../core.mjs'
import {uid,requireThat as check,current,permit,isId,one,time} from '../rooms/base.mjs'
import {strict} from '../erp/policy.mjs'
import {stamp,box,event,question,observe,remember,prompt,validate,fresh} from './context.mjs'
import {plan,revision,transport,countUsage,credit,host} from './registry.mjs'
import {infer,output,recover} from './providers.mjs'
import {startAssignment,finishAssignment} from './delegation.mjs'
import {updates} from './updates.mjs'
import {sweep} from './watches.mjs'

const cipher=(ctx,id,index)=>box(ctx,'job',ctx.subject,ctx.scope,id,String(index))
const progress=`SELECT r.id,r.agent,r.state,r.started,r.ended,r.flow,
  COUNT(s.ordinal) total,coalesce(sum(s.phase='ready'),0) active,coalesce(sum(s.input+s.output),0) tokens
  FROM bos_ai_runs r JOIN bos_ai_steps s ON r.id=s.job`
const mine=' WHERE r.workspace=? AND r.person=? AND r.scope=?'
function marker(ctx,line){
  check(typeof line==='string'&&/^[a-f0-9]{64}$/.test(line))
  return stamp('thread/v1',ctx.w,ctx.subject,line)
}
export function history(ctx,line){
  const filter=line===undefined?'':' AND r.id IN (SELECT job FROM bos_ai_threads WHERE marker=?)'
  const args=[ctx.w,ctx.subject,ctx.scope]
  if(filter)args.push(marker(ctx,line))
  return ctx.db.prepare(progress+mine+filter+' GROUP BY r.id ORDER BY r.started DESC,r.rowid DESC LIMIT 25').all(...args)
}
export function read(ctx,id){
  check(isId(id))
  const row=ctx.db.prepare('SELECT prompt,error FROM bos_ai_runs WHERE workspace=? AND person=? AND scope=? AND id=?')
    .get(ctx.w,ctx.subject,ctx.scope,id)
  permit(row)
  const status=ctx.db.prepare(progress+' WHERE r.id=? GROUP BY r.id').get(id)
  const steps=ctx.db.prepare(`SELECT agent,label name,module,kind,model,skill,phase,ordinal,started,ended,input,output,packet
    FROM bos_ai_steps WHERE job=? ORDER BY ordinal`).all(id)
  return {...status,text:cipher(ctx,id,'task').open(row.prompt),error:row.error,steps:steps.map(({packet,...s})=>({
    ...s,message:'',...(packet?cipher(ctx,id,s.ordinal).open(packet):{})
  }))}
}
export function clean(db){
  const at=time(),ago=days=>new Date(Date.now()-days*86400000).toISOString()
  db.transaction(()=>{
    db.prepare('DELETE FROM bos_ai_memory WHERE expires<=?').run(at)
    db.prepare('DELETE FROM bos_ai_watches WHERE coalesce(checked_at,enabled_at)<?').run(ago(90))
    db.prepare(`UPDATE bos_ai_assignments SET state='cancelled',job=NULL,revision=revision+1,updated=?
      WHERE state='review' AND job IN (SELECT id FROM bos_ai_runs WHERE ended<?)`).run(at,ago(1))
    db.prepare('DELETE FROM bos_ai_runs WHERE ended<?').run(ago(1))
    db.prepare("DELETE FROM bos_ai_assignments WHERE state!='running' AND updated<?").run(ago(7))
    db.prepare('DELETE FROM bos_ai_costs WHERE day<?').run(ago(90).slice(0,10))
    db.prepare('DELETE FROM bos_ai_usage WHERE day<?').run(ago(90).slice(0,10))
  }).immediate()
}
export function forget(ctx,b){
  strict(b,['agent'])
  check(b.agent==='*'||isId(b.agent)||b.agent==='core')
  const args=[ctx.w,ctx.subject]
  const scope=b.agent==='*'?'':' AND id IN (SELECT job FROM bos_ai_steps WHERE agent=?)'
  if(scope)args.push(b.agent)
  const where='workspace=? AND person=?'+scope
  const {db}=ctx
  check(!db.prepare("SELECT 1 FROM bos_ai_runs WHERE state IN ('queued','running') AND "+where).get(...args),409,'ai_busy')
  db.prepare(`UPDATE bos_ai_assignments SET state='declined',job=NULL,revision=revision+1,updated=?
    WHERE state='review' AND job IN (SELECT id FROM bos_ai_runs WHERE ${where})`).run(time(),...args)
  db.prepare('DELETE FROM bos_ai_runs WHERE '+where).run(...args)
  for(const table of ['bos_ai_memory','bos_ai_watches'])
    db.prepare('DELETE FROM '+table+' WHERE workspace=? AND person=?'+(scope?' AND agent=?':'')).run(...args)
  event(ctx,'forget')
  return {ok:true}
}
export function queue(ctx,b){
  permit(ctx.edit)
  strict(b,['agent','children','text','lang','revision','paid','flow','version',...('line' in b?['line']:[])])
  if('line' in b)check(b.flow===null)
  check(one(b.lang,kit.languages)&&typeof b.paid==='boolean')
  question(b.text)
  current(revision(ctx)===b.revision)
  const planned=plan(ctx,b)
  const hosted=planned.some(a=>a.service.kind!=='metrics')
  check(hosted===b.paid,409,'ai_confirmation')
  const {db,w}=ctx
  const count=db.prepare(`SELECT count(*) n,total(person=?) mine FROM bos_ai_runs
    WHERE workspace=? AND state IN ('running','queued')`).get(ctx.subject,w)
  check(count.n<36&&count.mine<3,429,'ai_busy')
  for(const id of new Set(planned.map(a=>a.provider))){
    const uses=planned.filter(a=>a.provider===id),p=uses[0].service
    if(!p.limit)continue
    const used=db.prepare('SELECT used FROM bos_ai_usage WHERE workspace=? AND provider=? AND day=?').get(w,id,time().slice(0,10))?.used??0
    const waiting=db.prepare(`SELECT count(*) n FROM bos_ai_steps s JOIN bos_ai_runs r ON r.id=s.job
      WHERE r.workspace=? AND r.state IN ('queued','running') AND s.provider=? AND s.phase IN ('queued','collecting')`).get(w,id).n
    check(used+waiting+uses.length<=p.limit,429,'ai_quota')
  }
  const id=uid(),at=time()
  if(b.flow!==null)startAssignment(ctx,b,id)
  else check(b.version===0)
  db.prepare(`INSERT INTO bos_ai_runs VALUES(?,?,?,?,?,'queued',?,?,?,NULL,'')`)
    .run(w,id,ctx.subject,ctx.scope,b.agent,b.flow,cipher(ctx,id,'task').pack(b.text),at)
  if('line' in b)db.prepare('INSERT INTO bos_ai_threads(job,marker) VALUES(?,?)').run(id,marker(ctx,b.line))
  const add=db.prepare(`INSERT INTO bos_ai_steps(job,ordinal,agent,provider,kind,model,label,module,skill,phase)
    VALUES(?,?,?,?,?,?,?,?,?,'queued')`)
  planned.forEach((a,i)=>add.run(id,i,a.id,a.provider,a.service.kind,a.service.model,a.name,a.module,a.skill))
  event(ctx,'queued',id,true)
  return {id,state:'queued'}
}
function end(ctx,id,state,error=''){
  const {db}=ctx,at=time()
  const row=db.prepare(`UPDATE bos_ai_runs SET state=?,ended=?,error=? WHERE id=? AND person=? AND workspace=?
    AND state IN ('running','queued') RETURNING flow`).get(state,at,error,id,ctx.subject,ctx.w)
  if(!row)return
  db.prepare(`UPDATE bos_ai_steps SET phase=?,ended=? WHERE job=? AND phase<>'ready'`).run(state,at,id)
  finishAssignment(ctx,row.flow,id,state==='ready')
  event(ctx,state,id+'/'+state,true)
  if(row.flow&&state==='ready')event(ctx,'assignment.review',id+'/review',true)
}
export function cancel(ctx,b){
  strict(b,['id'])
  check(isId(b.id))
  const job=read(ctx,b.id)
  current(job.state==='running'||job.state==='queued')
  end(ctx,b.id,'cancelled')
  return {id:b.id,state:'cancelled'}
}
function interrupted(db){
  const at=time()
  db.transaction(()=>{
    db.prepare(`UPDATE bos_ai_assignments SET state='waiting',revision=revision+1,job=NULL,updated=?
      WHERE state='running'`).run(at)
    db.prepare(`UPDATE bos_ai_steps SET phase='interrupted',ended=? WHERE job IN
      (SELECT id FROM bos_ai_runs WHERE state IN ('queued','running')) AND phase<>'ready'`).run(at)
    db.prepare(`UPDATE bos_ai_runs SET state='interrupted',ended=?,error='ai_interrupted'
      WHERE state IN ('queued','running')`).run(at)
  }).immediate()
}
const errorCode=e=>e?.name==='RequestDenied'&&/^(?:ai_|model_)[a-z_]+$/.test(e.code)?e.code:
  [401,403,409].includes(e?.status)?'ai_changed':'ai_unavailable'

async function execute(work){
  const {ctx,b,id,planned,controller}=work,{signal}=controller
  const {db}=ctx
  const checkJob=()=>{
    signal.throwIfAborted()
    fresh(ctx)
    current(stamp(plan(ctx,b))===work.shape)
  }
  const checkAuthority=async()=>{
    signal.throwIfAborted()
    await validate(ctx)
    checkJob()
  }
  await checkAuthority()
  current(db.prepare("UPDATE bos_ai_runs SET state='running' WHERE id=? AND state='queued'").run(id).changes)
  const step=async(index,children=[])=>{
    const a=planned[index],p=a.service
    await checkAuthority()
    current(db.prepare(`UPDATE bos_ai_steps SET phase='collecting',started=? WHERE job=? AND ordinal=? AND phase='queued'`)
      .run(time(),id,index).changes)
    const observation=a.module==='core'||a.module==='ledger'?'collect':'observe.'+a.module
    event(ctx,observation,id+'/collect/'+index,true)
    const facts=await observe(ctx,a,children)
    await checkAuthority()
    const phase=children.length?'synthesizing':'thinking'
    // Attempts are counted before transport, even if a provider can't respond.
    const date=db.transaction(()=>{
      checkJob()
      current(db.prepare("UPDATE bos_ai_steps SET phase=? WHERE job=? AND ordinal=? AND phase='collecting'").run(phase,id,index).changes)
      return countUsage(ctx,p)
    }).immediate()
    if(children.length)event(ctx,'synthesize',id+'/parent',true)
    let reply={message:'',input:null,output:null}
    if(p.kind!=='metrics'){
      event(ctx,'model',id+'/model/'+index,true)
      const input=prompt(b.text,b.lang,a.skill,facts,children)
      if(p.kind==='local'){
        const v=await ctx.instance.agent.analyse('agents/'+ctx.subject,id+'/'+index,input,checkAuthority,signal)
        reply=output(v.message,v.usage?.prompt_tokens,v.usage?.completion_tokens)
      }else{
        const token=recover(ctx,host(ctx,p.id))
        reply=await infer(transport(ctx),p,token,input,signal,nanos=>{
          db.prepare(`INSERT INTO bos_ai_costs VALUES(?,?,?,1,?) ON CONFLICT(workspace,provider,day)
            DO UPDATE SET nanos=nanos+excluded.nanos,priced=priced+1`).run(ctx.w,p.id,date,nanos)
        })
      }
    }
    credit(ctx,p,date,reply)
    await checkAuthority()
    const packet=cipher(ctx,id,index).pack({facts,message:reply.message,...(reply.costNano===undefined?{}:{costNano:reply.costNano}),...(children.length?{subtotals:children}:{})})
    current(db.prepare(`UPDATE bos_ai_steps SET phase='ready',ended=?,packet=?,input=?,output=?
      WHERE job=? AND ordinal=? AND phase=?`).run(time(),packet,reply.input,reply.output,id,index,phase).changes)
    return facts
  }
  // Siblings can collect in parallel. The parent sees only numeric facts
  // produced by the server, not a child model's output or instructions.
  const n=planned.length-1,results=[]
  for(let i=0;i<n;i+=2){
    const tasks=[step(i)]
    if(i+1<n)tasks.push(step(i+1))
    try{results.push(...await Promise.all(tasks))}
    catch(error){controller.abort();await Promise.allSettled(tasks);throw error}
  }
  results.push(await step(n,results.slice()))
  await checkAuthority()
  db.transaction(()=>{
    checkJob()
    results.forEach((facts,i)=>remember(ctx,planned[i],facts))
    end(ctx,id,'ready')
  }).immediate()
}

export function createRunner(instance){
  const db=instance.env.DB.handle
  interrupted(db)
  clean(db)
  const signals=updates()
  const entries=new Map(),pending=[],running=new Set()
  let stopped=false,nextPurge=0
  function purge(){
    const n=Date.now()
    if(n>=nextPurge){clean(db);nextPurge=n+60000}
  }
  // A transient storage lock must not terminate all other offices or leak
  // a raw driver exception. Retry at the next request or cleanup tick.
  const clock=setInterval(()=>{try{purge()}catch{console.warn('bOS agent cleanup pending')}},60000)
  clock.unref?.()
  let collection
  function tick(){
    if(!stopped&&!collection)collection=sweep(instance,()=>stopped)
      .catch(()=>console.warn('bOS agent sampling paused')).finally(()=>{collection=undefined})
    return collection
  }
  const sampler=setInterval(tick,15000)
  sampler.unref?.()
  function cancel(id){
    const item=entries.get(id)
    if(!item)return
    item.controller.abort()
    const place=pending.indexOf(item)
    if(place>=0){pending.splice(place,1);entries.delete(id)}
  }
  function pump(){
    while(!stopped&&pending.length&&running.size<3){
      const job=pending.shift()
      const promise=execute(job).catch(e=>{
        if(stopped)return
        try{db.transaction(()=>end(job.ctx,job.id,'failed',errorCode(e))).immediate()}
        catch{console.warn('bOS agent state needs recovery')}
      }).finally(()=>{
        signals.commit(job.ctx)
        running.delete(promise)
        entries.delete(job.id)
        pump()
      })
      running.add(promise)
    }
  }
  return {
    purge,cancel,tick,updates:signals,
    enqueue(ctx,b,id){
      check(!stopped,503,'ai_interrupted')
      const planned=plan(ctx,b)
      const job={ctx,b,id,planned,shape:stamp(planned),controller:new AbortController()}
      entries.set(id,job)
      pending.push(job)
      queueMicrotask(pump)
    },
    async stop(){
      stopped=true
      signals.close()
      clearInterval(clock)
      clearInterval(sampler)
      await collection
      for(const row of entries.values())row.controller.abort()
      pending.length=0
      await Promise.allSettled(running)
      entries.clear()
      interrupted(db)
    }
  }
}
