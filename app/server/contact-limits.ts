import {aduPartnerDesk} from '../lib/adu-partner.ts'
import {garagePhoneDesk} from './garage-phone-routing.ts'
import {civilCalendar} from '../lib/civil-calendar.ts'
import {RequestDenied} from './identity.ts'

const fortnight=14*86_400_000
type Recipient={zone:string;number:string;projectId?:string}
const standardAttempts=6
export const garagePrimaryAttempts=6
export const deskAttempts=8
export const dailyAttempts=2

// Both California desks count the same recipient across carriers. On Garage,
// VoiceMOM debits use shared capacity but never count as a Telnyx attempt.
function primaryWindow(projectId:Recipient['projectId']){
  if(projectId===garagePhoneDesk)return `min(${deskAttempts},${garagePrimaryAttempts}+mom14)`
  return String(projectId===aduPartnerDesk?deskAttempts:standardAttempts)
}

const backupAttempts=`FROM lg_leads x CROSS JOIN lg_calls a INDEXED BY lg_calls_idempotency
    WHERE x.workspace_id=? AND x.phone=? AND x.is_test=0 AND a.workspace_id=x.workspace_id AND a.lead_id=x.id
      AND a.request_id LIKE 'phone:%' AND a.occurred_at>=?`

export type RetryEvidence={
  reason:'voicemail'|'day'|'fortnight'|null
  attemptsToday:number;attempts14:number;voicemailDays:number
  dayLimit:number;fortnightLimit:number;telnyx14:number;mom14:number
}

// Frequency follows the recipient across desks, agents, caller IDs and providers.
// VoiceMOM has no volume quota per extension. Count only authorized CRM attempts
// with a phone request ID, never notes, imported CDRs, incoming or practice calls.
// Use the same query for preview, dispatch, inspection and the atomic debit.
export type PendingAttempt={operator:string;lead:string;request:string}
export function retryBudget(workspace:string,target:Recipient,now:Date,pending?:PendingAttempt) {
  const day=civilCalendar(target.zone,()=>new RequestDenied(409,'telnyx_contact_timezone','Verify the service timezone before calling.'))
  const contactDay=day.date(now.getTime())
  const since=new Date(now.getTime()-fortnight).toISOString()
  const start=day.boundary(contactDay),end=day.boundary(contactDay,1)
  const values=[start,end,workspace,target.number,since,start,end,workspace,target.number,since]
  // An idempotent retry at the last permitted slot must see the pre-debit
  // budget. The INSERT's unique key and the payload, expiry and role checks
  // still have to match. Never exclude another user's or another lead's call.
  if(pending)values.push(pending.operator,pending.lead,pending.request)
  const sql=`WITH primary_calls AS (
    SELECT count(*) telnyx14,count(*) FILTER(WHERE d.started_at>=? AND d.started_at<?) telnyxToday,
      count(DISTINCT CASE WHEN c.voicemail=1 THEN d.contact_day END) voicemailDays
    FROM lg_telnyx_consumed d LEFT JOIN lg_telnyx_calls c ON c.workspace_id=d.workspace_id AND c.id=d.call_id
    WHERE d.workspace_id=? AND d.destination=? AND d.started_at>=?
  ), backup_calls AS (
    SELECT count(*) mom14,count(*) FILTER(WHERE a.occurred_at>=? AND a.occurred_at<?) momToday
    ${backupAttempts}${pending?' AND NOT (a.operator_id IS ? AND a.lead_id=? AND a.request_id=?)':''}
  ), policy AS (
    SELECT telnyx14,mom14,voicemailDays,telnyxToday+momToday attemptsToday,telnyx14+mom14 attempts14,
      ${dailyAttempts} dayLimit,${primaryWindow(target.projectId)} fortnightLimit FROM primary_calls CROSS JOIN backup_calls
  )
  SELECT *,CASE WHEN voicemailDays>=2 THEN 'voicemail' WHEN attemptsToday>=dayLimit THEN 'day'
    WHEN attempts14>=fortnightLimit THEN 'fortnight' END AS reason FROM policy`
  return {sql,values,contactDay}
}

// At the shared maximum, the eighth most recent debit must expire. Garage
// may reach its primary ceiling earlier. In that case an older VoiceMOM debit
// expiring cannot free a Telnyx attempt. Both windows include the boundary.
export async function ordinaryReview(db:D1Database,w:string,target:Recipient,now:Date){
  const since=new Date(now.getTime()-fortnight).toISOString()
  const garage=target.projectId===garagePhoneDesk
  const limit=garage||target.projectId===aduPartnerDesk?deskAttempts:standardAttempts
  const shared=`SELECT started_at FROM attempts ORDER BY started_at DESC LIMIT 1 OFFSET ${limit-1}`
  const primary=`SELECT started_at FROM attempts WHERE telnyx=1 ORDER BY started_at DESC LIMIT 1 OFFSET ${garagePrimaryAttempts-1}`
  const when=await db.prepare(`WITH attempts AS (
    SELECT started_at,1 telnyx FROM lg_telnyx_consumed WHERE workspace_id=? AND destination=? AND started_at>=?
    UNION ALL SELECT a.occurred_at,0 ${backupAttempts}
  ) SELECT ${garage?`coalesce((${shared}),(${primary}))`:`(${shared})`} AS started_at`)
    .bind(w,target.number,since,w,target.number,since).first<string>('started_at')
  return when?Date.parse(when)+fortnight+1:undefined
}
