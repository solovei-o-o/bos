import { z } from 'zod';
import { isCrmExecutive, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

export type EventEnvironment = { BOS_WEBHOOK_FETCH?: typeof fetch; LEADGEN_EVENTS_SECRET?: string; LEADGEN_WEBHOOK_HOSTS?: string };
type Row = Record<string, unknown>;
type Param = string | number | null;
export const availableEvents = ['lead.received', 'lead.qualify', 'lead.assign', 'lead.routed', 'job.assigned', 'job.updated', 'client.feedback'] as const;
const stmt = (db: D1Database, sql: string, values: Param[] = []) => db.prepare(sql).bind(...values);
const first = (db: D1Database, sql: string, values: Param[] = []) => stmt(db, sql, values).first<Row>();
const all = async (db: D1Database, sql: string, values: Param[] = []) => (await stmt(db, sql, values).all<Row>()).results || [];
const iso = (time: number) => new Date(time).toISOString();
const deny = (status: number, code: string) => new RequestDenied(status, code, 'Проверьте настройки интеграции или обратитесь к владельцу.');
const signing = { algorithm: 'HMAC-SHA256', timestampHeader: 'X-Leadgen-Timestamp', eventIdHeader: 'X-Leadgen-Event-Id', idempotencyHeader: 'Idempotency-Key', signatureHeader: 'X-Leadgen-Signature', signedContent: 'timestamp.rawBody' };
const text = z.string().trim().min(1).max(160).refine(value => !Array.from(value).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127));
const destinationInput = z.object({ id: text.optional(), revision: z.number().int().positive().optional(), name: text,
  scopeType: z.enum(['project', 'source', 'client']), projectId: text, sourceId: text.optional(), clientId: text.optional(),
  endpoint: z.string().min(1).max(2048), events: z.array(z.enum(availableEvents)).min(1).max(availableEvents.length),
  active: z.boolean(), retrySafe: z.boolean().default(false),
}).strict();
function admin(actor: ResolvedSiteActor) {
  if (!isCrmExecutive(actor)) throw deny(403, 'events_admin_required');
}
function publicHost(host: string) {
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) && host.includes('.') && !host.includes('..')
    && host.split('.').every(part => part.length <= 63 && !part.startsWith('-') && !part.endsWith('-'))
    && !/^\d+(?:\.\d+)*$/.test(host) && !/(?:^|\.)(?:localhost|local|internal|invalid|test|example|onion|home|arpa|nip\.io|sslip\.io|lvh\.me|localtest\.me)$/.test(host)
    && !/^0x[0-9a-f]+$/i.test(host);
}
export function approvedWebhookHosts(env: EventEnvironment): string[] {
  return [...new Set((env.LEADGEN_WEBHOOK_HOSTS || '').split(',').map(value => value.trim().toLowerCase()).filter(publicHost))].sort();
}
export function validateWebhookEndpoint(value: string, env: EventEnvironment): string {
  let url: URL; try { url = new URL(value); } catch { throw deny(422, 'events_endpoint_invalid'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port && url.port !== '443'
    || !publicHost(url.hostname) || !approvedWebhookHosts(env).includes(url.hostname)) throw deny(422, 'events_endpoint_not_approved');
  return url.href;
}
function masterKey(env: EventEnvironment): Uint8Array<ArrayBuffer> {
  if (!/^[a-fA-F0-9]{64}$/.test(env.LEADGEN_EVENTS_SECRET || '')) throw deny(503, 'events_secret_unavailable');
  return Uint8Array.from((env.LEADGEN_EVENTS_SECRET!).match(/.{2}/g)!, value => parseInt(value, 16));
}
const utf8 = (value: string) => new TextEncoder().encode(value);
const base64 = (value: Uint8Array) => btoa(String.fromCharCode(...value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unbase64(value: string): Uint8Array<ArrayBuffer> { return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); }
async function encrypt(secret: string, env: EventEnvironment, workspaceId: string, id: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', masterKey(env), 'AES-GCM', false, ['encrypt']);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(JSON.stringify(['leadgen-events-v1', workspaceId, id])) }, key, utf8(secret));
  return 'ev1.' + base64(iv) + '.' + base64(new Uint8Array(encrypted));
}
async function decrypt(value: string, env: EventEnvironment, workspaceId: string, id: string) {
  const parts = value.split('.'); if (parts.length !== 3 || parts[0] !== 'ev1') throw deny(503, 'events_secret_unavailable');
  const key = await crypto.subtle.importKey('raw', masterKey(env), 'AES-GCM', false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unbase64(parts[1]), additionalData: utf8(JSON.stringify(['leadgen-events-v1', workspaceId, id])) }, key, unbase64(parts[2])));
}
async function signature(secret: string, timestamp: string, body: string) {
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(timestamp + '.' + body)));
  return 'sha256=' + Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}
function parseJson(value: unknown): Record<string, unknown> { try { const result = JSON.parse(String(value)); return result && !Array.isArray(result) && typeof result === 'object' ? result : {}; } catch { return {}; } }
function list(value: unknown): string[] { try { const result = JSON.parse(String(value)); return Array.isArray(result) ? result.filter(item => typeof item === 'string') : []; } catch { return []; } }
function dto(row: Row) {
  return { id: String(row.id), name: String(row.name), scopeType: String(row.scope_type), projectId: String(row.project_id),
    ...(row.source_id ? { sourceId: String(row.source_id) } : {}), ...(row.client_id ? { clientId: String(row.client_id) } : {}),
    endpoint: String(row.endpoint), events: list(row.events_json), active: row.active === 1, retrySafe: row.retry_safe === 1,
    revision: Number(row.revision), hasSecret: !!row.secret_ciphertext, createdAt: String(row.created_at), updatedAt: String(row.updated_at) };
}
async function bindings(db: D1Database, actor: ResolvedSiteActor, input: z.infer<typeof destinationInput>) {
  if (!await first(db, 'SELECT id FROM lg_projects WHERE workspace_id=? AND id=?', [actor.workspaceId, input.projectId])) throw deny(422, 'events_scope_invalid');
  if (input.scopeType === 'source') {
    if (!input.sourceId || input.clientId || !await first(db, 'SELECT id FROM lg_sources WHERE workspace_id=? AND id=? AND project_id=?', [actor.workspaceId, input.sourceId, input.projectId])) throw deny(422, 'events_scope_invalid');
  } else if (input.scopeType === 'client') {
    if (!input.clientId || input.sourceId || !await first(db, 'SELECT id FROM lg_clients WHERE workspace_id=? AND id=? AND project_id=?', [actor.workspaceId, input.clientId, input.projectId])) throw deny(422, 'events_scope_invalid');
  } else if (input.sourceId || input.clientId) throw deny(422, 'events_scope_invalid');
}

export async function handleEventsRequest(request: Request, db: D1Database, actor: ResolvedSiteActor, env: EventEnvironment): Promise<Response | null> {
  const pathname = new URL(request.url).pathname;
  if (!/^\/api\/(?:admin\/)?leadgen\/(?:events|events\/drain)$/.test(pathname)) return null;
  const path = pathname.replace(/^\/api\/(?:admin\/)?leadgen\//, '');
  if (path !== 'events' && path !== 'events/drain') return null;
  admin(actor); await actor.validate(db);
  try {
    if (path === 'events' && request.method === 'GET') {
      const destinations = await all(db, 'SELECT * FROM lg_event_destinations WHERE workspace_id=? ORDER BY created_at DESC,id LIMIT 101', [actor.workspaceId]);
      const queue = await all(db, `SELECT q.*,e.type FROM lg_event_queue q JOIN lg_outbound_events e ON e.id=q.event_id AND e.workspace_id=q.workspace_id WHERE q.workspace_id=? ORDER BY q.created_at DESC,q.id DESC LIMIT 200`, [actor.workspaceId]);
      const counts = await all(db, 'SELECT state,count(*) AS count FROM lg_event_queue WHERE workspace_id=? GROUP BY state', [actor.workspaceId]);
      await actor.validate(db);
      return Response.json({ destinations: destinations.map(dto), queue: queue.map(row => ({ id: row.id, eventId: row.event_id, destinationId: row.destination_id, type: row.type, state: row.state, attempts: row.attempts, nextAttemptAt: row.next_attempt_at, httpStatus: row.http_status, errorCode: row.error_code, createdAt: row.created_at, updatedAt: row.updated_at })), counts: Object.fromEntries(counts.map(row => [String(row.state), Number(row.count)])), availableEvents, signing, webhookConfigured: /^[a-fA-F0-9]{64}$/.test(env.LEADGEN_EVENTS_SECRET || '') && approvedWebhookHosts(env).length > 0, approvedHosts: approvedWebhookHosts(env) });
    }
    if (path === 'events' && request.method === 'POST') {
      const input = destinationInput.parse(await request.json());
      if (new Set(input.events).size !== input.events.length) throw deny(422, 'events_input_invalid');
      const endpoint = validateWebhookEndpoint(input.endpoint, env); masterKey(env);
      await bindings(db, actor, input);
      const old = input.id ? await first(db, 'SELECT * FROM lg_event_destinations WHERE workspace_id=? AND id=?', [actor.workspaceId, input.id]) : null;
      if (input.id && !old) throw deny(404, 'events_destination_not_found');
      if (old && (input.revision !== old.revision || old.scope_type !== input.scopeType || old.project_id !== input.projectId || (old.source_id || undefined) !== input.sourceId || (old.client_id || undefined) !== input.clientId)) throw deny(409, 'events_revision_conflict');
      if (!old && input.revision !== undefined) throw deny(422, 'events_input_invalid');
      const id = old ? String(old.id) : crypto.randomUUID(), mutation = crypto.randomUUID(), at = iso(Date.now());
      const secret = old?.secret_ciphertext ? undefined : 'lgwh_' + base64(crypto.getRandomValues(new Uint8Array(32)));
      const ciphertext = old?.secret_ciphertext ? String(old.secret_ciphertext) : await encrypt(secret!, env, actor.workspaceId, id);
      await actor.validate(db); const fence = membershipFence(actor);
      const write = old
        ? stmt(db, `UPDATE lg_event_destinations SET name=?,endpoint=?,events_json=?,active=?,retry_safe=?,secret_ciphertext=?,revision=revision+1,last_mutation_id=?,created_by=?,creator_member_id=?,creator_revision=?,updated_at=? WHERE workspace_id=? AND id=? AND revision=? AND ${fence.sql}`,
          [input.name, endpoint, JSON.stringify(input.events), +input.active, +input.retrySafe, ciphertext, mutation, actor.userId, actor.membershipId || null, actor.membershipRevision ?? null, at, actor.workspaceId, id, input.revision!, ...fence.values])
        : stmt(db, `INSERT INTO lg_event_destinations(id,workspace_id,name,scope_type,project_id,source_id,client_id,endpoint,events_json,secret_ciphertext,active,retry_safe,revision,created_by,creator_member_id,creator_revision,last_mutation_id,created_at,updated_at)
          SELECT ?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,? WHERE ${fence.sql} AND (SELECT count(*) FROM lg_event_destinations WHERE workspace_id=?)<100`,
          [id, actor.workspaceId, input.name, input.scopeType, input.projectId, input.sourceId || null, input.clientId || null, endpoint, JSON.stringify(input.events), ciphertext, +input.active, +input.retrySafe, actor.userId, actor.membershipId || null, actor.membershipRevision ?? null, mutation, at, at, ...fence.values, actor.workspaceId]);
      const result = await db.batch([write, stmt(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at) SELECT ?,workspace_id,?,'event.destination.saved',id,?,? FROM lg_event_destinations WHERE workspace_id=? AND id=? AND last_mutation_id=?`, [crypto.randomUUID(), actor.userId, JSON.stringify({ scopeType: input.scopeType, active: input.active, revision: old ? Number(old.revision) + 1 : 1 }), at, actor.workspaceId, id, mutation])]);
      if (!result[0].meta.changes) { await actor.validate(db); throw deny(409, 'events_revision_conflict'); }
      const saved = await first(db, 'SELECT * FROM lg_event_destinations WHERE workspace_id=? AND id=?', [actor.workspaceId, id]);
      await actor.validate(db);
      return Response.json({ destination: dto(saved!), ...(secret ? { secret } : {}) }, { status: old ? 200 : 201 });
    }
    if (path === 'events/drain' && request.method === 'POST') {
      z.object({}).strict().parse(await request.json()); masterKey(env);
      if (!approvedWebhookHosts(env).length) throw deny(503, 'events_hosts_unavailable');
      await actor.validate(db);
      const result = await drainEventQueue(db, env, { workspaceId: actor.workspaceId, limit: 3, authority: () => actor.validate(db), permission: membershipFence(actor) });
      await actor.validate(db); return Response.json(result);
    }
    throw deny(404, 'events_route_unavailable');
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) throw deny(422, 'events_input_invalid');
    throw error;
  }
}

// Correlated admission is repeated on the final lease CAS, after crypto preparation.
// Exact approved hosts are an operator-verified public DNS boundary, never a user-supplied allowlist.
const sendable = `EXISTS(SELECT 1 FROM lg_event_destinations d JOIN lg_outbound_events e ON e.id=lg_event_queue.event_id AND e.workspace_id=d.workspace_id
 JOIN lg_leads l ON l.id=e.lead_id AND l.workspace_id=e.workspace_id
 JOIN lg_projects p ON p.id=l.project_id AND p.workspace_id=l.workspace_id
 JOIN lg_sources s ON s.id=l.source_id AND s.workspace_id=l.workspace_id AND s.project_id=p.id
 JOIN lg_teams t ON t.id=l.team_id AND t.workspace_id=l.workspace_id AND t.id=s.team_id
 WHERE d.id=lg_event_queue.destination_id AND d.workspace_id=lg_event_queue.workspace_id AND d.revision=lg_event_queue.destination_revision AND d.active=1
 AND p.active=1 AND s.active=1 AND t.active=1 AND l.is_test=0 AND l.consent_allowed=1 AND d.project_id=e.project_id
 AND EXISTS(SELECT 1 FROM json_each(d.events_json) WHERE value=e.type)
 AND (d.scope_type='project' OR (d.scope_type='source' AND d.source_id=e.source_id) OR (d.scope_type='client' AND (d.client_id=e.client_id OR (e.client_id IS NULL AND EXISTS(SELECT 1 FROM lg_deliveries transfer WHERE transfer.workspace_id=e.workspace_id AND transfer.lead_id=e.lead_id AND transfer.client_id=d.client_id AND transfer.state IN ('queued','accepted','unknown')))) AND EXISTS(SELECT 1 FROM lg_clients c WHERE c.id=d.client_id AND c.workspace_id=d.workspace_id AND c.project_id=d.project_id AND c.active=1)))
 AND (d.creator_member_id IS NULL OR EXISTS(SELECT 1 FROM lg_members m WHERE m.id=d.creator_member_id AND m.workspace_id=d.workspace_id AND m.user_id=d.created_by AND m.app_role IN ('admin','buying_head') AND m.status='active' AND m.revision=d.creator_revision)))`;
function payload(row: Row): string {
  const raw = parseJson(row.payload_json), safe: Record<string, unknown> = {};
  for (const key of ['schemaVersion', 'eventId', 'type', 'occurredAt', 'leadId', 'projectId', 'qualityStatus', 'qualityReason', 'confirmationStatus', 'callbackAt', 'assigned', 'jobId', 'status']) {
    if (raw[key] === null || typeof raw[key] === 'boolean' || typeof raw[key] === 'number' || typeof raw[key] === 'string' && String(raw[key]).length <= 180) safe[key] = raw[key];
  }
  if (row.scope_type === 'source' && row.source_id === row.event_source_id) {
    const attribution = parseJson(row.attribution_json), safeAttribution: Record<string, string> = {};
    for (const key of ['externalId', 'campaign', 'creative', 'subid']) if (typeof attribution[key] === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(String(attribution[key]))) safeAttribution[key] = String(attribution[key]);
    safe.attribution = safeAttribution;
  }
  return JSON.stringify(safe);
}
export type DrainOptions = { fetch?: typeof fetch; limit?: number; workspaceId?: string; now?: () => number; authority?: () => Promise<void>; permission?: { sql: string; values: Param[] } };
export async function drainEventQueue(db: D1Database, env: EventEnvironment, options: DrainOptions = {}) {
  const result = { claimed: 0, delivered: 0, retry: 0, failed: 0, unknown: 0, cancelled: 0, recovered: 0 };
  // Configuration absence must never consume or falsely acknowledge a queued event.
  if (!/^[a-fA-F0-9]{64}$/.test(env.LEADGEN_EVENTS_SECRET || '') || !approvedWebhookHosts(env).length) return result;
  const time = options.now || Date.now, at = iso(time()), scope = options.workspaceId ? ' AND workspace_id=?' : '', values: Param[] = options.workspaceId ? [options.workspaceId] : [];
  const permission = options.permission || { sql: '1=1', values: [] };
  await options.authority?.();
  const recovery = await db.batch([
    stmt(db, `UPDATE lg_event_attempts SET state='unknown',error_code='lease_expired',finished_at=? WHERE state='sending' AND queue_id IN (SELECT id FROM lg_event_queue WHERE state='sending' AND lease_expires_at<=?${scope})`, [at, at, ...values]),
    stmt(db, `UPDATE lg_event_queue SET state=CASE WHEN attempts<5 AND EXISTS(SELECT 1 FROM lg_event_destinations d WHERE d.id=destination_id AND d.retry_safe=1) THEN 'retry' ELSE 'unknown' END,error_code='lease_expired',lease_token=NULL,lease_expires_at=NULL,next_attempt_at=?,updated_at=? WHERE state='sending' AND lease_expires_at<=?${scope}`, [at, at, at, ...values]),
    stmt(db, `UPDATE lg_event_queue SET state='cancelled',error_code='admission_changed',updated_at=? WHERE state IN ('queued','retry')${scope} AND NOT (${sendable})`, [at, ...values]),
  ]);
  result.recovered = recovery[1].meta.changes || 0; result.cancelled = recovery[2].meta.changes || 0;
  const candidates = await all(db, `SELECT id FROM lg_event_queue WHERE state IN ('queued','retry') AND next_attempt_at<=?${scope} ORDER BY next_attempt_at,created_at,id LIMIT ?`, [at, ...values, Math.max(1, Math.min(25, options.limit ?? 10))]);
  for (const candidate of candidates) {
    await options.authority?.();
    const row = await first(db, `SELECT q.*,d.endpoint,d.secret_ciphertext,d.retry_safe,d.scope_type,d.source_id,e.source_id AS event_source_id,e.payload_json,e.attribution_json FROM lg_event_queue q JOIN lg_event_destinations d ON d.id=q.destination_id AND d.workspace_id=q.workspace_id JOIN lg_outbound_events e ON e.id=q.event_id AND e.workspace_id=q.workspace_id WHERE q.id=? AND q.state IN ('queued','retry')`, [String(candidate.id)]);
    if (!row) continue;
    let endpoint: string, body: string, signed: string;
    const timestamp = String(Math.floor(time() / 1000));
    try {
      endpoint = validateWebhookEndpoint(String(row.endpoint), env); body = payload(row);
      const secret = await decrypt(String(row.secret_ciphertext), env, String(row.workspace_id), String(row.destination_id));
      signed = await signature(secret, timestamp, body);
    } catch {
      await stmt(db, "UPDATE lg_event_queue SET state='failed',error_code='configuration_unavailable',updated_at=? WHERE id=? AND state IN ('queued','retry')", [iso(time()), String(row.id)]).run();
      result.failed++; continue;
    }
    await options.authority?.();
    const token = crypto.randomUUID(), claimedAt = iso(time());
    const claim = await db.batch([
      stmt(db, `UPDATE lg_event_queue SET state='sending',attempts=attempts+1,lease_token=?,lease_expires_at=?,updated_at=? WHERE id=? AND state IN ('queued','retry') AND next_attempt_at<=? AND attempts<5 AND (${permission.sql}) AND ${sendable}`, [token, iso(time() + 30_000), claimedAt, String(row.id), claimedAt, ...permission.values]),
      stmt(db, `INSERT INTO lg_event_attempts(id,workspace_id,queue_id,attempt,lease_token,state,started_at) SELECT ?,workspace_id,id,attempts,?,'sending',? FROM lg_event_queue WHERE id=? AND lease_token=? AND state='sending'`, [crypto.randomUUID(), token, claimedAt, String(row.id), token]),
    ]);
    if (!claim[0].meta.changes) continue;
    result.claimed++;
    let status: number | null = null, state: 'delivered' | 'retry' | 'failed' | 'unknown', errorCode: string | null = null;
    try {
      const response = await (options.fetch || env.BOS_WEBHOOK_FETCH || fetch)(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': String(row.id), 'X-Leadgen-Event-Id': String(row.event_id), 'X-Leadgen-Timestamp': timestamp, 'X-Leadgen-Signature': signed }, body, redirect: 'manual', signal: AbortSignal.timeout(8_000) });
      status = response.status; await response.body?.cancel();
      if (status >= 200 && status < 300) state = 'delivered';
      else if (status === 429 || status >= 500) { state = row.retry_safe === 1 && Number(row.attempts) + 1 < 5 ? 'retry' : 'unknown'; errorCode = 'http_uncertain'; }
      else { state = 'failed'; errorCode = status >= 300 && status < 400 ? 'redirect_rejected' : 'http_rejected'; }
    } catch { state = row.retry_safe === 1 && Number(row.attempts) + 1 < 5 ? 'retry' : 'unknown'; errorCode = 'transport_uncertain'; }
    const finished = time(), nextAttempt = iso(finished + Math.min(3_600_000, 30_000 * 2 ** Number(row.attempts)));
    const completed = await db.batch([
      stmt(db, `UPDATE lg_event_queue SET state=?,http_status=?,error_code=?,next_attempt_at=?,lease_token=NULL,lease_expires_at=NULL,updated_at=? WHERE id=? AND state='sending' AND lease_token=?`, [state, status, errorCode, nextAttempt, iso(finished), String(row.id), token]),
      stmt(db, `UPDATE lg_event_attempts SET state=?,http_status=?,error_code=?,finished_at=? WHERE queue_id=? AND lease_token=? AND state='sending'`, [state, status, errorCode, iso(finished), String(row.id), token]),
    ]);
    if (completed[0].meta.changes) result[state]++;
  }
  return result;
}
