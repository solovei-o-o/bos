// Narrow projections share the original task / CRM / ERP records. No replica
// and no raw "universal dashboard" payload leaves this authorization boundary.
import {taskScope,leadScope,mutateCorePlanning} from '../core.mjs'
import {employee,append} from '../work/events.mjs'
import {privateJson as json} from '../private-response.mjs'
import {requireThat as check,permit,rate,isId,one,single,validates} from '../rooms/base.mjs'
import {fields,permissions} from '../erp/policy.mjs'
import {pipeline} from '../erp/runs.mjs'
import {current} from './store.mjs'

const hidden=e=>!e.policy.fields.includes('details')
export function restrictedERP(policy){
  return policy.managed&&!(policy.fields.includes('amounts')&&policy.fields.includes('details'))
}
export function allowedTask(team,ctx){
  return taskScope(team).then(({sql,args})=>({
    sql:sql+` AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id
      AND c.id=e.id AND c.kind IN ('onboarding','budget_draft','budget_review'))`+
      (ctx.policy.scope==='mine'?' AND e.assignee_id=?':''),
    args:ctx.policy.scope==='mine'?[...args,ctx.key]:args
  }))
}
const pageSize=40
function selectPage(ctx,q,p,args,offset){
  const count=ctx.db.prepare('SELECT count(*) n '+q).get(...args).n
  const rows=ctx.db.prepare(p.cols+' '+q+' ORDER BY '+p.order+' LIMIT ? OFFSET ?').all(...args,pageSize,offset)
  return {count,rows,pageSize}
}
async function tasks(team,ctx,offset){
  const {sql,args}=await allowedTask(team,ctx)
  current(ctx)
  const cols=`SELECT e.id,e.title,e.status,e.end_date due,e.revision,e.assignee_id=? mine`
    +(hidden(ctx)?'':',e.body,e.progress')
  const where=' FROM lg_core_plan_entries e WHERE '+sql
  const count=ctx.db.prepare('SELECT count(*) n'+where).get(...args).n
  const rows=ctx.db.prepare(cols+where+" ORDER BY e.status='done',e.end_date,e.updated_at DESC,e.id LIMIT ? OFFSET ?")
    .all(ctx.key,...args,pageSize,offset)
  return {count,rows,pageSize}
}
export function allowedLeads(ctx){
  const {actor,w}=ctx
  permit(['admin','manager','sales_head','owner'].includes(actor.appRole)&&actor.role!=='supervisor')
  const scope=leadScope(actor,'l','assigned')
  const mine=ctx.policy.scope==='mine'
  const q='FROM lg_leads l WHERE l.workspace_id=? AND ('+scope.sql+')'+(mine?' AND l.operator_id=?':'')
  return {q,args:[w,...scope.args,...mine?[actor.userId]:[]]}
}
function leads(ctx,offset){
  const {q,args}=allowedLeads(ctx)
  const cols=`SELECT l.id,l.created_at at,l.confirmation_status status,l.quality_status quality,l.is_test test`+
    (ctx.policy.fields.includes('contacts')?',l.first_name first,l.last_name last,l.phone,l.email':'')
  return selectPage(ctx,q,{cols,order:'l.created_at DESC,l.id'},args,offset)
}
async function updateTask(team,ctx,b){
  fields(b,['action','id','revision','requestId','status'])
  permit(ctx.policy.rights.tasks===2)
  check(b.action==='task'&&one(b.status,['planned','active','blocked','done'])&&isId(b.requestId)&&
    single(b.id,160)&&Number.isSafeInteger(b.revision)&&b.revision>0)
  const {sql,args}=await allowedTask(team,ctx)
  const read=ctx.db.prepare('SELECT e.id,e.progress,e.revision,e.assignee_id FROM lg_core_plan_entries e WHERE e.id=? AND '+sql)
  const row=read.get(b.id,...args)
  permit(row&&row.assignee_id===ctx.key)
  check(b.revision===row.revision,409,'stale')
  const db=team.db
  // Recheck the assignment at each write, even if an awaited query has
  // allowed the owner to change a grant in another session.
  const guarded=Object.create(db)
  guarded.prepare=db.prepare.bind(db)
  guarded.batch=statements=>{
    current(ctx)
    return db.batch(statements)
  }
  current(ctx)
  const edited=await mutateCorePlanning(guarded,team.actor,{
    action:'update_task',id:b.id,revision:b.revision,status:b.status,progress:row.progress,requestId:b.requestId,
  })
  if(!edited.replayed)append(ctx.db,ctx.actor,b.status==='done'?'task.done':b.status==='active'?'task.started':'task.revised','server',Date.now(),b.requestId)
  return {ok:true,id:edited.id}
}
export async function assigned(req,instance,ctx){
  const team=await employee(req,ctx.env)
  permit(team.key===ctx.key)
  const u=new URL(req.url)
  const {policy}=ctx
  rate({db:ctx.db,person:ctx.subject},'access.assigned',150)
  if(req.method==='POST'){
    check(!u.search)
    const b=await req.json().catch(()=>null)
    return json(await updateTask(team,ctx,b))
  }
  check(req.method==='GET',405,'method')
  const q=Object.fromEntries(u.searchParams)
  check(validates(q,['view','page'])&&Object.keys(q).length===u.searchParams.size&&
    one(q.view,['people','tasks','leads','processes'])&&/^\d{1,5}$/.test(q.page??'0'))
  permit(policy.rights[q.view])
  const page=Number(q.page??0),offset=page*pageSize
  if(q.view==='people'){
    permit(team.full)
    // Same visible members as the office directory. No email, credentials,
    // groups or access metadata are exposed by this projection.
    return json(selectPage(ctx,"FROM lg_members WHERE workspace_id=? AND status='active' AND user_id IS NOT NULL",
      {cols:'SELECT id,name,app_role role',order:'name,id'},[ctx.w],offset))
  }
  if(q.view==='leads')return json(leads(ctx,offset))
  if(q.view==='tasks')return json(await tasks(team,ctx,offset))
  const erp={...team,env:ctx.env,db:ctx.db,personal:policy.scope==='mine',limits:policy.managed?policy.rights:undefined}
  erp.rights=permissions(erp)
  const result=pipeline(erp,'all',page)
  return json({pageSize:50,count:result.totals.all,rows:result.results.map(({id,state,cycle,revision,updated})=>({id,state,cycle,revision,updated}))})
}
