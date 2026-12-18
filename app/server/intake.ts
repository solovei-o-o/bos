import { z } from 'zod';
import { resolveZapDelivery } from './zapier-receipts.ts';
import { isCrmExecutive, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { boundMutationBody, privateHeaders, RequestDenied } from './identity.ts';
import { ApiError, receiveBuyerLead, type LeadgenActor } from './leadgen.ts';

type Row = Record<string, unknown>;
type Param = string | number | null;
const workspaceId = 'leadgen-sites-v1';
const ingressPath = '/api/leadgen/ingress';
const maxIngressBytes = 32 * 1024;
const sourceKeyPattern = /^Bearer (cdk_[0-9a-f]{64})$/i;
const sourceId = z.string().trim().min(1).max(160).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const keyInput = z.object({ action: z.enum(['rotate', 'revoke']), sourceId, revision: z.number().int().positive().optional() }).strict();
const stmt = (db: D1Database, sql: string, params: Param[]) => db.prepare(sql).bind(...params);
const one = (db: D1Database, sql: string, params: Param[]) => stmt(db, sql, params).first<Row>();
const now = () => new Date().toISOString();
const fromSource = `FROM lg_sources s
  JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
  JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id`;
const joinKey = 'JOIN lg_intake_keys k ON k.workspace_id=s.workspace_id AND k.source_id=s.id';
const sourceActive = 's.active=1 AND p.active=1 AND t.active=1';
const keyColumns = `s.id AS source_id,s.project_id,s.name AS source_name,(${sourceActive}) AS source_active,
  k.active,k.key_suffix,k.revision,k.created_at,k.updated_at`;

function deny(status: number, code: string, message: string): never {
  throw new RequestDenied(status, code, message);
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function keyHash(token: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
}

function metadata(row: Row) {
  return { sourceId: row.source_id, projectId: row.project_id, sourceName: row.source_name,
    active: Boolean(row.active), sourceActive: Boolean(row.source_active), keySuffix: row.key_suffix,
    revision: Number(row.revision), createdAt: row.created_at, updatedAt: row.updated_at };
}

async function currentKey(db: D1Database, actor: ResolvedSiteActor, id: string) {
  const fence = membershipFence(actor);
  return one(db, `SELECT ${keyColumns} ${fromSource} ${joinKey} WHERE s.workspace_id=? AND s.id=? AND ${fence.sql}`,
    [actor.workspaceId, id, ...fence.values]);
}

async function keyList(db: D1Database, actor: ResolvedSiteActor) {
  const fence = membershipFence(actor);
  const { results } = await stmt(db, `SELECT ${keyColumns} ${fromSource} ${joinKey}
    WHERE s.workspace_id=? AND ${fence.sql} ORDER BY s.name,s.id LIMIT 1001`, [actor.workspaceId, ...fence.values]).all<Row>();
  if (results.length > 1000) deny(413, 'intake_key_limit', 'Слишком много источников для списка ключей.');
  return { keys: results.map(metadata) };
}

async function changeKey(db: D1Database, actor: ResolvedSiteActor, body: unknown) {
  const input = keyInput.parse(body);
  const fence = membershipFence(actor);
  const source = await one(db, `SELECT s.id,(${sourceActive}) AS source_active ${fromSource}
    WHERE s.workspace_id=? AND s.id=? AND ${fence.sql}`, [actor.workspaceId, input.sourceId, ...fence.values]);
  if (!source) deny(404, 'intake_source_unavailable', 'Источник недоступен.');
  const previous = await currentKey(db, actor, input.sourceId);
  if ((previous ? Number(previous.revision) : undefined) !== input.revision) {
    deny(409, 'intake_key_conflict', 'Ключ изменился. Обновите список источников.');
  }
  const at = now();
  if (input.action === 'revoke') {
    if (!previous) deny(404, 'intake_key_unavailable', 'Ключ не создан.');
    if (!previous.active) return { key: metadata(previous) };
    await actor.validate(db);
    const written = await stmt(db, `UPDATE lg_intake_keys SET active=0,revision=revision+1,updated_at=?
      WHERE workspace_id=? AND source_id=? AND revision=? AND active=1 AND ${fence.sql}`,
    [at, actor.workspaceId, input.sourceId, input.revision!, ...fence.values]).run();
    if (!written.meta.changes) deny(409, 'intake_key_conflict', 'Ключ изменился. Обновите список источников.');
    const saved = await currentKey(db, actor, input.sourceId);
    if (!saved || saved.active || Number(saved.revision) !== input.revision! + 1) deny(409, 'intake_key_conflict', 'Ключ изменился. Обновите список источников.');
    return { key: metadata(saved) };
  }
  if (!source.source_active) deny(409, 'intake_source_inactive', 'Активируйте проект, команду и источник.');

  const token = 'cdk_' + toHex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await keyHash(token), suffix = token.slice(-4);
  await actor.validate(db);
  const written = input.revision === undefined
    ? await stmt(db, `INSERT INTO lg_intake_keys(workspace_id,source_id,key_hash,key_suffix,active,revision,created_at,updated_at)
        SELECT s.workspace_id,s.id,?,?,1,1,?,? ${fromSource}
        WHERE s.workspace_id=? AND s.id=? AND ${sourceActive} AND ${fence.sql}
        ON CONFLICT(workspace_id,source_id) DO NOTHING`,
      [digest, suffix, at, at, actor.workspaceId, input.sourceId, ...fence.values]).run()
    : await stmt(db, `UPDATE lg_intake_keys SET key_hash=?,key_suffix=?,active=1,revision=revision+1,updated_at=?
        WHERE workspace_id=? AND source_id=? AND revision=? AND ${fence.sql}
        AND EXISTS(SELECT 1 ${fromSource} WHERE s.workspace_id=lg_intake_keys.workspace_id
          AND s.id=lg_intake_keys.source_id AND ${sourceActive})`,
      [digest, suffix, at, actor.workspaceId, input.sourceId, input.revision, ...fence.values]).run();
  if (!written.meta.changes) deny(409, 'intake_key_conflict', 'Ключ или источник изменился. Обновите список источников.');
  const saved = await currentKey(db, actor, input.sourceId);
  if (!saved || !saved.active || Number(saved.revision) !== (input.revision ?? 0) + 1) {
    deny(409, 'intake_key_conflict', 'Ключ изменился. Обновите список источников.');
  }
  return { key: metadata(saved), token };
}

function ingressEndpoint(configured?: string) {
  try {
    const url = new URL(configured ?? '');
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/v1/leads') return url.href;
  } catch { /* Unconfigured or invalid origins are not advertised to staff. */ }
  return null;
}

export async function handleIntakeKeyRequest(request: Request, db: D1Database, actor: ResolvedSiteActor, configuredEndpoint?: string): Promise<Response | null> {
  if (!/^\/api\/(?:admin\/)?leadgen\/intake-keys$/.test(new URL(request.url).pathname)) return null;
  if (!isCrmExecutive(actor)) {
    deny(403, 'intake_admin_required', 'Ключи приёма доступны владельцу и администратору.');
  }
  await actor.validate(db);
  try {
    if (request.method !== 'GET' && request.method !== 'POST') {
      return Response.json({ code: 'intake_method', message: 'Only GET or POST is supported.' }, { status: 405, headers: { ...privateHeaders, Allow: 'GET, POST' } });
    }
    const result = request.method === 'GET' ? await keyList(db, actor) : await changeKey(db, actor, await request.json());
    await actor.validate(db);
    return Response.json({ ...result, endpoint: ingressEndpoint(configuredEndpoint) }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) deny(422, 'intake_input_invalid', 'Проверьте источник и действие с ключом.');
    throw error;
  }
}

export async function ingressActor(request: Request, db: D1Database): Promise<LeadgenActor> {
  const token = sourceKeyPattern.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token) deny(401, 'buyer_key_invalid', 'Invalid or inactive intake key.');
  const digest = await keyHash(token);
  const source = await one(db, `SELECT s.id,k.revision ${fromSource} ${joinKey}
    WHERE s.workspace_id=? AND k.key_hash=? AND k.active=1 AND ${sourceActive}`, [workspaceId, digest]);
  if (!source) deny(401, 'buyer_key_invalid', 'Invalid or inactive intake key.');
  const id = String(source.id);
  return { workspaceId, userId: `intake:${id}`, role: 'integration', sourceIntake: { sourceId: id, keyHash: digest, revision: Number(source.revision) } };
}

async function observeIntake(db:D1Database,actor:LeadgenActor|undefined,errorCode?:string){
  if(!actor?.sourceIntake) return;
  const now=new Date().toISOString();
  try {
    await db.prepare(`INSERT INTO lg_traffic_intake_status(workspace_id,source_id,last_event_at,last_success_at,last_error_at,last_error_code)
      VALUES (?,?,?,?,?,?) ON CONFLICT(workspace_id,source_id) DO UPDATE SET
        last_event_at=max(last_event_at,excluded.last_event_at),
        last_success_at=CASE WHEN excluded.last_success_at IS NOT NULL AND (last_success_at IS NULL OR last_success_at<=excluded.last_success_at)
          THEN excluded.last_success_at ELSE last_success_at END,
        last_error_at=CASE WHEN excluded.last_error_at IS NOT NULL AND (last_error_at IS NULL OR last_error_at<=excluded.last_error_at)
          THEN excluded.last_error_at ELSE last_error_at END,
        last_error_code=CASE WHEN excluded.last_error_at IS NOT NULL AND (last_error_at IS NULL OR last_error_at<=excluded.last_error_at)
          THEN excluded.last_error_code ELSE last_error_code END`)
      .bind(actor.workspaceId,actor.sourceIntake.sourceId,now,errorCode?null:now,errorCode?now:null,errorCode??null).run();
  } catch { console.warn('Traffic intake status could not be recorded.'); }
}

// The Sites handler performs the independent gateway authorization before this function runs.
export async function handleBuyerIngress(request: Request, db: D1Database): Promise<Response> {
  let actor:LeadgenActor|undefined;
  try {
    if (new URL(request.url).pathname !== ingressPath) deny(404, 'buyer_route_unavailable', 'Intake route unavailable.');
    if (request.method !== 'POST') {
      return Response.json({ code: 'buyer_method', message: 'Only POST is supported.' }, { status: 405, headers: { ...privateHeaders, Allow: 'POST' } });
    }
    if (request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      deny(415, 'buyer_json_required', 'Send application/json.');
    }
    const length = request.headers.get('Content-Length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxIngressBytes)) {
      deny(413, 'buyer_request_too_large', 'Request exceeds the 32 KiB limit.');
    }
    actor = await ingressActor(request, db);
    const bounded = await boundMutationBody(request, maxIngressBytes);
    const payload=await bounded.json();
    const managed=payload && typeof payload==='object' && Object.hasOwn(payload,'zapierConnection');
    const verified=actor;
    if(managed&&'test' in payload&&payload.test===true)actor=undefined; // A sample must not count as a real source event.
    const zap=managed?await resolveZapDelivery(db,verified,payload):null;
    if(zap?.test)return zap.response;
    const result = await receiveBuyerLead(db, zap?.actor??verified, zap?.body??payload);
    if(zap)await zap.record(String(result.lead.createdAt)).catch(()=>console.warn('Zapier delivery timestamp unavailable.'));
    await observeIntake(db,verified);
    return Response.json(result, { status: result.replayed ? 200 : 201, headers: privateHeaders });
  } catch (error) {
    if (error instanceof ApiError || error instanceof RequestDenied) {
      const code = error.status === 413 ? 'buyer_request_too_large' : error.code;
      await observeIntake(db,actor,code);
      const message = error.status === 413 ? 'Request exceeds the 32 KiB limit.' : error.message;
      const headers = error.status === 401 ? { ...privateHeaders, 'WWW-Authenticate': 'Bearer realm="Workspace bOS Intake"' } : privateHeaders;
      return Response.json({ code, message }, { status: error.status, headers });
    }
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      await observeIntake(db,actor,'buyer_input_invalid');
      return Response.json({ code: 'buyer_input_invalid', message: 'Check the JSON fields and explicit consent.' }, { status: 422, headers: privateHeaders });
    }
    await observeIntake(db,actor,'buyer_intake_failed');
    return Response.json({ code: 'buyer_intake_failed', message: 'Intake could not be completed. Retry with the same externalId.' }, { status: 500, headers: privateHeaders });
  }
}
