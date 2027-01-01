// An invitation for another employee is a work request, never a borrowed
// credential. Their own session must approve execution and any shared report.
import {agentCatalog as kit} from '../core.mjs'
import {isId,uid,time,current,permit,requireThat as check,one} from '../rooms/base.mjs'
import {touched} from './updates.mjs'
import {strict} from '../erp/policy.mjs'
import {box,question,event} from './context.mjs'
import {inventory,rows} from './registry.mjs'

const cipher=(ctx,row,kind='task')=>box(ctx,kind,row.id,row.recipient,row.sender)
function lookup(ctx,id){
  check(isId(id))
  const row=ctx.db.prepare('SELECT * FROM bos_ai_assignments WHERE workspace=? AND id=?').get(ctx.w,id)
  permit(row&&(ctx.owner&&row.sender===ctx.binding||row.recipient===ctx.binding))
  return row
}
function change(ctx,row,status,job=null,answer=null){
  current(ctx.db.prepare(`UPDATE bos_ai_assignments SET state=?,job=?,answer=?,revision=revision+1,updated=?
    WHERE workspace=? AND id=? AND revision=?`).run(status,job,answer,time(),ctx.w,row.id,row.revision).changes)
  touched(ctx,row)
}
export function inbox(ctx){
  // Page on a whole dispatch so a cutoff cannot make an unreturned report
  // look like a completed one. Recipients never receive the list of peers.
  const show=ctx.db.prepare(`WITH visible AS (
    SELECT a.*,d.dispatch,d.participants,coalesce(d.dispatch,a.id) bucket,
      a.state IN ('waiting','running','review') active
    FROM bos_ai_assignments a LEFT JOIN bos_ai_dispatches d ON a.id=d.assignment AND ? AND a.sender=?
    WHERE a.workspace=? AND ((? AND a.sender=?) OR a.recipient=?)
  ), groups AS (
    SELECT bucket,max(active) needed,max(updated) latest,count(*) size FROM visible GROUP BY bucket
  ), ordered AS (
    SELECT *,sum(size) OVER (ORDER BY needed DESC,latest DESC,bucket ROWS UNBOUNDED PRECEDING) stop FROM groups
  )
    SELECT v.* FROM visible v JOIN ordered o USING(bucket) WHERE stop-size<100
    ORDER BY needed DESC,latest DESC,bucket,active DESC,v.updated DESC,v.id`)
    .all(+ctx.owner,ctx.binding,ctx.w,+ctx.owner,ctx.binding,ctx.binding)
  const visible=new Set(rows(ctx).filter(a=>a.binding===ctx.binding&&ctx.areas.includes(a.module)).map(a=>a.id))
  return show.filter(row=>ctx.owner&&row.sender===ctx.binding||visible.has(row.agent)).map(row=>{
    const mine=ctx.binding===row.recipient
    return {id:row.id,agent:row.agent,member:row.member,state:row.state,created:row.created,updated:row.updated,
      ...(!mine&&row.dispatch?{dispatch:row.dispatch,participants:row.participants}:{}),
      mine,outgoing:!mine,text:cipher(ctx,row).open(row.task),version:row.revision,
      ...(row.answer?{shared:cipher(ctx,row,'report').open(row.answer)}:{}),...(mine&&row.job?{run:row.job}:{})}
  })
}
export function assign(ctx,b){
  const many=b.action==='dispatch'
  strict(b,[many?'agents':'agent','text','revision'])
  permit(ctx.owner)
  const ids=many?b.agents:[b.agent]
  check(Array.isArray(ids)&&ids.length>=(many?2:1)&&ids.length<=kit.maxChildren&&new Set(ids).size===ids.length&&ids.every(isId))
  const data=inventory(ctx)
  current(data.revision===b.revision)
  const all=rows(ctx)
  const targets=ids.map(id=>{
    permit(data.agents.some(a=>a.id===id&&a.kind==='employee'&&a.available&&!a.mine))
    return all.find(r=>r.id===id)
  })
  check(new Set(targets.map(r=>r.binding)).size===targets.length,422,'ai_duplicate')
  const count=ctx.db.prepare(`SELECT count(*) n FROM bos_ai_assignments WHERE workspace=? AND state IN ('waiting','running','review')`).get(ctx.w).n
  check(count+targets.length<=90,409,'ai_limit')
  const dispatch=uid(),at=time(),sender=ctx.binding,text=question(b.text)
  // One transaction and one activity signal. Each private message remains
  // independently sealed, approvable, recallable and revocable.
  for(const target of targets){
    const id=many?uid():dispatch,recipient=target.binding
    const secret=cipher(ctx,{id,recipient,sender}).pack(text)
    ctx.db.prepare(`INSERT INTO bos_ai_assignments VALUES(?,?,?,?,?,?,?,NULL,'waiting',NULL,1,?,?)`)
      .run(ctx.w,id,target.id,target.member,recipient,sender,secret,at,at)
    touched(ctx,{recipient,sender,module:target.module})
    if(many)ctx.db.prepare('INSERT INTO bos_ai_dispatches VALUES(?,?,?)').run(id,dispatch,targets.length)
  }
  event(ctx,'delegated',dispatch,true)
  return {id:dispatch,state:'waiting',revision:1}
}
export function startAssignment(ctx,b,job){
  const row=lookup(ctx,b.flow)
  permit(row.recipient===ctx.binding&&row.agent===b.agent&&b.agent!=='core')
  current(row.state==='waiting'&&row.revision===b.version)
  // The participant approves exactly the text they see before it can
  // be sent to a configured model provider.
  check(cipher(ctx,row).open(row.task)===b.text,409,'stale')
  change(ctx,row,'running',job)
}
export function finishAssignment(ctx,id,job,success){
  if(!id)return
  const row=lookup(ctx,id)
  if(row.state==='running'&&row.job===job)change(ctx,row,success?'review':'waiting',success?job:null)
}
export function transition(ctx,b){
  const share=b.action==='share'
  strict(b,['id','version',...(share?['text']:[])])
  const row=lookup(ctx,b.id)
  current(row.revision===b.version)
  const recall=b.action==='recall'
  if(recall){
    permit(ctx.owner&&ctx.binding===row.sender)
    current(one(row.state,['waiting','review']))
  }else{
    permit(ctx.binding===row.recipient)
    current(share?row.state==='review':one(row.state,['waiting','review']))
  }
  if(share){
    permit(ctx.edit)
    // Do not share after losing the data scope in which the result was made.
    const job=ctx.db.prepare(`SELECT 1 FROM bos_ai_runs WHERE workspace=? AND id=? AND person=? AND scope=?
      AND state='ready' AND flow=?`).get(ctx.w,row.job,ctx.subject,ctx.scope,row.id)
    permit(job&&rows(ctx).some(a=>a.id===row.agent&&a.enabled&&a.binding===ctx.binding&&ctx.areas.includes(a.module)))
  }
  const state=share?'shared':recall?'cancelled':'declined'
  change(ctx,row,state,share?row.job:null,share?cipher(ctx,row,'report').pack(question(b.text)):null)
  event(ctx,'assignment.'+state,b.requestId,true)
  return {id:row.id,state,revision:b.version+1}
}
