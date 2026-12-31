import { fullWorkspace } from '../lib/team-roles.ts';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { SpendChange, SpendChangePage, TrafficDocument, TrafficEvent, TrafficReportInput, TrafficSnapshot } from '../lib/traffic-reports.ts';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { buyerReportScopeFromSources, buyerSources, resolveBuyerCabinet, cabinetKey, type BuyerCabinet } from './buyer-cabinets.ts';
import { buyingCalendar } from './buying.ts';
import { privateHeaders, RequestDenied } from './identity.ts';
import { fundingTotals,trafficAgents } from './traffic-balances.ts';

const auth = () => new RequestDenied(403, 'traffic_forbidden', 'Report unavailable for this account.');
const conflict = (message = 'This report changed. Refresh before trying again.') => new RequestDenied(409, 'traffic_conflict', message);
const invalid = (message: string) => new RequestDenied(422, 'traffic_input', message);
const id = z.uuid();
const day = z.iso.date();
const text = z.string().trim();
const cents = z.number().int().min(0).max(100_000_000_000);
const lineSchema = z.object({
  sourceId: text.min(1).max(160), day, amountMinor: cents, reportedLeads: z.number().int().min(0).max(1_000_000).optional(),
}).strict();
export const reportInput = z.object({
  from: day, to: day, timeZone: text.min(1).max(128), fundingId: id, legacyTopupId: id.optional(),
  topupDay: day, topupMinor: cents, feeMinor: cents, setupMinor: cents,
  lines: z.array(lineSchema).max(50), reason: text.max(500).optional(),
}).strict();
const base = { requestId: id, reportId: id, expectedId: id.nullable() };
const actionSchema = z.discriminatedUnion('action', [
  z.object({ ...base, action: z.literal('edit') }).strict(),
  z.object({ ...base, action: z.literal('draft'), data: reportInput }).strict(),
  z.object({ ...base, action: z.literal('publish') }).strict(),
  z.object({ ...base, action: z.literal('cancel') }).strict(),
  z.object({ ...base, action: z.literal('review') }).strict(),
  z.object({ action: z.literal('seen'), eventId: id }).strict(),
  z.object({ action: z.literal('seenSpend'), changeId: id }).strict(),
]);
type Action = Exclude<z.infer<typeof actionSchema>, { action: 'seen'|'seenSpend' }>;
type Actor = ResolvedSiteActor;
type EventRow = Omit<TrafficEvent, 'data'> & { body: string; fingerprint: string };
type Scope = { actor: Actor; cabinet?: string; buyer?: BuyerCabinet; fence: ReturnType<typeof membershipFence> };
const historyFields = `e.id,e.report_id AS reportId,e.cabinet,e.kind,e.version,e.actor_id AS actorId,
  e.actor_name AS actorName,e.actor_role AS actorRole,e.occurred_at AS occurredAt,e.body,e.fingerprint`;
const unpack = (event:EventRow): TrafficEvent => ({
  id:event.id,reportId:event.reportId,cabinet:event.cabinet,kind:event.kind,version:event.version,
  actorId:event.actorId,actorName:event.actorName,actorRole:event.actorRole,occurredAt:event.occurredAt,
  data:JSON.parse(event.body) as TrafficSnapshot | null,seen:event.seen,
});
const canReview = (actor: Actor) => fullWorkspace(actor) || actor.appRole === 'finance';
const lastEvent = `SELECT id FROM lg_traffic_report_events
  WHERE workspace_id=? AND report_id=? AND kind<>'reviewed' ORDER BY rowid DESC LIMIT 1`;

function reportDocument(events: TrafficEvent[], reportId: string): TrafficDocument {
  const latest = events.find(event => event.kind !== 'reviewed');
  const published = events.find(event => event.kind === 'published') ?? null;
  return {
    reportId, published,
    pending: latest?.kind === 'editing' || latest?.kind === 'draft' ? latest : null,
    reviewed: Boolean(published && events.some(event => event.kind === 'reviewed' && event.version === published.version)),
  };
}

async function scopeFor(request: Request, db: D1Database, actor: Actor, review: boolean): Promise<Scope> {
  if (review) {
    if (!canReview(actor)) throw auth();
    await actor.validate(db);
    return { actor, fence: membershipFence(actor) };
  }
  const buyer = await resolveBuyerCabinet(request, db, actor);
  return { actor, buyer, cabinet: cabinetKey(buyer), fence: buyer.fence };
}

async function readHistory(db: D1Database, scope: Scope, reportId: string) {
  const { actor, cabinet, fence } = scope;
  const { results } = await db.prepare(`SELECT ${historyFields}, EXISTS(SELECT 1 FROM lg_traffic_report_seen s
    WHERE s.workspace_id=e.workspace_id AND s.event_id=e.id AND s.user_id=?) AS seen FROM lg_traffic_report_events e
    WHERE e.workspace_id=? AND e.report_id=? AND (? IS NULL OR e.cabinet=?) AND ${fence.sql}
    ORDER BY e.rowid DESC`).bind(actor.userId,actor.workspaceId,reportId,cabinet??null,cabinet??null,...fence.values).all<EventRow>();
  return results.map(unpack);
}

async function spendChanges(db: D1Database, scope: Scope, params: URLSearchParams): Promise<SpendChangePage> {
  const { actor, fence } = scope;
  if (scope.cabinet || !canReview(actor)) throw auth();
  const query = z.object({
    daily: z.enum(['all','unread']), before: z.coerce.number().int().positive().optional(),
  }).strict().safeParse(Object.fromEntries(params));
  if (!query.success || [...params.keys()].some(key => params.getAll(key).length !== 1)) {
    throw invalid('Choose a valid daily spend page.');
  }
  const { daily, before } = query.data;
  const limit = 20;
  const rows = await db.prepare(`SELECT c.rowid AS ordinal,c.id,c.revision,c.actor_name AS actorName,
      c.actor_role AS actorRole,c.occurred_at AS occurredAt,c.before_json AS prior,c.after_json AS modified,
      s.change_id IS NOT NULL AS seen
    FROM lg_buyer_spend_changes c LEFT JOIN lg_buyer_spend_seen s
    ON s.workspace_id=c.workspace_id AND s.user_id=? AND s.change_id=c.id
    WHERE c.workspace_id=? AND c.rowid<? AND ${fence.sql}
      ${daily === 'unread' ? 'AND s.change_id IS NULL' : ''}
    ORDER BY c.rowid DESC LIMIT ?`).bind(actor.userId,actor.workspaceId,before ?? Number.MAX_SAFE_INTEGER,
      ...fence.values,limit+1).all<Omit<SpendChange,'before'|'after'|'seen'> & {
        prior:string; modified:string; seen:number; ordinal:number;
      }>();
  return {
    items: rows.results.slice(0,limit).map(({id,revision,actorName,actorRole,occurredAt,seen,prior,modified}) => ({
      id,revision,actorName,actorRole,occurredAt,seen:!!seen,before:JSON.parse(prior),after:JSON.parse(modified),
    })),
    nextBefore: rows.results.length > limit ? rows.results[limit-1].ordinal : null,
  };
}

async function readReports(db: D1Database, scope: Scope, params: URLSearchParams) {
  const { actor, cabinet, fence } = scope;
  if (params.has('daily')) return spendChanges(db,scope,params);
  const reportId = params.get('reportId');
  if (reportId) {
    if (!id.safeParse(reportId).success) throw invalid('Select a report.');
    const history = await readHistory(db,scope,reportId);
    if (!history.length) throw auth();
    const document=reportDocument(history,reportId);
    return {document,history,canManagePending:document.pending?.actorId===actor.userId};
  }
  const dates = z.object({ from: day.optional(), to: day.optional(), before: z.coerce.number().int().positive().optional() })
    .safeParse(Object.fromEntries([...params].filter(([name]) => ['from','to','before'].includes(name))));
  if(!dates.success) throw invalid('Choose a valid report period or page.');
  const query=dates.data;
  const today = buyingCalendar(null).date(Date.now());
  const to = query.to ?? today, from = query.from ?? to;
  if (to < from) throw invalid('Choose a valid report period.');
  const [activity, items, unseen, agents, edits, buyers, dailyUnseen] = await Promise.all([
    db.prepare(`SELECT ${historyFields},e.rowid AS ordinal,EXISTS(SELECT 1 FROM lg_traffic_report_seen s
      WHERE s.workspace_id=e.workspace_id AND s.event_id=e.id AND s.user_id=?) AS seen
      FROM lg_traffic_report_events e WHERE e.workspace_id=? AND (? IS NULL OR e.cabinet=?)
      AND (? IS NULL OR e.rowid<?) AND ${fence.sql} AND (e.kind<>'draft' OR e.version=1)
      ORDER BY e.rowid DESC LIMIT 51`)
      .bind(actor.userId,actor.workspaceId,cabinet??null,cabinet??null,query.before??null,query.before??null,...fence.values)
      .all<EventRow & { ordinal: number }>(),
    db.prepare(`WITH ranked AS (
      SELECT *,row_number() OVER(PARTITION BY report_id ORDER BY rowid DESC) AS r
        FROM lg_traffic_report_events WHERE workspace_id=? AND (? IS NULL OR cabinet=?) AND kind='published'
          AND ${fence.sql})
      SELECT ${historyFields},EXISTS(SELECT 1 FROM lg_traffic_report_events review
        WHERE review.workspace_id=e.workspace_id AND review.report_id=e.report_id AND review.version=e.version
          AND review.kind='reviewed') AS reviewed FROM ranked e
      WHERE e.r=1 AND json_extract(e.body,'$.from')<=? AND json_extract(e.body,'$.to')>=?
      ORDER BY e.occurred_at DESC,e.id DESC LIMIT 100`)
      .bind(actor.workspaceId,cabinet??null,cabinet??null,...fence.values,to,from).all<EventRow & { reviewed: number }>(),
    cabinet ? Promise.resolve(null) : db.prepare(`SELECT count(*) AS total FROM lg_traffic_report_events e
      WHERE e.workspace_id=? AND (e.kind IN ('editing','cancelled') OR e.kind='published' AND e.version>1)
        AND NOT EXISTS(SELECT 1 FROM lg_traffic_report_seen s WHERE s.workspace_id=e.workspace_id AND s.user_id=? AND s.event_id=e.id)
        AND ${fence.sql}`).bind(actor.workspaceId,actor.userId,...fence.values).first<number>('total'),
    trafficAgents(db,actor.workspaceId,from,to,cabinet),
    db.prepare(`WITH current AS (
      SELECT *,row_number() OVER(PARTITION BY report_id ORDER BY rowid DESC) AS r FROM lg_traffic_report_events
      WHERE workspace_id=? AND (? IS NULL OR cabinet=?) AND kind<>'reviewed' AND ${fence.sql})
      SELECT ${historyFields} FROM current e WHERE e.r=1 AND e.kind IN ('editing','draft')
      ORDER BY occurred_at DESC LIMIT 100`).bind(actor.workspaceId,cabinet??null,cabinet??null,...fence.values).all<EventRow>(),
    cabinet ? null : db.prepare(`SELECT m.name,
      (SELECT max(json_extract(e.body,'$.to')) FROM lg_traffic_report_events e WHERE e.workspace_id=m.workspace_id AND e.kind='published'
         AND (e.cabinet='member:'||m.id OR e.cabinet LIKE 'channel:%' AND e.actor_id=m.user_id)) AS latestReport,
      EXISTS(SELECT 1 FROM lg_traffic_report_events e WHERE e.workspace_id=m.workspace_id AND e.kind='published'
         AND (e.cabinet='member:'||m.id OR e.cabinet LIKE 'channel:%' AND e.actor_id=m.user_id)
         AND json_extract(e.body,'$.from')<=? AND json_extract(e.body,'$.to')>=?) AS reported
      FROM lg_members m WHERE m.workspace_id=? AND m.app_role IN ('affiliate','buying_head') AND m.status='active'
        AND ${fence.sql} ORDER BY m.name`).bind(to,from,actor.workspaceId,...fence.values).all(),
    cabinet ? null : db.prepare(`SELECT count(*) AS n FROM lg_buyer_spend_changes c
      WHERE c.workspace_id=? AND ${fence.sql}
        AND NOT EXISTS (SELECT 1 FROM lg_buyer_spend_seen s
          WHERE s.workspace_id=c.workspace_id AND s.user_id=? AND s.change_id=c.id)`)
      .bind(actor.workspaceId,...fence.values,actor.userId).first<number>('n'),
  ]);
  return {
    reports: items.results.map(({ reviewed, ...event }) => ({ ...unpack(event), reviewed })),
    activity: activity.results.slice(0,50).map(unpack),
    nextBefore: activity.results.length > 50 ? activity.results[49].ordinal : null,
    unseen: unseen ?? 0, dailyUnseen: dailyUnseen ?? 0, agents, from, to, edits:edits.results.map(unpack), buyers:buyers?.results??[],
  };
}

async function preview(db: D1Database, scope: Scope, cabinet: string, input: TrafficReportInput, old: TrafficSnapshot | null): Promise<TrafficSnapshot> {
  const { actor, buyer, fence } = scope;
  const calendar = buyingCalendar(input.timeZone);
  if (input.from > input.to || input.to > calendar.date(Date.now()) || input.topupDay < input.from || input.topupDay > input.to ||
      input.lines.some(line => line.day < input.from || line.day > input.to)) throw invalid('Choose booking dates inside the report period.');
  if (old && (old.timeZone !== input.timeZone || old.from !== input.from || old.to !== input.to || old.fundingId !== input.fundingId ||
      old.legacyTopupId && old.legacyTopupId !== input.legacyTopupId || !input.reason)) {
    throw invalid('Keep the report period, agent and linked top-up. Enter a reason for the change.');
  }
  if (!old && !input.lines.length && !input.topupMinor && !input.feeMinor && !input.setupMinor) {
    throw invalid('Enter spend, a top-up or a fee.');
  }
  const keys = input.lines.map(line => JSON.stringify([line.sourceId,line.day]));
  if (new Set(keys).size !== keys.length) throw invalid('Combine amounts for the same source and day.');
  const workspace = actor.workspaceId;
  const sourceCount = new Map<string,number>();
  input.lines.forEach(line=>sourceCount.set(line.sourceId,(sourceCount.get(line.sourceId)??0)+1));
  const leadWindows = input.lines.map(line=>({
    leadFrom:sourceCount.get(line.sourceId)===1?input.from:line.day,
    leadTo:sourceCount.get(line.sourceId)===1?input.to:line.day,
  }));
  const sources = buyer ? buyerSources(buyer) : {
    sql: `SELECT s.id,s.name,s.project_id AS projectId,s.team_id AS teamId,s.workspace_id AS workspaceId,p.name AS project
      FROM lg_sources s JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
      WHERE s.workspace_id=? AND s.id IN (SELECT value FROM json_each(?))`,
    values: [workspace,JSON.stringify(old?.lines.map(line => line.sourceId) ?? [])],
  };
  const reporting=buyerReportScopeFromSources(sources,cabinet==='channel:meta',buyer??actor);
  const [funding, allowed, linked, balances] = await Promise.all([
    db.prepare(`SELECT name FROM lg_buyer_funding_sources WHERE workspace_id=? AND cabinet=? AND id=? AND ${fence.sql}`)
      .bind(workspace,cabinet,input.fundingId,...fence.values).first<string>('name'),
    db.prepare(`${reporting.sql}, days AS (SELECT json_extract(value,'$.sourceId') AS sourceId,json_extract(value,'$.day') AS day,
      json_extract(value,'$.start') AS start,json_extract(value,'$.until') AS until FROM json_each(?))
      SELECT a.id,a.name,a.project,a.projectId,d.day,count(l.id) AS received FROM days d JOIN authorized a ON a.id=d.sourceId
        LEFT JOIN attributed_leads l ON l.workspace_id=a.workspaceId AND l.project_id=a.projectId
          AND l.reportSourceId=a.id AND l.is_test=0 AND l.created_at>=d.start AND l.created_at<d.until
      GROUP BY a.id,d.day`)
      .bind(...reporting.values,JSON.stringify(input.lines.map((line,index) => ({ ...line,start:calendar.boundary(leadWindows[index].leadFrom),until:calendar.boundary(leadWindows[index].leadTo,1) }))))
      .all<{ id: string; name: string; project: string; projectId: string; day: string; received: number }>(),
    !input.legacyTopupId ? Promise.resolve(null) : db.prepare(`SELECT id FROM lg_buyer_funding_topups
      WHERE workspace_id=? AND funding_id=? AND id=? AND booked_on=? AND amount_minor=?`)
      .bind(workspace,input.fundingId,input.legacyTopupId,input.topupDay,input.topupMinor).first(),
    trafficAgents(db,workspace,input.from,input.to,cabinet),
  ]);
  if (!funding || allowed.results.length !== input.lines.length || input.legacyTopupId && !linked) throw auth();
  const current = balances.find(agent => agent.id === input.fundingId)!;
  const byKey = new Map(allowed.results.map(row => [JSON.stringify([row.id,row.day]),row]));
  const lines = input.lines.map((line,index) => {
    const row = byKey.get(keys[index])!;
    return { ...line,source:row.name,project:row.project,projectId:row.projectId,
      occurredAt:calendar.boundary(line.day),...leadWindows[index],received:row.received,cplMinor:row.received ? Math.round(line.amountMinor/row.received) : null };
  });
  const spendMinor = lines.reduce((sum,line) => sum + line.amountMinor,0);
  const delta = (entry: Pick<TrafficSnapshot,'legacyTopupId'|'topupMinor'|'feeMinor'|'setupMinor'|'spendMinor'>) =>
    (entry.legacyTopupId ? 0 : entry.topupMinor)-entry.feeMinor-entry.setupMinor-entry.spendMinor;
  return { ...input,lines,spendMinor,fundingName:funding,openingMinor:current.openingMinor,balanceBeforeMinor:current.balanceMinor,
    balanceAfterMinor:current.balanceMinor-(old ? delta(old) : 0)+delta({ ...input,spendMinor }) };
}

// The managed finance route can reconcile another person's published version.
// It must not return buyer drafts, history, account names or the publisher's identity.
export async function reconcilePublished(db:D1Database,actor:Actor,seat:string|undefined,body:unknown){
  if(!seat||actor.membershipId!==seat||actor.appRole!=='worker'||actor.membershipRole!=='project_manager'||actor.mobileGrant)throw auth();
  const parsed=actionSchema.safeParse(body);
  if(!parsed.success||parsed.data.action!=='review')throw auth();
  await actor.validate(db);
  await mutateReport(db,{actor,fence:membershipFence(actor)},parsed.data,true);
}

async function mutateReport(db: D1Database, scope: Scope, input: Action, delegatedReview=false) {
  const { actor, buyer, fence } = scope;
  const workspace = actor.workspaceId;
  const { action, expectedId, requestId, reportId } = input;
  const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const history = await readHistory(db, scope, reportId);
  const previous = await db.prepare(`SELECT ${historyFields} FROM lg_traffic_report_events e
    WHERE e.workspace_id=? AND e.report_id=? AND e.id=? AND e.actor_id=? AND ${fence.sql}`)
    .bind(workspace,reportId,requestId,actor.userId,...fence.values).first<EventRow>();
  await actor.validate(db);
  if (previous && history.some(event => event.id === previous.id)) {
    if (previous.fingerprint !== fingerprint) throw conflict();
    return { event: unpack(previous), document: reportDocument(history, reportId) };
  }
  const latest = history.find(event => event.kind !== 'reviewed');
  const doc = reportDocument(history,reportId);
  const cabinet = scope.cabinet ?? latest?.cabinet;
  if (!cabinet || !latest && (action !== 'draft' || !buyer)) throw auth();
  const expected = action === 'review' ? doc.published?.id : latest?.id;
  if ((expected ?? null) !== expectedId) throw conflict();
  if (delegatedReview && (action!=='review'||doc.published?.actorId===actor.userId)) throw auth();
  if (action === 'review' && ((!delegatedReview&&!canReview(actor)) || !doc.published)) throw auth();
  if (action === 'review' && doc.pending) throw conflict('A change is in progress. Refresh after the editor submits or cancels it.');
  if (action === 'review' && doc.reviewed) return { event: null, document: doc };
  if (action === 'edit' && (!doc.published || doc.pending)) throw conflict();
  if (action === 'draft' && doc.published && !doc.pending) throw conflict('Open this report for editing first.');
  if (['draft','publish','cancel'].includes(action) && doc.pending && doc.pending.actorId !== actor.userId) {
    throw conflict('Another employee is editing this report.');
  }
  if (action === 'publish' && doc.pending?.kind !== 'draft' || action === 'cancel' && !doc.pending) throw conflict();

  const kind: TrafficEvent['kind'] = { edit:'editing',draft:'draft',publish:'published',cancel:'cancelled',review:'reviewed' }[action] as TrafficEvent['kind'];
  const version = (doc.published?.version ?? 0) + (action === 'review' ? 0 : 1);
  let data: TrafficSnapshot | null = null;
  if (action === 'draft') data = await preview(db,scope,cabinet,input.data,doc.published?.data ?? null);
  if (action === 'publish') {
    const draft = doc.pending!.data!;
    const values = reportInput.parse({
      from:draft.from,to:draft.to,timeZone:draft.timeZone,reason:draft.reason,
      fundingId:draft.fundingId,legacyTopupId:draft.legacyTopupId,topupDay:draft.topupDay,
      topupMinor:draft.topupMinor,feeMinor:draft.feeMinor,setupMinor:draft.setupMinor,
      lines:draft.lines.map(({ sourceId,day,amountMinor,reportedLeads }) => ({sourceId,day,amountMinor,reportedLeads})),
    });
    data = await preview(db,scope,cabinet,values,doc.published?.data ?? null);
    if (data.balanceAfterMinor !== draft.balanceAfterMinor || data.balanceBeforeMinor !== draft.balanceBeforeMinor ||
        data.openingMinor !== draft.openingMinor || data.fundingName !== draft.fundingName ||
        data.lines.some((line,index) => {
          const prior=draft.lines[index];
          return line.received!==prior.received || line.projectId!==prior.projectId ||
            line.source!==prior.source || line.project!==prior.project;
        })) {
      throw conflict('The balance or lead count changed. Open a fresh preview before confirming.');
    }
  }

  const nonce = crypto.randomUUID();
  const now = new Date().toISOString();
  const spendPrefix = 'traffic-report:' + reportId + ':';
  const sameReport = `SELECT 1 FROM lg_traffic_report_events p WHERE p.workspace_id=? AND p.cabinet=?
    AND p.report_id<>? AND p.kind='published' AND p.version=(SELECT max(v.version) FROM lg_traffic_report_events v
      WHERE v.workspace_id=p.workspace_id AND v.report_id=p.report_id AND v.kind='published')
    AND ((json_extract(p.body,'$.fundingId')=? AND json_extract(p.body,'$.from')=? AND json_extract(p.body,'$.to')=?)
      OR json_extract(p.body,'$.legacyTopupId')=?)`;
  const spendOverlap = `SELECT 1 FROM lg_spend s JOIN json_each(?) line
    WHERE s.workspace_id=? AND s.buyer_cabinet=? AND s.buyer_funding_id IS ?
    AND s.source_id=json_extract(line.value,'$.sourceId') AND s.buyer_report_day=json_extract(line.value,'$.day')
    AND substr(s.request_id,1,length(?))<>?`;
  const lastPublished = lastEvent.replace("kind<>'reviewed'","kind='published'");
  const guard = action === 'review'
    ? `(${lastPublished}) IS ? AND (${lastEvent}) IS ? AND NOT EXISTS (SELECT 1 FROM lg_traffic_report_events WHERE workspace_id=? AND report_id=? AND kind='reviewed' AND version=?)`
    : `(${lastEvent}) IS ?`;
  const audience = buyer ? buyerSources(buyer) : null;
  const allowedSources = audience ?
    ` AND NOT EXISTS (SELECT 1 FROM json_each(?) line WHERE json_extract(line.value,'$.sourceId') NOT IN (SELECT id FROM (${audience.sql})))` : '';
  // Check the ledger again inside the same transaction as the receipt. A
  // second, differently dated report or concurrent top-up can affect this one.
  const ledger = action==='publish' ? fundingTotals(workspace,data!.from,data!.to,cabinet) : null;
  const commitSql = ledger ? ` AND NOT EXISTS (${sameReport}) AND NOT EXISTS (${spendOverlap})${allowedSources}
    AND EXISTS (SELECT 1 FROM (${ledger.sql}) WHERE id=? AND openingMinor=? AND balanceMinor=?)` : '';
  const values = data?.lines ? JSON.stringify(data.lines) : '[]';
  const args = action === 'publish' ? [
    workspace,cabinet,reportId,data!.fundingId,data!.from,data!.to,data!.legacyTopupId??null,
    values,workspace,cabinet,data!.fundingId,spendPrefix,spendPrefix,
    ...(audience ? [values,...audience.values] : []),
    ...ledger!.values,data!.fundingId,data!.openingMinor,data!.balanceBeforeMinor,
  ] : [];
  const statements = [db.prepare(`INSERT INTO lg_traffic_report_events
    (id,workspace_id,report_id,cabinet,kind,version,actor_id,actor_name,actor_role,occurred_at,body,fingerprint,write_nonce)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND ${guard}${commitSql} ON CONFLICT DO NOTHING`)
    .bind(requestId,workspace,reportId,cabinet,kind,version,actor.userId,actor.label,actor.membershipRole??actor.appRole,now,JSON.stringify(data),
      fingerprint,nonce,...fence.values,workspace,reportId,expectedId,
      ...(action === 'review' ? [workspace,reportId,latest!.id,workspace,reportId,version] : []),...args)];
  if (action === 'publish') {
    const eventExists = `SELECT 1 FROM lg_traffic_report_events WHERE workspace_id=? AND id=? AND write_nonce=?`;
    statements.push(
      db.prepare(`DELETE FROM lg_spend WHERE workspace_id=? AND substr(request_id,1,length(?))=?
        AND EXISTS (${eventExists})`).bind(workspace,spendPrefix,spendPrefix,workspace,requestId,nonce),
      db.prepare(`INSERT INTO lg_spend(id,workspace_id,project_id,source_id,request_id,payload_hash,amount_minor,currency,
        occurred_at,note,created_at,buyer_cabinet,buyer_funding_id,buyer_report_day,buyer_report_label,buyer_revision,buyer_recorded_by)
        SELECT lower(hex(randomblob(16))),?,json_extract(value,'$.projectId'),json_extract(value,'$.sourceId'),?||key,?,
          json_extract(value,'$.amountMinor'),'USD',json_extract(value,'$.occurredAt'),'Traffic report',?,?,?,
          json_extract(value,'$.day'),'',?,? FROM json_each(?) WHERE EXISTS (${eventExists})`)
        .bind(workspace,spendPrefix,fingerprint,now,cabinet,data!.fundingId,version,actor.userId,values,workspace,requestId,nonce),
    );
  }
  await db.batch(statements);
  const current = await readHistory(db,scope,reportId);
  await actor.validate(db);
  const event = current.find(item => item.id === requestId && item.actorId === actor.userId);
  if (!event) throw conflict(action === 'publish'
    ? 'This report changed, or the period, spend or top-up is already recorded. Review the existing entries.'
    : undefined);
  const receiptHash = await db.prepare('SELECT fingerprint FROM lg_traffic_report_events WHERE workspace_id=? AND id=?')
    .bind(workspace,requestId).first<string>('fingerprint');
  if (receiptHash !== fingerprint) throw conflict();
  return { event, document: reportDocument(current,reportId) };
}

export async function handleTrafficReports(request: Request, db: D1Database, actor: Actor, review = false) {
  const scope = await scopeFor(request,db,actor,review);
  const params = new URL(request.url).searchParams;
  let result: unknown;
  if (request.method === 'GET') result = await readReports(db,scope,params);
  else if (request.method === 'POST') {
    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw invalid('Check the report fields and confirmation.');
    const input = parsed.data;
    if (input.action === 'seen') {
      if (!review) throw auth();
      await db.prepare(`INSERT INTO lg_traffic_report_seen(workspace_id,user_id,event_id,seen_at)
        SELECT e.workspace_id,?,e.id,? FROM lg_traffic_report_events e WHERE e.workspace_id=? AND e.id=?
        AND ${scope.fence.sql} ON CONFLICT DO NOTHING`)
        .bind(actor.userId,new Date().toISOString(),actor.workspaceId,input.eventId,...scope.fence.values).run();
      result = { eventId: input.eventId };
    } else if (input.action === 'seenSpend') {
      if (!review) throw auth();
      await db.prepare(`INSERT INTO lg_buyer_spend_seen(workspace_id,user_id,change_id,seen_at)
        SELECT c.workspace_id,?,c.id,? FROM lg_buyer_spend_changes c WHERE c.workspace_id=? AND c.id=?
        AND ${scope.fence.sql} ON CONFLICT DO NOTHING`)
        .bind(actor.userId,new Date().toISOString(),actor.workspaceId,input.changeId,...scope.fence.values).run();
      result = {changeId:input.changeId};
    } else result = await mutateReport(db,scope,input);
  } else return new Response(null,{ status:405, headers:{ ...privateHeaders,Allow:'GET, POST' } });
  await actor.validate(db);
  if(!await db.prepare('SELECT 1 WHERE '+scope.fence.sql).bind(...scope.fence.values).first())throw auth();
  return Response.json(result,{ headers:privateHeaders });
}
