import {requireThat,single,one} from '../rooms/base.mjs'
import {containsCredential,buyerSources,buyerChannels} from '../core.mjs'
export const currencies=['USD','EUR','GBP','ILS','UAH','CAD','AUD','USDT']
export const validCurrency=c=>requireThat(one(c,currencies))
export const today=()=>new Date().toISOString().slice(0,10)
export const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
export const day=d=>requireThat(typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&shift(d,0)===d)&&d
export const money=(n,min=1)=>requireThat(Number.isSafeInteger(n)&&n>=min&&n<=100_000_000_000,422,'invalid_amount')&&n
export const safe=n=>requireThat(Number.isSafeInteger(n),422,'total_too_large')&&n
export const sum=(rows,fn)=>rows.reduce((a,r)=>safe(a+fn(r)),0)
export const notClosed=(db,w,d)=>requireThat(!db.prepare(`SELECT 1 FROM lg_ap_periods
  WHERE workspace_id=? AND month>=? AND status<>'open' LIMIT 1`).get(w,d.slice(0,7)),409,'period_closed')
export const units=(n,d)=>d>0?Number((BigInt(n)+BigInt(Math.floor(d/2)))/BigInt(d)):null
export const signature=ref=>ref.normalize('NFKC').toLocaleLowerCase('en-US').trim().replace(/\s+/gu,' ')
export function text(v,max=120){
  requireThat(single(v,max)&&!containsCredential(v)&&!/[\p{Cf}<>]/u.test(v),422,'invalid_reference')
  return v.normalize('NFKC')
}
export const dimensions=r=>({node:r.node,project:r.project,source:r.source,buyer:r.buyer,geo:r.geo,peer:r.peer})
// Ask the same cabinet selector as Tracker for both shared and personal
// traffic. A project's grant alone does not give access to a channel.
export function activeSources(db,w,id,projects){
  const grants=new Set(db.prepare('SELECT channel_id FROM lg_buyer_channel_members WHERE workspace_id=? AND member_id=?').all(w,id).map(r=>r.channel_id))
  const member={workspaceId:w,membershipId:id,projectIds:projects,fence:{sql:'1',values:[]}}
  const permitted=[null,...buyerChannels.map(c=>c.id).filter(c=>grants.has(c))]
    .map(channel=>buyerSources({...member,channel}))
  const query=permitted.map(s=>'SELECT id FROM ('+s.sql+') WHERE active=1').join(' UNION ')
  return db.prepare(query).all(...permitted.flatMap(s=>s.values)).map(r=>r.id)
}
export function chooseDimension(db,w,b){
  const node=text(b.node,160),source=b.source??null,buyer=b.buyer??null,geo=b.geo??null
  requireThat(db.prepare('SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id=?').get(w,node),422,'invalid_center')
  let project=null
  if(source!==null){
    const row=db.prepare(`SELECT s.project_id project FROM lg_sources s JOIN lg_projects p ON p.id=s.project_id
      AND p.workspace_id=s.workspace_id LEFT JOIN lg_core_node_projects np ON np.workspace_id=s.workspace_id
      AND np.project_id=s.project_id WHERE s.workspace_id=? AND s.id=? AND p.active=1 AND s.active=1
      AND COALESCE(np.node_id,'core')=?`).get(w,text(source,160),node)
    requireThat(row,422,'invalid_source')
    project=row.project
  }
  if(buyer!==null){
    const member=db.prepare("SELECT * FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND app_role IN ('affiliate','buying_head')").get(w,text(buyer,160))
    requireThat(project&&member&&activeSources(db,w,buyer,JSON.parse(member.project_ids_json)).includes(source),422,'invalid_buyer')
  }
  if(geo!==null)requireThat(typeof geo==='string'&&/^[A-Z]{2}$/.test(geo))
  return {node,project,source,buyer,geo,peer:b.peer?text(b.peer,100):null}
}
// Limits apply to the month the purchase is committed, independently of when
// cash is settled or the ad balance is consumed. Neither event spends it twice.
export function envelope(db,w,c,node,month){
  const limit=db.prepare(`SELECT id,amount,ref FROM bos_fin_events WHERE workspace=? AND currency=? AND node=? AND due=?
    AND kind='limit' ORDER BY seq DESC LIMIT 1`).get(w,c,node,month+'-01')
  const reservations=db.prepare(`SELECT state,amount FROM bos_fin_orders
    WHERE workspace=? AND currency=? AND node=? AND kind='topup' AND substr(due,1,7)=?
    AND state IN ('approved','credited','paid')`).all(w,c,node,month)
  const accrued=db.prepare(`SELECT amount FROM bos_fin_events WHERE workspace=? AND currency=? AND node=?
    AND kind IN ('bill','payroll') AND substr(day,1,7)=?`).all(w,c,node,month)
  const used=safe(sum(accrued,x=>x.amount)+sum(reservations,x=>x.state==='approved'?0:x.amount))
  const reserved=sum(reservations,x=>x.state==='approved'?x.amount:0)
  return {node,month,limit:limit?.amount??null,version:limit?.id??null,ref:limit?.ref??null,used,reserved,free:limit?safe(limit.amount-used-reserved):null}
}
export function respectLimit(db,w,e,period){
  const current=envelope(db,w,e.currency,e.node,period.slice(0,7))
  requireThat(current.free===null||current.free>=e.amount,409,'over_budget')
}
// An outgoing movement cannot make a pocket negative even for one historical day.
export function checkBalance(db,w,pocket,code,day,amount){
  const x=db.prepare(`SELECT MIN(balance) low FROM (
    SELECT day,SUM(SUM(delta)) OVER(ORDER BY day) balance FROM (
      SELECT day,delta FROM bos_fin_lines WHERE workspace=? AND pocket=? AND code=?
      UNION ALL SELECT ?,?) GROUP BY day) WHERE day>=?`).get(w,pocket,code,day,-amount,day)
  requireThat(safe(x.low)>=0,409,'insufficient_balance')
}
