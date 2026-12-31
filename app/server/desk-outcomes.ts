import {aduPartnerDesk} from '../lib/adu-partner.ts'
import {garageDesk} from '../lib/garage-visit.ts'
import {readAreas} from './adu-territory-map.ts'
import {deskSearch} from './desk-search.ts'
import {manualContactSql,noContactWithdrawal} from './manual-contact.ts'

export const numberOffset=100000
export const trackedDesks=`('${aduPartnerDesk}','${garageDesk}')`
export const customerNumberSql=`(SELECT n.number+${numberOffset} FROM lg_customer_numbers n
  WHERE n.workspace_id=l.workspace_id AND n.contact_id=l.contact_id)`

// IDs belong to a contact, not to one lead or assignment. SQLite allocates
// keys inside the same transaction as intake. Existing people are numbered in
// small batches, including on first view of an authorised page.
export function numberNewCustomer(db:D1Database,w:string,leadId:string){
  return db.prepare(`INSERT INTO lg_customer_numbers(workspace_id,contact_id)
    SELECT l.workspace_id,l.contact_id FROM lg_leads l
    WHERE l.workspace_id=? AND l.id=? AND l.contact_id IS NOT NULL AND ${customerNumberSql} IS NULL
    ON CONFLICT(workspace_id,contact_id) DO NOTHING`).bind(w,leadId)
}

export async function numberExistingCustomers(db:D1Database,w:string){
  return db.batch([
    db.prepare(`INSERT INTO lg_customer_numbers(workspace_id,contact_id)
      SELECT c.workspace_id,c.id FROM lg_contacts c WHERE c.workspace_id=?
        AND NOT EXISTS(SELECT 1 FROM lg_customer_numbers n WHERE n.workspace_id=c.workspace_id AND n.contact_id=c.id)
      ORDER BY c.id LIMIT 128 ON CONFLICT(workspace_id,contact_id) DO NOTHING`).bind(w),
    db.prepare(`DELETE FROM lg_sale_prompts WHERE id IN (SELECT id FROM lg_sale_prompts
      WHERE expires_at<=? AND workspace_id=? ORDER BY expires_at LIMIT 128)`).bind(new Date().toISOString(),w)
  ])
}

export async function ensureDeskNumbers(db:D1Database,w:string,rows:Record<string,unknown>[],key='customer_number'){
  const pending=rows.filter(row=>!row[key]&&row.contact_id)
  if(!pending.length)return
  const ids=JSON.stringify([...new Set(pending.map(r=>r.contact_id))])
  const [,numbers]=await db.batch<Record<string,unknown>>([
    db.prepare(`INSERT INTO lg_customer_numbers(workspace_id,contact_id)
      SELECT workspace_id,id FROM lg_contacts WHERE workspace_id=? AND id IN(SELECT value FROM json_each(?))
      ORDER BY created_at,id ON CONFLICT(workspace_id,contact_id) DO NOTHING`).bind(w,ids),
    db.prepare(`SELECT contact_id,number+${numberOffset} AS value FROM lg_customer_numbers
      WHERE workspace_id=? AND contact_id IN(SELECT value FROM json_each(?))`).bind(w,ids)
  ])
  const map=new Map(numbers.results.map(n=>[n.contact_id,n.value]))
  for(const row of pending)row[key]=map.get(row.contact_id)
}

export function leadSearch(fields:string[],search:string) {
  const match=/^#?([1-9]\d{5,13})$/.exec(search)
  const plain=deskSearch(fields,search)
  if(!match)return plain
  const exact=`l.contact_id=(SELECT n.contact_id FROM lg_customer_numbers n
    WHERE n.workspace_id=l.workspace_id AND n.number=?)`
  const id=Number(match[1])-numberOffset
  return search.startsWith('#')?{sql:exact,values:[id]}:
    {sql:`(${exact} OR ${plain.sql})`,values:[id,...plain.values]}
}

export const joins=` LEFT JOIN lg_sales_bookings book ON book.workspace_id=l.workspace_id
  AND book.project_id=l.project_id AND book.lead_id=l.id
  LEFT JOIN lg_sold_orders sold ON sold.workspace_id=l.workspace_id
  AND sold.project_id=l.project_id AND sold.lead_id=l.id `

export const displayColumns=`${customerNumberSql} AS customer_number,
  book.manager_name AS booked_by,sold.sold_at,sold.manager_name AS credited_to`

// Repeated No Answer events and edits to unrelated fields must not restart the
// clock. A later positive contact, callback or status change ends this streak.
const lastChange=`coalesce((SELECT max(e.occurred_at) FROM lg_events e
  WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.type='lead.qualify'
  AND json_type(e.data_json,'$.status')='text' AND json_extract(e.data_json,'$.status')<>'no_answer'),'')`
// A provider's connected flag includes voicemail. Only a manual Connected
// entry or an explicitly verified human call should break a no-answer run.
const lastConversation=`max(coalesce((SELECT max(c.offered_at) FROM lg_telnyx_calls c
  WHERE c.workspace_id=l.workspace_id AND c.project_id=l.project_id AND c.lead_id=l.id
  AND c.human_confirmed=1),''),coalesce((SELECT max(strftime('%Y-%m-%dT%H:%M:%fZ',h.occurred_at))
    FROM lg_calls h WHERE h.workspace_id=l.workspace_id AND h.lead_id=l.id AND h.outcome='connected'
    AND h.request_id NOT LIKE 'telnyx:%' AND h.request_id NOT LIKE 'phone:%'),''))`
export const coldSql=`CASE WHEN l.confirmation_status='no_answer' AND l.is_test=0
  AND l.project_id IN ${trackedDesks} AND l.callback_at IS NULL AND sold.lead_id IS NULL
  AND l.quality_reason IS NOT 'review_required' AND ${manualContactSql('l')} AND ${noContactWithdrawal('l')}
  AND NOT EXISTS(SELECT 1 FROM lg_sales_results r WHERE r.workspace_id=l.workspace_id
    AND r.lead_id=l.id AND r.meeting IN ('scheduled','held'))
  AND NOT EXISTS(SELECT 1 FROM lg_deliveries delivered WHERE delivered.workspace_id=l.workspace_id
    AND delivered.lead_id=l.id AND delivered.state IN ('queued','accepted','unknown'))
  THEN CASE WHEN julianday(coalesce(
    (SELECT min(e.occurred_at) FROM lg_events e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id
      AND e.type='lead.qualify' AND e.occurred_at>max(${lastChange},${lastConversation})
      AND json_extract(e.data_json,'$.status')='no_answer'),
    CASE WHEN ${lastConversation}='' AND ${lastChange}='' THEN l.updated_at END))
    <=julianday('now','-14 days') THEN 1 ELSE 0 END ELSE 0 END`

export const zipFilters=['david','moran','outside','missing','covered'] as const
export const zipOrders=['asc','desc'] as const
// A qualified property ZIP takes precedence over the incoming form ZIP the
// same way it does when previewing partner delivery. Never write back a guess.
const rawZip=`coalesce(nullif(trim(json_extract(l.answers_json,'$.property_zip')),''),trim(l.zip),'')`
export const effectiveZip=`CASE WHEN ${rawZip} GLOB '[0-9][0-9][0-9][0-9][0-9]'
  OR ${rawZip} GLOB '[0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]' THEN substr(${rawZip},1,5) ELSE '' END`
export function zipOrdering(field:string,sort?:'asc'|'desc'){
  return sort?`(${field}='') ASC,${field} ${sort==='asc'?'ASC':'DESC'},`:''
}

export async function zipCoverage(db:D1Database,w:string,filter?:typeof zipFilters[number]){
  // One snapshot for filtering and display. Never expose the list of ZIPs.
  let areas:Awaited<ReturnType<typeof readAreas>>['areas']|undefined
  try {areas=(await readAreas(db,w)).areas}
  catch(error){if(filter&&filter!=='missing')throw error}
  const index=new Map(areas?.flatMap(a=>a.zips.map(zip=>[zip,a.name] as const)))
  const selected=filter==='outside'||filter==='covered'
    ?[...index.keys()]:areas?.find(a=>a.name.toLowerCase()===filter)?.zips
  const sql=filter?`l.project_id='${aduPartnerDesk}' AND ${effectiveZip}${filter==='missing'?"=''":
    `<>'' AND ${effectiveZip} ${filter==='outside'?'NOT ':''}IN (SELECT value FROM json_each(?))`}`:'1'
  return {sql,values:filter&&filter!=='missing'?[JSON.stringify(selected??[])]:[],
    decorate:(r:Record<string,unknown>)=>{
      const zip=String(r.desk_zip||'')
      return {
        ...(r.customer_number?{customerNumber:r.customer_number}:{}),
        ...(r.booked_by?{bookedBy:r.booked_by}:{}),
        ...(r.sold_at?{soldAt:r.sold_at,creditedTo:r.credited_to}:{}),
        ...(r.cold?{cold:true}:{}),
        ...(r.project_id===aduPartnerDesk?{deskZip:zip,zipArea:!zip?'missing':
          !areas?'unavailable':index.get(zip)??'outside'}:{})
      }
    }}
}
export async function leadDeskInfo(db:D1Database,w:string,id:string){
  const r=await db.prepare(`SELECT l.contact_id,l.project_id,${displayColumns},${effectiveZip} AS desk_zip,${coldSql} AS cold
    FROM lg_leads l ${joins} WHERE l.workspace_id=? AND l.id=?`).bind(w,id).first()
  if(r)await ensureDeskNumbers(db,w,[r])
  return r?(await zipCoverage(db,w)).decorate(r):{}
}
