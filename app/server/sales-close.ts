import {z} from 'zod'
import type {LeadgenActor} from './leadgen.ts'
import {membershipFence} from './accounts.ts'
import {privateHeaders,RequestDenied} from './identity.ts'
import {customerNumberSql,ensureDeskNumbers,joins,trackedDesks} from './desk-outcomes.ts'
import {managerGrant,bookedTime} from './sale-booking.ts'
import {noContactWithdrawal} from './manual-contact.ts'

const cents=z.number().int().positive().max(100_000_000_000)
export const reportSchema=z.object({
  totalMinor:cents.nullable(),partsMinor:cents.or(z.literal(0)).nullable(),
  payment:z.enum(['cash','card','check','zelle','transfer','venmo','other']).nullable(),
  workReport:z.string().max(600).nullable()
}).strict()
export type SaleReport=z.infer<typeof reportSchema>
export const blankReport:SaleReport={totalMinor:null,payment:null,partsMinor:null,workReport:null}

type Row={
  id:string;workspace_id:string;project_id:string;revision:number;customer:number;contact_id:string;
  answers_json:string;confirmation_status:string;meeting:string|null;manager_id:string|null;manager_name:string|null;
  result_revision:number;scheduled_at:string|null;basis:string|null;final_price_minor:number|null;
  sold_at:string|null;reporter_name:string|null;channel:string|null;total_minor:number|null;
  parts_minor:number|null;payment:string|null;work_report:string|null;delivery:string|null;legacy_sale:number;
}
type Guard={sql:string;values:(string|number|null)[]}
type Reporter={channel:'telegram'|'crm';id:string;name:string;guard:Guard}
const reply=(body:unknown)=>Response.json(body,{headers:privateHeaders})
const deny=()=>new RequestDenied(403,'sale_forbidden','Sales access required.')
const conflict=()=>new RequestDenied(409,'sale_changed','This record changed. Reload the sale details.')
const eligible=`l.is_test=0 AND l.quality_status='valid' AND l.quality_reason IS NOT 'review_required'
  AND l.duplicate_of IS NULL AND l.project_id IN ${trackedDesks}`
const resultJoin=' LEFT JOIN lg_sales_results r ON r.workspace_id=l.workspace_id AND r.lead_id=l.id '
const legacySale=`EXISTS(SELECT 1 FROM lg_deliveries d WHERE d.workspace_id=l.workspace_id AND d.lead_id=l.id AND d.outcome='sale')`
export const saleQuery=`SELECT l.workspace_id,l.id,l.project_id,l.revision,l.contact_id,l.answers_json,l.confirmation_status,
  ${customerNumberSql} AS customer,coalesce(r.revision,0) AS result_revision,r.meeting,r.final_price_minor,
  book.manager_id,book.manager_name,book.recorded_at AS scheduled_at,book.basis,sold.sold_at,sold.reporter_name,
  sold.channel,sold.total_minor,sold.parts_minor,sold.payment,sold.work_report,${legacySale} AS legacy_sale,
  (SELECT CASE WHEN v.state='pending' AND v.last_error IN ('credential_unavailable','destination_not_configured') THEN 'check_pixel'
                  WHEN v.state='failed' AND v.last_error='attribution_expired' THEN 'expired'
                  WHEN v.state='pending' AND v.last_error IS NOT NULL THEN 'retry'
                  ELSE v.state END FROM lg_garage_lead_conversions v
     WHERE v.workspace_id=l.workspace_id AND v.lead_id=l.id AND v.provider='meta' AND v.event_stage='purchase') AS delivery
  FROM lg_leads l ${joins} ${resultJoin} WHERE ${eligible}`

export function saleReadiness(row:Row,now=Date.now()){
  const when=bookedTime(row.project_id,row.answers_json)
  if(row.sold_at||row.legacy_sale)return 'sold'
  if(row.meeting==='cancelled'||row.meeting==='no_show'||row.confirmation_status==='rejected')return 'cancelled'
  if(!['scheduled','held'].includes(row.meeting??'')&&!(row.confirmation_status==='confirmed'&&when))return 'appointment'
  if(when&&Date.parse(when)>now)return 'future'
  if(!row.manager_id)return 'credit'
  return 'ready'
}

// A code copied from a report is scoped to a CRM contact. Never resolve a
// repeated customer to a job by guessing from its age, assignee or name.
export async function saleCandidates(db:D1Database,w:string,match:Guard){
  const rows=(await db.prepare(saleQuery+` AND l.workspace_id=? AND (${match.sql}) LIMIT 3`)
    .bind(w,...match.values).all<Row>()).results
  await ensureDeskNumbers(db,w,rows,'customer')
  return rows
}

// Reuse the exact consented landing match and pinned destination from intake.
// A native Meta form, a different buyer or a campaign without attribution cannot
// acquire a purchase by sharing email, telephone or a campaign name.
function purchase(db:D1Database,w:string,receipt:string,now:string){
  return db.prepare(`INSERT INTO lg_garage_lead_conversions
    (id,workspace_id,lead_id,campaign_id,source_id,provider,event_stage,destination,landing_origin,click_kind,click_id,
     captured_at,qualified_value_cents,confirmed_at,state,next_attempt_at)
    SELECT 'meta-purchase-'||l.id,l.workspace_id,l.id,c.id,l.source_id,'meta','purchase',v.destination,v.landing_origin,
      v.click_kind,v.click_id,v.captured_at,NULL,s.sold_at,
      CASE WHEN s.total_minor>0 THEN 'pending' ELSE 'awaiting_total' END,
      CASE WHEN s.total_minor>0 THEN ? ELSE NULL END
    FROM lg_sold_orders s JOIN lg_leads l ON l.workspace_id=s.workspace_id AND l.id=s.lead_id AND l.project_id=s.project_id
    JOIN lg_garage_campaign_leads a ON a.workspace_id=l.workspace_id AND a.lead_id=l.id
    JOIN lg_garage_campaigns c ON c.workspace_id=a.workspace_id AND c.id=a.campaign_id AND c.source_id=l.source_id
    JOIN lg_garage_lead_conversions v ON v.workspace_id=l.workspace_id AND v.lead_id=l.id
      AND v.campaign_id=c.id AND v.source_id=c.source_id AND v.destination=c.meta_pixel_id AND v.provider='meta'
      AND v.event_stage IN ('submission','confirmation','legacy_qualification')
    WHERE s.workspace_id=? AND s.receipt=? AND ${eligible}
      AND json_extract(l.consent_json,'$.metaPurchase')='usd-v1'
      AND l.facebook_form_id IS NULL AND l.consent_allowed=1 AND json_extract(l.consent_json,'$.allowed')=1
      AND json_extract(l.consent_json,'$.withdrawnAt') IS NULL AND ${noContactWithdrawal('l')}
      AND v.state<>'cancelled' AND v.landing_origin='https://'||c.hostname
      AND NOT EXISTS (SELECT 1 FROM lg_buyer_channel_sources ch WHERE ch.workspace_id=l.workspace_id
        AND ch.source_id=l.source_id AND ch.channel_id<>'meta')
    ORDER BY v.event_stage='submission' DESC LIMIT 1
    ON CONFLICT(workspace_id,lead_id,provider,event_stage) DO NOTHING`).bind(now,w,receipt)
}

export async function commitSale(db:D1Database,row:Row,by:Reporter,report:SaleReport,priceOnly=false){
  const w=row.workspace_id,at=new Date().toISOString(),receipt=crypto.randomUUID()
  const status=saleReadiness(row)
  if(priceOnly){
    if(!row.sold_at||row.total_minor!=null||!report.totalMinor)throw conflict()
  }else if(status!=='ready')throw new RequestDenied(409,'sale_'+status,'The job is not ready to close.')
  if(report.totalMinor!=null&&row.final_price_minor!=null&&row.final_price_minor!==report.totalMinor)
    throw new RequestDenied(409,'sale_price_mismatch','Check the final price in the admin account.')
  const total=report.totalMinor??row.final_price_minor
  if(total!=null&&total<=0)throw new RequestDenied(409,'sale_price_invalid','Check the final price in the admin account.')
  const guard=`l.workspace_id=? AND l.id=? AND l.revision=? AND ${eligible} AND ${by.guard.sql}
    AND coalesce(r.revision,0)=? AND book.manager_id=?`
  const args=[w,row.id,row.revision,...by.guard.values,row.result_revision,row.manager_id]
  const write=priceOnly?
    db.prepare(`UPDATE lg_sold_orders SET total_minor=?,priced_by=?,priced_at=?,receipt=?,
        payment=coalesce(?,payment),parts_minor=coalesce(?,parts_minor),work_report=coalesce(?,work_report)
      WHERE workspace_id=? AND lead_id=? AND total_minor IS NULL
      AND EXISTS(SELECT 1 FROM lg_leads l ${joins} ${resultJoin} WHERE ${guard})`)
      .bind(total,by.id,at,receipt,report.payment,report.partsMinor,report.workReport,w,row.id,...args)
    :db.prepare(`INSERT INTO lg_sold_orders(workspace_id,lead_id,project_id,manager_id,manager_name,
      reported_by,reporter_name,channel,sold_at,receipt,total_minor,payment,parts_minor,work_report,priced_by,priced_at)
      SELECT l.workspace_id,l.id,l.project_id,book.manager_id,book.manager_name,?,?,?,?,?,?,?,?,?,?,?
      FROM lg_leads l ${joins} ${resultJoin} WHERE ${guard} AND NOT ${legacySale}
      ON CONFLICT(workspace_id,lead_id) DO NOTHING`)
      .bind(by.id,by.name,by.channel,at,receipt,total,report.payment,report.partsMinor,report.workReport,
        total?by.id:null,total?at:null,...args)
  // Every secondary write is fenced by a new, server-generated receipt. A stale
  // confirmation can never credit twice, reprice, or publish a second event.
  const [saved]=await db.batch([write,
    db.prepare(`INSERT INTO lg_sales_results(workspace_id,lead_id,meeting,feedback,currency,final_price_minor,revision,updated_by,updated_at)
      SELECT workspace_id,lead_id,'held','','USD',total_minor,1,?,? FROM lg_sold_orders WHERE workspace_id=? AND receipt=?
      ON CONFLICT(workspace_id,lead_id) DO UPDATE SET meeting='held',final_price_minor=excluded.final_price_minor,
        revision=lg_sales_results.revision+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at`).bind(by.id,at,w,receipt),
    db.prepare(`UPDATE lg_leads SET revision=revision+1,callback_at=NULL,updated_at=?
      WHERE workspace_id=? AND id=(SELECT lead_id FROM lg_sold_orders WHERE workspace_id=? AND receipt=?)`).bind(at,w,w,receipt),
    db.prepare(`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at)
      SELECT ?,workspace_id,lead_id,?,json_object('manager',manager_name,'channel',?),?,? FROM lg_sold_orders
      WHERE workspace_id=? AND receipt=?`).bind(crypto.randomUUID(),priceOnly?'sale.priced':'lead.sold',by.channel,by.id,at,w,receipt),
    // A later total can release the original purchase only, never choose a new pixel.
    priceOnly?db.prepare(`UPDATE lg_garage_lead_conversions SET state='pending',next_attempt_at=?
      WHERE workspace_id=? AND lead_id=(SELECT lead_id FROM lg_sold_orders
        WHERE workspace_id=? AND receipt=? AND total_minor>0)
      AND provider='meta' AND event_stage='purchase' AND state='awaiting_total'`).bind(at,w,w,receipt)
      :purchase(db,w,receipt,at)])
  if(!saved.meta.changes)throw conflict()
}

const version={leadRevision:z.number().int().positive(),resultRevision:z.number().int().nonnegative()}
const form=z.discriminatedUnion('action',[
  z.object({...version,action:z.literal('credit'),managerId:z.string().min(1).max(512)}).strict(),
  z.object({...version,action:z.literal('close'),completed:z.literal(true),totalMinor:cents.optional()}).strict(),
  z.object({...version,action:z.literal('price'),totalMinor:cents}).strict(),
])

export async function handleSold(req:Request,db:D1Database,a:LeadgenActor,id:string){
  const admin=a.role==='admin'&&(a.appRole==='owner'||a.appRole==='admin')
  if(!admin&&!(a.role==='operator'&&a.appRole==='manager'))throw deny()
  const w=a.workspaceId,f=membershipFence(a)
  const guard:Guard={sql:f.sql+(admin?'':` AND l.operator_id IS NOT NULL AND EXISTS (SELECT 1 FROM lg_operator_grants g
    WHERE g.workspace_id=l.workspace_id AND g.project_id=l.project_id AND g.user_id=? AND g.active=1)`),
    values:[...f.values,...(admin?[]:[a.userId])]}
  const match={sql:'l.id=? AND '+guard.sql,values:[id,...guard.values]}
  const [row]=await saleCandidates(db,w,match)
  if(!row)throw new RequestDenied(404,'sales_lead_missing','Job unavailable.')
  const state=saleReadiness(row)
  if(req.method==='GET'){
    const managers=admin&&!row.manager_id&&['credit','future'].includes(state)?
      (await db.prepare(`SELECT DISTINCT m.user_id AS id,m.name FROM lg_leads l JOIN lg_members m ON ${managerGrant}
      WHERE l.workspace_id=? AND l.id=? AND ${guard.sql} ORDER BY m.name`).bind(w,id,...guard.values).all()).results:[]
    await a.validate?.(db)
    return reply({state,customerNumber:row.customer,startsAt:bookedTime(row.project_id,row.answers_json),
      leadRevision:row.revision,resultRevision:row.result_revision,bookedBy:row.manager_name,bookedAt:row.scheduled_at,
      basis:row.basis,soldAt:row.sold_at,reportedBy:row.reporter_name,channel:row.channel,
      ...(admin?{admin:{managers,totalMinor:row.total_minor,finalPriceMinor:row.final_price_minor,
        payment:row.payment,partsMinor:row.parts_minor,workReport:row.work_report,delivery:row.delivery}}:{})})
  }
  if(req.method!=='POST')throw new RequestDenied(405,'sale_method','Use GET or POST.')
  const input=form.parse(await req.json())
  if(!admin&&(input.action!=='close'||input.totalMinor!==undefined))throw deny()
  if(row.revision!==input.leadRevision||row.result_revision!==input.resultRevision)throw conflict()
  await a.validate?.(db)
  if(input.action==='credit'){
    if(row.manager_id||!['credit','future'].includes(state))throw conflict()
    const at=new Date().toISOString()
    const [saved]=await db.batch([
      db.prepare(`INSERT INTO lg_sales_bookings(workspace_id,lead_id,project_id,manager_id,manager_name,recorded_by,basis,recorded_at)
        SELECT l.workspace_id,l.id,l.project_id,m.user_id,m.name,?,'admin',?
        FROM lg_leads l JOIN lg_members m ON ${managerGrant} ${resultJoin}
        WHERE l.workspace_id=? AND l.id=? AND l.revision=? AND coalesce(r.revision,0)=? AND m.user_id=? AND ${guard.sql}
          AND ${eligible} AND NOT EXISTS(SELECT 1 FROM lg_sold_orders s WHERE s.workspace_id=l.workspace_id AND s.lead_id=l.id)
        ON CONFLICT(workspace_id,lead_id) DO NOTHING`).bind(a.userId,at,w,id,row.revision,row.result_revision,input.managerId,...guard.values),
      db.prepare(`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at)
        SELECT 'sale-booking-'||lead_id,workspace_id,lead_id,'appointment.credited',json_object('manager',manager_name),?,?
        FROM lg_sales_bookings WHERE workspace_id=? AND lead_id=? AND recorded_at=? AND recorded_by=? ON CONFLICT DO NOTHING`)
        .bind(a.userId,at,w,id,at,a.userId)
    ])
    if(!saved.meta.changes)throw conflict()
    return reply({credited:true})
  }
  await commitSale(db,row,{id:a.userId,name:a.label||'CRM',guard,channel:'crm'},
    {...blankReport,totalMinor:input.totalMinor??null},input.action==='price')
  return reply({sold:true})
}
