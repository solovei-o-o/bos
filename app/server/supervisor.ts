import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

export const supervisorLeadsPath = '/api/leadgen/supervisor/leads';
const pageSize = 50;
const missing = () => new RequestDenied(404, 'supervisor_not_found', 'This resource is unavailable.');
const invalid = () => new RequestDenied(422, 'supervisor_query_invalid', 'Check the search, project or page.');

export async function handleSupervisor(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if ((actor.appRole !== 'supervisor' && actor.appRole !== 'shift_lead') || actor.role !== 'supervisor' || !actor.membershipId || request.method !== 'GET') {
    throw new RequestDenied(403, 'supervisor_read_only', 'This account cannot access this resource.');
  }
  const url = new URL(request.url);
  const isList = url.pathname === supervisorLeadsPath;
  const detail = /^\/api\/leadgen\/supervisor\/leads\/([^/]+)\/comments$/.exec(url.pathname);
  if (!isList && !detail) throw missing();
  const page = Number(url.searchParams.get('page') ?? 1);
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset)) throw invalid();
  const fence = membershipFence(actor);
  const scope = `p.workspace_id=? AND p.id IN (SELECT value FROM json_each(?)) AND ${fence.sql}`;
  const values = [actor.workspaceId, JSON.stringify(actor.projectIds), ...fence.values];
  const projectJoin = 'JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id';

  if (detail) {
    let leadId: string;
    try { leadId = decodeURIComponent(detail[1]); } catch { throw missing(); }
    const [lead, notes] = await db.batch([
      db.prepare(`SELECT 1 FROM lg_leads l ${projectJoin} WHERE ${scope} AND l.id=?`).bind(...values, leadId),
      db.prepare(`SELECT c.id,c.body,c.author_name AS authorName,c.created_at AS createdAt
        FROM lg_lead_comments c JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id
        ${projectJoin} WHERE ${scope} AND l.id=?
        ORDER BY c.created_at DESC,c.id DESC LIMIT ? OFFSET ?`).bind(...values, leadId, pageSize + 1, offset),
    ]);
    await actor.validate(db);
    if (!lead.results.length) throw missing();
    return Response.json({ comments: notes.results.slice(0, pageSize), page, hasMore: notes.results.length > pageSize }, { headers: privateHeaders });
  }

  const projectId = url.searchParams.get('projectId') || null;
  const search = (url.searchParams.get('search') ?? '').trim();
  if (search.length > 200 || (projectId && projectId.length > 160)) throw invalid();
  if (projectId && !actor.projectIds.includes(projectId)) throw missing();
  if(url.searchParams.get('summary')==='1'){
    if(url.searchParams.size!==1) throw invalid();
    const cutoff=new Date(Date.now()-7*86400000).toISOString();
    const rows=await db.prepare(`SELECT p.id,p.name,count(l.id) AS received,
      count(CASE WHEN l.quality_status='valid' AND l.confirmation_status='confirmed' THEN 1 END) AS confirmed,
      count(CASE WHEN l.quality_status='valid' AND l.confirmation_status='callback' THEN 1 END) AS callbacks
      FROM lg_projects p LEFT JOIN lg_leads l ON l.workspace_id=p.workspace_id AND l.project_id=p.id
        AND l.is_test=0 AND l.created_at>=?
      WHERE ${scope} GROUP BY p.id,p.name ORDER BY received DESC,p.name,p.id`).bind(cutoff,...values).all();
    await actor.validate(db);
    return Response.json({projects:rows.results},{headers:privateHeaders});
  }
  const [projects, leads] = await db.batch([
    db.prepare(`SELECT p.id,p.name FROM lg_projects p WHERE ${scope} ORDER BY p.name COLLATE NOCASE,p.id`).bind(...values),
    db.prepare(`SELECT l.id,l.first_name AS firstName,l.last_name AS lastName,p.id AS projectId,p.name AS projectName,
        l.confirmation_status AS confirmationStatus,l.created_at AS createdAt,
        CASE WHEN l.quality_reason='review_required' THEN 'review_required'
          WHEN l.duplicate_of IS NOT NULL OR l.quality_status='duplicate' THEN 'duplicate'
          WHEN l.consent_allowed=0 AND (json_type(l.consent_json,'$.allowed')='false' OR json_extract(l.consent_json,'$.withdrawnAt') IS NOT NULL) THEN 'consent_withdrawn'
          WHEN coalesce(json_extract(l.consent_json,'$.allowed'),0)<>1 AND NOT (
            json_type(l.consent_json)='null' AND l.facebook_form_id IS NOT NULL AND l.quality_status='valid' AND l.is_test=0) THEN 'no_consent'
          WHEN l.quality_status<>'valid' THEN coalesce(l.quality_reason,l.quality_status)
          ELSE l.confirmation_status END AS displayStatus,
        (SELECT m.name FROM lg_members m WHERE m.workspace_id=l.workspace_id AND
          (m.user_id=l.operator_id OR (m.user_id IS NULL AND 'member/'||m.id=l.operator_id)) LIMIT 1) AS operatorName,
        COALESCE(d.outcome,NULLIF(s.meeting,'unknown'),d.state) AS salesStatus,
        (SELECT COUNT(*) FROM lg_lead_comments c WHERE c.workspace_id=l.workspace_id AND c.lead_id=l.id) AS commentCount
      FROM lg_leads l ${projectJoin} LEFT JOIN lg_sales_results s ON s.workspace_id=l.workspace_id AND s.lead_id=l.id
      LEFT JOIN lg_deliveries d ON d.workspace_id=l.workspace_id AND d.id=(SELECT latest.id FROM lg_deliveries latest
        WHERE latest.workspace_id=l.workspace_id AND latest.lead_id=l.id ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1)
      WHERE ${scope} AND (? IS NULL OR p.id=?) AND instr(lower(l.first_name||' '||l.last_name),lower(?))>0
      ORDER BY l.created_at DESC,l.id DESC LIMIT ? OFFSET ?`).bind(...values, projectId, projectId, search, pageSize + 1, offset),
  ]);
  await actor.validate(db);
  return Response.json({ projects: projects.results, leads: leads.results.slice(0, pageSize), page, hasMore: leads.results.length > pageSize }, { headers: privateHeaders });
}
