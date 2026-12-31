import {requireThat,permit,validates} from '../rooms/base.mjs'
import {currencies,validCurrency,today,day,shift,envelope,sum,safe,units,activeSources} from './common.mjs'
import {upstream} from './bridge.mjs'
import {readFinanceReport} from '../core.mjs'

export function totals(db,w,c,from,to){
  const group=db.prepare(`SELECT code,SUM(delta) net FROM bos_fin_lines WHERE workspace=? AND currency=?
    AND day BETWEEN ? AND ? GROUP BY code`).all(w,c,from,to)
  const a=Object.fromEntries(group.map(r=>[r.code,safe(r.net)]))
  const income=-safe((a.revenue||0)+(a.otherincome||0)),media=a.media||0,expense=safe((a.expense||0)+(a.adjustment||0)+(a.depreciation||0)),payroll=a.payroll||0,fees=a.fees||0
  const costs=safe(media+expense+payroll+fees)
  const assets=safe((a.cash||0)+(a.prepaid||0)+(a.transit||0)+(a.receivable||0)+(a.inventory||0)+(a.fixed||0)+(a.contra||0))
  const result=safe(income-costs),liabilities=-safe((a.payable||0)+(a.provisions||0)+(a.deferred||0)),capital=-safe((a.capital||0)+(a.retained||0))
  return {income,media,expense,payroll,fees,costs,result,cash:a.cash||0,prepaid:a.prepaid||0,transit:a.transit||0,
    receivable:a.receivable||0,payable:-(a.payable||0),liabilities,nonCash:safe((a.inventory||0)+(a.fixed||0)+(a.contra||0)),capital,assets,balanced:assets===safe(liabilities+capital+result)}
}
export function flow(db,w,c,from,to){
  const entries=db.prepare(`SELECT day,SUM(CASE WHEN delta>0 THEN delta ELSE 0 END) incoming,
    SUM(CASE WHEN delta<0 THEN -delta ELSE 0 END) outgoing FROM bos_fin_lines
    WHERE workspace=? AND currency=? AND code='cash' AND kind<>'account' AND counter IS NULL
      AND day BETWEEN ? AND ? GROUP BY day ORDER BY day`).all(w,c,from,to)
  const incoming=sum(entries,r=>r.incoming),outgoing=sum(entries,r=>r.outgoing)
  const base=db.prepare(`SELECT COALESCE(SUM(delta),0) n FROM bos_fin_lines WHERE workspace=? AND currency=?
    AND code='cash' AND (day<? OR (kind='account' AND day<=?))`).get(w,c,from,to)
  return {opening:safe(base.n),incoming,outgoing,closing:safe(base.n+incoming-outgoing),net:safe(incoming-outgoing),entries}
}
const cpa=r=>({media:r.media,ftd:r.ftd,mediaCPA:units(r.media,r.ftd)})
const byTime={day:'day',week:"date(day,'weekday 6','-6 days')",month:"substr(day,1,7)||'-01'"}
const amounts=`SUM(CASE WHEN kind='spend' THEN amount ELSE 0 END) media,
    SUM(CASE WHEN kind='results' THEN qty ELSE 0 END) ftd,
    SUM(CASE WHEN kind='paid' THEN fee WHEN kind IN ('payroll','bill') THEN amount ELSE 0 END) other`
const performanceWhere=`FROM bos_fin_events WHERE workspace=? AND currency=? AND day BETWEEN ? AND ?
      AND kind IN ('spend','results','paid','payroll','bill')`
function performance(db,w,c,from,to,member=null,projects=[],interval=null){
  const permitted=member?activeSources(db,w,member,projects):[]
  const rows=db.prepare(`SELECT node,source,buyer,geo,${amounts} ${performanceWhere} AND (? IS NULL OR (buyer=? AND source IN (SELECT value FROM json_each(?))))
      GROUP BY node,source,buyer,geo ORDER BY media DESC,ftd DESC`).all(w,c,from,to,member,member,JSON.stringify(permitted))
  const total={media:sum(rows,r=>r.media),ftd:sum(rows,r=>r.ftd),other:sum(rows,r=>r.other)}
  if(member)return cpa(total)
  const full=r=>({...cpa(r),other:r.other,fullCPA:units(safe(r.media+r.other),r.ftd)})
  // Weekly buckets start on Sunday UTC. Prorate neither costs nor FTDS.
  // Each period recomputes CPA from the original sums, never a mean of CPAs.
  const series=interval?db.prepare(`SELECT ${byTime[interval]} period,${amounts} ${performanceWhere}
      GROUP BY period ORDER BY period DESC`).all(w,c,from,to):[]
  const byPeriod=series.map(r=>{
    const start=r.period<from?from:r.period
    const next=interval==='month'?shift(r.period.slice(0,7)+'-28',4).slice(0,7)+'-01':shift(r.period,interval==='week'?7:1)
    const end=shift(next,-1)
    return {start,end:end>to?to:end,...full(r)}
  })
  return {...full(total),byTeam:rows.map(r=>({...r,...full(r)})),byPeriod}
}
export function liquidity(db,w,c,cash,now){
  const end=shift(now,30)
  const {plans,agenda}=upstream(db,w,c,now,end)
  const due=db.prepare(`SELECT id,node,kind,ref,due,remaining amount FROM bos_fin_open WHERE workspace=? AND currency=?
    AND remaining>0 AND due<=?`).all(w,c,end)
  // An AP payment order belongs to a previously accrued liability. Keep its
  // original due date unless the approved instalment moves it earlier.
  const orders=db.prepare(`SELECT id,node,kind,ref,due,amount,state,target FROM bos_fin_orders
    WHERE workspace=? AND currency=? AND state IN ('requested','approved') AND kind<>'transfer' AND due<=?`).all(w,c,end)
  const debts=new Map(due.map(x=>[x.id,x]))
  for(const r of orders){
    if(r.kind==='settle'){
      const parent=debts.get(r.target)
      if(r.state!=='approved'||(parent&&parent.due<=r.due))continue
      if(parent)parent.amount-=r.amount
    }
    agenda.push(r)
  }
  const scheduled=[...due,...agenda].filter(x=>x.amount>0).sort((a,b)=>a.due.localeCompare(b.due))
    .map(x=>({...x,overdue:x.due<now,inbound:x.kind==='invoice',tentative:x.state==='requested'}))
  const overdue=sum(scheduled,r=>r.overdue&&r.inbound?r.amount:0)
  const model=(lag,collect=false)=>{
    let balance=cash,shortfall=null
    const days=[],byDate=new Map()
    for(const r of scheduled){
      // Delinquent receivables are excluded until collected in the scenario.
      if(r.tentative||(!collect&&r.inbound&&r.overdue))continue
      const at=r.overdue?now:r.due,date=r.kind==='topup'&&lag?shift(at,lag):at
      const item=byDate.get(date)??{incoming:0,outgoing:0}
      if(r.inbound)item.incoming=safe(item.incoming+r.amount)
      else item.outgoing=safe(item.outgoing+r.amount)
      byDate.set(date,item)
    }
    for(let i=0;i<=30;i++){
      const date=shift(now,i),{incoming=0,outgoing=0}=byDate.get(date)??{}
      balance=safe(balance+incoming-outgoing)
      if(!shortfall&&balance<0)shortfall={date,days:i,amount:-balance}
      days.push({date,incoming,outgoing,balance})
    }
    return {days,shortfall,closing:balance}
  }
  const base=model(0),delay=model(3),collect=model(0,true)
  return {...base,plans,scheduled,overdue,delay3:delay.shortfall,collect:collect.shortfall,
    alternate:{delay:delay.days.map(r=>r.balance),collect:collect.days.map(r=>r.balance)}}
}
// The aggregate read model contains no bank IDs, references, names or notes.
// It is also used by Core's role-checked, read-only assistant channel.
export function pulse(db,w,now=today()){
  const active=db.prepare(`SELECT DISTINCT currency FROM bos_fin_events WHERE workspace=?
    UNION SELECT currency FROM lg_core_payment_versions WHERE workspace_id=? AND state='planned'
    UNION SELECT currency FROM lg_team_requests WHERE workspace_id=? AND state='approved' ORDER BY currency`).all(w,w,w)
  return active.filter(({currency})=>currencies.includes(currency)).map(({currency:c})=>{
    const current=totals(db,w,c,'2000-01-01',now)
    const {shortfall,overdue}=liquidity(db,w,c,current.cash,now)
    const {pending}=db.prepare("SELECT count(*) pending FROM bos_fin_orders WHERE workspace=? AND currency=? AND state='requested'").get(w,c)
    return {currency:c,cash:current.cash,receivable:current.receivable,payable:current.payable,
      prepaid:current.prepaid,transit:current.transit,result:totals(db,w,c,now.slice(0,7)+'-01',now).result,
      pending,overdue,shortfall,asOf:now}
  })
}
export function reconcile(db,w,c){
  const open=db.prepare(`SELECT l.id,l.account origin,l.pocket account,l.delta,l.ref,l.day,l.kind
    FROM bos_fin_lines l WHERE l.workspace=? AND l.currency=? AND l.code='cash' AND l.kind IN ('paid','receipt')
    AND NOT EXISTS(SELECT 1 FROM bos_fin_events a WHERE a.workspace=l.workspace AND a.target=l.id
      AND a.kind='match' AND a.account=l.pocket) ORDER BY l.day,l.seq`).all(w,c)
  const feed=db.prepare(`SELECT f.bank_id bankId,f.account,f.ref,f.day,f.delta FROM bos_fin_feed f
    JOIN bos_fin_events a ON a.id=f.account AND a.workspace=f.workspace
    WHERE f.workspace=? AND a.currency=? AND NOT EXISTS(SELECT 1 FROM bos_fin_events m
      WHERE m.workspace=f.workspace AND m.account=f.account AND m.kind='match' AND m.sig='statement/'||f.account||'/'||f.fingerprint)
    ORDER BY f.day,f.bank_id`).all(w,c)
  return {open,feed}
}
function register(db,w,c,from,to,page){
  const rows=db.prepare(`SELECT e.id,e.seq,e.kind,e.currency,e.day,e.due,e.ref,e.node,e.source,e.buyer,e.geo,e.peer,e.target,e.account,
      e.counter,e.amount,e.fee,e.qty,e.note,e.role,e.at,m.name author,t.ref related
    FROM bos_fin_events e LEFT JOIN lg_members m ON m.id=e.member AND m.workspace_id=e.workspace
    LEFT JOIN bos_fin_events t ON e.target=t.id
    WHERE e.workspace=? AND e.currency=? AND e.day BETWEEN ? AND ? ORDER BY e.day DESC,e.seq DESC LIMIT 51 OFFSET ?`).all(w,c,from,to,page*50)
  const get=db.prepare('SELECT code,pocket,delta FROM bos_fin_legs WHERE event=? ORDER BY line')
  return {page,more:rows.length>50,items:rows.slice(0,50).map(r=>({...r,legs:get.all(r.id)}))}
}
function load(ctx,c,from,to,page,now,month,interval){
  const {db,workspace:w,owner,actor}=ctx
  const nodes=db.prepare('SELECT id,title,parent_id parent FROM lg_core_nodes WHERE workspace_id=? ORDER BY parent_id,title').all(w)
  const sources=db.prepare(`SELECT s.id,s.name,p.name project,s.project_id projectId,COALESCE(np.node_id,'core') node
    FROM lg_sources s JOIN lg_projects p ON p.id=s.project_id AND p.workspace_id=s.workspace_id AND p.active=1
    LEFT JOIN lg_core_node_projects np ON np.workspace_id=s.workspace_id AND np.project_id=s.project_id
    WHERE s.workspace_id=? AND s.active=1 ORDER BY p.name,s.name`).all(w)
  const buyers=db.prepare(`SELECT id,name,project_ids_json projects FROM lg_members WHERE workspace_id=?
    AND app_role IN ('affiliate','buying_head') AND status='active' ORDER BY name`).all(w).map(m=>({id:m.id,name:m.name,sources:activeSources(db,w,m.id,JSON.parse(m.projects))}))
  const accounts=db.prepare(`SELECT a.id,a.peer name,a.node,a.day,a.ref,COALESCE(SUM(l.delta),0) balance
    FROM bos_fin_events a LEFT JOIN bos_fin_legs l ON l.pocket=a.id AND l.code='cash'
    WHERE a.workspace=? AND a.currency=? AND a.kind='account' GROUP BY a.id ORDER BY a.seq`).all(w,c)
  const invoices=db.prepare(`SELECT id,kind,peer,ref,node,day,due,amount,remaining,fee FROM bos_fin_open
    WHERE workspace=? AND currency=? AND remaining>0 ORDER BY due,seq`).all(w,c)
  const orders=db.prepare(`SELECT r.id,r.kind,r.node,r.peer,r.ref,r.target,r.account,r.counter,r.fee,r.amount,r.day,r.due,r.state,
      r.actor=? mine,r.note,r.source,r.buyer,r.geo,prior.ref previousRef,prior.due previousDue,COALESCE(SUM(l.delta),0) available
    FROM bos_fin_orders r LEFT JOIN bos_fin_events prior ON r.kind='topup' AND prior.id=r.target AND prior.workspace=r.workspace
    LEFT JOIN bos_fin_legs l ON l.code='prepaid' AND l.pocket=r.id
    WHERE r.workspace=? AND r.currency=? AND (r.state IN ('requested','approved') OR (r.kind='topup' AND r.state IN ('paid','credited')))
    GROUP BY r.id ORDER BY r.due,r.seq`).all(actor.userId,w,c).filter(o=>o.state!=='credited'||o.available>0)
  const balance=totals(db,w,c,'2000-01-01',now)
  const closed=db.prepare("SELECT max(month) month FROM lg_ap_periods WHERE workspace_id=? AND status<>'open'").get(w).month
  return {owner,now,currency:c,from,to,nodes,sources,buyers,accounts,invoices,orders,closed,
    budgets:nodes.map(n=>envelope(db,w,c,n.id,month)),month,balance,
    closing:to===now?balance:totals(db,w,c,'2000-01-01',to),profit:totals(db,w,c,from,to),cashFlow:flow(db,w,c,from,to),
    kpis:performance(db,w,c,from,to,null,[],interval),forecast:liquidity(db,w,c,balance.cash,now),
    reconciliation:reconcile(db,w,c),journal:register(db,w,c,from,to,page)}
}
export async function read(ctx,p,env){
  requireThat(validates(p,['currency','from','to','page','mine','month','interval']))
  requireThat(p.interval===undefined||Object.hasOwn(byTime,p.interval))
  const now=today(),c=p.currency??'USD',to=day(p.to??now),from=day(p.from??shift(to,-29)),page=Number(p.page??0)
  validCurrency(c)
  requireThat(from<=to&&to<=now&&Number.isInteger(page)&&page>=0&&page<100000)
  const month=p.month??now.slice(0,7)
  day(month+'-01')
  if(p.mine==='1'){
    permit(ctx.buyer&&ctx.actor.membershipId)
    await ctx.validate()
    permit(ctx.db.prepare('SELECT 1 WHERE '+ctx.fence.sql).get(...ctx.fence.values))
    const r=performance(ctx.db,ctx.workspace,c,from,to,ctx.actor.membershipId,ctx.actor.projectIds)
    return {currency:c,from,to,...r}
  }
  if(ctx.financeWork){
    await ctx.validate()
    const d=load(ctx,c,from,to,page,now,month,p.interval??null)
    // The form uses internal ledger keys, never bank identifiers or free text from another seat.
    const ref=id=>'№ '+id.slice(0,8)
    d.accounts=d.accounts.map(({id,day,balance})=>({id,day,balance,name:ref(id)}))
    d.invoices=d.invoices.map(({id,kind,node,day,due,amount,remaining,fee})=>
      ({id,kind,node,day,due,amount,remaining,fee,ref:ref(id),peer:''}))
    d.orders=d.orders.map(({id,kind,node,target,account,counter,fee,amount,day,due,state,mine,source,buyer,available,previousDue})=>
      ({id,kind,node,target,account,counter,fee,amount,day,due,state,mine,source,buyer,available,previousDue,ref:ref(id),peer:'',note:''}))
    d.journal.items=d.journal.items.map(({id,seq,kind,day,due,amount,fee,qty,at,role,legs,node,source,buyer,author})=>
      ({id,seq,kind,day,due,amount,fee,qty,at,role,legs,node,source,buyer,author,ref:ref(id),note:'',peer:''}))
    d.forecast.scheduled=d.forecast.scheduled.map(({kind,due,amount,overdue,inbound,tentative},i)=>
      ({kind,due,amount,overdue,inbound,tentative,id:String(i),ref:'№ '+(i+1)}))
    d.forecast.plans=d.forecast.plans.map(({id,version,start,end,revenue,media,expense,accrued})=>
      ({id,version,start,end,revenue,media,expense,accrued,title:ref(id)}))
    d.budgets=d.budgets.map(b=>({...b,ref:null}))
    d.reconciliation={feed:[],open:d.reconciliation.open.map(({id,account,delta,day,kind})=>({id,account,delta,day,kind,ref:ref(id)}))}
    return {...d,delegated:true,core:{eligible:false,cash:null,totals:null},demo:false}
  }
  permit(ctx.owner||ctx.actor.appRole==='finance')
  const report=await readFinanceReport(env.DB,ctx.actor,new URLSearchParams({from,to}))
  await ctx.validate()
  const data=load(ctx,c,from,to,page,now,month,p.interval??null)
  const core={totals:report.totals.find(r=>r.currency===c)??null,
    cash:report.corporateCash?.find(r=>r.currency===c)?.balanceMinor??null,
    funnel:report.funnel,eligible:c!=='USDT',coverage:report.profit}
  return {...data,core,demo:env.BOS_LOCAL_REHEARSAL===true}
}
