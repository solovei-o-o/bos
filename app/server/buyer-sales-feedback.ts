import { z } from 'zod';
import type { ResolvedSiteActor } from './accounts.ts';
import { buyerCampaignScope, buyerReportScope, resolveBuyerCabinet } from './buyer-cabinets.ts';
import { leadStatus } from './buying.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

const period = z.enum(['1', '7', '14', '30', '90']);
const day = 86_400_000;

export async function readSalesFeedback(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if (request.method !== 'GET') return new Response(null, {status: 405, headers: {...privateHeaders, Allow: 'GET'}});
  const buyer = await resolveBuyerCabinet(request, db, actor);
  const params = new URL(request.url).searchParams;
  const days = period.safeParse(params.get('days') ?? '30');
  const campaignId = params.get('campaignId');
  if (!days.success || params.getAll('days').length > 1 || params.getAll('campaignId').length > 1 ||
      (campaignId !== null && !z.uuid().safeParse(campaignId).success)) {
    throw new RequestDenied(400, 'feedback_filter', 'Invalid campaign or date range.');
  }
  const midnight = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const from = new Date(midnight - (Number(days.data) - 1) * day).toISOString();
  const until = new Date(midnight + day).toISOString();
  const sources = buyerReportScope(buyer);
  const campaigns = buyerCampaignScope(buyer);
  const scope = `${sources.sql},
    campaigns AS (SELECT c.id,c.source_id,c.name FROM lg_garage_campaigns c WHERE ${campaigns.sql}),
    leads AS (SELECT l.id,l.workspace_id,l.created_at,a.projectId,a.project,${leadStatus} AS status,
        c.id AS campaignId,c.name AS campaign
      FROM authorized a JOIN attributed_leads l ON l.workspace_id=a.workspaceId AND l.project_id=a.projectId
        AND l.reportSourceId=a.id AND l.is_test=0
      LEFT JOIN lg_garage_campaign_leads x ON x.workspace_id=l.workspace_id AND x.lead_id=l.id
      LEFT JOIN campaigns c ON c.id=x.campaign_id AND c.source_id=l.source_id
      ${campaignId ? 'WHERE c.id=?' : ''})`;
  const args = [...sources.values, ...campaigns.values, ...(campaignId ? [campaignId] : [])];
  // Period totals describe the current disposition of the submitted cohort. The feed
  // uses actual sales events and can include a callback on an older submission.
  const projectFilter = campaignId ? 'WHERE s.id IN (SELECT source_id FROM campaigns WHERE id=?)' : '';
  const projected = await db.batch([
    db.prepare(`${scope}, projects AS (SELECT DISTINCT s.projectId,s.project FROM authorized s ${projectFilter})
      SELECT p.projectId,p.project,count(l.id) AS submitted,
        count(CASE WHEN l.status='sold' THEN 1 END) AS sold,
        count(CASE WHEN l.status='confirmed' THEN 1 END) AS confirmed,
        count(CASE WHEN l.status='callback' THEN 1 END) AS callback,
        count(CASE WHEN l.status='no_answer' THEN 1 END) AS noAnswer,
        count(CASE WHEN l.status='rejected' THEN 1 END) AS rejected,
        count(CASE WHEN l.status='contacting' THEN 1 END) AS working,
        count(CASE WHEN l.status IN ('new','pending','not_started') THEN 1 END) AS newLeads
      FROM projects p LEFT JOIN leads l ON l.projectId=p.projectId AND l.created_at>=? AND l.created_at<?
      GROUP BY p.projectId,p.project ORDER BY p.project,p.projectId`)
      .bind(...args, ...(campaignId ? [campaignId] : []), from, until),
    db.prepare(`${scope}
      SELECT e.id AS eventId,l.id AS leadId,l.project,l.campaignId,l.campaign,
        CASE WHEN e.type='lead.sold' THEN 'sold' ELSE json_extract(e.data_json,'$.status') END AS status,e.occurred_at AS at
      FROM leads l JOIN lg_events e ON e.workspace_id=l.workspace_id AND e.lead_id=l.id
      WHERE e.occurred_at>=? AND e.occurred_at<?
        AND ((e.type='lead.sold' AND l.status='sold') OR (e.type='lead.qualify' AND
          json_extract(e.data_json,'$.status') IN ('contacting','callback','no_answer','rejected','confirmed')))
      ORDER BY e.occurred_at DESC,e.id DESC LIMIT 25`).bind(...args, from, until),
  ]);
  await actor.validate(db);
  if (campaignId && !projected[0].results.length) throw new RequestDenied(404, 'campaign_unavailable', 'Campaign unavailable.');
  return Response.json({
    startDate: from.slice(0, 10), endDate: new Date(midnight).toISOString().slice(0, 10),
    projects: projected[0].results, recent: projected[1].results,
  }, {headers: privateHeaders});
}
