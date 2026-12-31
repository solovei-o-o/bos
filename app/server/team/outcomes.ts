import {dayOffset,kyivDay} from '../../lib/team.ts'
import {crmProjects} from '../../lib/team-roles.ts'
import {garageWindows,garageZone} from '../../lib/garage-visit.ts'
import {buyerReportScopeFromSources,buyerSources,resolveBuyerCabinet} from '../buyer-cabinets.ts'
import {leadScope} from '../leadgen.ts'
import {manualContactSql} from '../manual-contact.ts'
import {conflict,forbidden,type Team} from './access.ts'
import {midnight} from './expedition.ts'
import {advertisingChannels} from './navigation.ts'

// The same grants and attribution rules as the tracker, including legacy Meta
// forms. Union sources first: two grants for one lead must still count once.
export async function grantedSources(t:Team) {
  const channels=await advertisingChannels(t)
  const scopes=await Promise.all([...channels,''].map(async channel=>{
    const req=new Request('https://workspace.invalid/'+(channel?'?channel='+encodeURIComponent(channel):''))
    return buyerSources(await resolveBuyerCabinet(req,t.db,t.actor))
  }))
  const sources={sql:scopes.map(s=>s.sql).join(' UNION '),values:scopes.flatMap(s=>s.values)}
  return {sources,channels}
}

export async function buyingProjects(t:Team){
  if(t.full)return Object.values(crmProjects)
  if(!t.buyer)return []
  const {sources}=await grantedSources(t)
  const query=t.db.prepare(`SELECT DISTINCT projectId FROM (${sources.sql}) ORDER BY projectId`).bind(...sources.values)
  const projects=async()=>(await query.all<{projectId:string}>()).results.map(v=>v.projectId)
  const result=await projects()
  t.endChecks.add(async()=>{if(JSON.stringify(await projects())!==JSON.stringify(result))throw conflict()})
  return result
}

export async function buyingScope(t:Team,project:string=crmProjects.garage) {
  const {sources,channels}=await grantedSources(t)
  const grants=async()=>JSON.stringify((await t.db.prepare(
    `SELECT DISTINCT id FROM (${sources.sql}) WHERE projectId=? ORDER BY id`)
    .bind(...sources.values,project).all<{id:string}>()).results)
  const snapshot=await grants()
  if(snapshot==='[]')return null
  t.endChecks.add(async()=>{if(await grants()!==snapshot)throw conflict()})
  const scope=buyerReportScopeFromSources(sources,channels.includes('meta'),t.actor)
  return {sql:`l.id IN (${scope.sql} SELECT id FROM attributed_leads WHERE project_id=?)`,
    args:[...scope.values,project]}
}
// The intake cohort is a Kyiv week. A customer appointment is always a
// Los Angeles wall-clock window. Never copy free-form answers to the queue.
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:garageZone,year:'numeric',month:'2-digit',
  day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const slots=JSON.stringify(garageWindows.map(({start,end})=>({start,end})))
type Visit={id:string;day:string|null;start:string|null;end:string|null;stage:'now'|'today'|'future'|'elapsed'|'unknown'}
const priority=`rank,CASE WHEN rank=3 THEN day END DESC,day,slot,id`
type Counts={review:string|null;localDay:string;live:number;later:number;elapsed:number;future:number;received:number;qualified:number;booked:number;finished:number;previous:number;handoff:number;callbacks:number;
  pending:number;nextOrder:string|null;nextCallback:string|null}

// Acquisition is a cohort by lead.created_at. Fulfilment is a separate series
// by job.completed_at and can contain customers acquired in earlier weeks.
// lg_field_jobs_lead is unique on (workspace_id,lead_id); no visit, event,
// budget or click is ever counted as a completed technician callout.
export async function salesPulse(t:Team,at=new Date(),offset?:number){
  // Do not derive vertical-specific outcomes from a different company’s projects.
  if (!t.actor.projectIds.includes(crmProjects.garage))return null

  const forDesk=offset!==undefined
  const canAct=t.full||t.position==='garage'&&t.actor.appRole==='manager'
  const buyer=!t.full&&t.buyer
  const from=dayOffset(kyivDay(at),-6)
  if(!canAct&&!buyer&&t.position!=='finance'&&!(t.position==='garage'&&t.actor.appRole==='sales_head'))return null
  const scope=buyer?await buyingScope(t):leadScope(t.actor)
  if(!scope)return null
  const [localDay,localTime]=clock.format(at).split(' ')
  const sql=`WITH bounds AS (SELECT ? AS prior,? AS start,? AS finish,? AS la_day,? AS la_time),
    flow AS (
      SELECT l.id,l.created_at,l.callback_at,l.created_at>=start AS fresh,
        json_extract(l.answers_json,'$.garage_service_visit.date') AS visit_day,
        json_extract(l.answers_json,'$.garage_service_visit.window') AS visit_slot,
        l.confirmation_status='confirmed' AS qualified,
        l.confirmation_status='confirmed'
          AND length(json_extract(l.answers_json,'$.garage_service_visit.date'))=10
          AND length(trim(json_extract(l.answers_json,'$.garage_service_visit.window')))>0 AS booked,
        l.confirmation_status='callback' AND l.callback_at<=finish AS due,
        j.id IS NULL AS unassigned,j.status IN ('assigned','in_progress') AS pending,
        j.status='completed' AND length(trim(j.report))>0
          AND j.completed_at>=prior AND j.completed_at<=finish AS closed,
        j.completed_at>=start AS currentPeriod,
        ${manualContactSql('l')} AS permitted
      FROM bounds,lg_leads l LEFT JOIN lg_field_jobs j ON j.workspace_id=l.workspace_id
        AND j.project_id=l.project_id AND j.lead_id=l.id
      WHERE l.workspace_id=? AND l.project_id=? AND l.created_at<=finish
        AND (l.created_at>=start OR j.completed_at>=prior)
        AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL AND (${scope.sql})
    ), agenda AS (
      SELECT f.id,f.visit_day day,f.visit_slot slot,json_extract(s.value,'$.end') ends,
        CASE
          WHEN s.value IS NULL OR date(f.visit_day,'+0 days') IS NOT f.visit_day
            OR f.visit_day NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' THEN 4
          WHEN f.visit_day>la_day THEN 2
          WHEN f.visit_day<la_day OR json_extract(s.value,'$.end')<=la_time THEN 3
          WHEN f.visit_slot<=la_time THEN 0 ELSE 1
        END AS rank
      FROM flow f CROSS JOIN bounds LEFT JOIN json_each(?) s ON json_extract(s.value,'$.start')=f.visit_slot
      WHERE f.fresh AND f.booked AND f.unassigned AND f.permitted
    )
    SELECT (SELECT la_day FROM bounds) localDay,
      (SELECT count(*) FROM agenda WHERE rank=0) live,
      (SELECT count(*) FROM agenda WHERE rank=1) later,
      (SELECT count(*) FROM agenda WHERE rank=2) future,
      (SELECT count(*) FROM agenda WHERE rank=3) elapsed,
      ${canAct&&forDesk?`(SELECT json_group_array(json_object('id',id,'day',CASE WHEN rank<4 THEN day END,
        'start',CASE WHEN rank<4 THEN slot END,'end',CASE WHEN rank<4 THEN ends END,
        'stage',CASE rank WHEN 0 THEN 'now' WHEN 1 THEN 'today' WHEN 2 THEN 'future' WHEN 3 THEN 'elapsed' ELSE 'unknown' END))
        FROM (SELECT * FROM agenda ORDER BY ${priority} LIMIT 12 OFFSET ?))`:'NULL'} AS review,
      count(*) FILTER(WHERE fresh) AS received,count(*) FILTER(WHERE fresh AND qualified) AS qualified,
      count(*) FILTER(WHERE fresh AND booked) AS booked,
      count(*) FILTER(WHERE closed AND currentPeriod) AS finished,
      count(*) FILTER(WHERE closed AND NOT currentPeriod) AS previous,
      count(*) FILTER(WHERE fresh AND pending) AS pending,
      count(*) FILTER(WHERE fresh AND booked AND unassigned AND permitted) AS handoff,
      count(*) FILTER(WHERE fresh AND due AND permitted) AS callbacks,
      ${canAct?`(SELECT id FROM agenda ORDER BY ${priority} LIMIT 1)`:'NULL'} AS nextOrder,
      ${canAct?`(SELECT id FROM flow WHERE fresh AND due AND permitted ORDER BY callback_at,id LIMIT 1)`:'NULL'} AS nextCallback
    FROM flow`
  const row=await t.db.prepare(sql).bind(midnight(dayOffset(from,-7)),midnight(from),at.toISOString(),localDay,localTime,
    t.workspace,crmProjects.garage,...scope.args,slots,...(canAct&&forDesk?[offset]:[])).first<Counts>()
  if(!row)return null
  const {nextOrder,nextCallback,review,localDay:day,live,later,elapsed,future,...counts}=row
  const link=(id:string|null)=>canAct&&id?(t.full?'/admin':'/manager')+'?tab=leads&lead='+encodeURIComponent(id):null
  const windows={day,live,later,elapsed,future,unknown:counts.handoff-live-later-elapsed-future}
  // A link is for an authorised employee only. The MCP summary below
  // the API boundary contains counts, never this array or raw answers.
  const agenda=forDesk&&canAct&&review?(JSON.parse(review) as Visit[]).map(({id,...v})=>({...v,href:link(id)!})):null
  return {...counts,windows,agenda,from,through:kyivDay(at),scope:buyer?'sources' as const:t.full||t.position==='finance'?'workspace' as const:'project' as const,
    order:link(nextOrder),callback:link(nextCallback)}
}
export type SalesPulse=NonNullable<Awaited<ReturnType<typeof salesPulse>>>
export async function outcomes(req:Request,t:Team){
  if(req.method!=='GET')throw forbidden()
  const pulse=await salesPulse(t)
  if(!pulse)throw forbidden()
  return pulse
}
