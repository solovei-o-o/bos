import { fullWorkspace } from '../lib/team-roles.ts';
import { z } from 'zod';
import { kyivDay } from '../lib/team.ts';
import {context} from './team/access.ts';
import {leadUpdate,type LeadUpdate} from './team/leads.ts';
import {salesPulse} from './team/outcomes.ts';
import { aduAppointmentKey } from '../lib/adu-partner.ts';
import { garageQualificationKey } from '../lib/garage-visit.ts';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { buyerReportScope, resolveBuyerCabinet } from './buyer-cabinets.ts';
import { buyingCalendar } from './buying.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

function dateRange(params: URLSearchParams) {
  const requested = z.object({from:z.iso.date().optional(),to:z.iso.date().optional(),timeZone:z.string().optional()})
    .parse({from:params.get('from')??undefined,to:params.get('to')??undefined,timeZone:params.get('timeZone')??undefined});
  const timeZone = requested.timeZone ?? 'America/Los_Angeles';
  const calendar = buyingCalendar(timeZone), today = calendar.date(Date.now());
  const from = requested.from ?? today, to = requested.to ?? from;
  if (from>to || to>today) throw new RequestDenied(422,'traffic_dates','Choose a date range through today.');
  return {from,to,timeZone,start:calendar.boundary(from),end:calendar.boundary(to,1)};
}

export async function readTrafficIntake(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  const params = new URL(request.url).searchParams;
  const buyer = await resolveBuyerCabinet(request,db,actor);
  const {sql,values} = buyerReportScope(buyer);
  const {from,to,timeZone,start,end} = dateRange(params);
  const projectId = params.get('projectId');
  const {results} = await db.prepare(`${sql}
    SELECT a.id AS sourceId,a.name,a.projectId,a.project,a.active,
      i.last_event_at AS lastEventAt,i.last_success_at AS lastSuccessAt,i.last_error_at AS lastErrorAt,i.last_error_code AS lastErrorCode,
      (SELECT count(*) FROM attributed_leads l WHERE l.workspace_id=a.workspaceId AND l.project_id=a.projectId
        AND l.reportSourceId=a.id AND l.is_test=0 AND l.created_at>=? AND l.created_at<?) AS received,
      (SELECT max(l.created_at) FROM attributed_leads l WHERE l.workspace_id=a.workspaceId AND l.project_id=a.projectId
        AND l.reportSourceId=a.id AND l.is_test=0) AS lastReceivedAt
    FROM authorized a LEFT JOIN lg_traffic_intake_status i ON i.workspace_id=a.workspaceId AND i.source_id=a.id
    WHERE (? IS NULL OR a.projectId=?) ORDER BY a.project,a.name`)
    .bind(...values,start,end,projectId,projectId).all<{received:number}>();
  await actor.validate(db);
  return Response.json({from,to,timeZone,observedAt:new Date().toISOString(),
    received:results.reduce((sum,row)=>sum+row.received,0),sources:results},{headers:privateHeaders});
}

// Only expose anonymous totals. The role-aware assistant and the Mac must
// use the same clock, status buckets, duplicate filter and completion rule.
async function currentPulse(db:D1Database,actor:ResolvedSiteActor,at:Date) {
  const t=await context(db,actor);
  const [garage,adu,sales]=await Promise.all([leadUpdate(t,'garage',at),leadUpdate(t,'adu',at),salesPulse(t,at)]);
  await t.validate();
  if(!garage||!adu||!sales)return;
  const intake=({days,expected,delta,aim}:LeadUpdate)=>({days,expected,delta,aim});
  const {from,through,finished,previous,booked,handoff,callbacks,pending}=sales;
  return {garage:intake(garage),adu:intake(adu),sales:{from,through,finished,previous,booked,handoff,callbacks,pending}};
}

export async function readOwnerTraffic(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if (!fullWorkspace(actor)) throw new RequestDenied(403,'owner_required','Owner access required.');
  await actor.validate(db);
  const {from,to,timeZone,start,end} = dateRange(new URL(request.url).searchParams);
  const fence = membershipFence(actor);
  const at=new Date();
  const [desks, sources, sent] = await db.batch<Record<string,string|number|null>>([
    db.prepare(`WITH lead_counts AS (
      SELECT project_id,count(*) AS received,sum(confirmation_status='confirmed') AS qualified,
        sum(confirmation_status='confirmed' AND json_type(answers_json,'$.${aduAppointmentKey}')='text') AS appointments,
        sum(confirmation_status='confirmed' AND json_type(answers_json,'$.${garageQualificationKey}.date')='text'
          AND length(json_extract(answers_json,'$.${garageQualificationKey}.date'))=10
          AND json_type(answers_json,'$.${garageQualificationKey}.window')='text'
          AND length(trim(json_extract(answers_json,'$.${garageQualificationKey}.window')))>0) AS visits
      FROM lg_leads WHERE workspace_id=? AND is_test=0 AND created_at>=? AND created_at<? GROUP BY project_id
    ), completed AS (
      SELECT j.project_id,count(*) AS finished FROM lg_field_jobs j
        JOIN lg_leads l ON l.workspace_id=j.workspace_id AND l.project_id=j.project_id AND l.id=j.lead_id
      WHERE j.workspace_id=? AND j.completed_at>=? AND j.completed_at<? AND j.status='completed'
        AND length(trim(j.report))>0 AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL
      GROUP BY j.project_id
    ), spend AS (
      SELECT project_id,sum(amount_minor) AS amount FROM lg_spend WHERE workspace_id=? AND currency='USD'
        AND (buyer_report_day BETWEEN ? AND ? OR buyer_report_day IS NULL AND occurred_at>=? AND occurred_at<?) GROUP BY project_id
    )
    SELECT p.id,p.name,coalesce(c.received,0) AS received,coalesce(c.qualified,0) AS qualified,
      coalesce(c.appointments,0) AS appointments,coalesce(c.visits,0) AS visits,coalesce(j.finished,0) AS finished,s.amount AS spendMinor
    FROM lg_projects p LEFT JOIN lead_counts c ON c.project_id=p.id LEFT JOIN spend s ON s.project_id=p.id LEFT JOIN completed j ON j.project_id=p.id
    WHERE p.workspace_id=? AND p.active=1 AND ${fence.sql} ORDER BY p.name,p.id`)
      .bind(actor.workspaceId,start,end,actor.workspaceId,start,end,actor.workspaceId,from,to,start,end,actor.workspaceId,...fence.values),
    db.prepare(`SELECT s.id,s.name,s.project_id AS projectId,p.name AS project,s.active,
      i.last_event_at AS lastEventAt,i.last_success_at AS lastSuccessAt,i.last_error_at AS lastErrorAt,i.last_error_code AS lastErrorCode,
      (SELECT max(created_at) FROM lg_leads l WHERE l.workspace_id=s.workspace_id AND l.source_id=s.id AND is_test=0)
        AS lastReceivedAt
      FROM lg_sources s JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
      LEFT JOIN lg_traffic_intake_status i ON i.workspace_id=s.workspace_id AND i.source_id=s.id
      WHERE s.workspace_id=? AND s.active=1 AND p.active=1 AND ${fence.sql} ORDER BY p.name,s.name`)
      .bind(actor.workspaceId,...fence.values),
    db.prepare(`SELECT l.project_id AS projectId,count(DISTINCT e.lead_id) AS sent FROM lg_events e
      JOIN lg_leads l ON l.workspace_id=e.workspace_id AND l.id=e.lead_id
      WHERE e.workspace_id=? AND e.type='lead.partner-sent' AND l.is_test=0 AND e.occurred_at>=? AND e.occurred_at<?
      AND ${fence.sql} GROUP BY l.project_id`).bind(actor.workspaceId,start,end,...fence.values),
  ]);
  await actor.validate(db);
  const pulse=timeZone==='Europe/Kyiv' && from===to && kyivDay(at)===to ? await currentPulse(db,actor,at) : undefined;
  const transfers = new Map(sent.results.map(row=>[row.projectId,row.sent]));
  return Response.json({from,to,timeZone,observedAt:at.toISOString(),sources:sources.results,pulse,
    desks:desks.results.map(row=>({...row,sent:transfers.get(row.id)??0,
      cplMinor:row.spendMinor!==null && Number(row.received)>0 ? Math.round(Number(row.spendMinor)/Number(row.received)) : null}))},
  {headers:privateHeaders});
}
