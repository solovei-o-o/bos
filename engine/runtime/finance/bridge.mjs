import {requireThat} from '../rooms/base.mjs'
import {safe,signature} from './common.mjs'

// Projections are committed with the source event, inside the caller's SQL
// transaction. Core's legacy ledgers support only ISO currencies with 2 decimals.
// No exchange rate is inferred for stablecoins.
export function projectCore(db,e,legs){
  if(e.currency==='USDT')return
  const {id,workspace:w,currency:c,actor,at,day,ref,node,source,project}=e
  const request='bos-finance:'+id
  const payload=JSON.stringify({origin:'bos.finance',version:1,id})
  const cash=legs.reduce((a,[k,v])=>k==='cash'?safe(a+v):a,0)
  if(cash){
    db.prepare(`INSERT INTO lg_corporate_cash_movements
      (workspace_id,receipt,booked_on,currency,delta_minor,confirmed_by) VALUES (?,?,?,?,?,?)`)
      .run(w,request,day,c,cash,actor)
  }
  const result=legs.find(([code])=>['revenue','media','fees','payroll','expense'].includes(code))
  if(result){
    const [code,v]=result
    const kind=code==='revenue'?'revenue':code==='media'?'media_spend':'expense'
    const exists=db.prepare(`SELECT 1 FROM lg_core_finance_entries
      WHERE workspace_id=? AND COALESCE(node_id,'core')=? AND COALESCE(project_id,'')=?
      AND COALESCE(source_id,'')=? AND kind=? AND reference_key=?`).get(w,project?'core':node,project||'',source||'',kind,signature(ref))
    requireThat(!exists,409,'duplicate_reference')
    db.prepare(`INSERT INTO lg_core_finance_entries
      (id,workspace_id,node_id,project_id,source_id,kind,amount_minor,currency,booked_on,reference,
       reference_key,request_id,payload,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id,w,project?null:node,project,source,kind,Math.abs(v),c,day,ref,signature(ref),request,payload,actor,at)
    if(kind==='media_spend'){
      db.prepare(`INSERT INTO lg_spend(id,workspace_id,project_id,source_id,request_id,payload_hash,amount_minor,
        currency,occurred_at,note,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id,w,project,source,'core-finance:'+id,id,v,c,day+'T00:00:00.000Z',ref,at)
    }
  }
  const prepaid=legs.find(([code])=>code==='prepaid')
  if(prepaid){
    const buyer=db.prepare('SELECT name FROM lg_members WHERE id=? AND workspace_id=?').get(e.buyer,w)?.name
      ??db.prepare('SELECT name FROM lg_sources WHERE id=? AND workspace_id=?').get(source,w)?.name??'Media'
    db.prepare(`INSERT INTO lg_ad_balance_changes
      (id,workspace_id,node_id,buyer,buyer_key,currency,delta_minor,booked_on,reference,reference_key,request_id,
        payload,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id,w,node,buyer,'bos:'+JSON.stringify([source,e.buyer,e.geo]),c,prepaid[1],day,ref,signature(ref),request,payload,actor,at)
  }
}
// Live Core inputs. Company plans are informational unless approved, and
// closing AP items replace the same request instead of creating extra debt.
export function upstream(db,w,c,today,through){
  const plans=db.prepare(`SELECT p.plan_id id,p.title,p.node_id node,p.project_id project,p.source_id source,
    p.version,p.start_date start,p.end_date end,p.revenue,p.media,p.expense,p.accrued
    FROM lg_core_budget_versions p WHERE p.workspace_id=? AND p.currency=? AND p.status='approved'
      AND p.version=(SELECT max(v.version) FROM lg_core_budget_versions v WHERE v.workspace_id=p.workspace_id
        AND v.plan_id=p.plan_id AND v.status='approved') AND p.start_date<=? AND p.end_date>=?
      ORDER BY p.start_date,p.title`).all(w,c,through,today)
  const agenda=db.prepare(`SELECT p.plan_id id,p.node_id node,p.title ref,p.due_from due,p.amount_minor amount,'plan' kind
    FROM lg_core_payment_versions p WHERE p.workspace_id=? AND p.currency=? AND p.state='planned' AND p.due_from<=?
      AND p.revision=(SELECT max(v.revision) FROM lg_core_payment_versions v WHERE v.workspace_id=p.workspace_id
        AND v.plan_id=p.plan_id)`).all(w,c,through)
  const ap=db.prepare(`SELECT r.id,'core' node,r.category ref,r.due,r.amount,'request' kind,a.stage
    FROM lg_team_requests r LEFT JOIN lg_ap_cases a ON r.workspace_id=a.workspace_id AND r.id=a.request_id
    WHERE r.workspace_id=? AND r.currency=? AND r.state='approved' AND r.transfer IS NULL AND r.due<=?
      AND (a.stage IS NULL OR a.stage<>'settled')`).all(w,c,through)
  return {plans,agenda:[...agenda,...ap.map(r=>({...r,amount:safe(Number(r.amount))}))]}
}
