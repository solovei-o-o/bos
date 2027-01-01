import {assistantGrowth} from '../../app/server/core-growth.ts'
import {assistantAccess,employee} from '../runtime/work/events.mjs'
import {permit,requireThat} from '../runtime/rooms/base.mjs'
import {privateJson} from '../runtime/private-response.mjs'
import {today,day,envelope,validCurrency} from '../runtime/finance/common.mjs'
import {totals,liquidity,flow,reconcile} from '../runtime/finance/read.mjs'
import {sharedCardOverview} from './flexcard.mjs'

export async function financeOverview(req,{env,context,financeReader}){
  const t=await employee(req,env)
  permit(req.method==='GET'&&assistantAccess(env,t.actor))
  const db=env.DB.handle,w=t.workspace,q=new URL(req.url).searchParams
  const view=q.get('view'),c=q.get('currency')??'USD',now=today()
  const month=q.get('month')??now.slice(0,7),page=q.get('page')??'0'
  requireThat([...q.keys()].every(k=>['view','currency','month','page'].includes(k)&&q.getAll(k).length===1)&&/^(0|[1-9]\d{0,2})$/.test(page))
  validCurrency(c)
  const from=day(month+'-01')
  requireThat(from<=now)
  const to=db.prepare("SELECT min(?,date(?,'+1 month','-1 day')) lastDay").get(now,from).lastDay
  const paged=(sql,...args)=>{
    const rows=db.prepare(sql+' LIMIT 51 OFFSET ?').all(...args,Number(page)*50)
    return {rows:rows.slice(0,50),more:rows.length>50}
  }
  let data
  switch(view){
    case 'summary':{
      const {cash,receivable,payable,prepaid,transit}=totals(db,w,c,'2000-01-01',now)
      data={rows:[{cash,receivable,payable,prepaid,transit}]}
      break
    }
    case 'journal':
      data=paged(`SELECT day,kind,amount,fee FROM bos_fin_events WHERE workspace=? AND currency=?
        AND day BETWEEN ? AND ? ORDER BY day DESC,seq DESC`,w,c,from,to)
      break
    case 'queue':
      data=paged(`SELECT due,kind,remaining amount,'open' state,seq FROM bos_fin_open
        WHERE workspace=? AND currency=? AND remaining>0
        UNION ALL SELECT due,kind,amount,state,seq FROM bos_fin_orders
        WHERE workspace=? AND currency=? AND (state IN ('requested','approved') OR (kind='topup' AND state='paid')) ORDER BY due,seq`,w,c,w,c)
      data.rows=data.rows.map(({due,kind,amount,state})=>({due,kind,amount,state}))
      break
    case 'register':
      data=paged(`SELECT day,debit,credit,units amount FROM lg_ap_entries WHERE workspace_id=?
        AND currency=? AND day BETWEEN ? AND ? ORDER BY day DESC,id`,w,c,from,to)
      break
    case 'payables':
      data=paged(`SELECT r.due,r.state,coalesce(a.stage,'missing') stage,r.amount FROM lg_team_requests r LEFT JOIN lg_ap_cases a
        ON a.workspace_id=r.workspace_id AND a.request_id=r.id
        WHERE r.workspace_id=? AND r.currency=? AND r.state='approved'
        AND (r.matched_at IS NULL OR a.request_id IS NOT NULL) ORDER BY r.due,r.id`,w,c)
      break
    case 'limits':
      data={rows:db.prepare('SELECT id FROM lg_core_nodes WHERE workspace_id=? ORDER BY id').all(w).map(({id})=>{
        const {limit,used,reserved,free}=envelope(db,w,c,id,month)
        return {limit,used,reserved,free}
      })}
      break
    case 'core-budget':
      data=paged(`SELECT start_date start,end_date end,revenue,media,expense,accrued
        FROM lg_core_budget_versions b WHERE workspace_id=? AND currency=? AND status='approved'
        AND version=(SELECT max(version) FROM lg_core_budget_versions v WHERE v.workspace_id=b.workspace_id
          AND v.plan_id=b.plan_id AND v.status='approved') ORDER BY start_date,plan_id`,w,c)
      break
    case 'core-finance':
      data=paged(`SELECT booked_on day,kind,amount_minor amount FROM lg_core_finance_entries e
        WHERE workspace_id=? AND currency=? AND booked_on BETWEEN ? AND ?
        AND NOT EXISTS(SELECT 1 FROM lg_core_payment_versions v WHERE v.workspace_id=e.workspace_id AND v.reversed_entry_id=e.id)
        ORDER BY booked_on DESC,id`,w,c,from,to)
      break
    case 'published':
      data=paged(`WITH latest AS (SELECT workspace_id,report_id,id,version,body,row_number() OVER(PARTITION BY report_id ORDER BY rowid DESC) n
        FROM lg_traffic_report_events WHERE workspace_id=? AND kind='published')
        SELECT report_id reportId,id eventId,
          EXISTS(SELECT 1 FROM lg_traffic_report_events r WHERE r.workspace_id=latest.workspace_id
            AND r.report_id=latest.report_id AND r.version=latest.version AND r.kind='reviewed') reviewed,
          json_extract(body,'$.from') start,json_extract(body,'$.to') end,
          json_extract(body,'$.topupMinor') topup,json_extract(body,'$.feeMinor') fee,
          json_extract(body,'$.setupMinor') setup,json_extract(body,'$.spendMinor') media,
          json_extract(body,'$.balanceAfterMinor') closing FROM latest
        WHERE n=1 AND json_extract(body,'$.from')<=? AND json_extract(body,'$.to')>=? ORDER BY end DESC`,w,to,from)
      break
    case 'core-growth':{
      const money=await assistantGrowth(env.DB,t.actor,env.workspaceAssistantSeat,from,to)
      data={rows:money.filter(r=>r.currency===c).map(({revenue,media,expenses,accruals,paid,result})=>
        ({revenue,media,expense:expenses,accrued:accruals,paid,result}))}
      break
    }
    case 'reports':{
      const {income,media,expense,payroll,fees,costs,result}=totals(db,w,c,from,to)
      data={rows:[{income,media,expense,payroll,fees,costs,result}]}
      break
    }
    case 'cashflow':{
      const {opening,incoming,outgoing,net,closing}=flow(db,w,c,from,to)
      data={rows:[{opening,incoming,outgoing,net,closing}]}
      break
    }
    case 'liquidity':
      data={rows:liquidity(db,w,c,totals(db,w,c,'2000-01-01',now).cash,now).days
        .map(({date,incoming,outgoing,balance})=>({day:date,incoming,outgoing,closing:balance}))}
      break
    case 'reconcile':{
      const {open,feed}=reconcile(db,w,c)
      data={rows:[...open,...feed].map(({day,delta,kind})=>({day,delta,kind:kind??'bank'}))}
      break
    }
    case 'movements':
      data=paged(`SELECT date(x.block_time/1000,'unixepoch') day,x.amount balance,w.decimals,
        CASE WHEN w.symbol IN ('USDT','USDC','TRX') THEN w.symbol END currency,
        CASE WHEN NOT EXISTS(SELECT 1 FROM lg_team_wallets s WHERE s.workspace_id=x.workspace_id AND s.address=x.sender)
          THEN 'incoming' WHEN EXISTS(SELECT 1 FROM lg_team_wallets r WHERE r.workspace_id=x.workspace_id AND r.address=x.recipient)
          THEN 'internal' ELSE 'outgoing' END direction
        FROM lg_team_transfers x JOIN lg_team_wallets w ON w.workspace_id=x.workspace_id AND w.contract=x.contract
        WHERE x.workspace_id=? AND x.block_time>=? AND x.block_time<? AND w.active=1
        AND w.address IN (x.sender,x.recipient) GROUP BY x.id ORDER BY x.block_time DESC,x.id`,
        w,Date.parse(from),Date.parse(to)+86400000)
      break
    case 'wallets':
      data=paged(`SELECT balance,decimals,CASE WHEN symbol IN ('USDT','USDC','TRX') THEN symbol END currency
        FROM lg_team_wallets WHERE workspace_id=? AND active=1 ORDER BY created_at,id`,w)
      break
    case 'flexcard':
      data=await sharedCardOverview(db,context.key,financeReader,Number(page))
      break
    default:permit(false)
  }
  await t.validate()
  return privateJson(data)
}
