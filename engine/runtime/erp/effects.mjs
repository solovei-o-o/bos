// Typed domain commands only. Neither simulation nor user-authored text
// reaches these adapters. All effects use the caller's single DB transaction.
import {uid,current,digest} from '../rooms/base.mjs'
import {money,today,day,validCurrency,notClosed,safe,sum,shift} from '../finance/common.mjs'
import {post as postFinance} from '../finance/post.mjs'
import {lookup,dimension,tag} from './master.mjs'
import {check,permit,fields,isId,whole,month,time,graph,text,enabled} from './policy.mjs'
import {normalizeLines,draft,decide,period,statement} from './ledger.mjs'

const basic=['amount','currency']
const postingFields=[...basic,'center','project']
const purchase=[...postingFields,'party','service','due']
const rules={
  purchase,lead:[...purchase,'lead'],project:[...postingFields,'cost'],books:[...postingFields,'month','day','lines'],
  people:[...basic,'employee','position'],forecast:[...postingFields,'month','cost','growth'],
  funnel:[...basic,'volume','funnel'],custom:basic
}
function checkLead(ctx,data){
  enabled(ctx,'leads')
  check(isId(data.lead))
  const lead=ctx.db.prepare(`SELECT id,project_id,confirmation_status FROM lg_leads WHERE workspace_id=? AND id=?
    AND is_test=0 AND duplicate_of IS NULL AND confirmation_status='confirmed'`).get(ctx.workspace,data.lead)
  check(lead,409,'lead_unconfirmed')
  const link=data.project&&lookup(ctx,data.project,['project']).anchor
  check(!link||link===lead.project_id,409,'wrong_project')
  return lead
}
function funnel(ctx,id){
  enabled(ctx,'studio')
  check(isId(id))
  const row=ctx.db.prepare(`SELECT f.id,f.live FROM bos_funnels f JOIN lg_garage_campaigns c
    ON c.id=f.campaign AND c.workspace_id=f.workspace AND c.archived_at IS NULL
    WHERE f.workspace=? AND f.id=? AND f.live IS NOT NULL AND (? OR f.author=?)`)
    .get(ctx.workspace,id,+ctx.owner,ctx.actor.userId)
  check(row,409,'source_inactive')
  return row
}
export function inputs(ctx,cycle,data){
  fields(data,rules[cycle])
  validCurrency(data.currency)
  money(data.amount,graph.moneyCycles.includes(cycle)&&cycle!=='forecast'?1:0)
  if(graph.moneyCycles.includes(cycle)){
    enabled(ctx,'finance')
    check(data.project===null||isId(data.project))
    dimension(ctx,data.center,data.project,data.party,data.service)
  }
  if(['lead','purchase'].includes(cycle)){
    check(isId(data.party)&&isId(data.service))
    day(data.due)
    if(cycle==='lead'&&data.lead!==null){permit(ctx.owner);checkLead(ctx,data)}
  }
  if(cycle==='project'){
    check(isId(data.project))
    money(data.cost,0)
  }
  if(cycle==='books'){
    check(day(data.day)<=today()&&month(data.month)===data.day.slice(0,7))
    notClosed(ctx.db,ctx.workspace,data.day)
    check(sum(normalizeLines(data.lines),l=>l.debit)===data.amount,422,'amount_mismatch')
  }
  if(cycle==='people'){
    lookup(ctx,data.employee,['employee'],['candidate'])
    text(data.position,100)
    check(data.amount===0)
  }
  if(cycle==='forecast'){
    money(data.cost,0)
    whole(data.growth,-10000,50000)
    check(data.project===null&&data.currency!=='USDT',422,'plan_scope')
    check(month(data.month)>=today().slice(0,7),422,'past_plan')
    notClosed(ctx.db,ctx.workspace,data.month+'-01')
  }
  if(cycle==='funnel'){
    whole(data.volume,1,1000000000)
    if(data.funnel!==null)funnel(ctx,data.funnel)
  }
}
function leadLink(ctx,run,ref,step){
  check(!ctx.db.prepare("SELECT 1 FROM bos_erp_links WHERE workspace=? AND source='lead' AND ref=?").get(ctx.workspace,ref),409,'duplicate_lead')
  link(ctx,run,'lead',ref,step)
}
function link(ctx,run,source,ref,step){
  ctx.db.prepare('INSERT INTO bos_erp_links(workspace,source,ref,run,step) VALUES(?,?,?,?,?)')
    .run(ctx.workspace,source,ref,run.id,step.id)
}
function finance(ctx,run,s,action,options){
  const data=run.inputs,{project,center,party,service}=data
  const d=dimension(ctx,center,project,party,service)
  const projectRef=project?lookup(ctx,project,['project']).anchor:null
  const ref='ERP-'+run.code+'-'+s.op+'-'+run.revision
  const evt=postFinance({...ctx,erpRun:run.id,approvedProject:projectRef},
    {action,requestId:uid(),ref,currency:data.currency,day:today(),...options})
  tag(ctx,evt.id,d,run.id)
  link(ctx,run,'finance',evt.id,s)
  return evt.id
}
function evidence(value){
  check(value?.length,422,'evidence_required')
  text(value,150)
}
function invoice(ctx,run,s,opts){
  const {center,amount,due,party,lead}=run.inputs
  if(lead)leadLink(ctx,run,checkLead(ctx,run.inputs).id,s)
  const peer=lookup(ctx,party,['party'])
  // A supplier or customer document can be matched only once.
  const key=digest([s.op,party,opts.evidence.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')].join('/'))
  check(!ctx.db.prepare("SELECT 1 FROM bos_erp_links WHERE workspace=? AND source='document' AND ref=?").get(ctx.workspace,key),409,'duplicate_reference')
  link(ctx,run,'document',key,s)
  const node=lookup(ctx,center,['cost','profit']).anchor??'core'
  return {event:finance(ctx,run,s,s.op,{node,peer:peer.code,amount,due:due<today()?today():due,note:opts.evidence})}
}
function employed(ctx,run,s,opts){
  const {db,workspace:w}=ctx
  const {employee:id,position}=run.inputs
  const joined=s.op==='employ'
  const person=lookup(ctx,id,['employee'],[joined?'candidate':'active'])
  if(!joined&&person.anchor){
    // Offboarding in the process is not an implicit IAM mutation. Require
    // the existing account to have actually been disabled before completion.
    check(!db.prepare("SELECT 1 FROM lg_members WHERE id=? AND workspace_id=? AND status='active'").get(person.anchor,w),
      409,'revoke_login_first')
  }
  const state=joined?'active':'retired'
  current(db.prepare('UPDATE bos_erp_master SET state=?,revision=revision+1,updated=? WHERE workspace=? AND id=? AND revision=?')
    .run(state,time(),w,id,person.revision).changes===1)
  db.prepare('INSERT INTO bos_erp_employment VALUES(?,?,?,?,?,?,?,?)')
    .run(w,id,run.id,s.op,today(),position,ctx.key,time())
  return {employee:id,state}
}
const prior=(m,n)=>{const a=new Date(m+'-01');a.setUTCMonth(a.getUTCMonth()-n);return a.toISOString().slice(0,7)}
export function forecast(ctx,m,c,center,growth){
  month(m);validCurrency(c);whole(growth,-10000,50000)
  lookup(ctx,center,['cost','profit'])
  const {db,workspace:w}=ctx
  const anchor=m>today().slice(0,7)?today().slice(0,7):m
  const recent=[3,2,1].map(n=>prior(anchor,n))
  const rows=db.prepare(`SELECT substr(e.day,1,7) m,
    SUM(CASE WHEN e.code IN ('revenue','otherincome') THEN -e.delta ELSE 0 END) revenue,
    SUM(CASE WHEN e.code IN ('media','fees','expense','payroll','depreciation','adjustment') THEN e.delta ELSE 0 END) cost
    FROM bos_fin_lines e JOIN bos_erp_dimensions d ON d.event=e.id AND d.workspace=e.workspace
    WHERE e.workspace=? AND e.currency=? AND d.center=? AND e.day BETWEEN ? AND ? GROUP BY substr(e.day,1,7)`)
    .all(w,c,center,recent[0]+'-01',recent[2]+'-31')
  const points=recent.map(month=>{
    const row=rows.find(x=>x.m===month)
    return {month,revenue:row?safe(row.revenue):0,cost:row?safe(row.cost):0,observed:!!row}
  })
  const scaled=(n)=>safe(Number((BigInt(n)*BigInt(10000+growth)+15000n)/30000n))
  const base=db.prepare('SELECT COALESCE(max(version),0) v FROM bos_erp_plans WHERE workspace=? AND center=? AND month=? AND currency=?')
    .get(w,center,m,c).v
  return {base,points,observations:rows.length,revenue:scaled(Math.max(0,sum(points,r=>r.revenue))),
    cost:scaled(Math.max(0,sum(points,r=>r.cost)))}
}
function plan(ctx,run,why){
  permit(ctx.owner)
  const {center,month:m,currency:c,amount:revenue,cost,growth}=run.inputs
  const {db,workspace:w}=ctx
  notClosed(db,w,m+'-01')
  const base=run.results.predict
  const next=forecast(ctx,m,c,center,growth)
  check(next.base===base.base,409,'plan_changed')
  const rev=next.base+1
  const node=lookup(ctx,center,['cost','profit'])
  const at=time(),key='erp-'+center+'-'+m+'-'+c
  const end=shift(prior(m,-1)+'-01',-1)
  const reference='ERP · '+run.code+' · '+node.code
  const proposal=db.prepare("SELECT actor,note,at FROM bos_erp_steps WHERE run=? AND op='propose'").get(run.id)
  check(!!proposal&&proposal.actor!==ctx.actor.userId,403,'independent_reviewer')
  const actorRole=run.results.propose.role
  const last=db.prepare('SELECT COALESCE(max(version),0) n FROM lg_core_budget_versions WHERE workspace_id=? AND plan_id=?').get(w,key)
  check(last.n===next.base*3,409,'plan_changed')
  const insert=db.prepare(`INSERT INTO lg_core_budget_versions(id,workspace_id,plan_id,version,title,status,action,
    node_id,project_id,source_id,start_date,end_date,currency,revenue,media,expense,accrued,assumptions,decision_note,
    actor_id,actor_role,request_id,request_hash,created_at)
    VALUES(?,?,?,?,?,?,?,?,NULL,NULL,?,?,?,?,0,?,0,?,?,?,?,?,?,?)`)
  for(const [i,[status,action]] of [['draft',rev===1?'create':'revise'],['submitted','submit'],['approved','approve']].entries()){
    const signed=i===2
    insert.run(uid(),w,key,last.n+i+1,reference,status,action,node.anchor??'core',m+'-01',end,c,revenue,cost,proposal.note,
      signed?why:'',signed?ctx.actor.userId:proposal.actor,signed?ctx.actor.appRole:actorRole,'erp:'+run.id+':'+i,
      digest(JSON.stringify([run.id,action,revenue,cost,center,c,m])),signed?at:proposal.at)
  }
  db.prepare('INSERT INTO bos_erp_plans VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(w,center,m,c,rev,run.id,JSON.stringify(base),revenue,cost,ctx.key,at)
  return {plan:key,revision:rev,revenue,cost}
}
function results(ctx,run){
  const d=run.inputs
  const rows=ctx.db.prepare(`SELECT e.code,SUM(e.delta) delta FROM bos_fin_lines e JOIN bos_erp_dimensions tag
    ON tag.workspace=e.workspace AND tag.event=e.id WHERE e.workspace=? AND tag.project=? AND e.currency=? GROUP BY e.code`)
    .all(ctx.workspace,d.project,d.currency)
  const total=codes=>sum(rows.filter(r=>codes.includes(r.code)),r=>r.delta)
  const revenue=-total(['revenue','otherincome']),cost=total(['media','expense','payroll','fees','depreciation','adjustment'])
  return {revenue,cost,profit:safe(revenue-cost),cash:total(['cash']),variance:safe(revenue-cost-d.amount+d.cost)}
}

export function apply(ctx,run,s,b){
  const {db,workspace:w}=ctx
  const d=run.inputs,r=run.results,op=s.op
  if(graph.moneyCycles.includes(run.cycle))enabled(ctx,'finance')
  if(b.decision==='decline'){
    if(op==='check')decide(ctx,r.journal.id,'reject',b.note,run.id)
    if(op==='verify'){
      const id=finance(ctx,run,s,'decline',{target:r.order.event,note:b.note})
      return {event:id}
    }
    return {}
  }
  if(['evidence','contract','invoice','receipt','authorize','delivery','bill','pay','employ','onboard','retire','deliver'].includes(op))
    evidence(b.evidence)
  switch(op){
    case 'qualify':if(d.lead)checkLead(ctx,d);return {qualified:true}
    case 'requisition':return {supplier:d.party,service:d.service,amount:d.amount}
    case 'authorize':return {order:run.code,amount:d.amount}
    case 'delivery':
      check(b.actual===d.amount,409,'receipt_mismatch')
      return {received:b.actual}
    case 'invoice':return invoice(ctx,run,s,b)
    case 'bill':
      check(b.actual===r.delivery.received&&b.actual===r.authorize.amount,409,'invoice_mismatch')
      return invoice(ctx,run,s,b)
    case 'receipt':{
      check(isId(b.account))
      check(b.actual===d.amount,409,'amount_mismatch')
      return {event:finance(ctx,run,s,'receipt',{target:r.invoice.event,amount:b.actual,account:b.account,note:b.evidence})}
    }
    case 'order':{
      check(isId(b.account))
      return {event:finance(ctx,run,s,'settle',{target:r.bill.event,amount:d.amount,due:d.due<today()?today():d.due,account:b.account})}
    }
    case 'verify':return {event:finance(ctx,run,s,'approve',{target:r.order.event})}
    case 'pay':return {event:finance(ctx,run,s,'paid',{target:r.order.event,note:b.evidence})}
    case 'journal':
      return {id:draft(ctx,{...d,ref:'GL-'+run.code,note:b.note,reverses:null},run.id)}
    case 'check':return decide(ctx,r.journal.id,'approve',b.note,run.id)
    case 'close':{
      const p=period(ctx,d.month)
      const row=db.prepare('SELECT proposal FROM lg_ap_periods WHERE workspace_id=? AND month=?').get(w,d.month)
      check(p.status==='checking'&&row?.proposal===ctx.key&&!p.holds.length,409,'lock_period_first')
      return {revision:p.revision}
    }
    case 'report':{
      const p=period(ctx,d.month)
      const row=db.prepare('SELECT actor FROM lg_ap_periods WHERE workspace_id=? AND month=?').get(w,d.month)
      check(p.status==='closed'&&p.revision>r.close.revision&&row?.actor===ctx.key,409,'endorse_period_first')
      const gl=statement(ctx,{month:d.month,currency:d.currency})
      check(gl.balanced,409,'unbalanced')
      return {revision:p.revision,...gl.totals,profit:gl.profit}
    }
    case 'candidate':lookup(ctx,d.employee,['employee'],['candidate']);return {position:d.position}
    case 'employ':case 'retire':return employed(ctx,run,s,b)
    case 'profit':return results(ctx,run)
    case 'predict':return forecast(ctx,d.month,d.currency,d.center,d.growth)
    case 'propose':return {revenue:d.amount,cost:d.cost,role:ctx.actor.appRole}
    case 'adopt':return plan(ctx,run,b.note)
    case 'stage':{
      const before=r.stage?.after??d.volume
      const linked=d.funnel&&(!r.stage?funnel(ctx,d.funnel):r.stage.linked)
      // Real counts, supplied by the responsible employee, are distinct
      // from scenario conversion assumptions.
      const after=whole(b.actual,0,before)
      return {before,after,linked,expected:graph.reduced(before,s)}
    }
    default:return {}
  }
}
export function references(ctx){
  const {db,workspace:w}=ctx
  const accounts=ctx.rights.finance?db.prepare("SELECT id,currency,peer name FROM bos_fin_events WHERE workspace=? AND kind='account' ORDER BY currency,peer").all(w):[]
  const canLead=ctx.owner&&ctx.env.BOS_INSTALLED?.().includes('leads')
  const leads=canLead?db.prepare(`SELECT id,project_id project,created_at at FROM lg_leads l
    WHERE workspace_id=? AND is_test=0 AND duplicate_of IS NULL AND confirmation_status='confirmed'
    AND NOT EXISTS(SELECT 1 FROM bos_erp_links t WHERE t.workspace=l.workspace_id AND t.source='lead' AND t.ref=l.id)
    ORDER BY created_at DESC LIMIT 200`).all(w):[]
  const funnels=ctx.env.BOS_INSTALLED?.().includes('studio')?db.prepare(`SELECT f.id,f.name,f.live FROM bos_funnels f
    JOIN lg_garage_campaigns c ON c.id=f.campaign AND c.workspace_id=f.workspace AND c.archived_at IS NULL
    WHERE f.workspace=? AND f.live IS NOT NULL AND (? OR f.author=?) ORDER BY f.name LIMIT 200`).all(w,+ctx.owner,ctx.actor.userId):[]
  return {accounts,leads,funnels}
}
