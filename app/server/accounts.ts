import {assignmentSQL,assignedBuyingLead,danMetaMember,type AstraAssignment} from './astra-assignment.ts';
import { readTeamPrincipal } from './team/session.ts';
import { z } from 'zod';
import { normalizedEmail, readNativeSiteIdentity, RequestDenied, type IdentityEnvironment } from './identity.ts';

import { loginInput, newPasswordVerifier, readPasswordPrincipal, usernamePause } from './password-auth.ts';
import type { KeyEnvironment } from '../vault/crypto.ts';

type Row = Record<string, unknown>;
type Param = string | number | null;
const memberRoles = ['admin', 'buying_head', 'tech', 'manager', 'sales_head', 'worker', 'affiliate_manager', 'affiliate', 'finance', 'supervisor', 'shift_lead', 'desk_supervisor', 'founder_assistant','devops','project_manager'] as const;
type MemberRole = typeof memberRoles[number];
export type AppRole = 'owner' | Exclude<MemberRole,'desk_supervisor'|'founder_assistant'|'devops'|'project_manager'>;
const projectGrantRoles = new Set<string>(['manager', 'sales_head', 'worker', 'affiliate_manager', 'affiliate', 'buying_head', 'supervisor', 'shift_lead', 'desk_supervisor']);
export type ResolvedSiteActor = {
  workspaceId: string; tenantId: string; userId: string; role: 'admin' | 'tech' | 'operator' | 'sales_head' | 'worker' | 'affiliate_manager' | 'affiliate' | 'finance' | 'supervisor';
  appRole: AppRole; label: string; email?: string; projectIds: string[]; capabilities: string[];
  membershipRole?: 'desk_supervisor' | 'founder_assistant' | 'devops' | 'project_manager' | 'buying_head';
  authMethod?: 'chatgpt' | 'password' | 'google' | 'passkey' | 'apple' | 'openai'; chatgptLinked?:boolean;
  membershipId?: string; membershipRevision?: number;
  mobileGrant?: {id:string; subjectHash:string; origin:string};
  /** Server-only private messaging principal for the current configured owner. */
  ownerMailboxKey?: string;
  validate: (db: D1Database) => Promise<void>;
};
// Created only inside the replica Worker after resolving an active local
// member. A request header, cookie or JSON field cannot supply this symbol.
export const recordPrincipal=Symbol('active record principal');
export type AccountEnvironment = IdentityEnvironment & KeyEnvironment & AstraAssignment & {
  DB?: D1Database; [recordPrincipal]?: CredentialPrincipal
};
export const crmWorkspaceId = 'leadgen-sites-v1';
const workspace = crmWorkspaceId;
const statement = (db: D1Database, sql: string, values: Param[] = []) => db.prepare(sql).bind(...values);
const first = (db: D1Database, sql: string, values: Param[] = []) => statement(db, sql, values).first<Row>();
const all = async (db: D1Database, sql: string, values: Param[] = []) => (await statement(db, sql, values).all<Row>()).results || [];
const now = () => new Date().toISOString();
const ids = (value: unknown): string[] => { try { const parsed = JSON.parse(String(value)); return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : []; } catch { return []; } };
const adminCapabilities = ['workspace.read', 'workspace.manage', 'technical.read', 'projects.manage', 'teams.manage', 'sources.manage', 'tools.manage', 'clients.manage', 'leads.work', 'calls.log', 'feedback.write', 'reports.read', 'team.dot.assign'] as const;
const salesCapabilities = ['leads.work', 'calls.log', 'feedback.write', 'reports.own', 'jobs.assign.own', 'team.dot.work'] as const;
export const roleTemplates = [
  { appRole: 'owner', role: 'admin', path: '/crm', capabilities: ['workspace.read', 'workspace.manage', 'members.manage', 'sources.manage', 'tools.manage', 'clients.manage', 'leads.work', 'reports.read', 'dot.manage', 'team.dot.assign'] },
  { appRole: 'admin', role: 'admin', path: '/admin', capabilities: adminCapabilities },
  { appRole: 'buying_head', role: 'affiliate', path: '/crm', capabilities: ['buying.manage','affiliate.read','operations.read','team.dot.work'] },
  { appRole: 'founder_assistant', role: 'admin', path: '/crm', capabilities: [...adminCapabilities,'workspace.full','members.manage','finance.manage','affiliate.read'] },
  { appRole: 'devops', role: 'admin', path: '/crm', capabilities: [...adminCapabilities,'workspace.full','members.manage','finance.manage','affiliate.read','technical.devops'] },
  { appRole: 'project_manager', role: 'worker', path: '/crm', capabilities: ['planning.monitor','planning.work'] },
  { appRole: 'tech', role: 'tech', path: '/tech', capabilities: ['technical.read', 'projects.manage', 'teams.manage', 'sources.manage', 'tools.manage'] },
  { appRole: 'manager', role: 'operator', path: '/manager', capabilities: salesCapabilities },
  { appRole: 'sales_head', role: 'sales_head', path: '/operations', capabilities: ['operations.read', 'sales.manage', 'reports.project', 'team.dot.work'] },
  { appRole: 'worker', role: 'worker', path: '/operations', capabilities: ['operations.read', 'tasks.work', 'team.dot.work'] },
  { appRole: 'affiliate_manager', role: 'affiliate_manager', path: '/operations', capabilities: ['operations.read', 'affiliates.manage', 'team.dot.work'] },
  { appRole: 'affiliate', role: 'affiliate', path: '/operations', capabilities: ['operations.read', 'affiliate.read', 'team.dot.work'] },
  { appRole: 'finance', role: 'finance', path: '/crm', capabilities: ['finance.manage', 'reports.finance', 'planning.work'] },
  { appRole: 'desk_supervisor', role: 'operator', path: '/manager', capabilities: [...salesCapabilities, 'shift.read'] },
  { appRole: 'shift_lead', role: 'supervisor', path: '/supervisor', capabilities: ['leads.read', 'comments.read', 'calls.read', 'shift.read'] },
  { appRole: 'supervisor', role: 'supervisor', path: '/supervisor', capabilities: ['leads.read', 'comments.read', 'calls.read'] },
] as const;
const capabilitiesFor = (role: MemberRole|'owner'): string[] => [...roleTemplates.find(template => template.appRole === role)!.capabilities];

export function hasDeskSupervision(a: Pick<ResolvedSiteActor,'appRole'|'role'|'capabilities'|'projectIds'|'membershipId'|'membershipRole'>) {
  return Boolean(a.membershipId && a.capabilities?.includes('shift.read') &&
    (a.membershipRole === 'desk_supervisor' && a.role === 'operator' && a.projectIds.length===1 ||
     a.appRole === 'shift_lead' && a.role === 'supervisor'));
}

export function isCrmExecutive(actor: { role: string; appRole?: string }) {
  return actor.role === 'admin' && (actor.appRole === 'owner' || actor.appRole === 'admin');
}

/** This predicate is included in staff writes as well as the pre-write validator. */
export function membershipFence(actor: { workspaceId:string; userId:string; role:string;
  membershipId?: string; membershipRevision?: number; appRole?: string; capabilities?:readonly string[]; membershipRole?: ResolvedSiteActor['membershipRole']; mobileGrant?: ResolvedSiteActor['mobileGrant'];
}) {
  const clauses:string[] = [];
  const values:Param[] = [];
  if (actor.membershipId) {
    const role = actor.membershipRole ?? (actor.role === 'supervisor' && actor.appRole === 'shift_lead' ? 'shift_lead' :
      actor.role === 'operator' ? 'manager' : actor.appRole === 'buying_head' ? 'buying_head' :
      (memberRoles as readonly string[]).includes(actor.role) ? actor.role : '__invalid__');
    clauses.push("EXISTS(SELECT 1 FROM lg_members permission_member WHERE permission_member.workspace_id=? AND permission_member.id=? AND permission_member.user_id=? AND permission_member.app_role=? AND permission_member.status='active' AND permission_member.revision=?)");
    values.push(actor.workspaceId, actor.membershipId, actor.userId, role, actor.membershipRevision ?? -1);
    if (role==='affiliate' && actor.capabilities?.includes('buying.manage') && actor.membershipId===danMetaMember) {
      clauses.push('EXISTS('+assignmentSQL+')');
      values.push(actor.workspaceId,actor.membershipId);
    }
  }
  if (actor.mobileGrant) {
    clauses.push(`EXISTS(SELECT 1 FROM lg_mobile_dot_grants mobile
      JOIN lg_password_credentials credential ON credential.workspace_id=mobile.workspace_id
        AND credential.member_id=mobile.member_id AND credential.version=mobile.credential_version
      WHERE mobile.id=? AND mobile.origin=? AND mobile.subject_hash=? AND mobile.workspace_id=?
        AND mobile.user_id=? AND mobile.member_id=? AND mobile.role=?)`);
    values.push(actor.mobileGrant.id, actor.mobileGrant.origin, actor.mobileGrant.subjectHash,
      actor.workspaceId, actor.userId, actor.membershipId ?? 'owner', actor.membershipRole ?? actor.appRole ?? '__invalid__');
  }
  return {sql: clauses.join(' AND ') || '1=1', values};
}

const membershipDenied = () => new RequestDenied(403, 'site_membership_required', 'Этот аккаунт не имеет доступа к CRM.');
const membershipChanged = () => new RequestDenied(403, 'site_membership_revoked', 'Доступ изменился. Обновите страницу.');
const identityChanged = () => new RequestDenied(403, 'site_membership_identity_changed', 'Доступ связан с другой учётной записью ChatGPT.');

async function bindNativeMember(db: D1Database, identity: ReturnType<typeof readNativeSiteIdentity>, retryConcurrentActivation = true): Promise<Row> {
  let member = await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND chatgpt_email=?', [workspace, identity.email]);
  if (!member || !['pending', 'active'].includes(String(member.status)) || !(memberRoles as readonly string[]).includes(String(member.app_role))) throw membershipDenied();
  if (member.chatgpt_subject && member.chatgpt_subject !== identity.userId) throw identityChanged();
  if (member.status === 'pending' || !member.chatgpt_subject) {
    const at = now(), token = crypto.randomUUID(), memberId = String(member.id);
    try {
      await db.batch([
        statement(db, `UPDATE lg_members SET chatgpt_subject=?,user_id=coalesce(user_id, CASE WHEN EXISTS (
          SELECT 1 FROM lg_members other WHERE other.workspace_id=? AND other.user_id=? AND other.id<>?
          ) OR EXISTS (SELECT 1 FROM lg_leads reserved WHERE reserved.workspace_id=? AND reserved.operator_id=?)
             OR EXISTS (SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND subject=?)
          THEN 'member/' || id ELSE ? END),status='active',revision=revision+1,last_mutation_id=?,updated_at=?
          WHERE workspace_id=? AND id=? AND chatgpt_email=? AND status IN ('pending','active') AND revision=?
          AND (chatgpt_subject IS NULL OR chatgpt_subject=?)
          AND NOT EXISTS(SELECT 1 FROM lg_team_provider_state d WHERE d.disconnected=1 AND d.workspace_id=lg_members.workspace_id
            AND d.member_id=lg_members.id AND d.provider='chatgpt')`,
          [identity.userId, workspace, identity.userId, memberId, workspace, 'member/'+memberId, workspace, identity.userId, identity.userId, token, at,
            workspace, memberId, identity.email, Number(member.revision), identity.userId]),
        statement(db, `INSERT INTO lg_operator_grants(workspace_id,user_id,project_id,active)
          SELECT m.workspace_id,m.user_id,p.value,1 FROM lg_members m,json_each(m.project_ids_json) p
          WHERE m.workspace_id=? AND m.id=? AND m.last_mutation_id=? AND m.app_role IN ('manager','desk_supervisor') AND m.status='active'
          ON CONFLICT(workspace_id,user_id,project_id) DO UPDATE SET active=1`, [workspace, memberId, token]),
        statement(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
          SELECT ?,workspace_id,user_id,?,id,'{}',? FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
          [crypto.randomUUID(), member.status === 'pending' ? 'member.activated' : 'member.chatgpt.bound', at, workspace, memberId, token]),
      ]);
    } catch (error) {
      if (/UNIQUE constraint/i.test(String(error))) throw identityChanged();
      throw error;
    }
    member = await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [workspace, memberId]);
    // A simultaneous first password login can activate the member before this compare-and-set.
    if (retryConcurrentActivation && member?.status === 'active' && member.chatgpt_email === identity.email && !member.chatgpt_subject) {
      return bindNativeMember(db, identity, false);
    }
  }
  if (!member || member.status !== 'active' || !member.user_id || member.chatgpt_email !== identity.email || member.chatgpt_subject !== identity.userId) throw membershipDenied();
  return member;
}

export async function resolveSiteActor(request: Request, env: AccountEnvironment, options: {nativeOnly?:boolean} = {}): Promise<ResolvedSiteActor> {
  const db = env.DB;
  const sso = db && !options.nativeOnly ? await readTeamPrincipal(request, env) : null;
  const password = sso ?? (db && !options.nativeOnly ? env[recordPrincipal] ?? await readPasswordPrincipal(request, db) : null);
  const identity = password ? null : readNativeSiteIdentity(request, env);
  const actor = await resolveAccount(env, password, identity);
  if (sso) actor.authMethod = sso.provider;
  if (actor.role === 'supervisor') {
    const path = new URL(request.url).pathname;
    // Observer accounts can manage their own sign-in methods only. No
    // workspace content or supervisor read permissions are changed here.
    if (((path==='/api/team/identity'||path==='/api/team/login-keys')&&['GET','POST'].includes(request.method))||
        (path==='/api/team/auth/start'&&request.method==='POST')) return actor;
    const teamControls = hasDeskSupervision(actor) && /^\/api\/leadgen\/shifts\/(?:plans|edits)$/.test(path);
    if (teamControls && (request.method === 'GET' || request.method === 'POST')) return actor;
    const teamAudio = hasDeskSupervision(actor) && /^\/api\/leadgen\/phone\/telnyx\/recordings\/[0-9a-f]{32}$/.test(path);
    const shiftRead = actor.appRole === 'shift_lead' && /^\/api\/leadgen\/shifts\/(?:wallboard|report|calls|attendance|export\.csv)$/.test(path);
    const callList = path === '/api/leadgen/phone/live' && actor.capabilities?.includes('calls.read');
    if (request.method !== 'GET' || (!shiftRead && !teamAudio && !callList && path !== '/api/leadgen/session' && path !== '/api/admin/leadgen/session'
        && !/^\/api\/leadgen\/supervisor\/(?:leads(?:\/[^/]+\/comments)?|calls(?:\/audio\/[^/]+)?)$/.test(path))) {
      throw new RequestDenied(403, 'supervisor_read_only', 'This account can only view leads, comments, and call history.');
    }
  }
  return actor;
}
type CredentialPrincipal = NonNullable<Awaited<ReturnType<typeof readPasswordPrincipal>>>;
export async function resolveLinkedCredential(env:AccountEnvironment, principal:CredentialPrincipal) {
  return resolveAccount(env, principal, null);
}
async function resolveAccount(env:AccountEnvironment, password:CredentialPrincipal|null, identity:ReturnType<typeof readNativeSiteIdentity>|null):Promise<ResolvedSiteActor> {
  const ownerEmail = normalizedEmail(env.LEADGEN_OWNER_EMAIL);
  if (!ownerEmail) throw new RequestDenied(503, 'site_identity_unconfigured', 'Доступ владельца ещё не настроен.');
  const db = env.DB;
  if (!db) throw new RequestDenied(503, 'site_database_unavailable', 'Хранилище CRM ещё не подключено.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ownerEmail));
  const ownerMailboxKey = '@owner/' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
  const authMethod = password ? 'password' : 'chatgpt';
  if (identity?.email === ownerEmail || password?.memberId === 'owner') {
    if (password && password.ownerEmail !== ownerEmail) throw membershipDenied();
    const userId = (password || identity)!.userId;
    const checkSubject = async (currentDb: D1Database) => {
      const pinned = await first(currentDb, 'SELECT subject FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?', [workspace, ownerEmail]);
      if (pinned?.subject !== userId || normalizedEmail(env.LEADGEN_OWNER_EMAIL) !== ownerEmail) throw identityChanged();
    };
    if (identity && !(await first(db, 'SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?', [workspace, ownerEmail]))) {
      await statement(db, 'INSERT INTO lg_owner_chatgpt_identity(workspace_id,email,subject) VALUES(?,?,?) ON CONFLICT(workspace_id,email) DO NOTHING', [workspace, ownerEmail, userId]).run();
    }
    await checkSubject(db);
    return { workspaceId: workspace, tenantId: workspace, userId, role: 'admin', authMethod, ownerMailboxKey, appRole: 'owner', chatgptLinked:false, email: ownerEmail,
      label: identity?.label || 'Владелец', projectIds: [], capabilities: capabilitiesFor('owner'),
      async validate(currentDb) { if (password) await password.validate(currentDb); await checkSubject(currentDb); } };
  }
  const member = password
    ? await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=? AND user_id=?', [workspace, password.memberId, password.userId])
    : await bindNativeMember(db, identity!);
  const scope = member && memberScope(member);
  if (!member || !scope) throw membershipDenied();
  const {userId, membershipId:memberId, membershipRevision:revision} = scope;
  const memberRole = scope.membershipRole ?? scope.appRole;
  const assigned=memberId===danMetaMember&&memberRole==='affiliate'&&await assignedBuyingLead(db,env,workspace)===memberId;
  return { workspaceId: workspace, tenantId: workspace, ...scope, authMethod,
    label: String(member.name), capabilities: capabilitiesFor(assigned?'buying_head':memberRole),
    chatgptLinked:Boolean(member.chatgpt_email && member.chatgpt_subject), ownerMailboxKey,
    async validate(currentDb) {
      if (password) await password.validate(currentDb);
      const current = await first(currentDb, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [workspace, memberId]);
      if (assigned && await assignedBuyingLead(currentDb,env,workspace)!==memberId) throw membershipChanged();
      if (!current || current.status !== 'active' || current.user_id !== userId || current.app_role !== memberRole || Number(current.revision) !== revision
        || (identity && (current.chatgpt_email !== identity.email || current.chatgpt_subject !== identity.userId))) throw membershipChanged();
    } };
}

// Shared with scheduled notification reads. A scope describes records, it
// carries neither credentials nor the ability to validate a signed-in session.
export function memberScope(member:Row) {
  if (member.status !== 'active' || !member.user_id || !(memberRoles as readonly string[]).includes(String(member.app_role))) return null;
  const memberRole = member.app_role as MemberRole;
  const projectIds = projectGrantRoles.has(memberRole) ? ids(member.project_ids_json) : [];
  if (memberRole === 'desk_supervisor' && projectIds.length!==1) return null;
  // Keep the stored role in every revision fence and mobile grant. In
  // particular a buying lead must never obtain the CRM administrator role.
  const delegated = memberRole==='desk_supervisor'||memberRole==='devops'||memberRole==='founder_assistant'
    ||memberRole==='project_manager'||memberRole==='buying_head' ? memberRole : undefined;
  const appRole = memberRole==='desk_supervisor'?'manager':
    memberRole==='devops'||memberRole==='founder_assistant'?'admin':
    memberRole==='project_manager'?'worker':memberRole==='buying_head'?'affiliate':memberRole;
  const role = appRole==='manager'?'operator':appRole==='shift_lead'?'supervisor':appRole;
  return {userId:String(member.user_id), membershipId:String(member.id), membershipRevision:Number(member.revision),
    role, appRole, projectIds, ...(delegated?{membershipRole:delegated}:{})} as const;
}

function ownerOnly(actor: ResolvedSiteActor) {
  if (actor.appRole !== 'owner' || actor.role !== 'admin') throw new RequestDenied(403, 'site_owner_required', 'Это действие доступно владельцу.');
}
function memberDto(row: Row) {
  return { id: String(row.id), email: String(row.email), name: String(row.name), appRole: String(row.app_role), status: String(row.status),
    chatgptEmail: row.chatgpt_email ? String(row.chatgpt_email) : null,
    userId: row.user_id ? String(row.user_id) : null, projectIds: ids(row.project_ids_json), revision: Number(row.revision),
    createdAt: String(row.created_at), updatedAt: String(row.updated_at) };
}
const memberBase = z.object({ name: z.string().trim().min(1).max(120).refine(value => !/[\u0000-\u001f\u007f]/.test(value)),
  appRole: z.enum(memberRoles), projectIds: z.array(z.string().trim().min(1).max(160)).max(100).default([]) }).strict();
const emailInput = z.string().trim().toLowerCase().email().max(254).refine(value => normalizedEmail(value) === value);
export const createMember = memberBase.extend({ email: emailInput, chatgptEmail: emailInput.nullable().optional() }).strict();
export const updateMember = memberBase.extend({ revision: z.number().int().positive(), status: z.enum(['pending', 'active', 'revoked']) }).strict();
async function verifyProjects(db: D1Database, actor: ResolvedSiteActor, projectIds: string[], appRole: string) {
  if (appRole==='desk_supervisor' && projectIds.length!==1)
    throw new RequestDenied(422,'site_supervisor_single_desk','Для супервайзера выберите один деск.');
  if (new Set(projectIds).size !== projectIds.length || !projectGrantRoles.has(appRole) && projectIds.length) throw new RequestDenied(422, 'site_project_scope_invalid', 'Проверьте список проектов.');
  if (!projectIds.length) return;
  const row = await first(db, `SELECT count(*) AS matched FROM lg_projects
    WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?))`, [actor.workspaceId, JSON.stringify(projectIds)]);
  if (row?.matched !== projectIds.length) {
    throw new RequestDenied(422, 'site_project_scope_invalid', 'Выбранный проект недоступен.');
  }
}

const privilegedRoles = ['owner', 'admin', 'buying_head','founder_assistant','devops'];
const assignmentInput = z.object({chatgptEmail: emailInput.nullable(), revision: z.number().int().positive()}).strict();

async function handleSignins(request: Request, db: D1Database, actor: ResolvedSiteActor, path: string, ownerEmail: string | undefined) {
  if (actor.appRole !== 'owner' && actor.appRole !== 'admin') throw new RequestDenied(403, 'signin_settings_denied', 'Управление входом доступно администратору.');
  await actor.validate(db);
  const scope = actor.appRole === 'owner' ? '' : " AND m.app_role NOT IN ('owner','admin','buying_head','founder_assistant','devops') AND m.status<>'revoked'";
  if (path === 'access/signins' && request.method === 'GET') {
    const rows = await all(db, `SELECT m.*, c.login FROM lg_members m LEFT JOIN lg_password_credentials c
      ON c.workspace_id=m.workspace_id AND c.member_id=m.id WHERE m.workspace_id=?${scope} ORDER BY m.name,m.id LIMIT 501`,
      [actor.workspaceId]);
    if (rows.length > 500) throw new RequestDenied(413, 'site_member_limit', 'Слишком много участников.');
    const list = rows.map(row => ({ ...memberDto(row), login: row.login ? String(row.login) : null, passwordEnabled: Boolean(row.login) }));
    if (actor.appRole === 'owner') {
      const ownerPassword = await first(db, "SELECT login FROM lg_password_credentials WHERE workspace_id=? AND member_id='owner' AND owner_email=?", [actor.workspaceId, ownerEmail!]);
      list.unshift({id:'owner', name:actor.label, appRole:'owner', email:ownerEmail!, chatgptEmail:ownerEmail!, userId:actor.userId,
        status:'active', projectIds:[], revision:1, createdAt:'', updatedAt:'', login:ownerPassword?.login ? String(ownerPassword.login) : null, passwordEnabled:Boolean(ownerPassword?.login)});
    }
    await actor.validate(db);
    return Response.json({members:list});
  }
  const match = /^access\/members\/([^/]+)\/chatgpt$/.exec(path);
  if (!match || request.method !== 'PUT') throw new RequestDenied(405, 'signin_settings_method', 'Этот способ запроса недоступен.');
  const memberId = decodeURIComponent(match[1]);
  if (memberId === 'owner') throw new RequestDenied(403, 'signin_owner_email_fixed', 'Адрес владельца задан в настройках платформы.');
  const old = await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [actor.workspaceId, memberId]);
  if (!old) throw new RequestDenied(404, 'site_member_not_found', 'Участник не найден.');
  if (old.status === 'revoked' || (actor.appRole === 'admin' && (privilegedRoles.includes(String(old.app_role)) || actor.membershipId === memberId))) {
    throw new RequestDenied(403, 'signin_settings_denied', 'Изменение этого аккаунта недоступно.');
  }
  const input = assignmentInput.parse(await request.json());
  if (input.chatgptEmail && input.chatgptEmail === ownerEmail) throw new RequestDenied(409,'site_owner_immutable','Этот адрес закреплён за владельцем.');
  if (old.revision !== input.revision) throw new RequestDenied(409,'site_member_revision_conflict','Доступ изменился. Обновите список.');
  if (old.chatgpt_email === input.chatgptEmail) { await actor.validate(db); return Response.json({member:memberDto(old)}); }
  const token = crypto.randomUUID(), at = now(), fence = membershipFence(actor);
  const result = await db.batch([
    statement(db, `UPDATE lg_members SET chatgpt_email=?,chatgpt_subject=NULL,revision=revision+1,last_mutation_id=?,updated_at=?
      WHERE workspace_id=? AND id=? AND revision=? AND status<>'revoked' AND ${fence.sql}`,
      [input.chatgptEmail, token, at, actor.workspaceId, memberId, input.revision, ...fence.values]),
    statement(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,workspace_id,?,?,id,'{}',? FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
      [crypto.randomUUID(), actor.userId, input.chatgptEmail ? 'member.chatgpt.assigned' : 'member.chatgpt.removed', at, actor.workspaceId, memberId, token]),
  ]);
  if (!result[0].meta.changes) throw new RequestDenied(409,'site_member_revision_conflict','Доступ изменился. Обновите список.');
  const saved = await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [actor.workspaceId, memberId]);
  return Response.json({member:memberDto(saved!)});
}

const accountRoles = ['affiliate','admin','manager','worker','project_manager','buying_head','founder_assistant','devops','finance'] as const;
const accountDirectoryInput = memberBase.extend({
  login: loginInput.nullable(),
  password: z.string().min(12).max(128).optional(),
  blocked: z.boolean(),
  revision: z.number().int().positive().optional(),
  successorWorkerId: z.string().trim().min(1).max(160).nullable().optional(),
}).strict();


async function manageAccounts(request: Request, env: AccountEnvironment, db: D1Database, actor: ResolvedSiteActor, memberId?: string, action?: string) {
  if (!['owner', 'admin'].includes(actor.appRole)) {
    throw new RequestDenied(403, 'site_account_access_denied', 'Доступно администратору CRM.');
  }
  await actor.validate(db);
  const scope = actor.workspaceId;
  const accountsFrom = `FROM lg_members m LEFT JOIN lg_password_credentials c
    ON c.workspace_id=m.workspace_id AND c.member_id=m.id
    WHERE m.workspace_id=?`;
  const rowQuery = `SELECT m.*,c.login ${accountsFrom}`;
  const ownerLogin = () => first(db, "SELECT login FROM lg_password_credentials WHERE workspace_id=? AND member_id='owner'", [scope]);
  const canEdit=(row:Row)=>String(row.id)!==actor.membershipId && row.email!==normalizedEmail(env.LEADGEN_OWNER_EMAIL) &&
    (actor.appRole==='owner'||!privilegedRoles.includes(String(row.app_role)));
  const dto=(row:Row)=>({id:String(row.id),name:String(row.name),appRole:String(row.app_role),status:String(row.status),
    projectIds:ids(row.project_ids_json),revision:Number(row.revision),login:row.login ? String(row.login) : null,editable:canEdit(row),
    hasSavedPassword:false});
  if (!memberId && request.method === 'GET') {
    const [list, desks, owner] = await Promise.all([
      all(db, rowQuery + ' ORDER BY m.name COLLATE NOCASE,m.id LIMIT 501', [scope]),
      all(db, 'SELECT id,name,active FROM lg_projects WHERE workspace_id=? ORDER BY name,id', [scope]),
      ownerLogin(),
    ]);
    if (list.length > 500) throw new RequestDenied(413, 'site_member_limit', 'Слишком много участников.');
    await actor.validate(db);
    return Response.json({
      accounts: [{id:'owner', name:actor.appRole==='owner'?actor.label:'Owner', appRole:'owner', status:'active', projectIds:[], revision:0,
        login:owner?.login ?? null, editable:false, hasSavedPassword:false}, ...list.map(dto)],
      canAssignAdmin: actor.appRole==='owner',
      canViewPasswords:false,
      desks: desks.map(row => ({id:String(row.id), name:String(row.name), active:Boolean(row.active)})),
    });
  }

  if (memberId && action === '/signin-check') {
    if (request.method !== 'GET') throw new RequestDenied(405, 'site_access_method', 'Метод запроса недоступен.');
    const getTarget = () => first(db, `SELECT m.id,m.revision,m.app_role,m.status,m.email,c.login
      FROM lg_members m LEFT JOIN lg_password_credentials c ON c.workspace_id=m.workspace_id AND c.member_id=m.id
      WHERE m.workspace_id=? AND m.id=?`, [scope,memberId]);
    const target = await getTarget();
    if (!target || !canEdit(target)) throw new RequestDenied(403, 'site_account_protected', 'Этот аккаунт защищён от редактирования.');
    const now = Date.now();
    const pausedUntil = target.login && target.status !== 'revoked' ? await usernamePause(db, String(target.login), now) : null;
    const latest = await getTarget();
    await actor.validate(db);
    if (!latest || !canEdit(latest) || latest.revision !== target.revision || latest.login !== target.login || latest.status !== target.status)
      throw new RequestDenied(409,'site_member_revision_conflict','Доступ изменился. Обновите список.');
    return Response.json({ revision: Number(latest.revision), login: latest.login, status: latest.status,
      checkedAt: new Date(now).toISOString(), pausedUntil }, {headers: {'Cache-Control':'private, no-store'}});
  }
  if (memberId && action === '/password') throw new RequestDenied(404, 'unavailable', 'Unavailable');
  if ((memberId && request.method !== 'PUT') || (!memberId && request.method !== 'POST')) {
    throw new RequestDenied(405, 'site_access_method', 'Метод запроса недоступен.');
  }
  if (memberId === 'owner' || (memberId && memberId === actor.membershipId)) {
    throw new RequestDenied(403, 'site_account_protected', 'Этот аккаунт защищён от редактирования.');
  }
  const old = memberId ? await first(db, rowQuery + ' AND m.id=?', [scope, memberId]) : null;
  if (memberId && !old) throw new RequestDenied(404, 'site_member_not_found', 'Участник не найден.');
  if (old && !canEdit(old)) throw new RequestDenied(403, 'site_account_protected', 'Этот аккаунт защищён от редактирования.');
  const p = accountDirectoryInput.parse(await request.json());
  if (privilegedRoles.includes(p.appRole) && actor.appRole!=='owner') throw new RequestDenied(403,'site_owner_required','Назначение администратора доступно владельцу.');
  if ((!old || old.app_role !== p.appRole) && !(accountRoles as readonly string[]).includes(p.appRole)) {
    throw new RequestDenied(422, 'site_member_role_invalid', 'Выберите роль из списка.');
  }
  if (old && old.revision !== p.revision) throw new RequestDenied(409, 'site_member_revision_conflict', 'Доступ изменился. Обновите список.');
  const successor = p.successorWorkerId;
  const replacingWorker = successor !== undefined;
  if (replacingWorker && (old?.app_role!=='worker'||p.appRole!=='worker'||!p.blocked||successor===memberId)) {
    throw new RequestDenied(422, 'site_worker_successor_invalid', 'Выберите другого исполнителя при блокировке учётной записи.');
  }
  if ((!old || p.password) && !p.login || (!old && !p.password) || (!p.password && !old?.login && p.login)) {
    throw new RequestDenied(422, 'password_fields_invalid', 'Укажите логин и пароль длиной от 12 символов.');
  }
  if (old?.login && !p.login) throw new RequestDenied(422, 'password_fields_invalid', 'Укажите логин.');
  await verifyProjects(db, actor, p.projectIds, p.appRole);
  const credentials = p.password ? await newPasswordVerifier(p.password) : null;
  await actor.validate(db);

  const id = memberId || crypto.randomUUID(), token = crypto.randomUUID(), at = now();
  const userId=old?.user_id ? String(old.user_id) : null;
  const status=p.blocked?'revoked':userId?'active':'pending';
  const projectIds = JSON.stringify(p.projectIds), fence = membershipFence(actor);
  const hasChange = 'EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?)';
  const target = [scope, id, token];
  const openJobs = `FROM lg_field_jobs j WHERE j.workspace_id=lg_members.workspace_id
    AND j.worker_member_id=lg_members.id AND j.status<>'completed'`;
  const successorGuard = successor ? ` AND EXISTS(SELECT 1 FROM lg_members next
    WHERE next.workspace_id=lg_members.workspace_id AND next.id=? AND next.app_role='worker'
      AND next.status='active' AND next.user_id IS NOT NULL
      AND EXISTS(SELECT 1 FROM json_each(lg_members.project_ids_json) previous
        JOIN json_each(next.project_ids_json) granted ON granted.value=previous.value)
      AND NOT EXISTS(SELECT 1 ${openJobs} AND (j.project_id NOT IN (SELECT value FROM json_each(next.project_ids_json))
        OR (json_extract(j.order_json,'$.aduPartner.memberId') IS NOT NULL AND json_extract(j.order_json,'$.aduPartner.memberId')<>next.id))))`
    : replacingWorker ? ` AND NOT EXISTS(SELECT 1 ${openJobs})` : '';
  const writeMember = old
    ? statement(db, `UPDATE lg_members SET name=?,app_role=?,status=?,project_ids_json=?,revision=revision+1,last_mutation_id=?,updated_at=?
        WHERE workspace_id=? AND id=? AND revision=? AND ${fence.sql}${successorGuard}`,
      [p.name,p.appRole,status,projectIds,token,at,scope,id,p.revision!,...fence.values,...(successor?[successor]:[])])
    : statement(db, `INSERT INTO lg_members(id,workspace_id,email,name,app_role,status,user_id,project_ids_json,last_mutation_id,created_by,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM lg_members WHERE workspace_id=?)<500 AND ${fence.sql}`,
      [id,scope,id+'@accounts.invalid',p.name,p.appRole,status,null,projectIds,token,actor.userId,at,at,scope,...fence.values]);
  const batch = [writeMember];
  if (credentials) {
    batch.push(statement(db, `INSERT INTO lg_password_credentials(workspace_id,member_id,login,salt,verifier,version)
      SELECT ?,?,?,?,?,? WHERE ${hasChange} ON CONFLICT(workspace_id,member_id) DO UPDATE
      SET login=excluded.login,salt=excluded.salt,verifier=excluded.verifier,version=excluded.version`,
      [scope,id,p.login,credentials.salt,credentials.verifier,credentials.version,...target]));
  } else if (p.login && p.login !== old?.login) {
    batch.push(statement(db, `UPDATE lg_password_credentials SET login=?,version=? WHERE workspace_id=? AND member_id=? AND ${hasChange}`,
      [p.login,crypto.randomUUID(),scope,id,...target]));
  }
  if (old && (credentials || p.login !== (old.login ?? null) || old.app_role !== p.appRole || p.blocked)) {
    batch.push(statement(db, `DELETE FROM lg_password_sessions WHERE workspace_id=? AND member_id=? AND ${hasChange}`, [scope,id,...target]));
  }
  if (successor) {
    batch.push(statement(db, `UPDATE lg_field_jobs SET worker_member_id=?,revision=revision+1,updated_at=?
      WHERE workspace_id=? AND worker_member_id=? AND status<>'completed' AND ${hasChange}`, [successor,at,scope,id,...target]));
  }
  batch.push(
    statement(db, `UPDATE lg_operator_grants SET active=0 WHERE workspace_id=? AND user_id=? AND ${hasChange}`, [scope,userId,...target]),
    statement(db, `INSERT INTO lg_operator_grants(workspace_id,user_id,project_id,active)
      SELECT m.workspace_id,m.user_id,p.value,1 FROM lg_members m,json_each(m.project_ids_json) p
      WHERE m.workspace_id=? AND m.id=? AND m.last_mutation_id=? AND m.app_role IN ('manager','desk_supervisor') AND m.status='active' AND m.user_id IS NOT NULL
      ON CONFLICT(workspace_id,user_id,project_id) DO UPDATE SET active=1`, target),
    statement(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,workspace_id,?,?,id,?,? FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
      [crypto.randomUUID(),actor.userId,old?'member.updated':'member.created',
        JSON.stringify({appRole:p.appRole,status,projectIds:p.projectIds,...(successor?{successorWorkerId:successor}:{})}),at,...target]),
  );
  const [result] = await db.batch(batch);
  if (!result.meta.changes) {
    if (replacingWorker) throw new RequestDenied(409, 'site_worker_successor_unavailable', 'Доступ изменился или для открытых заказов нужен исполнитель с подходящим доступом.');
    if (!old && Number((await first(db, 'SELECT count(*) AS total FROM lg_members WHERE workspace_id=?', [scope]))?.total) >= 500) {
      throw new RequestDenied(413, 'site_member_limit', 'Достигнут лимит участников.');
    }
    throw new RequestDenied(409, 'site_member_revision_conflict', 'Доступ изменился. Обновите список.');
  }
  const current = await first(db, rowQuery + ' AND m.id=?', [scope,id]);
  if (!current) throw new RequestDenied(409, 'site_member_revision_conflict', 'Доступ изменился. Обновите список.');
  return Response.json({account:dto(current)}, {status:old ? 200 : 201});
}

export async function handleAccountRequest(request: Request, env: AccountEnvironment, actor: ResolvedSiteActor): Promise<Response | null> {
  const path = new URL(request.url).pathname.replace(/^\/api\/(?:admin\/)?leadgen\//, '');
  if (!path.startsWith('access/')) return null;
  if (path === 'access/roles' && request.method === 'GET') return Response.json({ roles: roleTemplates });
  if (!env.DB) throw new RequestDenied(503, 'site_database_unavailable', 'Хранилище CRM ещё не подключено.');
  const db = env.DB;
  try {
    const directory=/^access\/accounts(?:\/([^/]+)(\/password|\/signin-check)?)?$/.exec(path);
    if(directory)return await manageAccounts(request,env,db,actor,directory[1],directory[2]);
    if (path === 'access/signins' || /^access\/members\/[^/]+\/chatgpt$/.test(path)) return await handleSignins(request, db, actor, path, normalizedEmail(env.LEADGEN_OWNER_EMAIL));
    ownerOnly(actor);
    if (path === 'access/members' && request.method === 'GET') {
      const list = await all(db, 'SELECT * FROM lg_members WHERE workspace_id=? ORDER BY created_at,id LIMIT 501', [actor.workspaceId]);
      if (list.length > 500) throw new RequestDenied(413, 'site_member_limit', 'Слишком много участников.');
      return Response.json({ owner: { id: 'owner', email: actor.email, name: actor.label, appRole: 'owner', status: 'active', userId: actor.userId }, members: list.map(memberDto), roles: roleTemplates, siteAccessRequired: true });
    }
    if (path === 'access/members' && request.method === 'POST') {
      const p = createMember.parse(await request.json());
      if (!normalizedEmail(p.email)) throw new RequestDenied(422, 'site_member_email_invalid', 'Проверьте email.');
      // Older callers send an explicit ChatGPT email invitation through the email field.
      const chatgptEmail = p.chatgptEmail === undefined ? p.email : p.chatgptEmail;
      if ([p.email, chatgptEmail].includes(normalizedEmail(env.LEADGEN_OWNER_EMAIL)!)) throw new RequestDenied(409, 'site_owner_immutable', 'Владелец уже имеет доступ через ChatGPT.');
      if (await first(db, 'SELECT id FROM lg_members WHERE workspace_id=? AND email=?', [actor.workspaceId, p.email])) throw new RequestDenied(409, 'site_member_exists', 'Этот участник уже добавлен.');
      const count = await first(db, 'SELECT count(*) AS total FROM lg_members WHERE workspace_id=?', [actor.workspaceId]);
      if (Number(count?.total) >= 500) throw new RequestDenied(413, 'site_member_limit', 'Достигнут лимит участников.');
      await verifyProjects(db, actor, p.projectIds, p.appRole);
      await actor.validate(db);
      const at = now(), id = crypto.randomUUID(), token = crypto.randomUUID();
      const inserted = await db.batch([
        statement(db, `INSERT INTO lg_members(id,workspace_id,email,chatgpt_email,name,app_role,status,user_id,project_ids_json,revision,last_mutation_id,created_by,created_at,updated_at)
          SELECT ?,?,?,?,?,?,'pending',NULL,?,1,?,?,?,? WHERE (SELECT count(*) FROM lg_members WHERE workspace_id=?)<500`, [id, actor.workspaceId, p.email, chatgptEmail, p.name, p.appRole, JSON.stringify(p.projectIds), token, actor.userId, at, at, actor.workspaceId]),
        statement(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
          SELECT ?,workspace_id,?,'member.created',id,?,? FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
          [crypto.randomUUID(), actor.userId, JSON.stringify({ appRole: p.appRole, projectIds: p.projectIds }), at, actor.workspaceId, id, token]),
      ]);
      if (!inserted[0].meta.changes) throw new RequestDenied(413, 'site_member_limit', 'Достигнут лимит участников.');
      return Response.json({ member: memberDto((await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [actor.workspaceId, id]))!), siteAccessRequired: true }, { status: 201 });
    }
    const match = /^access\/members\/([^/]+)$/.exec(path);
    if (match && request.method === 'PUT') {
      const memberId = decodeURIComponent(match[1]);
      if (memberId === 'owner') throw new RequestDenied(409, 'site_owner_immutable', 'Доступ владельца нельзя изменить здесь.');
      const old = await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [actor.workspaceId, memberId]);
      if (!old) throw new RequestDenied(404, 'site_member_not_found', 'Участник не найден.');
      if (old.email === normalizedEmail(env.LEADGEN_OWNER_EMAIL)) throw new RequestDenied(409, 'site_owner_immutable', 'Доступ владельца нельзя изменить здесь.');
      const p = updateMember.parse(await request.json());
      if (p.revision !== old.revision) throw new RequestDenied(409, 'site_member_revision_conflict', 'Доступ изменился. Обновите список.');
      if (p.status === 'active' && !old.user_id) throw new RequestDenied(422, 'site_member_signin_required', 'Участник активируется после первого входа.');
      await verifyProjects(db, actor, p.projectIds, p.appRole);
      await actor.validate(db);
      const at = now(), token = crypto.randomUUID();
      const batch = await db.batch([
        statement(db, 'UPDATE lg_members SET name=?,app_role=?,status=?,project_ids_json=?,revision=revision+1,last_mutation_id=?,updated_at=? WHERE workspace_id=? AND id=? AND revision=?',
          [p.name, p.appRole, p.status, JSON.stringify(p.projectIds), token, at, actor.workspaceId, memberId, p.revision]),
        statement(db, `UPDATE lg_operator_grants SET active=0 WHERE workspace_id=? AND user_id=? AND EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?)`,
          [actor.workspaceId, old.user_id ? String(old.user_id) : '', actor.workspaceId, memberId, token]),
        statement(db, `INSERT INTO lg_operator_grants(workspace_id,user_id,project_id,active)
          SELECT m.workspace_id,m.user_id,p.value,1 FROM lg_members m,json_each(m.project_ids_json) p
          WHERE m.workspace_id=? AND m.id=? AND m.last_mutation_id=? AND m.app_role IN ('manager','desk_supervisor') AND m.status='active' AND m.user_id IS NOT NULL
          ON CONFLICT(workspace_id,user_id,project_id) DO UPDATE SET active=1`, [actor.workspaceId, memberId, token]),
        statement(db, `INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
          SELECT ?,workspace_id,?,'member.updated',id,?,? FROM lg_members WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
          [crypto.randomUUID(), actor.userId, JSON.stringify({ appRole: p.appRole, status: p.status, projectIds: p.projectIds }), at, actor.workspaceId, memberId, token]),
      ]);
      if (!batch[0].meta.changes) throw new RequestDenied(409, 'site_member_revision_conflict', 'Доступ изменился. Обновите список.');
      return Response.json({ member: memberDto((await first(db, 'SELECT * FROM lg_members WHERE workspace_id=? AND id=?', [actor.workspaceId, memberId]))!) });
    }
    throw new RequestDenied(404, 'site_access_route_unavailable', 'Действие с доступом недоступно.');
  } catch (error) {
    if (/UNIQUE constraint.*lg_password_credentials/i.test(String(error))) throw new RequestDenied(409, 'password_login_taken', 'Этот логин уже используется.');
    if (/UNIQUE constraint/i.test(String(error))) throw new RequestDenied(409, 'site_member_exists', 'Этот участник уже добавлен.');
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof URIError) throw new RequestDenied(422, 'site_member_input_invalid', 'Проверьте поля участника.');
    throw error;
  }
}
