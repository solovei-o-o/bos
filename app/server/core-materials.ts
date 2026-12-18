import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

type Param = string | number;
type Actor = ResolvedSiteActor;
const singleLine = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const channel = z.enum(['meta', 'google']);
const kind = z.enum(['image', 'video', 'copy', 'landing', 'document']);
const linkedAsset = z.string().trim().max(2048).refine(raw => {
  if (!raw) return true;
  try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password; }
  catch { return false; }
});
const content = {
  name: singleLine(160), kind, assetUrl: linkedAsset, adCopy: z.string().trim().max(4000)
    .refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)),
};
const change = { requestId: z.guid(), id: singleLine(160), revision: z.number().int().positive() };
const mutation = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), requestId: z.guid(), sourceId: singleLine(160), creativeKey: singleLine(255), channel, ...content }).strict(),
  z.object({ action: z.literal('update'), ...change, ...content }).strict(),
  z.object({ action: z.literal('archive'), ...change }).strict(),
  z.object({ action: z.literal('restore'), ...change }).strict(),
]).refine(input => !('kind' in input) || (input.kind === 'copy' ? !!input.adCopy : !!input.assetUrl));
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0,10) === value && !value.startsWith('9999');
});
const filters = z.object({ from: day.optional(), to: day.optional(), sourceId: singleLine(160).optional(), channel: channel.optional(),
  state: z.enum(['active','archived','all']).default('active'), q: singleLine(120).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
}).strict();
const pageSize = 20;
const denied = (status: number, code: string): never => { throw new RequestDenied(status, code, code); };
function scope(actor: Actor) {
  const permission = membershipFence(actor);
  if (actor.appRole === 'owner' || actor.appRole === 'admin') return permission;
  const column = actor.appRole === 'affiliate_manager' ? 'manager_member_id' : 'affiliate_member_id';
  return { sql: `${permission.sql} AND EXISTS(SELECT 1 FROM lg_ops_partners link
    JOIN lg_members member ON member.workspace_id=link.workspace_id AND member.id=link.${column}
    JOIN json_each(member.project_ids_json) grant_row ON grant_row.value=link.project_id
    WHERE link.workspace_id=s.workspace_id AND link.source_id=s.id AND link.project_id=s.project_id
      AND link.team_id=s.team_id AND member.id=?)`, values: [...permission.values, actor.membershipId ?? ''] };
}
const sourceJoin = `FROM lg_sources s JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
  JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id`;
const active = 's.active=1 AND p.active=1 AND t.active=1';
const dayMs = 86400000;
const dateKey = (time: number) => new Date(time).toISOString().slice(0,10);

async function library(db: D1Database, actor: Actor, params: URLSearchParams) {
  const filter = filters.parse(Object.fromEntries(params));
  const today = dateKey(Date.now());
  const to = filter.to ?? today;
  const end = Date.parse(to + 'T00:00:00Z') + dayMs;
  const from = filter.from ?? dateKey(end - 30 * dayMs);
  if (from > to) denied(422, 'material_invalid');
  const after = from + 'T00:00:00.000Z', before = new Date(end).toISOString();
  const allowed = scope(actor);
  const catalog = `FROM lg_core_materials m JOIN lg_sources s ON s.id=m.source_id AND s.workspace_id=m.workspace_id
    WHERE m.workspace_id=? AND ${allowed.sql}`;
  const clauses: string[] = [];
  const values: (Param | null)[] = [actor.workspaceId, ...allowed.values];
  if (filter.sourceId) { clauses.push('m.source_id=?'); values.push(filter.sourceId); }
  if (filter.channel) { clauses.push('m.channel=?'); values.push(filter.channel); }
  if (filter.state !== 'all') { clauses.push('m.archived=?'); values.push(Number(filter.state === 'archived')); }
  if (filter.q) { clauses.push("instr(lower(m.name || ' ' || m.creative_key),lower(?))>0"); values.push(filter.q); }
  const selection = catalog + clauses.map(value => ' AND ' + value).join('');
  const order = 'ORDER BY updated_at DESC,id';
  const [sources, count, rows] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT s.id,s.name,p.name AS projectName,p.id AS projectId,(${active}) AS active ${sourceJoin}
      WHERE s.workspace_id=? AND ${allowed.sql} ORDER BY p.name,s.name,s.id`).bind(actor.workspaceId, ...allowed.values),
    db.prepare(`SELECT COUNT(*) AS total ${selection}`).bind(...values),
    db.prepare(`WITH page AS (SELECT m.* ${selection} ORDER BY m.updated_at DESC,m.id LIMIT ? OFFSET ?),
      cohort AS (SELECT l.id,l.workspace_id,l.quality_status,l.confirmation_status,l.updated_at,m.id AS material
        FROM page m JOIN lg_leads l ON l.workspace_id=m.workspace_id AND l.source_id=m.source_id AND l.creative=m.creative_key
        WHERE l.is_test=0 AND l.created_at>=? AND l.created_at<?),
      confirmed AS (SELECT DISTINCT c.id FROM cohort c JOIN lg_events e ON e.workspace_id=c.workspace_id AND e.lead_id=c.id
        WHERE e.type='lead.qualify' AND e.occurred_at<? AND json_extract(e.data_json,'$.status')='confirmed'),
      outcomes AS (SELECT c.id,MAX(f.status IN ('appointment_scheduled','appointment_held')) AS appointment,
          MAX(f.status='sale') AS sale
        FROM cohort c JOIN lg_deliveries d ON d.workspace_id=c.workspace_id AND d.lead_id=c.id
        JOIN lg_feedback f ON f.workspace_id=d.workspace_id AND f.delivery_id=d.id
        WHERE julianday(f.occurred_at)<julianday(?) GROUP BY c.id),
      metrics AS (SELECT c.material,COUNT(*) AS leads,SUM(c.quality_status='valid') AS valid,
          SUM(v.id IS NOT NULL OR (c.confirmation_status='confirmed' AND c.updated_at<?)) AS qualified,
          SUM(COALESCE(o.appointment,0)) AS appointments,SUM(COALESCE(o.sale,0)) AS sales
        FROM cohort c LEFT JOIN confirmed v ON v.id=c.id LEFT JOIN outcomes o ON o.id=c.id GROUP BY c.material)
      SELECT p.id,p.name,p.source_id AS sourceId,p.creative_key AS creativeKey,p.kind,p.channel,p.asset_url AS assetUrl,
        p.ad_copy AS adCopy,p.archived,p.revision,p.updated_at AS updated_at,COALESCE(x.leads,0) AS leads,
        COALESCE(x.valid,0) AS valid,COALESCE(x.qualified,0) AS qualified,COALESCE(x.appointments,0) AS appointments,
        COALESCE(x.sales,0) AS sales FROM page p LEFT JOIN metrics x ON x.material=p.id ${order}`)
      .bind(...values, pageSize, (filter.page - 1) * pageSize, after, before, before, before, before),
  ]);
  return { sources: sources.results, materials: rows.results, total: Number(count.results[0]?.total ?? 0),
    page: filter.page, pageSize, from, to };
}

async function save(db: D1Database, actor: Actor, body: unknown) {
  const input = mutation.parse(body);
  const allowed = scope(actor);
  const action = 'material.' + ({create:'created', update:'updated', archive:'archived', restore:'restored'} as const)[input.action];
  const receiptKind = 'core.' + action;
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
  const fingerprint = Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('');
  const token = crypto.randomUUID(), id = input.action === 'create' ? crypto.randomUUID() : input.id;
  const at = new Date().toISOString();
  const sourceGuard = `${sourceJoin} WHERE s.workspace_id=? AND ${allowed.sql}`;
  const bindings = [actor.workspaceId,...allowed.values];
  const prior = () => db.prepare(`SELECT r.action,r.payload_hash,r.target_id FROM lg_ops_requests r
    JOIN lg_core_materials m ON m.id=r.target_id AND m.workspace_id=r.workspace_id WHERE r.workspace_id=? AND r.created_by=? AND r.request_id=?
    AND EXISTS(SELECT 1 ${sourceGuard} AND s.id=m.source_id)`).bind(actor.workspaceId,actor.userId,input.requestId,...bindings)
    .first<{action:string;payload_hash:string;target_id:string}>();
  const readReceipt = (row: NonNullable<Awaited<ReturnType<typeof prior>>>) => {
    if (row.action !== receiptKind || row.payload_hash !== fingerprint) denied(409,'material_conflict');
    return { id: row.target_id };
  };
  const existing = await prior();
  if (existing) return readReceipt(existing);
  const receiptGuard = `NOT EXISTS(SELECT 1 FROM lg_ops_requests r WHERE r.workspace_id=? AND r.created_by=? AND r.request_id=?)`;
  const receiptArgs = [actor.workspaceId,actor.userId,input.requestId];
  let write: D1PreparedStatement;
  if (input.action === 'create') {
    write = db.prepare(`INSERT INTO lg_core_materials(id,workspace_id,source_id,name,channel,kind,asset_url,ad_copy,creative_key,archived,
      revision,updated_by,last_mutation_id,created_at,updated_at)
      SELECT ?,s.workspace_id,s.id,?,?,?,?,?,?,0,1,?,?,?,? ${sourceGuard} AND s.id=? AND ${active} AND ${receiptGuard}
      ON CONFLICT(workspace_id,source_id,creative_key) DO NOTHING`)
      .bind(id,input.name,input.channel,input.kind,input.assetUrl,input.adCopy,input.creativeKey,actor.userId,token,at,at,...bindings,input.sourceId,...receiptArgs);
  } else {
    const fields = input.action === 'update' ? ['name=?','kind=?','asset_url=?','ad_copy=?'] : ['archived=?'];
    const args = input.action === 'update' ? [input.name,input.kind,input.assetUrl,input.adCopy] : [Number(input.action === 'archive')];
    write = db.prepare(`UPDATE lg_core_materials AS m SET ${fields.join(',')},revision=revision+1,updated_by=?,last_mutation_id=?,updated_at=?
      WHERE m.workspace_id=? AND m.id=? AND m.revision=? AND m.archived=? AND ${receiptGuard} AND EXISTS(SELECT 1 ${sourceGuard}
        AND m.source_id=s.id ${input.action === 'archive' ? '' : 'AND ' + active})`)
      .bind(...args,actor.userId,token,at,actor.workspaceId,id,input.revision,Number(input.action === 'restore'),...receiptArgs,...bindings);
  }
  await actor.validate(db);
  await db.batch([write,
    db.prepare(`INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at)
      SELECT ?,workspace_id,?,?,?,?,id,? FROM lg_core_materials WHERE workspace_id=? AND id=? AND last_mutation_id=?`)
      .bind(token,input.requestId,actor.userId,receiptKind,fingerprint,at,actor.workspaceId,id,token),
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,workspace_id,?,?,id,json_object('sourceId',source_id,'channel',channel,'name',name),?
      FROM lg_core_materials WHERE workspace_id=? AND id=? AND last_mutation_id=?`)
      .bind(token,actor.userId,action,at,actor.workspaceId,id,token),
  ]);
  const receipt = await prior();
  if (!receipt) {
    await actor.validate(db);
    denied(409,'material_conflict');
  }
  return readReceipt(receipt!);
}

export async function handleCoreMaterialsRequest(request: Request, db: D1Database, actor: Actor): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/core/materials') return null;
  if (!['owner','admin','buying_head','affiliate_manager','affiliate'].includes(actor.appRole)) denied(403,'material_forbidden');
  await actor.validate(db);
  try {
    if (request.method !== 'GET' && request.method !== 'POST') denied(405,'material_method');
    const data = request.method === 'GET' ? await library(db,actor,url.searchParams) : await save(db,actor,await request.json());
    await actor.validate(db);
    return Response.json(data);
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) denied(422,'material_invalid');
    throw error;
  }
}
