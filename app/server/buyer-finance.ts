import { createHash } from 'node:crypto';
import { z } from 'zod';
import { buyerReportScope, buyerSources, resolveBuyerCabinet, type BuyerCabinet } from './buyer-cabinets.ts';
import { buyingCalendar } from './buying.ts';
import { trafficAgents } from './traffic-balances.ts';
import type { BuyerFinance, DailySpend, FinanceSource, FundingTopup, TrafficReportRow } from '../lib/buyer-finance.ts';
import type { ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

const pageSize = 30;
const financeQuery = z.object({
  buyerId: z.string().optional(),
  channel: z.string().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  timeZone: z.string().optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
}).strict();
const displayText = (max: number) => z.string().trim().max(max).transform(value => value.replace(/\s+/g, ' '));
const amount = z.number().int().min(0).max(100_000_000_000);
const writeInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('createFunding'), id: z.uuid(), name: displayText(90).pipe(z.string().min(1)) }).strict(),
  z.object({ action: z.literal('topUp'), id: z.uuid(), fundingId: z.uuid(), day: z.iso.date(), amountMinor: amount.min(1) }).strict(),
  z.object({ action: z.literal('saveSpend'), id: z.uuid(), sourceId: z.string().min(1).max(160),
    fundingId: z.union([z.uuid(), z.literal('')]), day: z.iso.date(), label: displayText(100),
    amountMinor: amount, revision: z.number().int().min(0).max(1_000_000) }).strict(),
]);
const reject = (status: number, code: string, message: string) => new RequestDenied(status, 'buyer_finance_' + code, message);
const financeScope = (buyer: BuyerCabinet) => buyer.channel ? 'channel:' + buyer.channel : 'member:' + buyer.membershipId;
const response = (data: unknown, status = 200) => Response.json(data, { status, headers: privateHeaders });
const entryFields = `s.id,s.source_id AS sourceId,s.buyer_funding_id AS fundingId,s.buyer_report_day AS day,
  s.buyer_report_label AS label,s.amount_minor AS amountMinor,s.buyer_revision AS revision`;

export async function handleBuyerFinance(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if (!['GET', 'POST'].includes(request.method)) return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: 'GET, POST' } });
  const buyer = await resolveBuyerCabinet(request, db, actor);
  const params = new URL(request.url).searchParams;
  const query = financeQuery.safeParse(Object.fromEntries(params));
  if (!query.success || [...params.keys()].some(name => params.getAll(name).length !== 1)) {
    throw reject(400, 'filter', 'Select a valid reporting period.');
  }
  const calendar = buyingCalendar(query.data.timeZone ?? null), today = calendar.date(Date.now());
  const cabinet = financeScope(buyer), workspace = buyer.workspaceId;
  const sources = buyerSources(buyer);
  const authorized = `WITH authorized AS (SELECT DISTINCT * FROM (${sources.sql}))`;
  const allowedFunding = `SELECT 1 FROM lg_buyer_funding_sources f
    WHERE f.workspace_id=? AND f.cabinet=? AND f.id=?`;

  if (request.method === 'GET') {
    const { page } = query.data;
    const from = query.data.from ?? today, to = query.data.to ?? today;
    if (from > to || to > today) throw reject(400, 'filter', 'Choose dates up to today.');
    const start = calendar.boundary(from), until = calendar.boundary(to, 1);
    const reportScope = buyerReportScope(buyer);
    const [funding, [sourceRows, topups, daily, report]] = await Promise.all([
      trafficAgents(db,workspace,from,to,cabinet), db.batch([
      db.prepare(`${authorized} SELECT id,name,project,active FROM authorized ORDER BY project,name,id`).bind(...sources.values),
      db.prepare(`SELECT t.id,t.funding_id AS fundingId,t.booked_on AS day,t.amount_minor AS amountMinor
        FROM lg_buyer_funding_topups t JOIN lg_buyer_funding_sources f ON f.workspace_id=t.workspace_id AND f.id=t.funding_id
        WHERE f.workspace_id=? AND f.cabinet=? AND ${buyer.fence.sql}
        ORDER BY t.booked_on DESC,t.created_at DESC,t.id DESC LIMIT 15`).bind(workspace, cabinet, ...buyer.fence.values),
      db.prepare(`${authorized} SELECT ${entryFields} FROM authorized a JOIN lg_spend s
        ON s.workspace_id=a.workspaceId AND s.project_id=a.projectId AND s.source_id=a.id
        WHERE s.buyer_cabinet=? AND s.buyer_report_day BETWEEN ? AND ? AND s.request_id NOT LIKE 'traffic-report:%'
        ORDER BY s.buyer_report_day DESC,s.created_at DESC,s.id DESC LIMIT ? OFFSET ?`)
        .bind(...sources.values, cabinet, from, to, pageSize + 1, (page - 1) * pageSize),
      db.prepare(`${reportScope.sql}, spend_in_range AS (
        SELECT s.*,row_number() OVER (PARTITION BY s.source_id ORDER BY
          coalesce(s.buyer_report_day,substr(s.occurred_at,1,10)) DESC,s.created_at DESC,s.id DESC) AS position
        FROM authorized a JOIN lg_spend s ON s.workspace_id=a.workspaceId AND s.project_id=a.projectId AND s.source_id=a.id
        WHERE s.currency='USD' AND (
          (s.buyer_cabinet=? AND s.buyer_report_day BETWEEN ? AND ?)
          OR (s.buyer_cabinet IS NULL AND s.occurred_at>=? AND s.occurred_at<?))
      ), totals AS (
        SELECT source_id,sum(amount_minor) AS spend, max(CASE WHEN position=1 THEN nullif(buyer_report_label,'') END) AS label
        FROM spend_in_range GROUP BY source_id
      ), counts AS (
        SELECT reportSourceId AS id,count(*) AS leads FROM attributed_leads
        WHERE is_test=0 AND created_at>=? AND created_at<? GROUP BY reportSourceId
      )
      SELECT a.id AS sourceId,coalesce(t.label,CASE WHEN count(*) OVER(PARTITION BY a.projectId)>1
        THEN a.project||' · '||a.name ELSE a.project END) AS label,
        t.spend AS spendMinor,coalesce(c.leads,0) AS leads
      FROM authorized a LEFT JOIN totals t ON t.source_id=a.id LEFT JOIN counts c ON c.id=a.id
      ORDER BY a.project,a.name,a.id`).bind(...reportScope.values, cabinet, from, to, start, until, start, until),
    ])]);
    await actor.validate(db);
    if(!await db.prepare('SELECT 1 WHERE '+buyer.fence.sql).bind(...buyer.fence.values).first()){
      throw reject(403,'scope','Access to this cabinet changed.');
    }
    return response({
      sources: sourceRows.results as FinanceSource[],
      funding: funding.map(({id,name,openingMinor,feeMinor,setupMinor,fundedMinor,spentMinor,balanceMinor})=>({id,name,openingMinor,feeMinor,setupMinor,fundedMinor,spentMinor,balanceMinor})),
      topups: topups.results as FundingTopup[],
      daily: daily.results.slice(0, pageSize) as DailySpend[],
      report: (report.results as TrafficReportRow[]).filter(row => row.spendMinor !== null || row.leads > 0),
      more: daily.results.length > pageSize,
    } satisfies BuyerFinance);
  }

  const parsed = writeInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw reject(422, 'input', 'Check the date, amount and required fields.');
  const input = parsed.data, now = new Date().toISOString();
  if ('day' in input && input.day > today) throw reject(422, 'date', 'Choose today or an earlier date.');
  if (input.action === 'createFunding') {
    await db.prepare(`INSERT INTO lg_buyer_funding_sources(id,workspace_id,cabinet,name,name_key,created_by,created_at)
      SELECT ?,?,?,?,?,?,? WHERE ${buyer.fence.sql} ON CONFLICT DO NOTHING`)
      .bind(input.id, workspace, cabinet, input.name, input.name.toLowerCase(), actor.userId, now, ...buyer.fence.values).run();
    const saved = await db.prepare(`SELECT name FROM lg_buyer_funding_sources
      WHERE id=? AND workspace_id=? AND cabinet=? AND ${buyer.fence.sql}`)
      .bind(input.id, workspace, cabinet, ...buyer.fence.values).first<string>('name');
    if (saved !== input.name) throw reject(409, 'funding_name', 'A funding source already uses this name.');
    return response({ id: input.id }, 201);
  }

  const fundingArgs = [workspace, cabinet, input.fundingId];
  if (input.fundingId && !await db.prepare(allowedFunding).bind(...fundingArgs).first()) {
    throw reject(404, 'funding', 'Funding source unavailable in this workspace.');
  }
  if (input.action === 'topUp') {
    await db.prepare(`INSERT INTO lg_buyer_funding_topups(id,workspace_id,funding_id,amount_minor,booked_on,created_by,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(${allowedFunding}) AND ${buyer.fence.sql} ON CONFLICT DO NOTHING`)
      .bind(input.id, workspace, input.fundingId, input.amountMinor, input.day, actor.userId, now,
        ...fundingArgs, ...buyer.fence.values).run();
    const saved = await db.prepare(`SELECT t.amount_minor AS amountMinor,t.booked_on AS day FROM lg_buyer_funding_topups t
      WHERE t.id=? AND t.workspace_id=? AND t.funding_id=? AND ${buyer.fence.sql}`)
      .bind(input.id, workspace, input.fundingId, ...buyer.fence.values).first<Pick<FundingTopup, 'amountMinor' | 'day'>>();
    if (saved?.amountMinor !== input.amountMinor || saved.day !== input.day) {
      throw reject(409, 'topup', 'Could not record this top-up. Refresh the page and try again.');
    }
    return response({ id: input.id }, 201);
  }

  const bookedAt = calendar.boundary(input.day);
  const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const fundingFence = `(?='' OR EXISTS(${allowedFunding}))`;
  const fundingValues = [input.fundingId, ...fundingArgs];
  if (input.revision === 0) {
    await db.prepare(`${authorized} INSERT INTO lg_spend(id,workspace_id,project_id,source_id,request_id,payload_hash,
      amount_minor,currency,occurred_at,note,created_at,buyer_cabinet,buyer_funding_id,buyer_report_day,buyer_report_label,buyer_revision,buyer_recorded_by)
      SELECT ?,a.workspaceId,a.projectId,a.id,?,?,?,'USD',?,'',?,?,?,?,?,1,? FROM authorized a
      WHERE a.id=? AND ${fundingFence} ON CONFLICT DO NOTHING`)
      .bind(...sources.values, input.id, 'buyer-finance:' + input.id, fingerprint, input.amountMinor, bookedAt, now,
        cabinet, input.fundingId, input.day, input.label, actor.userId, input.sourceId, ...fundingValues).run();
  } else {
    // Both statements execute in one D1 transaction. The new, server-generated change
    // ID authorizes exactly one update after all source, revision and duplicate checks.
    const changeId = crypto.randomUUID();
    const record = db.prepare(`${authorized} INSERT INTO lg_buyer_spend_changes(
      id,workspace_id,entry_id,revision,cabinet,actor_id,actor_name,actor_role,before_json,after_json,occurred_at)
      SELECT ?,s.workspace_id,s.id,s.buyer_revision+1,s.buyer_cabinet,?,?,?,
        json_object('amountMinor',s.amount_minor,'day',s.buyer_report_day,'label',coalesce(s.buyer_report_label,''),
          'project',prev.project,'source',prev.name,'agent',coalesce(prior.name,'')),
        json_object('amountMinor',?,'day',?,'label',?,'project',dest.project,'source',dest.name,'agent',coalesce(next.name,'')),?
      FROM lg_spend s JOIN authorized prev ON prev.id=s.source_id AND prev.projectId=s.project_id
      JOIN authorized dest ON dest.id=?
      LEFT JOIN lg_buyer_funding_sources prior ON prior.workspace_id=s.workspace_id AND prior.cabinet=s.buyer_cabinet
        AND prior.id=s.buyer_funding_id
      LEFT JOIN lg_buyer_funding_sources next ON next.workspace_id=s.workspace_id AND next.cabinet=s.buyer_cabinet AND next.id=?
      WHERE s.id=? AND s.workspace_id=? AND s.buyer_cabinet=? AND s.buyer_revision=?
        AND s.request_id NOT LIKE 'traffic-report:%' AND (?='' OR next.id IS NOT NULL)
        AND (s.source_id<>dest.id OR s.buyer_report_day IS NOT ? OR s.buyer_funding_id IS NOT ?
          OR s.buyer_report_label IS NOT ? OR s.amount_minor<>?)
        AND NOT EXISTS (SELECT 1 FROM lg_spend other
          WHERE other.workspace_id=s.workspace_id AND other.buyer_cabinet=s.buyer_cabinet AND other.id<>s.id
            AND other.source_id=dest.id AND other.buyer_report_day=? AND other.buyer_funding_id=?)`)
      .bind(...sources.values, changeId, actor.userId, actor.label, actor.membershipRole ?? actor.appRole,
        input.amountMinor, input.day, input.label, now, input.sourceId, input.fundingId,
        input.id, workspace, cabinet, input.revision, input.fundingId, input.day,
        input.fundingId, input.label, input.amountMinor, input.day, input.fundingId);
    const apply = db.prepare(`${authorized} UPDATE lg_spend AS s SET
      source_id=?,project_id=(SELECT projectId FROM authorized WHERE id=?),amount_minor=?,occurred_at=?,payload_hash=?,
      buyer_funding_id=?,buyer_report_day=?,buyer_report_label=?,buyer_revision=buyer_revision+1,buyer_recorded_by=?
      WHERE s.id=? AND s.workspace_id=? AND s.buyer_cabinet=? AND s.buyer_revision=?
        AND EXISTS (SELECT 1 FROM lg_buyer_spend_changes c
          WHERE c.id=? AND c.workspace_id=s.workspace_id AND c.entry_id=s.id AND c.revision=s.buyer_revision+1)`)
      .bind(...sources.values, input.sourceId, input.sourceId, input.amountMinor, bookedAt, fingerprint, input.fundingId,
        input.day, input.label, actor.userId, input.id, workspace, cabinet, input.revision, changeId);
    await db.batch([record, apply]);
  }
  const saved = await db.prepare(`${authorized} SELECT ${entryFields},s.payload_hash AS fingerprint
    FROM lg_spend s WHERE s.id=? AND s.workspace_id=? AND s.buyer_cabinet=? AND s.source_id IN (SELECT id FROM authorized)`)
    .bind(...sources.values, input.id, workspace, cabinet).first<DailySpend & { fingerprint: string }>();
  if (input.revision && saved?.revision === input.revision && saved.sourceId === input.sourceId &&
      saved.fundingId === input.fundingId && saved.day === input.day && saved.label === input.label &&
      saved.amountMinor === input.amountMinor) {
    return response({ id: saved.id, revision: saved.revision });
  }
  if (saved?.fingerprint !== fingerprint || saved.revision !== input.revision + 1) {
    const source = await db.prepare(`${authorized} SELECT id FROM authorized WHERE id=?`)
      .bind(...sources.values, input.sourceId).first();
    if (!source) throw reject(404, 'source', 'Traffic source unavailable in this workspace.');
    throw reject(409, 'spend', 'This date and funding source already have an entry, or the entry changed. Refresh to edit the saved spend.');
  }
  return response({ id: saved.id, revision: saved.revision });
}
