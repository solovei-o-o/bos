import {fullWorkspace} from '../lib/team-roles.ts';
import { selectedCabinet } from './zapier-access.ts';
import { facebookFormName } from './meta-lead-forms.ts';
import { civilCalendar } from '../lib/civil-calendar.ts';
import {
  buyingConfirmationStatuses, buyingLeadStatuses, buyingPeriods, buyingQualityStatuses, type BuyingPeriod,
  type BuyingCampaign, type BuyingDesk, type BuyingFunnel, type BuyingLead, type BuyingLeadComments, type BuyingLeadStatus, type BuyingTask,
} from '../lib/buying.ts';
import {savedQualificationAnswers, type QualificationAnswer, type QualificationComment} from '../lib/lead-qualification.ts';
import {garageWindows, savedGarageRequest} from '../lib/garage-visit.ts';
import {aduPartnerDesk} from '../lib/adu-partner.ts'
import {effectiveZip,zipCoverage,zipOrdering,zipOrders} from './desk-outcomes.ts'
import { buyerReportScope, resolveBuyerCabinet } from './buyer-cabinets.ts';
import type { ResolvedSiteActor } from './accounts.ts';
import { personalPlanningScope, planningCatalog } from './core-planning.ts';
import { facebookQuestionnaire } from './facebook-questionnaire.ts';
import { privateHeaders, RequestDenied } from './identity.ts';
import { containsLeadContact } from './shared-lead-comments.ts';
import {aduWorkerOrderSql} from './adu-partner-handoff.ts';
import {submittedFormCommentFrom} from './leadgen.ts';

export { buyingPath } from '../lib/buying.ts';

const pageSize = 25;
const dayMs = 86400000;
const badFilter = () => new RequestDenied(400, 'buying_filter', 'Invalid buying workspace filter.');
const denied = () => new RequestDenied(403, 'buying_forbidden', 'This buying workspace is outside your access.');

function pageNumber(input: string | null) {
  if (input === null) return 1;
  if (!/^[1-9]\d{0,3}$/.test(input)) throw badFilter();
  return Number(input);
}

export function buyingCalendar(timeZone: string | null) {
  return civilCalendar(timeZone,badFilter);
}

function reportRange(today: string, days: number, period?: BuyingPeriod): BuyingDesk['range'] {
  if (period === 'all') return { start: null, end: null };
  // Do calendar arithmetic on the local date as a UTC date label, then apply the zone at each boundary.
  const date = new Date(today + 'T00:00:00Z');
  const currentDay = date.getTime();
  const range = (start: number, end: number) => ({
    start: new Date(start).toISOString().slice(0, 10), end: new Date(end).toISOString().slice(0, 10),
  });
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const monday = currentDay - ((date.getUTCDay() + 6) % 7) * dayMs;
  switch (period) {
    case 'today': return { start: today, end: today };
    case 'yesterday': return range(currentDay - dayMs, currentDay - dayMs);
    case 'this_week': return range(monday, monday + 6 * dayMs);
    case 'last_week': return range(monday - 7 * dayMs, monday - dayMs);
    case 'this_month': return range(Date.UTC(year, month, 1), Date.UTC(year, month + 1, 0));
    case 'last_month': return range(Date.UTC(year, month - 1, 1), Date.UTC(year, month, 0));
    case 'this_year': return range(Date.UTC(year, 0, 1), Date.UTC(year, 11, 31));
    case 'last_year': return range(Date.UTC(year - 1, 0, 1), Date.UTC(year - 1, 11, 31));
    default: return range(currentDay - (days - 1) * dayMs, currentDay);
  }
}

type CampaignRow = Omit<BuyingCampaign, 'metrics' | 'status'> & {
  active: number;
  received: number;
  valid: number;
  confirmed: number;
  sold: number;
  spend: number | null;
};
type LeadRow = Omit<BuyingLead, 'reference' | 'fullName'>;
type FunnelRow = Omit<BuyingFunnel, 'label'>;
type LeadFacet = Pick<BuyingLead, 'geo' | 'status'>;

const leadFunnel = `CASE
  WHEN l.facebook_form_id <> '' AND length(l.facebook_form_id) <= 30
    AND l.facebook_form_id NOT GLOB '*[^0-9]*' THEN 'form:' || l.facebook_form_id
  WHEN landing.slug IS NOT NULL THEN 'page:' || landing.slug
  ELSE 'untracked' END`;
const leadGeo = `NULLIF(${effectiveZip},'')`;
const saleExists = `(EXISTS(SELECT 1 FROM lg_sold_orders closed WHERE closed.workspace_id=l.workspace_id
  AND closed.lead_id=l.id AND closed.project_id=l.project_id) OR EXISTS(SELECT 1 FROM lg_deliveries d
  WHERE d.workspace_id=l.workspace_id AND d.lead_id=l.id AND d.outcome='sale'))`
export const leadStatus = `CASE
  WHEN ${saleExists} THEN 'sold'
  WHEN l.quality_reason='review_required' THEN 'unverified'
  WHEN l.quality_status='duplicate' OR l.duplicate_of IS NOT NULL THEN 'duplicate'
  WHEN l.consent_allowed=0 AND (json_extract(l.consent_json,'$.allowed')=0 OR json_extract(l.consent_json,'$.withdrawnAt') IS NOT NULL) THEN 'consent_withdrawn'
  WHEN coalesce(json_extract(l.consent_json,'$.allowed'),0)<>1 AND NOT (
    l.facebook_form_id IS NOT NULL AND l.quality_status='valid' AND coalesce(l.consent_json,'null')='null'
  ) THEN 'blocked'
  WHEN l.quality_status IN (${buyingQualityStatuses.map(status => `'${status}'`).join(',')}) THEN l.quality_status
  WHEN l.quality_status='valid' AND l.confirmation_status IN (${buyingConfirmationStatuses.map(status => `'${status}'`).join(',')}) THEN l.confirmation_status
  ELSE 'other' END`;
const handedOff = `j.status IN ('assigned','in_progress','completed')
  AND (j.worker_member_id IS NOT NULL OR NULLIF(trim(j.external_worker_name),'') IS NOT NULL) AND ${aduWorkerOrderSql('j')}`;
const sourceLeads = `FROM authorized a JOIN attributed_leads l ON l.workspace_id=a.workspaceId
    AND l.reportSourceId=a.id AND l.project_id=a.projectId`;
const scopedLeads = `${sourceLeads} AND l.is_test=0`;
export async function readBuyerRecordingLead(request: Request, db: D1Database, actor: ResolvedSiteActor, id: string) {
  const buyer = await resolveBuyerCabinet(request, db, actor);
  const sources = buyerReportScope(buyer);
  return db.prepare(`${sources.sql}
    SELECT l.id,l.project_id AS projectId,l.phone,l.created_at AS createdAt,l.is_test AS isTest
    ${scopedLeads} WHERE l.id=?`).bind(...sources.values, id)
    .first<{id:string; projectId:string; phone:string; createdAt:string; isTest:number}>();
}
const leadJoins = `${scopedLeads}
  LEFT JOIN lg_core_pages landing ON landing.workspace_id=l.workspace_id AND landing.project_id=l.project_id
    AND landing.id=substr(l.creative,5) AND l.creative LIKE 'cms:%'
    AND json_extract(landing.live,'$.sourceId')=l.source_id
  LEFT JOIN lg_field_jobs j ON j.workspace_id=l.workspace_id AND j.lead_id=l.id AND j.project_id=l.project_id`;

function funnelLabel(id: string) {
  if (id === 'untracked') return 'Untracked';
  const value = id.slice(id.indexOf(':') + 1);
  if (id.startsWith('form:')) return facebookFormName(value) ?? 'Form ' + value;
  return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
}

function buyerContainsContact(text: string, lead: Record<string, unknown>) {
  return containsLeadContact(text, lead) ||
    /(?:^|[^\d])(?:\+?1[\s.\-]*)?(?:\(\d{3}\)|\d{3})[\s.\-]*\d{3}[\s.\-]*\d{4}(?!\d)/.test(text) ||
    /^\s*(?:(?:full|customer|contact|first|last|property|service)\s+)?(?:name|phone(?:\s+number)?|address|e-?mail|имя|телефон|адрес)\s*[:=-]/iu.test(text) ||
    (typeof lead.email === 'string' && lead.email !== '' && text.toLowerCase().includes(lead.email.toLowerCase()));
}

function buyerCommentBody(body: string, containsContact: (text: string) => boolean) {
  return body.split(/\r?\n/).map(line => containsContact(line) ? '[Contact details hidden]' : line).join('\n');
}

function buyerComments(input: string, containsContact: (text: string) => boolean): QualificationComment[] {
  return (JSON.parse(input) as QualificationComment[]).map(comment => ({...comment, body: buyerCommentBody(comment.body, containsContact)}));
}

function contactField(key: string, label: string) {
  const words = (key + ' ' + label).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^\p{L}\p{N}]+/gu, ' ').toLowerCase();
  return /\b(?:address|phone|email|e mail|street|full name|first name|last name|customer name|contact name|garage name)\b|имя|фамилия|телефон|почта|адрес/u.test(words) || key.toLowerCase() === 'name';
}

function buyerQualificationAnswers(input: QualificationAnswer[], containsContact: (text: string) => boolean): QualificationAnswer[] {
  return input.filter(({key, label, value}) => !contactField(key, label) &&
    (typeof value !== 'string' || !containsContact(value)));
}

function formAnswers(input: string | null, containsContact: (text: string) => boolean): BuyingLeadComments['questionnaire'] {
  if (!input) return [];
  let payload: unknown;
  try { payload = JSON.parse(input); } catch { return []; }
  const questions = facebookQuestionnaire.safeParse(payload);
  if (!questions.success) return [];
  return questions.data.filter(({ question }) => !contactField('', question) && !containsContact(question)).map(({ question, answers }) => ({
    question,
    answers: answers.filter(answer => !containsContact(answer)),
  }));
}

export async function handleBuying(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if (request.method !== 'GET') {
    return Response.json({ code: 'buying_method', message: 'Use GET.' }, {
      status: 405, headers: { ...privateHeaders, Allow: 'GET' },
    });
  }
  const buyer = await resolveBuyerCabinet(request, db, actor);

  const query = new URL(request.url).searchParams;
  if ([...query.keys()].some(key => !['channel', 'buyerId', 'days', 'period', 'project', 'source', 'funnel', 'from', 'to', 'geo', 'status', 'area', 'zipSort', 'leadPage', 'taskPage', 'leadComments', 'timeZone'].includes(key))) throw badFilter();
  const days = query.get('days') ?? '7';
  if (days !== '7' && days !== '30') throw badFilter();
  const periodInput = query.get('period');
  const period = buyingPeriods.find(value => value === periodInput);
  if (periodInput !== null && !period) throw badFilter();
  const leadPage = pageNumber(query.get('leadPage'));
  const taskPage = pageNumber(query.get('taskPage'));
  const project = query.get('project') ?? '';
  if (project && !buyer.projectIds.includes(project)) throw denied();
  const source = query.get('source') ?? '';
  if (source.length>160 || query.getAll('source').length>1)throw badFilter()
  const notesFor = query.get('leadComments');
  const funnel = query.get('funnel') ?? '';
  const from = query.get('from'), to = query.get('to');
  const calendar = buyingCalendar(query.get('timeZone'));
  const leadStart = from === null ? null : calendar.boundary(from);
  const leadEnd = to === null ? null : calendar.boundary(to, 1);
  if (from !== null && to !== null && from > to) throw badFilter();
  const requestedArea=query.get('area')
  const area=(['covered','missing','outside'] as const).find(v=>v===requestedArea)
  if(requestedArea&&!area)throw badFilter()
  const sortBy=query.get('zipSort')
  const order=zipOrders.find(x=>x===sortBy)
  if(sortBy&&!order)throw badFilter()
  const geo = query.get('geo') ?? '';
  const status = query.get('status') ?? '';
  if (geo && geo !== 'unknown' && !/^\d{5}$/.test(geo)) throw badFilter();
  if (status && !buyingLeadStatuses.some(value => value === status)) throw badFilter();
  if (funnel.length > 256 || (notesFor !== null && !/^[A-Za-z0-9_:-]{1,160}$/.test(notesFor))) throw badFilter();

  const membership = buyer.fence;
  const sources = buyerReportScope(buyer);
  const deskScope = sources.sql;
  const scopeArgs = sources.values;

  if (notesFor !== null) {
    const row = await db.prepare(`${deskScope}
      SELECT l.first_name,l.last_name,l.phone,l.email,l.address,l.confirmation_status,l.answers_json,p.qualification_json,q.questionnaire_json,
        (SELECT fc.id ${submittedFormCommentFrom('l')}) AS form_comment_id,
        (SELECT json_group_array(json_object('id',id,'body',body,'createdAt',created_at,'authorName',author_name))
         FROM (SELECT c.id,c.body,c.created_at,c.author_name FROM lg_lead_comments c
           WHERE c.workspace_id=l.workspace_id AND c.lead_id=l.id ORDER BY c.created_at DESC,c.id DESC)) AS comments,
        (SELECT json_group_array(json_object('id',id,'body',body,'createdAt',occurred_at,'status',status,'authorName',author_name))
         FROM (SELECT e.id,json_extract(e.data_json,'$.reason') AS body,e.occurred_at,
           json_extract(e.data_json,'$.status') AS status,
           (SELECT m.name FROM lg_members m WHERE m.workspace_id=e.workspace_id AND m.user_id=e.actor_id LIMIT 1) AS author_name
           FROM lg_events e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.type='lead.qualify'
             AND json_type(e.data_json,'$.reason')='text' AND trim(json_extract(e.data_json,'$.reason'))<>''
           ORDER BY e.occurred_at DESC,e.id DESC)) AS qualification_comments
      ${scopedLeads}
      JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id
      LEFT JOIN lg_lead_questionnaires q ON q.workspace_id=l.workspace_id AND q.lead_id=l.id
        AND (q.form_id=l.facebook_form_id OR q.form_id GLOB 'cms:?*')
      WHERE l.id=? AND (?='' OR a.projectId=?)`)
      .bind(...scopeArgs, notesFor, project, project)
      .first<Record<string, unknown> & {comments: string; qualification_comments: string; confirmation_status: string;
        qualification_json: string; answers_json: string; questionnaire_json: string | null; form_comment_id: string | null}>();
    if (!row) throw new RequestDenied(404, 'buying_lead_missing', 'Lead unavailable in your workspace.');
    const storedAnswers = JSON.parse(row.answers_json) ?? {};
    const answers = savedQualificationAnswers(storedAnswers, JSON.parse(row.qualification_json));
    const otherContactValues = answers.filter(({key,label,value}) => typeof value==='string' && contactField(key,label));
    const containsContact = (text: string) => buyerContainsContact(text, row) ||
      otherContactValues.some(({value}) => containsLeadContact(text, {address:value}));
    const comments = buyerComments(row.comments, containsContact);
    const questionnaire = formAnswers(row.questionnaire_json, containsContact);
    const submission = savedGarageRequest(storedAnswers);
    if (submission) {
      const window = garageWindows.find(item => item.start === submission.window);
      questionnaire.push(
        {question:'Requested visit date',answers:[submission.date]},
        {question:'Requested visit window (Los Angeles)',answers:[window ? window.start + '–' + window.end : submission.window]},
        {question:'Reported issues',answers:submission.issues},
      );
    }
    const savedFormComment = comments.find(comment => comment.id === row.form_comment_id)?.body ?? null;
    return Response.json({
      comments: comments.filter(comment => comment.id !== row.form_comment_id),
      qualification: {
        status: row.confirmation_status,
        answers: buyerQualificationAnswers(answers, containsContact).filter(answer =>
          !submission || !['garage_issues','garage_notes'].includes(answer.key)),
        comments: buyerComments(row.qualification_comments, containsContact),
      },
      questionnaire,
      formComment: savedFormComment ?? (submission?.notes.trim() ? buyerCommentBody(submission.notes, containsContact) : null),
    } satisfies BuyingLeadComments, { headers: privateHeaders });
  }

  const range = reportRange(calendar.date(Date.now()), Number(days), period);
  const campaignDateArgs = range.start === null ? [] : [calendar.boundary(range.start), calendar.boundary(range.end, 1)];
  const [start, end] = campaignDateArgs;

  const nodeIds=buyer.channel ? [buyer.channel] : (await planningCatalog(db,buyer)).nodes.map(node=>node.id);
  const tasksScope=buyer.channel && fullWorkspace(actor) ? {sql:'1=1',args:[]} : personalPlanningScope(buyer);
  const reportingPeriod = start ? ' AND l.created_at>=? AND l.created_at<?' : '';
  const spendPeriod = start ? ' AND m.occurred_at>=? AND m.occurred_at<?' : '';
  const projectWhere = "(?='' OR a.projectId=?)";
  const customDate = from !== null || to !== null;
  const minimum = customDate ? leadStart : start;
  const maximum = customDate ? leadEnd : end;
  const leadPeriod: string[] = [projectWhere];
  const leadPeriodArgs = [project, project];
  if(source){leadPeriod.push('a.id=?');leadPeriodArgs.push(source)}
  if (minimum) { leadPeriod.push('l.created_at>=?'); leadPeriodArgs.push(minimum); }
  if (maximum) { leadPeriod.push('l.created_at<?'); leadPeriodArgs.push(maximum); }
  const leadFilters = [...leadPeriod];
  const leadFilterArgs = [...leadPeriodArgs];
  const zones=await zipCoverage(db,buyer.workspaceId,area)
  if(area){leadFilters.push(zones.sql);leadFilterArgs.push(...zones.values)}
  if (geo === 'unknown') leadFilters.push(`(${leadGeo}) IS NULL`);
  else if (geo) { leadFilters.push(`(${leadGeo})=?`); leadFilterArgs.push(geo); }
  if (status) { leadFilters.push(`(${leadStatus})=?`); leadFilterArgs.push(status); }
  // Keep the buyer's own name for a new approved Zap. Shared source access
  // alone must never expose another member's private Zap settings.
  const labelOwner=!actor.mobileGrant&&actor.membershipId===buyer.membershipId&&
    ['affiliate','buying_head'].includes(actor.appRole)&&(!buyer.channel||buyer.channel==='meta')
    ? actor.membershipId : ''
  const [projectRows, campaigns, leads, tasks, funnels, facets, testLeads] = await db.batch([
    db.prepare(`${deskScope} SELECT DISTINCT projectId AS id, project AS name FROM authorized ORDER BY name,id`).bind(...scopeArgs),
    db.prepare(`${deskScope}, performance AS (
      SELECT l.workspace_id,l.project_id,l.reportSourceId,count(*) received,
        count(CASE WHEN l.quality_status='valid' THEN 1 END) valid,
        count(CASE WHEN l.quality_status='valid' AND l.confirmation_status='confirmed' THEN 1 END) confirmed,
        count(CASE WHEN ${saleExists} THEN 1 END) sold
      FROM attributed_leads l WHERE l.is_test=0${reportingPeriod}
      GROUP BY l.workspace_id,l.project_id,l.reportSourceId)
      SELECT a.id,a.name,a.project,a.projectId,a.channel,a.active,
        coalesce(p.received,0) received,coalesce(p.valid,0) valid,coalesce(p.confirmed,0) confirmed,coalesce(p.sold,0) sold,
        (SELECT SUM(m.amount_minor) FROM lg_spend m WHERE m.workspace_id=a.workspaceId AND m.source_id=a.id
          AND m.project_id=a.projectId AND m.currency='USD'${spendPeriod}) AS spend
      FROM authorized a LEFT JOIN performance p ON p.workspace_id=a.workspaceId AND p.project_id=a.projectId AND p.reportSourceId=a.id
      WHERE ${projectWhere} ORDER BY a.active DESC,a.name,a.id`)
      .bind(...scopeArgs, ...campaignDateArgs, ...campaignDateArgs, project, project),
    db.prepare(`${deskScope}
      SELECT l.id,l.project_id,a.name AS campaign,a.project,a.channel,l.quality_status AS quality,
        l.confirmation_status AS confirmation,l.created_at AS receivedAt,${leadFunnel} AS funnel,
        l.first_name AS firstName,l.last_name AS lastName,l.questionnaire_count AS questionnaireCount,
        ${leadGeo} AS geo,${leadStatus} AS status,
        CASE WHEN l.operator_id IS NOT NULL THEN COALESCE(manager.name,'Assigned manager') END AS manager,
        CASE WHEN ${handedOff} THEN j.status END AS handoff
      ${leadJoins}
      LEFT JOIN lg_members manager ON manager.workspace_id=l.workspace_id AND manager.user_id=l.operator_id AND manager.app_role IN ('manager','desk_supervisor')
      WHERE ${leadFilters.join(' AND ')} AND (?='' OR (${leadFunnel})=?)
      ORDER BY ${zipOrdering("coalesce(geo,'')",order)}l.created_at DESC,l.id DESC LIMIT ? OFFSET ?`)
      .bind(...scopeArgs, ...leadFilterArgs, funnel, funnel, pageSize + 1, (leadPage - 1) * pageSize),
    db.prepare(`SELECT e.id,e.title,e.body AS detail,e.end_date AS due,e.status,n.title AS channel
      FROM lg_core_plan_entries e JOIN lg_core_nodes n ON n.workspace_id=e.workspace_id AND n.id=e.node_id
      WHERE e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?))
        AND ${tasksScope.sql} AND ${membership.sql}
      ORDER BY CASE WHEN e.status='done' THEN 1 ELSE 0 END,e.end_date,e.id LIMIT ? OFFSET ?`)
      .bind(actor.workspaceId, JSON.stringify(nodeIds), ...tasksScope.args, ...membership.values, pageSize + 1, (taskPage - 1) * pageSize),
    db.prepare(`${deskScope}
      SELECT ${leadFunnel} AS id,a.id AS sourceId,a.name AS source,a.projectId,a.project,COUNT(*) AS total,
        (SELECT CASE WHEN count(DISTINCT z.title)=1 THEN min(z.title) END FROM lg_buyer_zap_checks z
          WHERE z.workspace_id=a.workspaceId AND z.member_id=? AND z.cabinet=? AND z.approval='approved'
          AND z.source_id=a.id AND z.project_id=a.projectId AND z.intake_id=l.source_id AND z.form_id=l.facebook_form_id) AS zapName,
        count(CASE WHEN ${saleExists} THEN 1 END) AS sold,
        SUM(CASE WHEN l.quality_status='valid' THEN 1 ELSE 0 END) AS valid,
        SUM(CASE WHEN l.quality_status='valid' AND l.confirmation_status='confirmed' THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN ${handedOff} THEN 1 ELSE 0 END) AS handedOff
      ${leadJoins} WHERE ${leadFilters.join(' AND ')} GROUP BY 1,a.id,a.projectId ORDER BY sold DESC,total DESC,a.project,a.name,1`)
      .bind(...scopeArgs,labelOwner,selectedCabinet(buyer.channel), ...leadFilterArgs),
    db.prepare(`${deskScope} SELECT DISTINCT ${leadGeo} AS geo, ${leadStatus} AS status
      ${scopedLeads} WHERE ${leadPeriod.join(' AND ')}`)
      .bind(...scopeArgs, ...leadPeriodArgs),
    db.prepare(`${deskScope}
      SELECT l.id,COALESCE(NULLIF(trim(l.campaign),''),a.name) AS campaign,a.project,
        l.quality_status AS quality,l.created_at AS receivedAt
      ${sourceLeads} AND l.is_test=1
      JOIN lg_lead_tags tag ON tag.workspace_id=l.workspace_id AND tag.lead_id=l.id AND tag.tag='buyer-qa'
      WHERE ${projectWhere} ORDER BY l.created_at DESC,l.id DESC LIMIT 10`)
      .bind(...scopeArgs, project, project),
  ]);
  const projects = projectRows.results as BuyingDesk['projects'];
  if (project && !projects.some(item => item.id === project)) throw denied();
  const facetRows = facets.results as LeadFacet[];
  const statuses = new Set<BuyingLeadStatus>(facetRows.map(row => row.status));
  const geos = new Set(facetRows.map(row => row.geo));
  const hasUnknownGeo = geos.delete(null);
  const origins=(funnels.results as (FunnelRow & {sourceId:string;source:string;projectId:string;project:string;zapName:string|null})[])
    .map(({zapName,...row})=>({...row,label:zapName||funnelLabel(row.id)}))
  // The funnel picker spans sources, but the quality view must distinguish two
  // buyers' permitted sources even when they use the same type of form.
  const names=new Map(origins.map(row=>[row.id,row.label]))
  const aggregate=new Map<string,FunnelRow>()
  for(const row of origins){
    const previous=aggregate.get(row.id)??{id:row.id,total:0,valid:0,confirmed:0,handedOff:0,sold:0}
    for(const key of ['total','valid','confirmed','handedOff','sold'] as const)previous[key]+=row[key]
    if(names.get(row.id)!==row.label)names.set(row.id,funnelLabel(row.id))
    aggregate.set(row.id,previous)
  }
  const funnelRows=[...aggregate.values()].sort((a,b)=>b.total-a.total||a.id.localeCompare(b.id))
  const totalLeads = funnelRows.reduce((total, row) => total + (!funnel || row.id === funnel ? row.total : 0), 0);
  const data: BuyingDesk = {
    viewer: { name: actor.label },
    projects,
    campaigns: (campaigns.results as CampaignRow[]).map(({ active, received, valid, confirmed, sold, spend, ...row }) => ({
      ...row, status: active ? 'Active' : 'Paused',
      metrics: { spend: spend === null ? null : spend / 100, leads: received, valid, confirmed, sold },
    })),
    leads: (leads.results as (LeadRow & {project_id:string})[]).slice(0, pageSize).map(({project_id,...row}) => {
      const area=zones.decorate({project_id,desk_zip:row.geo}).zipArea
      return {
      ...(project_id===aduPartnerDesk?{zipArea:area==='outside'||area==='missing'||area==='unavailable'?area:'covered' as const}:{}),
      ...row, reference: 'Lead ' + row.id.slice(0, 8).toUpperCase(),
      fullName: (row.firstName + ' ' + row.lastName).trim(),
    }}),
    testLeads: testLeads.results as BuyingDesk['testLeads'],
    origins,
    funnels: funnelRows.map(row => ({ ...row, label: names.get(row.id)??funnelLabel(row.id) })),
    tasks: (tasks.results as BuyingTask[]).slice(0, pageSize),
    page: { leads: leadPage, tasks: taskPage, totalLeads, moreLeads: leads.results.length > pageSize, moreTasks: tasks.results.length > pageSize },
    range,
    leadRange: customDate ? { start: from, end: to } : range,
    leadFilters: { geoOptions: [...geos].filter((value): value is string => value !== null).sort(), hasUnknownGeo,
      statusOptions: buyingLeadStatuses.filter(value => statuses.has(value)) },
  };
  return Response.json(data, { headers: privateHeaders });
}
