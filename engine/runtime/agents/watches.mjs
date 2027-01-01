// Only counters, never a provider, prompt or raw record. Multiple views and
// an optionally delegated office sampler share the same one-minute boundary.
import {agentCatalog as kit,teamDigest,passwordSessionDigest,passwordSessionByDigest,
  teamSessionByDigest,resolveLinkedCredential,teamContext} from '../core.mjs'
import {personal} from '../work/events.mjs'
import {bindActor} from '../identity/store.mjs'
import {uid,requireThat as check,current,permit,isId,time} from '../rooms/base.mjs'
import {strict,fields} from '../erp/policy.mjs'
import {observe,remember,event,validate,fresh,bindStaff,box} from './context.mjs'
import {rows,revision} from './registry.mjs'

const key=ctx=>[ctx.w,ctx.subject,ctx.scope]
const permitted=(ctx,a)=>a?.enabled&&a.days>0&&a.kind!=='core'&&ctx.areas.includes(a.module)&&
  (!a.member||a.member===ctx.key&&a.binding===ctx.binding)
export function watch(ctx,b,req){
  strict(b,['id','previous','revision',...('hours'in b?['hours']:[])])
  if('hours'in b)check(b.previous===null&&kit.samplingHours.includes(b.hours))
  permit(ctx.edit)
  check(isId(b.id)&&(b.previous===null||isId(b.previous)))
  const db=ctx.db
  current(revision(ctx)===b.revision)
  if(b.previous!==null){
    current(db.prepare('DELETE FROM bos_ai_watches WHERE workspace=? AND person=? AND scope=? AND agent=? AND id=?')
      .run(...key(ctx),b.id,b.previous).changes)
    event(ctx,'unwatch')
    return {state:'stopped'}
  }
  permit(permitted(ctx,rows(ctx).find(a=>a.id===b.id)))
  const count=db.prepare('SELECT count(*) n FROM bos_ai_watches WHERE workspace=? AND person=? AND scope=?').get(...key(ctx))
  check(count.n<kit.maxWatches,409,'ai_limit')
  const id=uid()
  current(db.prepare('INSERT OR IGNORE INTO bos_ai_watches VALUES(?,?,?,?,?,?,NULL)').run(...key(ctx),b.id,id,time()).changes)
  const until=b.hours?new Date(Date.now()+b.hours*3600000).toISOString():null
  if(until){
    // A one-way session reference cannot authenticate an HTTP request.
    // Bind it to this enrollment, this permission set and the exact expiry.
    const sso=teamDigest(req),session=sso??passwordSessionDigest(req)
    permit(session&&ctx.actor.role!=='supervisor')
    const proof=box(ctx,'sample',ctx.subject,ctx.scope,id,b.id,until).pack({
      session,sso:!!sso,stamp:ctx.stamp,origin:ctx.origin
    })
    db.prepare('INSERT INTO bos_ai_sampling VALUES(?,?,?)').run(id,until,proof)
  }
  event(ctx,'watch')
  return {state:'observing',id,until}
}
export async function collect(ctx,b,lease=null){
  fields(b,['action'])
  permit(ctx.edit)
  const {db}=ctx
  const due=new Date(Date.now()-60000).toISOString()
  const watches=db.prepare(`SELECT id,agent FROM bos_ai_watches
    WHERE workspace=? AND person=? AND scope=? AND (checked_at IS NULL OR checked_at<=?)
    ORDER BY checked_at LIMIT ?`).all(...key(ctx),due,kit.maxWatches).filter(w=>!lease||w.id===lease.id)
  if(!watches.length)return {sampled:0,changed:0}
  const installed=rows(ctx),candidates=[]
  for(const w of watches){
    const a=installed.find(r=>r.id===w.agent)
    if(!permitted(ctx,a))continue
    const facts=await observe(ctx,a,[])
    candidates.push({w,a,facts})
  }
  await validate(ctx)
  return db.transaction(()=>{
    fresh(ctx)
    if(lease)permit(db.prepare('SELECT 1 FROM bos_ai_sampling WHERE watch=? AND expires>? AND proof=?')
      .get(lease.id,time(),lease.proof))
    const agents=rows(ctx)
    let sampled=0,changed=0
    const mark=db.prepare(`UPDATE bos_ai_watches SET checked_at=? WHERE workspace=? AND person=? AND scope=?
      AND id=? AND (checked_at IS NULL OR checked_at<=?)`)
    for(const {a,w,facts} of candidates){
      const active=agents.find(r=>r.id===w.agent)
      if(!permitted(ctx,active)||active.revision!==a.revision||!mark.run(time(),...key(ctx),w.id,due).changes)continue
      sampled++
      // A regular agent run could have taken a more recent sample while we
      // awaited its data. It already stores the same authorized observation.
      const last=db.prepare(`SELECT max(at) at FROM bos_ai_memory WHERE workspace=? AND person=?
        AND scope=? AND agent=? AND expires>?`).get(...key(ctx),a.id,time()).at
      if(last&&last!==facts.prior||!facts.items.some(v=>v.before!==v.value))continue
      remember(ctx,a,facts)
      changed++
    }
    return {sampled,changed}
  }).immediate()
}

// Resolve the same membership, credentials, device proof and scoped reads as
// the interactive endpoint. A policy or employment change ends this lease.
// The office does not mint a login or retain any provider or browser token.
async function resume(instance,row){
  const {env}=instance
  const proof=box({w:row.workspace,env},'sample',row.person,row.scope,row.id,row.agent,row.expires).open(row.proof)
  permit(proof&&row.expires>time())
  const home=env.BOS_VERIFY_HOME
  const scoped=home?{...env,BOS_VERIFY_HOME:(box,user,mail)=>home(box,user,mail,proof.origin)}:env
  const auth=proof.sso?await teamSessionByDigest(proof.session,scoped):await passwordSessionByDigest(proof.session,env.DB)
  permit(auth)
  const actor=await resolveLinkedCredential(env,auth)
  if(proof.sso)actor.authMethod=auth.provider
  const identity=await bindActor(instance,actor,proof.session,proof.origin)
  permit(identity.stamp===proof.stamp&&identity.subject===row.person&&identity.w===row.workspace)
  const staff=await teamContext(env.DB,actor,env)
  permit(personal(staff)&&!['client','integration','team','supervisor'].includes(actor.role))
  await staff.validate()
  const ctx=bindStaff(instance,identity,staff)
  permit(ctx.edit&&ctx.scope===row.scope&&permitted(ctx,rows(ctx).find(a=>a.id===row.agent)))
  await collect(ctx,{action:'sample'},row)
}
export async function sweep(instance,cancel=()=>false){
  const db=instance.env.DB.handle
  const due=new Date(Date.now()-60000).toISOString()
  db.prepare('DELETE FROM bos_ai_sampling WHERE expires<=?').run(time())
  const leases=db.prepare(`SELECT w.id,w.agent,w.workspace,w.person,w.scope,s.expires,s.proof
    FROM bos_ai_sampling s JOIN bos_ai_watches w ON s.watch=w.id
    WHERE w.checked_at IS NULL OR w.checked_at<=?
    ORDER BY w.checked_at,w.enabled_at LIMIT 48`).all(due)
  for(const seat of leases){
    if(cancel())break
    try{await resume(instance,seat)}
    catch{
      // Stop immediately on failed validation without disclosing the cause
      // or falling back to another identity. Interactive tracking can resume.
      db.prepare('DELETE FROM bos_ai_sampling WHERE watch=? AND proof=?').run(seat.id,seat.proof)
    }
  }
}
