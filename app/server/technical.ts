import { handleGarageDomains } from './garage-domains.ts';
import { z } from 'zod';
import { isCrmExecutive, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

type Row = Record<string, unknown>;
type Param = string | number | null;
const statement = (db: D1Database, sql: string, values: Param[] = []) => db.prepare(sql).bind(...values);
const first = (db: D1Database, sql: string, values: Param[] = []) => statement(db, sql, values).first<Row>();
const short = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const toolInput = z.object({
  name: short(120), category: z.enum(['tracking', 'forms', 'telephony', 'analytics', 'documentation', 'other']),
  url: z.string().trim().max(2000).transform(value => {
    try {
      const url = new URL(value), host = url.hostname.toLowerCase();
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port && url.port !== '443'
        || !host.includes('.') || /^\d+(?:\.\d+){3}$/.test(host) || host.includes(':')
        || ['localhost', '.localhost', '.local', '.internal', '.test', '.invalid'].some(suffix => host === suffix || host.endsWith(suffix))) return '';
      return url.href;
    } catch { return ''; }
  }).pipe(z.string().min(1)),
  description: z.string().trim().max(1000).default(''), active: z.boolean().default(true),
  revision: z.number().int().positive().optional(),
}).strict();
const createInput = toolInput.extend({ requestId: z.guid().optional() });
const dto = (row: Row) => ({ id: String(row.id), name: String(row.name), category: String(row.category), url: String(row.url),
  description: String(row.description), active: Boolean(row.active), revision: Number(row.revision),
  createdAt: String(row.created_at), updatedAt: String(row.updated_at) });

export async function handleTechnicalRequest(request: Request, db: D1Database, actor: ResolvedSiteActor): Promise<Response | null> {
  const path = new URL(request.url).pathname.replace(/^\/api\/(?:admin\/)?leadgen\//, '');
  if (!path.startsWith('technical/')) return null;
  if (path === 'technical/garage-domains') return handleGarageDomains(request,db,actor);
  if (!isCrmExecutive(actor) && actor.appRole !== 'tech') throw new RequestDenied(403, 'site_technical_forbidden', 'Технические настройки доступны владельцу, администратору и техспециалисту.');
  await actor.validate(db);
  if (path === 'technical/tools' && request.method === 'GET') {
    const result = await statement(db, 'SELECT * FROM lg_technical_tools WHERE workspace_id=? ORDER BY name,id LIMIT 1001', [actor.workspaceId]).all<Row>();
    await actor.validate(db);
    if (result.results.length > 1000) throw new RequestDenied(413, 'site_tool_limit', 'Слишком много технических инструментов.');
    return Response.json({ tools: result.results.map(dto), categories: ['tracking', 'forms', 'telephony', 'analytics', 'documentation', 'other'], executionEnabled: false });
  }
  const match = /^technical\/tools\/([^/]+)$/.exec(path), create = path === 'technical/tools' && request.method === 'POST';
  if (!create && !(match && request.method === 'PUT')) throw new RequestDenied(404, 'site_technical_route_unavailable', 'Техническое действие недоступно.');
  try {
    const raw = await request.json();
    const p = create ? createInput.parse(raw) : { ...toolInput.parse(raw), requestId: undefined };
    let id = create ? crypto.randomUUID() : decodeURIComponent(match![1]);
    const old = create ? null : await first(db, 'SELECT * FROM lg_technical_tools WHERE workspace_id=? AND id=?', [actor.workspaceId, id]);
    if (!create && !old) throw new RequestDenied(404, 'site_tool_not_found', 'Инструмент не найден.');
    if (!create && p.revision !== old!.revision) throw new RequestDenied(409, 'site_tool_revision_conflict', 'Инструмент изменился. Обновите список.');
    await actor.validate(db);
    const at = new Date().toISOString(), token = crypto.randomUUID(), fence = membershipFence(actor);
    const requestKey = p.requestId ? [actor.workspaceId, actor.userId, p.requestId] : [];
    const receiptGuard = p.requestId ? ' AND NOT EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=? AND created_by=? AND request_id=?)' : '';
    const write = create
      ? statement(db, `INSERT INTO lg_technical_tools(id,workspace_id,name,category,url,description,active,revision,last_mutation_id,created_by,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,1,?,?,?,? WHERE ${fence.sql} AND (SELECT count(*) FROM lg_technical_tools WHERE workspace_id=?)<1000${receiptGuard}`,
        [id, actor.workspaceId, p.name, p.category, p.url, p.description, +p.active, token, actor.userId, at, at, ...fence.values, actor.workspaceId, ...requestKey])
      : statement(db, `UPDATE lg_technical_tools SET name=?,category=?,url=?,description=?,active=?,revision=revision+1,last_mutation_id=?,updated_at=? WHERE workspace_id=? AND id=? AND revision=? AND ${fence.sql}`,
        [p.name, p.category, p.url, p.description, +p.active, token, at, actor.workspaceId, id, p.revision!, ...fence.values]);
    const batch = [write, statement(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,workspace_id,?,?,?,?,? FROM lg_technical_tools WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
      [crypto.randomUUID(), actor.userId, create ? 'technical.tool.created' : 'technical.tool.updated', id,
        JSON.stringify({ category: p.category, active: p.active }), at, actor.workspaceId, id, token])];
    let fingerprint: string | undefined;
    if (p.requestId) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([p.name,p.category,p.url,p.description,p.active])));
      fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      batch.push(statement(db, `INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at)
        SELECT ?,workspace_id,?,created_by,'technical.tool.created',?,id,? FROM lg_technical_tools WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
        [token, p.requestId, fingerprint, at, actor.workspaceId, id, token]));
    }
    const result = await db.batch(batch);
    const changed = Boolean(result[0].meta.changes);
    if (!changed) {
      await actor.validate(db);
      const receipt = p.requestId && await first(db, 'SELECT action,payload_hash,target_id FROM lg_ops_requests WHERE workspace_id=? AND created_by=? AND request_id=?', requestKey);
      if (!receipt) throw new RequestDenied(409, create ? 'site_tool_limit' : 'site_tool_revision_conflict', 'Настройки изменились. Обновите список.');
      if (receipt.action !== 'technical.tool.created' || receipt.payload_hash !== fingerprint)
        throw new RequestDenied(409, 'site_tool_request_conflict', 'Этот идентификатор запроса уже использован для другого действия.');
      id = String(receipt.target_id);
    }
    const saved = await first(db, 'SELECT * FROM lg_technical_tools WHERE workspace_id=? AND id=?', [actor.workspaceId, id]);
    await actor.validate(db);
    if (!saved) throw new RequestDenied(404, 'site_tool_not_found', 'Инструмент не найден.');
    return Response.json({ tool: dto(saved), executionEnabled: false, ...(p.requestId ? { replayed: !changed } : {}) }, { status: create && changed ? 201 : 200 });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof URIError) throw new RequestDenied(422, 'site_tool_input_invalid', 'Проверьте поля инструмента. Нужен HTTPS-адрес без секретов и параметров.');
    throw error;
  }
}
