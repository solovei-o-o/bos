import { buyingLead } from '../lib/team-roles.ts';
import { offsetDateTime } from './date-time.ts';
import {manualContactSql} from './manual-contact.ts';
import {scopedCommentColumn} from './shared-lead-comments.ts';
import {garageDesk,garageNotes,missingGarageFields} from '../lib/garage-visit.ts';
import {hasVisitAddress,type FieldOrder} from '../lib/field-order.ts';
import { z } from 'zod';
import { orderInput } from './field-order-input.ts';
import { deskSearch } from './desk-search.ts';
import { isCrmExecutive as executive, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { ApiError, applyOperationalLeadChange, operationsLeadDto, receiveAffiliateLead, statusLeadDto } from './leadgen.ts';
import {aduPartnerDesk} from '../lib/adu-partner.ts';
import {aduWorkerOrderSql} from './adu-partner-handoff.ts';

type Row = Record<string, unknown>;
type Param = string | number | null;
type Guard = { sql: string; values: Param[] };
type Actor = ResolvedSiteActor;

const key = z.string().trim().min(1).max(160).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const revision = z.number().int().positive();
const label = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const multiline = (min: number, max: number) => z.string().transform(value => value.replace(/\r\n?/g, '\n').trim())
  .pipe(z.string().min(min).max(max).refine(value => !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value)));
const assignInput = z.object({ requestId: key, leadId: key, managerId: key, revision }).strict();
const qualifyInput = z.object({
  requestId: key, leadId: key, revision, status: z.enum(['contacting', 'callback', 'confirmed', 'rejected', 'no_answer']),
  answers: z.record(z.string(), z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()])).default({}),
  reason: label(250).optional(), callbackAt: offsetDateTime.optional(),
}).strict();
const dispatchInput = z.object({ requestId: key, leadId: key, workerId: key.optional(), externalWorkerName: label(120).optional(), revision, title: label(160), location: multiline(1, 500), order: orderInput.optional(), draftRevision:z.number().int().nonnegative().optional() }).strict()
  .refine(v => Boolean(v.workerId) !== Boolean(v.externalWorkerName) && (!v.externalWorkerName || !!v.order) && (!v.order || hasVisitAddress(v.location)))
  .refine(v=>!v.order?.garage||missingGarageFields(v.order.garage,v.location,v.order.company,v.order.notes).length===0);
const fieldReportInput = z.object({ requestId: key, jobId: key, revision, status: z.enum(['in_progress', 'completed']), report: multiline(0, 2000).default('') })
  .strict().refine(input => input.status !== 'completed' || Boolean(input.report), 'A completion report is required.');
const partnerInput = z.object({
  requestId: key, projectId: key, affiliateMemberId: key, managerMemberId: key.optional(), name: label(120), sourceName: label(120),
  zipCodes: z.array(z.string().regex(/^\d{5}$/)).max(250).default([]),
}).strict().transform(input => ({ ...input, zipCodes: [...new Set(input.zipCodes)].sort() }));

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const salesLead = (actor: Actor) => executive(actor) || actor.appRole === 'sales_head';
const salesStaff = (actor: Actor) => salesLead(actor) || actor.appRole === 'manager';
const partnerRole = (actor: Actor) => actor.appRole === 'affiliate_manager' || actor.appRole === 'affiliate';
const stmt = (db: D1Database, sql: string, values: Param[] = []) => db.prepare(sql).bind(...values);
const one = (db: D1Database, sql: string, values: Param[] = []) => stmt(db, sql, values).first<Row>();
const all = async (db: D1Database, sql: string, values: Param[] = []) => (await stmt(db, sql, values).all<Row>()).results || [];

function deny(status: number, code: string, message: string): never {
  throw new RequestDenied(status, code, message);
}

function forbidden(): never {
  return deny(403, 'ops_forbidden', 'Это действие недоступно вашей роли.');
}

function parseJson<T>(value: unknown, fallback: T): T {
  try { return JSON.parse(String(value)) as T; } catch { return fallback; }
}

function projectScope(actor: Actor, projectColumn: string): Guard {
  const fence = membershipFence(actor);
  if (executive(actor)) return fence;
  const grant = actor.appRole === 'manager' ? ` AND EXISTS(SELECT 1 FROM lg_operator_grants g
      WHERE g.workspace_id=? AND g.user_id=? AND g.project_id=${projectColumn} AND g.active=1)` : '';
  return {
    sql: `${fence.sql} AND EXISTS(SELECT 1 FROM lg_members scope_member, json_each(scope_member.project_ids_json) scope_grant
      WHERE scope_member.workspace_id=? AND scope_member.id=? AND scope_grant.value=${projectColumn})${grant}`,
    values: [...fence.values, actor.workspaceId, actor.membershipId ?? '', ...(grant ? [actor.workspaceId, actor.userId] : [])],
  };
}

function filterProject(column: string, projectId?: string): Guard {
  return projectId ? { sql: `${column}=?`, values: [projectId] } : { sql: '1=1', values: [] };
}

function projectConditions(actor: Actor, column: string, projectId?: string): Guard {
  const scope = projectScope(actor, column);
  const filter = filterProject(column, projectId);
  return { sql: `${scope.sql} AND ${filter.sql}`, values: [...scope.values, ...filter.values] };
}

function ownerLink(actor: Actor, alias: string): Guard {
  if (actor.appRole === 'affiliate_manager') return { sql: `${alias}.manager_member_id=?`, values: [actor.membershipId ?? ''] };
  if (actor.appRole === 'affiliate') return { sql: `${alias}.affiliate_member_id=?`, values: [actor.membershipId ?? ''] };
  return { sql: '1=1', values: [] };
}

async function scopedProject(db: D1Database, actor: Actor, projectId: string) {
  const scope = projectScope(actor, 'p.id');
  const project = await one(db, `SELECT p.id,p.active FROM lg_projects p WHERE p.workspace_id=? AND p.id=? AND ${scope.sql}`,
    [actor.workspaceId, projectId, ...scope.values]);
  if (!project) deny(404, 'ops_project_unavailable', 'Проект недоступен вашей роли.');
  return project;
}

function activePerson(memberId: string, role: string, projectColumn: string): Guard {
  return {
    sql: `EXISTS(SELECT 1 FROM lg_members target_member, json_each(target_member.project_ids_json) target_grant
      WHERE target_member.workspace_id=? AND target_member.id=? AND target_member.app_role=? AND target_member.status='active'
      AND target_member.user_id IS NOT NULL AND target_grant.value=${projectColumn})`,
    values: [memberId, role],
  };
}

const linkFrom = `FROM lg_ops_partners link
 JOIN lg_sources s ON s.workspace_id=link.workspace_id AND s.id=link.source_id AND s.project_id=link.project_id AND s.team_id=link.team_id
 JOIN lg_teams t ON t.workspace_id=link.workspace_id AND t.id=link.team_id
 JOIN lg_projects p ON p.workspace_id=link.workspace_id AND p.id=link.project_id`;
const linkFields = 'link.*,s.name AS source_name,s.zip_codes_json,t.name AS name,(p.active=1 AND t.active=1 AND s.active=1) AS active';
const jobFields = 'j.id,j.lead_id,j.project_id,j.worker_member_id,j.external_worker_name,j.order_json,j.title,j.location,j.status,j.report,j.revision,j.created_at,j.updated_at,j.completed_at';
const workerJobCustomer = `(SELECT coalesce(nullif(trim(json_extract(j.order_json,'$.garage.name')),''),
  trim(l.first_name||' '||coalesce(l.last_name,''))) FROM lg_leads l
  JOIN lg_projects visible_project ON visible_project.workspace_id=l.workspace_id AND visible_project.id=l.project_id AND visible_project.active=1
  WHERE l.workspace_id=j.workspace_id AND l.id=j.lead_id AND l.project_id=j.project_id
    AND l.confirmation_status='confirmed' AND j.status IN ('assigned','in_progress') AND ${manualContactSql('l')})`;
const statusFields = 'l.id,l.project_id,l.source_id,l.team_id,l.external_id,l.quality_status,l.quality_reason,l.confirmation_status,l.is_test,l.created_at,l.revision';

function partnerDto(row: Row) {
  return {
    id: row.id, projectId: row.project_id, affiliateMemberId: row.affiliate_member_id, managerMemberId: row.manager_member_id,
    teamId: row.team_id, sourceId: row.source_id, name: row.name, sourceName: row.source_name,
    zipCodes: parseJson(row.zip_codes_json, []), active: Boolean(row.active), createdAt: row.created_at,
  };
}

function jobDto(row: Row) {
  const stored = parseJson<(FieldOrder & {aduPartner?:unknown})|null>(row.order_json, null);
  // The list can show the scoped customer name. Contact numbers stay on the worker ticket.
  let order:FieldOrder|null = null;
  if(stored) {
    const {garage,...rest}=stored;
    delete rest.aduPartner;
    order=garage?{...rest,notes:garageNotes(garage,rest.notes)}:rest;
  }
  return {
    ...(row.customer_name?{customerName:String(row.customer_name)}:{}),
    ...(row.shared_comments?{sharedComments:parseJson(row.shared_comments,[])}:{}),
    id: row.id, leadId: row.lead_id, projectId: row.project_id, workerId: row.worker_member_id,
    title: row.title, location: row.location, status: row.status, report: row.report,
    externalWorkerName: row.external_worker_name ?? null, order,
    revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at, completedAt: row.completed_at,
  };
}

export function assignedJobScope(actor: Actor, alias: string): Guard {
  const scope = projectScope(actor, `${alias}.project_id`);
  if (actor.appRole === 'worker') return {
    sql: `${scope.sql} AND ${alias}.worker_member_id=? AND ${aduWorkerOrderSql(alias)} AND EXISTS(SELECT 1 FROM lg_leads permitted_lead
      WHERE permitted_lead.workspace_id=${alias}.workspace_id AND permitted_lead.id=${alias}.lead_id
      AND permitted_lead.project_id=${alias}.project_id AND ${manualContactSql('permitted_lead')})`,
    values: [...scope.values, actor.membershipId ?? ''],
  };
  if (actor.appRole === 'manager') return {
    sql: `${scope.sql} AND EXISTS(SELECT 1 FROM lg_leads manager_lead
      WHERE manager_lead.workspace_id=${alias}.workspace_id AND manager_lead.id=${alias}.lead_id
      AND manager_lead.project_id=${alias}.project_id AND manager_lead.operator_id IS NOT NULL)`,
    values: scope.values,
  };
  return scope;
}

async function scopedJob(db: D1Database, actor: Actor, jobId: string) {
  const scope = assignedJobScope(actor, 'j');
  const job = await one(db, `SELECT ${jobFields}${actor.appRole==='worker'?','+scopedCommentColumn('worker'):''} FROM lg_field_jobs j WHERE j.workspace_id=? AND j.id=? AND ${scope.sql}`,
    [actor.workspaceId, jobId, ...scope.values]);
  if (!job) deny(404, 'ops_job_unavailable', 'Работа недоступна вашей роли.');
  return job;
}

async function scopedPartner(db: D1Database, actor: Actor, partnerId: string) {
  const scope = projectScope(actor, 'link.project_id');
  const linked = ownerLink(actor, 'link');
  const partner = await one(db, `SELECT ${linkFields} ${linkFrom} WHERE link.workspace_id=? AND link.id=? AND ${scope.sql} AND ${linked.sql}`,
    [actor.workspaceId, partnerId, ...scope.values, ...linked.values]);
  if (!partner) deny(404, 'ops_partner_unavailable', 'Партнёр недоступен вашей роли.');
  return partner;
}

function linkedLeadScope(actor: Actor): Guard {
  const own = ownerLink(actor, 'owned_link');
  return {
    sql: `EXISTS(SELECT 1 FROM lg_ops_partners owned_link WHERE owned_link.workspace_id=l.workspace_id
      AND owned_link.project_id=l.project_id AND owned_link.team_id=l.team_id AND owned_link.source_id=l.source_id AND ${own.sql})`,
    values: own.values,
  };
}

export function leadReadScope(actor: Actor, projectId?: string): Guard {
  const project = projectConditions(actor, 'l.project_id', projectId);
  if (partnerRole(actor)) {
    const linked = linkedLeadScope(actor);
    return { sql: `${project.sql} AND ${linked.sql}`, values: [...project.values, ...linked.values] };
  }
  if (actor.appRole === 'manager') return { sql: `${project.sql} AND l.operator_id IS NOT NULL`, values: project.values };
  return project;
}

async function eligiblePeople(db: D1Database, actor: Actor, projectId?: string, complete = false) {
  const roles = executive(actor) ? "'manager','worker','affiliate_manager','affiliate'"
    : actor.appRole === 'sales_head' ? "'manager','desk_supervisor','worker'" : actor.appRole === 'manager' ? "'worker'" : actor.appRole === 'affiliate_manager' ? "'affiliate'" : '';
  if (!roles) return [];
  const project = projectConditions(actor, 'person_project.id', projectId);
  const otherManager = actor.appRole === 'affiliate_manager'
    ? `AND NOT EXISTS(SELECT 1 FROM lg_ops_partners covered WHERE covered.workspace_id=m.workspace_id AND covered.project_id=person_project.id
      AND covered.affiliate_member_id=m.id AND covered.manager_member_id!=?)` : '';
  const canReadNativeId = salesLead(actor);
  // Only projects already in scope are checked. Do not rely on the current
  // page of sources or return any details about another manager's accounts.
  const linked = executive(actor) || actor.appRole==='affiliate_manager' ? `,
    json_group_array(person_project.id) FILTER (WHERE m.app_role='affiliate' AND EXISTS (
      SELECT 1 FROM lg_ops_partners a WHERE a.workspace_id=m.workspace_id
        AND a.project_id=person_project.id AND a.affiliate_member_id=m.id
    )) AS linked_project_ids` : '';
  const people = await all(db, `SELECT m.id,${canReadNativeId ? 'm.user_id,' : ''}m.name,m.app_role,json_group_array(person_project.id) AS visible_project_ids${linked}
    FROM lg_members m JOIN json_each(m.project_ids_json) person_grant
    JOIN lg_projects person_project ON person_project.workspace_id=m.workspace_id AND person_project.id=person_grant.value
    WHERE m.workspace_id=? AND m.status='active' AND m.user_id IS NOT NULL AND m.app_role IN (${roles}) AND ${project.sql} ${otherManager}
    GROUP BY m.id ORDER BY m.name,m.id ${complete ? '' : 'LIMIT 500'}`,
  [actor.workspaceId, ...project.values, ...(otherManager ? [actor.membershipId ?? ''] : [])]);
  return people.map(person => ({ id: person.id, ...(canReadNativeId ? { userId: person.user_id } : {}), name: person.name, appRole: person.app_role,
    ...(linked && person.app_role==='affiliate' ? {linkedProjectIds:parseJson<string[]>(person.linked_project_ids,[])} : {}),
    projectIds: parseJson<string[]>(person.visible_project_ids, []) }));
}

async function managerActivity(db: D1Database, actor: Actor, projectId?: string, complete = false) {
  if (actor.appRole !== 'owner' && actor.appRole !== 'affiliate_manager') return [];
  const scoped = leadReadScope(actor, projectId);
  const rows = await all(db, `SELECT COALESCE(manager.id,'') AS id,MAX(manager.name) AS name,count(*) AS received,
    SUM(CASE WHEN l.confirmation_status='confirmed' THEN 1 ELSE 0 END) AS confirmed,
    SUM(CASE WHEN l.confirmation_status='rejected' THEN 1 ELSE 0 END) AS rejected,
    SUM(CASE WHEN EXISTS(SELECT 1 FROM lg_calls call WHERE call.workspace_id=l.workspace_id AND call.lead_id=l.id
      AND call.operator_id=l.operator_id AND call.outcome='connected') THEN 1 ELSE 0 END) AS contacted
    FROM lg_leads l LEFT JOIN lg_members manager ON manager.workspace_id=l.workspace_id AND manager.user_id=l.operator_id AND manager.app_role IN ('manager','desk_supervisor')
    WHERE l.workspace_id=? AND l.is_test=0 AND ${scoped.sql} GROUP BY manager.id ORDER BY name,id ${complete ? '' : 'LIMIT 500'}`,
  [actor.workspaceId, ...scoped.values]);
  return rows.map(row => ({ id: row.id, name: row.name ?? '', received: Number(row.received), confirmed: Number(row.confirmed),
    rejected: Number(row.rejected), contacted: Number(row.contacted) }));
}

// Existing test records stay accessible through an individually scoped detail link.
const productionLead: Guard = {sql:'l.is_test=0',values:[]};
const productionJob: Guard = {sql:`j.created_by<>'service:sales-training' AND EXISTS (
  SELECT 1 FROM lg_leads source_lead WHERE source_lead.workspace_id=j.workspace_id
    AND source_lead.id=j.lead_id AND source_lead.project_id=j.project_id AND source_lead.is_test=0)`,values:[]};
const opsViews = ['leads', 'jobs', 'partners', 'intake', 'buying'] as const;
const pageNumber = z.coerce.number().int().min(1).max(10000000);
const pagedOps = z.object({
  jobView:z.enum(['open','closed']).optional(), view: z.enum(opsViews), page: pageNumber.default(1), sourcePage: pageNumber.default(1),
  search: z.string().trim().max(120).default(''), projectId: key.optional(), sourceId:key.optional(), leadId: key.optional(), jobId: key.optional(),
}).strict();
const operationsPageSize = 25;

function andGuards(...guards: Guard[]): Guard {
  return { sql: guards.map(item => '(' + item.sql + ')').join(' AND '), values: guards.flatMap(item => item.values) };
}

async function pagedSnapshot(db: D1Database, actor: Actor, query: z.infer<typeof pagedOps>) {
  const { view, page, sourcePage, projectId, sourceId, leadId, jobId, search } = query;
  if (projectId) await scopedProject(db, actor, projectId);
  const canLeads = salesStaff(actor) || partnerRole(actor), canJobs = salesStaff(actor) || actor.appRole === 'worker';
  const canPartners = executive(actor) || partnerRole(actor);
  if ((view === 'leads' && !canLeads) || (view === 'jobs' && !canJobs) || (view === 'partners' && !canPartners)
    || (view === 'intake' && actor.appRole !== 'affiliate') || (view === 'buying' && !buyingLead(actor))) forbidden();
  const buying = view === 'buying';
  const workspace = (alias: string): Guard => ({ sql: alias + '.workspace_id=?', values: [actor.workspaceId] });
  const leadScope = andGuards(workspace('l'), leadReadScope(actor, projectId),filterProject('l.source_id',sourceId), ...(buying ? [{
    sql: 'EXISTS(SELECT 1 FROM lg_ops_partners owned WHERE owned.workspace_id=l.workspace_id AND owned.project_id=l.project_id AND owned.team_id=l.team_id AND owned.source_id=l.source_id AND owned.affiliate_member_id=?)',
    values: [actor.membershipId ?? ''],
  }] : []));
  const jobScope = andGuards(workspace('j'), assignedJobScope(actor, 'j'), filterProject('j.project_id', projectId));
  const partnerScope = andGuards(workspace('link'), projectConditions(actor, 'link.project_id', projectId), buying
    ? { sql: 'link.affiliate_member_id=?', values: [actor.membershipId ?? ''] } : ownerLink(actor, 'link'));
  const activeSource = 'p.active=1 AND t.active=1 AND s.active=1';
  const project = projectConditions(actor,'p.id',projectId);
  const leadColumns = ['l.id','l.quality_status','l.confirmation_status'];
  if (salesStaff(actor) || actor.appRole === 'affiliate') leadColumns.push('l.external_id');
  if (salesStaff(actor)) leadColumns.push('l.first_name','l.last_name','l.phone','l.email');
  const leadFilter = andGuards(leadScope, ...(leadId ? [] : [productionLead]), deskSearch(leadColumns, search), filterProject('l.id', leadId));
  const jobState = query.jobView==='closed' ? "j.status='completed'" : query.jobView==='open' ? "j.status<>'completed'" : '1=1';
  const jobOrder = actor.appRole==='worker' && query.jobView==='open'
    ? "CASE j.status WHEN 'assigned' THEN 0 ELSE 1 END,coalesce(json_extract(j.order_json,'$.startsAt'),j.created_at),j.id"
    : 'j.updated_at DESC,j.id';
  const jobSearchFields = ['j.id','j.title','j.location','j.report','j.status',
    ...(actor.appRole==='worker'?[workerJobCustomer]:[])];
  const jobFilter = andGuards(jobScope, ...(jobId ? [] : [productionJob]), {sql:jobState,values:[]}, deskSearch(jobSearchFields, search), filterProject('j.id', jobId));
  const partnerFilter = andGuards(partnerScope, deskSearch(['t.name','s.name'], search), {sql:view==='intake'?activeSource:'1=1',values:[]});
  const list = (fields: string, from: string, where: Guard, order: string, at: number) => all(db,
    'SELECT ' + fields + ' ' + from + ' WHERE ' + where.sql + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?',
    [...where.values, operationsPageSize + 1, (at - 1) * operationsPageSize]);
  const leadFrom = 'FROM lg_leads l', jobFrom = 'FROM lg_field_jobs j';
  const totals: [string,string,Guard,boolean][] = [
    ['leads',leadFrom,andGuards(leadScope,productionLead),canLeads], ['openJobs',jobFrom,andGuards(jobScope,productionJob,{sql:"j.status!='completed'",values:[]}),canJobs],
    ['activePartners',linkFrom,andGuards(partnerScope,{sql:activeSource,values:[]}),canPartners],
  ];
  const [projects, leads, jobs, partners, people, activity, counts] = await Promise.all([
    all(db, `SELECT p.id,p.name,p.active${salesStaff(actor) ? ',p.qualification_json' : ''} FROM lg_projects p
      WHERE p.workspace_id=? AND ${project.sql} ORDER BY p.name,p.id`, [actor.workspaceId,...project.values]),
    view === 'leads' || buying ? list(salesStaff(actor)
      ? 'l.*,' + (buying?scopedCommentColumn('buyer')+',':'') + `EXISTS(SELECT 1 FROM lg_field_jobs assigned WHERE assigned.workspace_id=l.workspace_id AND assigned.lead_id=l.id AND assigned.project_id=l.project_id AND ${aduWorkerOrderSql('assigned')}) AS has_job`
      : statusFields+','+scopedCommentColumn('buyer'), leadFrom, leadFilter, 'l.created_at DESC,l.id', page) : [],
    view === 'jobs' ? list(jobFields+(actor.appRole==='worker'?', '+workerJobCustomer+' AS customer_name,'+scopedCommentColumn('worker'):''), jobFrom, jobFilter, jobOrder, page) : [],
    ['partners','intake','buying'].includes(view) ? list(linkFields, linkFrom, partnerFilter, 'link.created_at DESC,link.id', buying ? sourcePage : page) : [],
    ['leads','jobs','partners'].includes(view) ? eligiblePeople(db, actor, projectId, true) : [],
    view === 'leads' ? managerActivity(db,actor,projectId,true) : [],
    one(db, 'SELECT ' + totals.map(([alias,from,scope,allowed]) =>
      (allowed ? '(SELECT count(*) ' + from + ' WHERE ' + scope.sql + ')' : '0') + ' AS ' + alias).join(','),
      totals.flatMap(([, , scope, allowed]) => allowed ? scope.values : [])),
  ]);
  return {
    projects: projects.map(row => ({id:row.id,name:row.name,active:Boolean(row.active),qualificationFields:salesStaff(actor)?parseJson(row.qualification_json,[]):[]})),
    leads: leads.slice(0,operationsPageSize).map(row=> salesStaff(actor)
      ? {...operationsLeadDto(row),...(buying?{sharedComments:parseJson(row.shared_comments,[])}:{}),hasJob:Boolean(row.has_job)} : {...statusLeadDto(row, actor.appRole === 'affiliate'),sharedComments:parseJson(row.shared_comments,[])}),
    jobs: jobs.slice(0,operationsPageSize).map(jobDto),
    partners: partners.slice(0,operationsPageSize).map(row=>({...partnerDto(row),ownedByViewer:Boolean(actor.membershipId && row.affiliate_member_id===actor.membershipId)})),
    people,managerActivity:activity, totals:counts,
    paging:{page,sourcePage,more:(view==='jobs'?jobs:view==='partners'||view==='intake'?partners:leads).length>operationsPageSize,
      moreSources:buying && partners.length>operationsPageSize},
  };
}


async function snapshot(db: D1Database, actor: Actor, url: URL) {
  if (url.searchParams.has('view')) return pagedSnapshot(db, actor, pagedOps.parse(Object.fromEntries(url.searchParams)));
  const { projectId, jobId } = z.object({ projectId: key.optional(), jobId:key.optional() }).strict().parse(Object.fromEntries(url.searchParams));
  if (projectId) await scopedProject(db, actor, projectId);
  const project = projectConditions(actor, 'p.id', projectId);
  const lead = leadReadScope(actor, projectId);
  const job = assignedJobScope(actor, 'j');
  const jobFilter = filterProject('j.project_id', projectId);
  const partner = projectConditions(actor, 'link.project_id', projectId);
  const link = ownerLink(actor, 'link');
  const [projects, leads, jobs, partners, people, activity] = await Promise.all([
    all(db, `SELECT p.id,p.name,p.active${salesStaff(actor) ? ',p.qualification_json' : ''} FROM lg_projects p
      WHERE p.workspace_id=? AND ${project.sql} ORDER BY p.name,p.id LIMIT 501`, [actor.workspaceId, ...project.values]),
    salesStaff(actor) || partnerRole(actor) ? all(db, `SELECT ${salesStaff(actor) ? 'l.*' : statusFields+','+scopedCommentColumn('buyer')} FROM lg_leads l
      WHERE l.workspace_id=? AND ${lead.sql} AND ${productionLead.sql} ORDER BY l.created_at DESC,l.id LIMIT 301`, [actor.workspaceId, ...lead.values]) : [],
    salesStaff(actor) || actor.appRole === 'worker' ? all(db, `SELECT ${jobFields}${actor.appRole==='worker'?','+scopedCommentColumn('worker'):''} FROM lg_field_jobs j
      WHERE j.workspace_id=? AND ${job.sql} AND ${jobFilter.sql} AND (${productionJob.sql} OR j.id=?) ORDER BY CASE WHEN j.id=? THEN 0 ELSE 1 END,j.updated_at DESC,j.id LIMIT 301`,
    [actor.workspaceId, ...job.values, ...jobFilter.values,jobId??null,jobId??null]) : [],
    executive(actor) || partnerRole(actor) ? all(db, `SELECT ${linkFields} ${linkFrom}
      WHERE link.workspace_id=? AND ${partner.sql} AND ${link.sql} ORDER BY link.created_at DESC,link.id LIMIT 301`,
    [actor.workspaceId, ...partner.values, ...link.values]) : [],
    eligiblePeople(db, actor, projectId), managerActivity(db, actor, projectId),
  ]);
  return {
    projects: projects.slice(0, 500).map(row => ({ id: row.id, name: row.name, active: Boolean(row.active),
      qualificationFields: salesStaff(actor) ? parseJson(row.qualification_json, []) : [] })),
    leads: leads.slice(0, 300).map(row => salesStaff(actor) ? operationsLeadDto(row) : {...statusLeadDto(row, actor.appRole === 'affiliate'),sharedComments:parseJson(row.shared_comments,[])}),
    jobs: jobs.slice(0, 300).map(jobDto), partners: partners.slice(0, 300).map(row => ({
      ...partnerDto(row), ownedByViewer: Boolean(actor.membershipId && actor.membershipId === row.affiliate_member_id),
    })), people, managerActivity: activity,
    truncated: projects.length > 500 || leads.length > 300 || jobs.length > 300 || partners.length > 300,
  };
}

async function hash(input: unknown) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(input)));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

async function operationReceipt(db: D1Database, actor: Actor, requestId: string, action: string, fingerprint: string) {
  const receipt = await one(db, 'SELECT id,target_id,action,payload_hash FROM lg_ops_requests WHERE workspace_id=? AND created_by=? AND request_id=?',
    [actor.workspaceId, actor.userId, requestId]);
  if (receipt && (receipt.action !== action || receipt.payload_hash !== fingerprint)) {
    deny(409, 'ops_request_conflict', 'Этот запрос уже использован с другими данными.');
  }
  return receipt;
}

function receiptInsert(db: D1Database, actor: Actor, input: {
  id: string; requestId: string; action: string; fingerprint: string; targetId: string; at: string; guard: Guard;
}) {
  return stmt(db, `INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${input.guard.sql} ON CONFLICT(workspace_id,created_by,request_id) DO NOTHING`,
  [input.id, actor.workspaceId, input.requestId, actor.userId, input.action, input.fingerprint, input.targetId, input.at, ...input.guard.values]);
}

async function assign(db: D1Database, actor: Actor, body: unknown) {
  if (!salesLead(actor)) forbidden();
  const input = assignInput.parse(body);
  const manager = await one(db, "SELECT user_id FROM lg_members WHERE workspace_id=? AND id=? AND app_role IN ('manager','desk_supervisor') AND user_id IS NOT NULL",
    [actor.workspaceId, input.managerId]);
  if (!manager) deny(409, 'ops_manager_unavailable', 'У менеджера нет доступа к проекту.');
  return applyOperationalLeadChange(db, actor, input.leadId, 'assign', { operatorId: manager.user_id, revision: input.revision }, input.requestId);
}

async function qualify(db: D1Database, actor: Actor, body: unknown) {
  if (!salesLead(actor)) forbidden();
  const { leadId, requestId, ...payload } = qualifyInput.parse(body);
  return applyOperationalLeadChange(db, actor, leadId, 'qualify', payload, requestId);
}

async function dispatch(db: D1Database, actor: Actor, body: unknown) {
  if (!salesStaff(actor)) forbidden();
  const input = dispatchInput.parse(body);
  const action = 'dispatch', fingerprint = await hash(input), at = now(), id = uid(), jobId = uid();
  const earlier = await operationReceipt(db, actor, input.requestId, action, fingerprint);
  if (earlier) return { job: jobDto(await scopedJob(db, actor, String(earlier.target_id))), replayed: true };
  const scope = leadReadScope(actor);
  const worker = input.workerId ? activePerson(input.workerId, 'worker', 'l.project_id') : {sql:'1=1', values:[]};
  const guard = {
    sql: `EXISTS(SELECT 1 FROM lg_leads l JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id
      WHERE l.workspace_id=? AND l.id=? AND l.revision=? AND ${manualContactSql('l')} AND l.confirmation_status='confirmed'
      AND l.is_test=0 AND l.project_id NOT IN (?,?) AND p.active=1 AND ${scope.sql} AND ${worker.sql}
      AND (? IS NULL OR coalesce((SELECT revision FROM lg_visit_drafts v WHERE v.workspace_id=l.workspace_id AND v.lead_id=l.id),0)=?)
      AND NOT EXISTS(SELECT 1 FROM lg_field_jobs existing_job WHERE existing_job.workspace_id=l.workspace_id AND existing_job.lead_id=l.id))`,
    values: [actor.workspaceId, input.leadId, input.revision, aduPartnerDesk, garageDesk, ...scope.values, ...(input.workerId ? [actor.workspaceId, ...worker.values] : []),input.draftRevision??null,input.draftRevision??null],
  };
  await actor.validate(db);
  await db.batch([
    receiptInsert(db, actor, { id, requestId: input.requestId, action, fingerprint, targetId: jobId, at, guard }),
    stmt(db, `INSERT INTO lg_field_jobs(id,workspace_id,lead_id,project_id,worker_member_id,external_worker_name,order_json,title,location,status,report,revision,created_by,created_at,updated_at)
      SELECT ?,l.workspace_id,l.id,l.project_id,?,?,?,?,?,'assigned','',1,?,?,? FROM lg_leads l WHERE l.workspace_id=? AND l.id=?
      AND EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=l.workspace_id AND id=?)`,
    [jobId, input.workerId ?? null, input.externalWorkerName ?? null, input.order ? JSON.stringify(input.order) : null, input.title, input.location, actor.userId, at, at, actor.workspaceId, input.leadId, id]),
  ]);
  const receipt = await operationReceipt(db, actor, input.requestId, action, fingerprint);
  if (!receipt) {
    await actor.validate(db);
    const visible = await one(db, `SELECT l.id,l.project_id FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ${scope.sql}`,
      [actor.workspaceId, input.leadId, ...scope.values]);
    if (!visible) deny(404, 'ops_lead_unavailable', 'Заявка недоступна вашей роли.');
    if (visible.project_id===aduPartnerDesk) deny(409,'adu_partner_use_qualification','Отправьте заявку партнёру из квалификации ADU.');
    if (visible.project_id===garageDesk) deny(409,'garage_manual_handoff','Скопируйте данные заявки и отправьте их исполнителю в WhatsApp.');
    deny(409, 'ops_dispatch_unavailable', 'Для передачи подтвердите заявку и выберите исполнителя с доступом к проекту. Проверьте, что заказ ещё не назначен и контакт с клиентом разрешён.');
  }
  return { job: jobDto(await scopedJob(db, actor, String(receipt.target_id))), replayed: receipt.id !== id };
}

async function fieldReport(db: D1Database, actor: Actor, body: unknown) {
  if (actor.appRole !== 'worker') forbidden();
  const input = fieldReportInput.parse(body);
  await scopedJob(db, actor, input.jobId);
  const action = 'field-report', fingerprint = await hash(input), at = now(), id = uid();
  const earlier = await operationReceipt(db, actor, input.requestId, action, fingerprint);
  if (earlier) return { job: jobDto(await scopedJob(db, actor, String(earlier.target_id))), replayed: true };
  const scope = assignedJobScope(actor, 'j');
  const fromStatus = input.status === 'in_progress' ? 'assigned' : 'in_progress';
  const guard = {
    sql: `EXISTS(SELECT 1 FROM lg_field_jobs j WHERE j.workspace_id=? AND j.id=? AND j.revision=?
      AND j.status=? AND ${scope.sql})`,
    values: [actor.workspaceId, input.jobId, input.revision, fromStatus, ...scope.values],
  };
  await actor.validate(db);
  await db.batch([
    receiptInsert(db, actor, { id, requestId: input.requestId, action, fingerprint, targetId: input.jobId, at, guard }),
    stmt(db, `UPDATE lg_field_jobs SET status=?,report=?,revision=revision+1,updated_at=?,completed_at=? WHERE workspace_id=? AND id=?
      AND EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=? AND id=?)`,
    [input.status, input.report, at, input.status === 'completed' ? at : null, actor.workspaceId, input.jobId, actor.workspaceId, id]),
  ]);
  const receipt = await operationReceipt(db, actor, input.requestId, action, fingerprint);
  if (!receipt) {
    await actor.validate(db);
    deny(409, 'ops_job_conflict', 'Работа изменилась. Обновите данные и повторите.');
  }
  return { job: jobDto(await scopedJob(db, actor, String(receipt.target_id))), replayed: receipt.id !== id };
}

async function connectPartner(db: D1Database, actor: Actor, body: unknown) {
  if (!executive(actor) && actor.appRole !== 'affiliate_manager') forbidden();
  const data = partnerInput.parse(body);
  if (!executive(actor) && data.managerMemberId && data.managerMemberId !== actor.membershipId) forbidden();
  const managerId = executive(actor) ? data.managerMemberId : actor.membershipId;
  if (!managerId) deny(422, 'ops_partner_manager_required', 'Выберите менеджера партнёров.');
  const input = { ...data, managerMemberId: managerId };
  await scopedProject(db, actor, input.projectId);
  const action = 'partner', fingerprint = await hash(input), at = now(), id = uid();
  const earlier = await operationReceipt(db, actor, input.requestId, action, fingerprint);
  if (earlier) return { partner: partnerDto(await scopedPartner(db, actor, String(earlier.target_id))), replayed: true };
  const partnerId = uid(), teamId = uid(), sourceId = uid();
  const scope = projectScope(actor, 'p.id');
  const affiliate = activePerson(input.affiliateMemberId, 'affiliate', 'p.id');
  const manager = activePerson(managerId, 'affiliate_manager', 'p.id');
  const guard = {
    sql: `EXISTS(SELECT 1 FROM lg_projects p WHERE p.workspace_id=? AND p.id=? AND p.active=1 AND ${scope.sql}
      AND ${affiliate.sql} AND ${manager.sql} AND NOT EXISTS(SELECT 1 FROM lg_ops_partners existing_link
      WHERE existing_link.workspace_id=p.workspace_id AND existing_link.project_id=p.id AND existing_link.affiliate_member_id=?))`,
    values: [actor.workspaceId, input.projectId, ...scope.values, actor.workspaceId, ...affiliate.values,
      actor.workspaceId, ...manager.values, input.affiliateMemberId],
  };
  await actor.validate(db);
  await db.batch([
    receiptInsert(db, actor, { id, requestId: input.requestId, action, fingerprint, targetId: partnerId, at, guard }),
    stmt(db, `INSERT INTO lg_teams(id,workspace_id,name,active,revision,created_at,updated_at)
      SELECT ?,?,?,1,1,?,? WHERE EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=? AND id=?)`,
    [teamId, actor.workspaceId, input.name, at, at, actor.workspaceId, id]),
    stmt(db, `INSERT INTO lg_sources(id,workspace_id,project_id,team_id,name,mode,zip_codes_json,active,revision,created_at,updated_at)
      SELECT ?,?,?,?,?,'confirmation',?,1,1,?,? WHERE EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=? AND id=?)`,
    [sourceId, actor.workspaceId, input.projectId, teamId, input.sourceName, JSON.stringify(input.zipCodes), at, at, actor.workspaceId, id]),
    stmt(db, `INSERT INTO lg_ops_partners(id,workspace_id,project_id,affiliate_member_id,manager_member_id,team_id,source_id,created_by,created_at,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=? AND id=?)`,
    [partnerId, actor.workspaceId, input.projectId, input.affiliateMemberId, managerId, teamId, sourceId, actor.userId, at, at, actor.workspaceId, id]),
  ]);
  const receipt = await operationReceipt(db, actor, input.requestId, action, fingerprint);
  if (!receipt) {
    await actor.validate(db);
    deny(409, 'ops_partner_conflict', 'Проверьте активность проекта и доступ партнёра и менеджера. Один партнёр подключается к проекту один раз.');
  }
  return { partner: partnerDto(await scopedPartner(db, actor, String(receipt.target_id))), replayed: receipt.id !== id };
}

export async function handleOperationsRequest(request: Request, db: D1Database, actor: Actor): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^\/api\/(?:admin\/)?leadgen\/ops(?:\/([^/]+))?\/?$/.exec(url.pathname);
  if (!match) return null;
  if (actor.appRole === 'finance' || actor.appRole === 'tech' || (!executive(actor) && !actor.membershipId)) forbidden();
  await actor.validate(db);
  try {
    let result: unknown;
    const action = match[1];
    if (request.method === 'GET' && !action) result = await snapshot(db, actor, url);
    else if (request.method === 'POST') {
      const body = await request.json();
      switch (action) {
        case 'assign': result = await assign(db, actor, body); break;
        case 'qualify': result = await qualify(db, actor, body); break;
        case 'dispatch': result = await dispatch(db, actor, body); break;
        case 'field-report': result = await fieldReport(db, actor, body); break;
        case 'partner': result = await connectPartner(db, actor, body); break;
        case 'affiliate-intake': result = await receiveAffiliateLead(db, actor, body); break;
        default: deny(404, 'ops_route_unavailable', 'Действие CRM недоступно.');
      }
    } else deny(404, 'ops_route_unavailable', 'Действие CRM недоступно.');
    await actor.validate(db);
    return Response.json(result);
  } catch (error) {
    if (error instanceof ApiError) throw new RequestDenied(error.status, error.code, error.message);
    if (error instanceof z.ZodError || error instanceof SyntaxError) deny(422, 'ops_invalid_input', 'Проверьте обязательные поля и формат данных.');
    throw error;
  }
}
