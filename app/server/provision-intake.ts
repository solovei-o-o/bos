import { offsetDateTime } from './date-time.ts';
import {applyStaffLaunch} from './staff-launch.ts';
import { applySalesLaunch } from './sales-launch.ts';
import { z } from 'zod';
import { boundMutationBody, normalizedEmail, privateHeaders, RequestDenied } from './identity.ts';

type LaunchEnvironment = {
  LEADGEN_LAUNCH_SECRET?: string;
  LEADGEN_LAUNCH_CONFIG?: string;
  LEADGEN_OWNER_EMAIL?: string;
  LEADGEN_STAFF_LAUNCH?: string;
  LEADGEN_SALES_LAUNCH_PLAN?: string;
};
type Param = string | number | null;
type Row = Record<string, unknown>;

export const launchProvisionPath = '/api/leadgen/ingress/setup';
const workspaceId = 'leadgen-sites-v1';
const serviceActor = 'service:intake-launch';
const denial = () => new RequestDenied(401, 'launch_setup_denied', 'Launch setup authorization required.');
const disabled = () => new RequestDenied(503, 'launch_setup_disabled', 'Launch setup is unavailable.');
const conflict = () => new RequestDenied(409, 'launch_setup_conflict', 'Launch configuration conflicts with existing records.');
const hex32 = /^[0-9a-f]{64}$/;
const printable = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[\u0000-\u001f\u007f]/.test(value));
const launchConfig = z.object({
  expiresAt: offsetDateTime,
  projectId: printable(160), sourceName: printable(120), buyerEmail: z.string().trim().email().max(254),
  keyHash: z.string().regex(hex32), keySuffix: z.string().regex(/^[0-9a-f]{4}$/),
}).strict();
type LaunchConfig = z.infer<typeof launchConfig>;
const stmt = (db: D1Database, sql: string, params: Param[]) => db.prepare(sql).bind(...params);

function authorizeRelease(request: Request, env: LaunchEnvironment) {
  const expected = env.LEADGEN_LAUNCH_SECRET ?? '';
  const presented = request.headers.get('X-Leadgen-Launch-Secret') ?? '';
  if (!hex32.test(expected) || !hex32.test(presented)) throw denial();
  let difference = 0;
  for (let index = 0; index < 64; index++) difference |= expected.charCodeAt(index) ^ presented.charCodeAt(index);
  if (difference !== 0) throw denial();

}

function intakePlan(env: LaunchEnvironment): LaunchConfig {
  const configured = env.LEADGEN_LAUNCH_CONFIG ?? '';
  if (!configured || configured.length > 4096) throw disabled();
  let parsed: ReturnType<typeof launchConfig.safeParse>;
  try { parsed = launchConfig.safeParse(JSON.parse(configured)); } catch { throw disabled(); }
  if (!parsed.success || Date.parse(parsed.data.expiresAt) <= Date.now()) throw disabled();
  const buyerEmail = normalizedEmail(parsed.data.buyerEmail);
  if (!buyerEmail || buyerEmail === normalizedEmail(env.LEADGEN_OWNER_EMAIL)) throw disabled();
  return { ...parsed.data, buyerEmail };
}

async function receiptDigest(plan: LaunchConfig) {
  const bytes = new TextEncoder().encode(JSON.stringify([plan.projectId, plan.sourceName, plan.buyerEmail, plan.keyHash, plan.keySuffix]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
}

async function matchedSetup(db: D1Database, plan: LaunchConfig) {
  return stmt(db, `SELECT s.id AS source_id,t.id AS team_id,m.id AS member_id,partner.id AS partner_id
    FROM lg_sources s
    JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
    JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id
    JOIN lg_ops_partners partner ON partner.workspace_id=s.workspace_id AND partner.project_id=p.id
      AND partner.team_id=t.id AND partner.source_id=s.id
    JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.id=partner.affiliate_member_id
    JOIN lg_intake_keys k ON k.workspace_id=s.workspace_id AND k.source_id=s.id
    WHERE s.workspace_id=? AND s.project_id=? AND p.active=1 AND s.name=? AND s.active=1 AND s.mode='confirmation'
      AND json_array_length(s.zip_codes_json)=0 AND t.name=? AND t.active=1 AND partner.manager_member_id IS NULL
      AND m.email=? AND m.app_role='affiliate' AND ((m.status='pending' AND m.user_id IS NULL) OR (m.status='active' AND m.user_id IS NOT NULL))
      AND json_array_length(m.project_ids_json)=1 AND json_extract(m.project_ids_json,'$[0]')=p.id
      AND k.active=1 AND k.key_hash=? AND k.key_suffix=?
      AND (SELECT count(*) FROM lg_teams named_team WHERE named_team.workspace_id=t.workspace_id AND named_team.name=t.name COLLATE NOCASE)=1
      AND (SELECT count(*) FROM lg_sources named_source WHERE named_source.workspace_id=s.workspace_id AND named_source.project_id=s.project_id
        AND named_source.name=s.name COLLATE NOCASE)=1`,
  [workspaceId, plan.projectId, plan.sourceName, plan.sourceName, plan.buyerEmail, plan.keyHash, plan.keySuffix]).first<Row>();
}

function setupResponse(plan: LaunchConfig, row: Row, replayed: boolean) {
  return Response.json({ projectId: plan.projectId, teamId: row.team_id, sourceId: row.source_id,
    memberId: row.member_id, partnerId: row.partner_id, keySuffix: plan.keySuffix, replayed }, { status: replayed ? 200 : 201, headers: privateHeaders });
}

export async function handleLaunchProvision(request: Request, db: D1Database, env: LaunchEnvironment): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== launchProvisionPath || url.search) throw new RequestDenied(404, 'launch_setup_unavailable', 'Launch setup unavailable.');
  if (request.method !== 'POST') return Response.json({ code: 'launch_setup_method' }, { status: 405, headers: { ...privateHeaders, Allow: 'POST' } });
  const staffKey=request.headers.get('X-Leadgen-Staff-Release');
  if(staffKey===null)authorizeRelease(request, env);
  const bounded = await boundMutationBody(request, 4096);
  const raw = (await bounded.text()).trim();
  if (raw) {
    try { if (z.object({}).strict().safeParse(JSON.parse(raw)).success === false) throw Error(); }
    catch { throw new RequestDenied(422, 'launch_setup_input', 'Send an empty launch setup request.'); }
  }

  if(staffKey!==null)return applyStaffLaunch(db,env.LEADGEN_STAFF_LAUNCH,staffKey);
  if(env.LEADGEN_SALES_LAUNCH_PLAN)return applySalesLaunch(db,env.LEADGEN_SALES_LAUNCH_PLAN,env.LEADGEN_OWNER_EMAIL);
  const plan=intakePlan(env);
  const existing = await matchedSetup(db, plan);
  if (existing) return setupResponse(plan, existing, true);

  const at = new Date().toISOString(), receiptId = crypto.randomUUID(), teamId = crypto.randomUUID(), sourceId = crypto.randomUUID();
  const memberId = crypto.randomUUID(), partnerId = crypto.randomUUID(), fingerprint = await receiptDigest(plan);
  const receipt = 'EXISTS(SELECT 1 FROM lg_ops_requests WHERE workspace_id=? AND id=?)';
  const receiptArgs = [workspaceId, receiptId];
  const result = await db.batch([
    stmt(db, `INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE julianday(?)>julianday('now')
      AND EXISTS(SELECT 1 FROM lg_projects WHERE workspace_id=? AND id=? AND active=1)
      AND NOT EXISTS(SELECT 1 FROM lg_teams WHERE workspace_id=? AND name=? COLLATE NOCASE)
      AND NOT EXISTS(SELECT 1 FROM lg_sources WHERE workspace_id=? AND project_id=? AND name=? COLLATE NOCASE)
      AND NOT EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND email=? COLLATE NOCASE)
      AND (SELECT count(*) FROM lg_members WHERE workspace_id=?)<500
      AND NOT EXISTS(SELECT 1 FROM lg_intake_keys WHERE key_hash=?)
      ON CONFLICT(workspace_id,created_by,request_id) DO NOTHING`,
    [receiptId, workspaceId, 'launch:' + fingerprint, serviceActor, 'launch-intake', fingerprint, sourceId, at,
      plan.expiresAt, workspaceId, plan.projectId, workspaceId, plan.sourceName, workspaceId, plan.projectId, plan.sourceName,
      workspaceId, plan.buyerEmail, workspaceId, plan.keyHash]),
    stmt(db, `INSERT INTO lg_teams(id,workspace_id,name,active,revision,created_at,updated_at) SELECT ?,?,?,1,1,?,? WHERE ${receipt}`,
      [teamId, workspaceId, plan.sourceName, at, at, ...receiptArgs]),
    stmt(db, `INSERT INTO lg_sources(id,workspace_id,project_id,team_id,name,mode,zip_codes_json,active,revision,created_at,updated_at)
      SELECT ?,?,?,?,?,'confirmation','[]',1,1,?,? WHERE ${receipt}`,
    [sourceId, workspaceId, plan.projectId, teamId, plan.sourceName, at, at, ...receiptArgs]),
    stmt(db, `INSERT INTO lg_members(id,workspace_id,email,chatgpt_email,name,app_role,status,user_id,project_ids_json,revision,created_by,created_at,updated_at)
      SELECT ?,?,?,?,?,'affiliate','pending',NULL,?,1,?,?,? WHERE ${receipt}`,
    [memberId, workspaceId, plan.buyerEmail, plan.buyerEmail, plan.sourceName, JSON.stringify([plan.projectId]), serviceActor, at, at, ...receiptArgs]),
    stmt(db, `INSERT INTO lg_ops_partners(id,workspace_id,project_id,affiliate_member_id,manager_member_id,team_id,source_id,created_by,created_at,updated_at)
      SELECT ?,?,?,?,NULL,?,?,?,?,? WHERE ${receipt}`,
    [partnerId, workspaceId, plan.projectId, memberId, teamId, sourceId, serviceActor, at, at, ...receiptArgs]),
    stmt(db, `INSERT INTO lg_intake_keys(workspace_id,source_id,key_hash,key_suffix,active,revision,created_at,updated_at)
      SELECT ?,?,?,?,1,1,?,? WHERE ${receipt}`, [workspaceId, sourceId, plan.keyHash, plan.keySuffix, at, at, ...receiptArgs]),
    stmt(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,?,?,'launch.intake.provisioned',?,?,? WHERE ${receipt}`,
    [crypto.randomUUID(), workspaceId, serviceActor, sourceId, JSON.stringify({ projectId: plan.projectId, memberId, partnerId }), at, ...receiptArgs]),
  ]);

  const saved = await matchedSetup(db, plan);
  if (!saved) throw conflict();
  return setupResponse(plan, saved, !result[0].meta.changes);
}
