import {uid,available,current,one,validates} from '../rooms/base.mjs'
import {eligible,canStart,canSee} from './eligibility.mjs'
export {canStart}
import {check,permit,text,optional,strict,keyCode,isId,whole,time,log,identity,own,enabled,roleSet,graph} from './policy.mjs'
import {design,version,verifyRoles} from './studio.mjs'
import {inputs,apply} from './effects.mjs'
import {period} from './ledger.mjs'

const running=['active','paused']
const state=(row)=>({...row,inputs:JSON.parse(row.inputs),results:JSON.parse(row.results)})
const get=(ctx,id)=>{
  check(isId(id))
  return state(available(ctx.db.prepare('SELECT * FROM bos_erp_runs WHERE workspace=? AND id=?').get(ctx.workspace,id)))
}
function decision(ctx,row,step){
  if(row.state!=='active'||!eligible(ctx,step,row.cycle))return 'access_denied'
  const previous=graph.makerFor[step.op]
  if(previous||step.op==='gate'){
    const prior=ctx.db.prepare(`SELECT member,actor FROM bos_erp_steps WHERE run=? AND (? OR op=?)
      AND decision='next' AND op!='branch' ORDER BY revision DESC LIMIT 1`).get(row.id,+(step.op==='gate'),previous??'')
    if(!prior?own(ctx,row):prior.member===ctx.key||prior.actor===ctx.actor.userId)return 'independent_reviewer'
  }
  return null
}
function writeStep(ctx,id,revision,s,decision,note,evidence,result){
  ctx.db.prepare(`INSERT INTO bos_erp_steps(run,revision,step,op,decision,actor,member,note,evidence,result,at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(id,revision,s?.id??'',s?.op??'run',decision,ctx.actor.userId,ctx.key,
    note,evidence,JSON.stringify(result),time())
}
function begin(ctx,b){
  strict(b,['design','version','code','subject','inputs'])
  const row=design(ctx,b.design)
  check(row.kind!=='organization'&&!row.archived&&row.live&&row.live===b.version,409,'edition_changed')
  const spec=version(ctx,row,b.version)
  permit(canStart(ctx,spec))
  verifyRoles(ctx,spec)
  check(!graph.inspect(spec,roleSet(ctx)).length,409,'invalid_graph')
  const {db,workspace:w}=ctx
  const code=keyCode(b.code),subject=text(b.subject,128),id=uid(),at=time()
  inputs(ctx,spec.cycle,b.inputs)
  const d=b.inputs
  if(spec.cycle==='people' || spec.cycle==='lead'&&d.lead){
    const key=spec.cycle==='people'?'employee':'lead'
    const linked=db.prepare(`SELECT 1 FROM bos_erp_runs WHERE workspace=? AND cycle=?
      AND state IN ('active','paused') AND json_extract(inputs,?)=? LIMIT 1`).get(w,row.kind,'$.'+key,d[key])
    check(!linked,409,'in_use')
  }
  check(!db.prepare('SELECT id FROM bos_erp_runs WHERE workspace=? AND code=?').get(w,code),409,'duplicate_reference')
  db.prepare(`INSERT INTO bos_erp_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,w,code,subject,row.id,b.version,
    row.kind,ctx.key,identity(ctx),'active',spec.start,1,JSON.stringify(d),'{}',at,at)
  writeStep(ctx,id,1,null,'start','','',{version:b.version})
  log(ctx,'run.start',id,1,{design:row.id,version:b.version,cycle:row.kind})
  return {ok:true,id,revision:1,state:'active'}
}
export function runAction(ctx,b){
  if(b.action==='begin')return begin(ctx,b)
  const run=get(ctx,b.id),spec=version(ctx,{id:run.design},run.version)
  const s=spec.steps.find(x=>x.id===run.cursor)
  permit(canSee(ctx,run,s))
  current(whole(b.revision,1)===run.revision&&running.includes(run.state)&&s)
  const revision=run.revision+1
  let op=b.action,evidence='',note=text(b.note,300),step=null,result={},cursor=run.cursor,status=run.state
  if(op==='advance'){
    strict(b,['id','revision','note','evidence','decision','actual','account'])
    const denial=decision(ctx,run,s)
    check(!denial,403,denial??'access_denied')
    const decline=b.decision==='decline'
    check(b.decision==='next'||decline&&graph.approvals.includes(s.op))
    if(!['receipt','order'].includes(s.op)||decline)check(b.account===null)
    if(!['stage','bill','receipt','delivery'].includes(s.op)||decline)check(b.actual===null)
    evidence=optional(b.evidence,150)
    const route=graph.outcome(s,run.inputs.amount,decline)
    result=apply(ctx,run,s,b)
    step=s
    op=decline?'decline':route==='stop'?'stop':'next'
    run.results[s.op]=result
    cursor=route==='stop'?'':s[route]
    if(decline){
      // A declined payment needs a new request. An accepted supplier
      // invoice is still payable. Never erase the debt or strand its case.
      if(s.op==='verify'){
        cursor=spec.steps.find(x=>x.op==='order').id
      }else if(['exit','report'].includes(s.op)){
        cursor=s.id
        status='paused'
      }else{cursor='';status='declined'}
    }else if(!cursor)status=route==='stop'?'stopped':'completed'
  }else{
    strict(b,['id','revision','note'])
    permit(ctx.owner||own(ctx,run))
    if(op==='pause'){current(run.state==='active');status='paused'}
    else if(op==='resume'){current(run.state==='paused');status='active'}
    else{
      check(op==='cancel')
      check(!Object.keys(run.results).some(k=>graph.actions.includes(k)),409,'committed_steps')
      status='cancelled';cursor=''
    }
  }
  current(ctx.db.prepare(`UPDATE bos_erp_runs SET updated=?,state=?,cursor=?,revision=?,results=?
    WHERE workspace=? AND id=? AND revision=?`).run(time(),status,cursor,revision,JSON.stringify(run.results),ctx.workspace,run.id,run.revision).changes===1)
  writeStep(ctx,run.id,revision,step,op,note,evidence,result)
  log(ctx,'run.'+op,run.id,revision,{op:step?.op??'run',state:status})
  return {ok:true,id:run.id,state:status,revision}
}
function display(ctx,row,s){
  const block=decision(ctx,row,s)
  return {id:row.id,code:row.code,cycle:row.cycle,subject:row.subject,design:row.design,version:row.version,
    revision:row.revision,state:row.state,owner:row.owner,updated:row.updated,created:row.created,
    canControl:(ctx.owner||own(ctx,row))&&(!ctx.limits||ctx.limits.processes===2),canAct:!block,block,next:s?{id:s.id,title:s.title,op:s.op,role:s.role,duty:graph.handles[s.op]}:null}
}
export function detail(ctx,id){
  const run=get(ctx,id),spec=version(ctx,{id:run.design},run.version)
  const s=spec.steps.find(x=>x.id===run.cursor)
  permit(canSee(ctx,run,s))
  const steps=ctx.db.prepare(`SELECT revision,step,op,decision,member,note,evidence,result,at FROM bos_erp_steps
    WHERE run=? ORDER BY revision`).all(id).map(row=>({...row,result:JSON.parse(row.result)}))
  if(!ctx.owner&&!ctx.rights.finance){
    for(const step of steps)if(graph.actions.includes(step.op)&&step.member!==ctx.key){
      step.note='';step.evidence='';step.result={}
    }
    for(const key of Object.keys(run.results))if(graph.actions.includes(key))delete run.results[key]
    delete run.inputs.lead
  }
  if(ctx.limits){
    if(!ctx.limits.leads)delete run.inputs.lead
    if(!ctx.limits.studio)delete run.inputs.funnel
  }
  return {...display(ctx,run,s),spec,inputs:run.inputs,results:run.results,steps,
    period:run.cycle==='books'?period(ctx,run.inputs.month):null}
}
export function pipeline(ctx,filter='all',page=0){
  check(one(filter,['all','active','paused','completed','due','ended']))
  const rows=ctx.db.prepare(`SELECT r.id,r.owner,r.identity,r.code,r.design,r.subject,r.cycle,r.version,r.revision,
    r.state,r.cursor,r.updated,r.created FROM bos_erp_runs r WHERE workspace=? ORDER BY r.updated DESC,r.id`)
  const results=[],totals={all:0,active:0,paused:0,completed:0,due:0,ended:0}
  const cache=new Map()
  for(const row of rows.iterate(ctx.workspace)){
    const key=row.design+'/'+row.version
    if(!cache.has(key))cache.set(key,version(ctx,{id:row.design},row.version).steps)
    const s=cache.get(key).find(x=>x.id===row.cursor)
    if(!canSee(ctx,row,s))continue
    const info=display(ctx,row,s)
    const bucket=['active','paused','completed'].includes(row.state)?row.state:'ended'
    if((filter==='all'||filter===bucket||filter==='due'&&info.canAct)&&totals[filter]>=page*50&&results.length<50)results.push(info)
    totals.all++;totals[bucket]++
    if(info.canAct)totals.due++
  }
  return {totals,results,page}
}
