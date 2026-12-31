import {erpChart,manualCodes} from '../core.mjs'
import {uid,available,current,one} from '../rooms/base.mjs'
import {record} from '../finance/post.mjs'
import {money,day,today,validCurrency,notClosed,signature,safe,sum} from '../finance/common.mjs'
import {check,permit,strict,fields,text,whole,isId,month,time,log,allow,distinct} from './policy.mjs'
import {dimension,tag,lookup} from './master.mjs'

const accounts=new Map(erpChart.map(([code,number,group])=>[code,{number,group}]))
const byNumber=(a,b)=>a.number.localeCompare(b.number)
const amounts=rows=>({debit:sum(rows,r=>r.debit),credit:sum(rows,r=>r.credit)})
export function normalizeLines(rows){
  check(Array.isArray(rows)&&rows.length>=2&&rows.length<=28,422,'journal_lines')
  const seen=new Set()
  for(const item of rows){
    fields(item,['code','debit','credit'])
    check(one(item.code,manualCodes)&&!seen.has(item.code),422,'controlled_account')
    seen.add(item.code)
    check((money(item.debit,0)>0)!==(money(item.credit,0)>0),422,'one_side')
  }
  const {debit,credit}=amounts(rows)
  check(debit===credit&&debit>0,422,'unbalanced')
  return rows
}
function original(ctx,id){
  const row=available(ctx.db.prepare(`SELECT e.*,d.center,d.project erpProject FROM bos_fin_events e JOIN bos_erp_dimensions d
    ON d.workspace=e.workspace AND d.event=e.id WHERE e.workspace=? AND e.id=? AND e.kind='journal'`).get(ctx.workspace,id))
  return row
}
export function draft(ctx,{center,project,day:date,currency,ref,note,lines,reverses},run=null){
  allow(ctx,'prepare')
  const {db,workspace:w}=ctx
  validCurrency(currency);check(day(date)<=today(),422,'future_day');notClosed(db,w,date)
  text(note,240);text(ref,100)
  const sig=signature(ref)
  if(reverses!==null){
    check(isId(reverses)&&!run&&lines===null)
    const source=original(ctx,reverses)
    check(source.currency===currency&&date>=source.day&&source.center===center&&source.erpProject===project,409,'invalid_link')
    check(!db.prepare("SELECT 1 FROM bos_erp_journals WHERE workspace=? AND reverses=? AND state IN ('pending','posted')").get(w,source.id),409,'already_reversed')
    lines=db.prepare(`SELECT code,MAX(-delta,0) debit,MAX(delta,0) credit FROM bos_fin_legs WHERE event=? ORDER BY line`).all(source.id)
  }
  normalizeLines(lines)
  check(!db.prepare(`SELECT 1 FROM bos_fin_events WHERE workspace=? AND sig=?
    UNION ALL SELECT 1 FROM bos_erp_journals WHERE workspace=? AND signature=? AND state IN ('pending','posted')`)
    .get(w,sig,w,sig),409,'duplicate_reference')
  const d=dimension(ctx,center,project),id=uid(),at=time()
  db.prepare(`INSERT INTO bos_erp_journals(id,workspace,run,author,member,day,ref,signature,currency,note,lines,dimensions,reverses,state,at,updated)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`)
    .run(id,w,run,ctx.actor.userId,ctx.key,date,ref,sig,currency,note,JSON.stringify(lines),JSON.stringify(d),reverses,at,at)
  log(ctx,'ledger.draft',id,1,{run,reverses})
  return id
}
export function decide(ctx,id,decision,reason,run=null){
  allow(ctx,'review')
  const {db,workspace:w}=ctx
  text(reason,240)
  check(isId(id)&&one(decision,['approve','reject']))
  const j=available(db.prepare('SELECT * FROM bos_erp_journals WHERE workspace=? AND id=? AND run IS ?').get(w,id,run))
  current(j.state==='pending')
  distinct(ctx,{member:j.member,actor:j.author})
  const at=time(),state=decision==='approve'?'posted':'rejected'
  let event=null
  if(decision==='approve'){
    notClosed(db,w,j.day)
    const rows=normalizeLines(JSON.parse(j.lines)),d=JSON.parse(j.dimensions)
    const center=lookup(ctx,d.center,['cost','profit'])
    dimension(ctx,d.center,d.project)
    const e={id:uid(),workspace:w,actor:ctx.actor.userId,member:ctx.key,role:ctx.actor.appRole,kind:j.reverses?'reversal':'journal',
      currency:j.currency,day:j.day,ref:j.ref,sig:j.signature,node:center.anchor??'core',
      target:j.reverses,amount:amounts(rows).debit,fee:0,qty:0,note:j.note,at}
    event=record(ctx,e,rows.map(({code,debit,credit})=>[code,debit-credit])).id
    tag(ctx,event,d,run)
  }
  current(db.prepare(`UPDATE bos_erp_journals SET state=?,reviewer=?,event=?,reason=?,updated=?
    WHERE workspace=? AND id=? AND state='pending'`).run(state,ctx.key,event,reason,at,w,j.id).changes===1)
  log(ctx,'ledger.'+state,id,2,{event,run})
  return {state,event}
}
export function ledgerChange(ctx,b){
  if(b.action==='draftJournal'){
    strict(b,['day','center','project','currency','ref','note','lines','reverses'])
    return {ok:true,id:draft(ctx,b),state:'pending'}
  }
  if(b.action==='withdrawJournal'){
    strict(b,['id','reason'])
    check(isId(b.id))
    const {db,workspace:w}=ctx
    const row=available(db.prepare('SELECT * FROM bos_erp_journals WHERE id=? AND workspace=?').get(b.id,w))
    permit(ctx.rights.finance&&row.member===ctx.key&&row.author===ctx.actor.userId)
    current(!row.run&&row.state==='pending')
    current(db.prepare("UPDATE bos_erp_journals SET state='withdrawn',reason=?,updated=? WHERE workspace=? AND id=? AND state='pending'")
      .run(text(b.reason,240),time(),w,b.id).changes===1)
    log(ctx,'ledger.withdrawn',b.id,2)
    return {ok:true,id:b.id,state:'withdrawn'}
  }
  strict(b,['id','decision','reason'])
  const {state}=decide(ctx,b.id,b.decision,b.reason)
  return {ok:true,id:b.id,state}
}
export function period(ctx,m){
  const {db,workspace:w}=ctx
  month(m)
  const row=db.prepare('SELECT status,revision,proposal,actor FROM lg_ap_periods WHERE workspace_id=? AND month=?').get(w,m)
  const holds=db.prepare(`SELECT reason,COUNT(*) n FROM (
    SELECT reason FROM bos_erp_holds WHERE workspace=? AND day<=?
    UNION ALL SELECT 'ap' FROM lg_ap_cases WHERE workspace_id=? AND stage='verify' AND booked<=?
    ) GROUP BY reason`).all(w,m+'-31',w,m+'-31')
  const later=db.prepare("SELECT MAX(month) m FROM lg_ap_periods WHERE workspace_id=? AND month>? AND status<>'open'").get(w,m).m
  return {month:m,status:row?.status??'open',revision:row?.revision??0,holds,blockedBy:later,
    canEndorse:!!row?.proposal&&row.proposal!==ctx.key}
}
// Same GL for operating events, approved adjustments and reversals. AP is a
// separate signed subledger with one debit/credit pair per immutable entry.
// Core projections, plans and desired spend are not transactions.
const source=`SELECT e.workspace,e.day,e.currency,e.id,e.ref,e.kind,e.member,e.code,e.delta,e.line,
      d.entity,d.unit,d.center,d.project,d.run FROM bos_fin_lines e
      LEFT JOIN bos_erp_dimensions d ON e.id=d.event AND e.workspace=d.workspace`
const signedAP=` UNION ALL SELECT workspace_id,day,currency,id,request_id,'ap',actor,debit,CAST(units AS INTEGER),0,
  NULL,NULL,NULL,NULL,NULL FROM lg_ap_entries UNION ALL SELECT workspace_id,day,currency,id,request_id,'ap',actor,credit,
  -CAST(units AS INTEGER),1,NULL,NULL,NULL,NULL,NULL FROM lg_ap_entries`
export function statement(ctx,{month:m,currency:c,center='',entity='',project='',account='',page='0',scope='all'}){
  allow(ctx,'report')
  month(m);validCurrency(c)
  check(one(scope,['all','operating','ap']))
  for(const value of [center,entity,project])check(value===''||isId(value))
  check(account===''||accounts.has(account))
  const offset=whole(Number(page),0,100000)*80
  const to=m+'-31',from=m+'-01'
  const {workspace:w,db}=ctx
  const params=[w,c,to]
  let query=' FROM ('+source+(scope==='operating'?'':signedAP)+') WHERE workspace=? AND currency=? AND day<=?'
  if(scope==='ap')query+=" AND kind='ap'"
  for(const [field,value] of Object.entries({center,entity,project}))if(value){query+=' AND '+field+'=?';params.push(value)}
  const rows=db.prepare(`SELECT code,
      SUM(CASE WHEN day<? THEN delta ELSE 0 END) opening,
      SUM(CASE WHEN day>=? AND delta>0 THEN delta ELSE 0 END) debit,
      SUM(CASE WHEN day>=? AND delta<0 THEN -delta ELSE 0 END) credit, SUM(delta) closing
      ${query} GROUP BY code`).all(from,from,from,...params).map(row=>{
    const a=accounts.get(row.code)
    check(a,409,'unknown_account')
    for(const n of [row.opening,row.debit,row.credit,row.closing])safe(n)
    return {...row,...a}
  }).sort(byNumber)
  const totals={...amounts(rows),opening:sum(rows,r=>r.opening),closing:sum(rows,r=>r.closing)}
  const net=group=>sum(rows.filter(r=>r.group===group),r=>r.debit-r.credit)
  const revenue=-net('income'),cost=net('cost')
  const filter=query+' AND day>=?'+(account?' AND code=?':'')
  const args=[...params,from,...account?[account]:[]]
  const count=db.prepare('SELECT COUNT(*) n'+filter).get(...args).n
  const lines=db.prepare(`SELECT day,id,ref,kind,member,code,delta,line,entity,center,project,run
    ${filter} ORDER BY day DESC,id DESC,line LIMIT 80 OFFSET ?`).all(...args,offset)
  return {from,to,currency:c,rows,totals,revenue,cost,profit:safe(revenue-cost),count,lines,page:offset/80,
    balanced:totals.credit===totals.debit&&totals.opening===0&&totals.closing===0}
}
export function budgets(ctx,m,c){
  const {db,workspace:w}=ctx
  allow(ctx,'report')
  const plans=db.prepare(`SELECT p.* FROM bos_erp_plans p WHERE workspace=? AND month=? AND currency=? AND
    version=(SELECT MAX(q.version) FROM bos_erp_plans q WHERE q.workspace=p.workspace AND q.currency=p.currency
    AND q.month=p.month AND q.center=p.center) ORDER BY center`).all(w,m,c)
  // Aggregate in a single pass so the overview stays linear with many centers.
  const actual=db.prepare(`SELECT d.center,e.code,SUM(e.delta) delta FROM bos_fin_lines e JOIN bos_erp_dimensions d
    ON e.workspace=d.workspace AND e.id=d.event WHERE e.workspace=? AND e.day BETWEEN ? AND ? AND e.currency=?
    GROUP BY d.center,e.code`).all(w,m+'-01',m+'-31',c)
  const byCenter=new Map()
  for(const r of actual){
    const row=byCenter.get(r.center)??{revenue:0,cost:0}
    const type=accounts.get(r.code)?.group
    if(type==='income')row.revenue=safe(row.revenue-r.delta)
    if(type==='cost')row.cost=safe(row.cost+r.delta)
    byCenter.set(r.center,row)
  }
  return plans.map(p=>{
    const actual=byCenter.get(p.center)??{revenue:0,cost:0}
    return {id:p.run,center:p.center,revision:p.version,revenue:p.revenue,cost:p.cost,actual,
      variance:safe(actual.revenue-actual.cost-p.revenue+p.cost)}
  })
}
export function ledger(ctx,q){
  const {db,workspace:w}=ctx
  permit(ctx.rights.finance)
  const {month:m,currency:c}=q
  month(m);validCurrency(c)
  const result=hasReports(ctx)?statement(ctx,q):null
  const approvals=db.prepare(`SELECT id,run,day,currency,ref,member,note,lines,dimensions,state,reverses,reviewer,event,reason,
    (member=? AND author=?) mine,(member<>? AND author<>?) independent FROM bos_erp_journals WHERE workspace=? AND currency=? AND (state='pending' OR
    day BETWEEN ? AND ?) ORDER BY state='pending' DESC,updated DESC LIMIT 200`).all(ctx.key,ctx.actor.userId,ctx.key,ctx.actor.userId,w,c,m+'-01',m+'-31')
  const journals=approvals.map(j=>({...j,lines:JSON.parse(j.lines),dimensions:JSON.parse(j.dimensions),
    canWithdraw:(!ctx.limits||ctx.limits.ledger===2)&&!!j.mine&&!j.run&&j.state==='pending',canReview:!!j.independent&&ctx.rights.canReview&&!j.run&&j.state==='pending'}))
  return {period:period(ctx,m),statement:result,journals,plans:result?budgets(ctx,m,c):[]}
}
const hasReports=ctx=>ctx.rights.canReport
