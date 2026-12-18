import { teamDigest } from './team/session.ts';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { AccountEnvironment, ResolvedSiteActor } from './accounts.ts';
import { authorizeMutation, boundMutationBody, normalizedEmail, privateHeaders, RequestDenied } from './identity.ts';

const workspace = 'leadgen-sites-v1';
const cookieName = '__Host-leadgen_session';
const sessionSeconds = 12 * 60 * 60;
const attemptWindowSeconds = 15 * 60;
export const loginInput = z.string().trim().toLowerCase().min(3).max(100).regex(/^[a-z0-9._+@-]+$/);
const signInInput = z.object({ login: loginInput, password: z.string().min(1).max(128) }).strict();
const credentialInput = signInInput.extend({ password: z.string().min(12).max(128) });
const executiveRoles = ['owner', 'admin', 'buying_head','founder_assistant','devops'];
const failedLogin = () => new RequestDenied(401, 'password_login_invalid', 'Неверный логин или пароль.');
const unavailable = () => new RequestDenied(503, 'site_database_unavailable', 'Хранилище CRM ещё не подключено.');
const forbidden = () => new RequestDenied(403, 'password_management_forbidden', 'Недостаточно прав для управления этим доступом.');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const usernameBudget = 10;
const usernameBucket = (login: string) => 'login/' + hash(login);

// Read the global per-username cooldown only. Never consume or clear an attempt,
// inspect a password or infer whether any particular device can sign in.
export async function usernamePause(db: D1Database, login: string, now: number) {
  const expires = await db.prepare('SELECT expires_at FROM lg_password_attempts WHERE bucket=? AND hits>=? AND expires_at>?')
    .bind(usernameBucket(login), usernameBudget, now).first<number>('expires_at');
  return expires ? new Date(expires).toISOString() : null;
}

class PasswordThrottled extends RequestDenied {
  constructor(readonly retryAfter: number) {
    super(429, 'password_login_limited', 'Слишком много попыток входа. Повторите через 15 минут.');
  }
}

type Credential = { member_id: string; salt: string; verifier: string; version: string; owner_user_id: string | null; owner_email: string | null };

let activeDerivations = 0;

async function derive(password: string, salt: string): Promise<Buffer> {
  // scrypt N=2^15, r=8, p=3 uses ~32 MiB within the Worker memory limit.
  if (activeDerivations >= 2) throw new RequestDenied(429, 'password_busy', 'Повторите попытку входа через несколько секунд.');
  activeDerivations++;
  try {
    return await new Promise<Buffer>((resolve, reject) => scrypt(password, Buffer.from(salt, 'hex'), 32,
      { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)));
  } finally {
    activeDerivations--;
  }
}

export async function newPasswordVerifier(password: string) {
  const salt=randomBytes(16).toString('hex');
  return {salt,verifier:(await derive(password,salt)).toString('hex'),version:crypto.randomUUID()};
}

async function matchesVerifier(password: string, credential: Pick<Credential, 'salt' | 'verifier'> | null) {
  const actual = await derive(password, credential?.salt || '2ce534c01c538ee3e4bcdf58f4cfbe7b');
  const expected = Buffer.from(credential?.verifier || '00'.repeat(32), 'hex');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export function passwordSessionDigest(request: Request): string | null {
  const matches = (request.headers.get('cookie') || '').split(';').map(value => value.trim())
    .filter(value => value.startsWith(cookieName + '='));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(cookieName.length + 1);
  return /^[0-9a-f]{64}$/.test(value) ? hash(value) : null;
}

function sessionCookie(value: string, ttl: number): string {
  return cookieName + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + ttl;
}

export async function readPasswordPrincipal(request: Request, db: D1Database) {
  return passwordSessionByDigest(passwordSessionDigest(request), db);
}
// For a server-sealed, time-limited delegation. Public sign-in still requires
// the original cookie. All credential-version checks stay shared.
export async function passwordSessionByDigest(digest: string | null, db: D1Database) {
  if (!digest) return null;
  const read = (store: D1Database) => store.prepare(`SELECT s.member_id,
      CASE WHEN s.member_id='owner' THEN c.owner_user_id ELSE m.user_id END user_id,c.owner_email
    FROM lg_password_sessions s JOIN lg_password_credentials c
      ON c.workspace_id=s.workspace_id AND c.member_id=s.member_id AND c.version=s.version
    LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.id=s.member_id
    WHERE s.token_hash=? AND s.workspace_id=? AND s.expires_at>? AND
      ((s.member_id='owner' AND c.owner_user_id IS NOT NULL AND c.owner_email IS NOT NULL)
       OR (m.status='active' AND m.user_id IS NOT NULL))`)
    .bind(digest, workspace, Date.now()).first<{ member_id: string; user_id: string; owner_email: string | null }>();
  const found = await read(db);
  if (!found) return null;
  return {
    memberId: found.member_id, userId: found.user_id, ownerEmail: found.owner_email ?? undefined,
    async validate(currentDb: D1Database) {
      const current = await read(currentDb);
      if (!current || current.user_id !== found.user_id || current.member_id !== found.member_id || current.owner_email !== found.owner_email)
        throw new RequestDenied(401, 'password_session_expired', 'Войдите в CRM ещё раз.');
    },
  };
}

async function reserveAttempt(db: D1Database, bucket: string, maximum: number, now: number) {
  const result = await db.prepare(`INSERT INTO lg_password_attempts(bucket,hits,expires_at) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN expires_at<=? THEN 1 ELSE hits+1 END,
      expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END
    WHERE expires_at<=? OR hits<?`)
    .bind(bucket, now + attemptWindowSeconds * 1000, now, now, now, maximum).run();
  if (!result.meta.changes) {
    const current = await db.prepare('SELECT expires_at FROM lg_password_attempts WHERE bucket=?').bind(bucket).first<number>('expires_at');
    throw new PasswordThrottled(current ? Math.max(1, Math.ceil((current - now) / 1000)) : attemptWindowSeconds);
  }
}

// Capacity is reserved before the expensive derivation. Successful reauthentication
// clears only this step-up budget, never a login attempt bucket.
export async function authorizeConnectorChange(db: D1Database, password: string, credential: Pick<Credential,'salt'|'verifier'|'version'>,purpose:'connectors'|'locker'='connectors') {
  const bucket='bos/'+purpose+'/'+hash(credential.version);
  await reserveAttempt(db, bucket, 5, Date.now());
  if (!await matchesVerifier(password,credential)) return false;
  await db.prepare('DELETE FROM lg_password_attempts WHERE bucket=?').bind(bucket).run();
  return true;
}

async function signIn(request: Request, db: D1Database, ownerEmail: string | undefined): Promise<Response> {
  const now = Date.now();
  const originIp = request.headers.get('cf-connecting-ip');
  // Sites supplies this header at the network boundary. If unavailable, apply a shared budget.
  await reserveAttempt(db, 'ip/' + hash(originIp || 'shared'), originIp ? 65 : 160, now);
  // Reclaim expired username/IP buckets even when every incoming attempt fails.
  await db.prepare(`DELETE FROM lg_password_attempts WHERE bucket IN
    (SELECT bucket FROM lg_password_attempts WHERE expires_at<=? ORDER BY expires_at LIMIT 50)`).bind(now).run();
  const body = signInInput.safeParse(await request.json().catch(() => null));
  if (!body.success) throw failedLogin();
  const accountBucket = usernameBucket(body.data.login);
  const pairBucket = 'ip-login/' + hash(JSON.stringify([originIp || 'shared', body.data.login]));
  await reserveAttempt(db, pairBucket, 5, now);
  await reserveAttempt(db, accountBucket, usernameBudget, now);
  const c = await db.prepare('SELECT member_id,salt,verifier,version,owner_email,owner_user_id FROM lg_password_credentials WHERE workspace_id=? AND login=?')
    .bind(workspace, body.data.login).first<Credential>();
  // Unknown and disabled logins take the same password verification path.
  const verified = await matchesVerifier(body.data.password, c);
  if (!verified || !c || !ownerEmail || (c.member_id === 'owner' && (c.owner_email !== ownerEmail || !c.owner_user_id))) throw failedLogin();

  const at = new Date(now).toISOString(), mutation = crypto.randomUUID();
  const secret = randomBytes(32).toString('hex');
  const s = (sql: string, ...values: (string | number)[]) => db.prepare(sql).bind(...values);
  const actions: D1PreparedStatement[] = [];
  if (c.member_id !== 'owner') {
    actions.push(
      s(`UPDATE lg_members SET status='active',user_id=coalesce(user_id,?),revision=revision+1,last_mutation_id=?,updated_at=?
        WHERE workspace_id=? AND id=? AND status='pending'
        AND EXISTS(SELECT 1 FROM lg_password_credentials WHERE workspace_id=? AND member_id=? AND version=?)`,
        'member/' + c.member_id, mutation, at, workspace, c.member_id, workspace, c.member_id, c.version),
      s(`INSERT INTO lg_operator_grants(workspace_id,user_id,project_id,active)
        SELECT m.workspace_id,m.user_id,p.value,1 FROM lg_members m,json_each(m.project_ids_json) p
        WHERE m.workspace_id=? AND m.id=? AND m.last_mutation_id=? AND m.app_role IN ('manager','desk_supervisor') AND m.status='active'
        ON CONFLICT(workspace_id,user_id,project_id) DO UPDATE SET active=1`, workspace, c.member_id, mutation),
      s(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
        SELECT ?,workspace_id,user_id,'member.activated',id,'{}',? FROM lg_members
        WHERE workspace_id=? AND id=? AND last_mutation_id=?`, crypto.randomUUID(), at, workspace, c.member_id, mutation),
    );
  }
  const created = await db.batch([
    ...actions,
    s(`DELETE FROM lg_password_sessions WHERE token_hash IN
      (SELECT token_hash FROM lg_password_sessions WHERE expires_at<=? ORDER BY expires_at LIMIT 100)`, now),
    s(`INSERT INTO lg_password_sessions(token_hash,workspace_id,member_id,version,expires_at)
      SELECT ?,c.workspace_id,c.member_id,c.version,? FROM lg_password_credentials c
      LEFT JOIN lg_members m ON m.id=c.member_id AND m.workspace_id=c.workspace_id
      WHERE c.workspace_id=? AND c.member_id=? AND c.version=?
      AND ((c.member_id='owner' AND c.owner_email=? AND c.owner_user_id IS NOT NULL)
       OR (m.status='active' AND m.user_id IS NOT NULL))`, hash(secret), now + sessionSeconds * 1000, workspace, c.member_id, c.version, ownerEmail),
  ]);
  if (!created.at(-1)?.meta.changes) throw failedLogin();
  await db.prepare('DELETE FROM lg_password_attempts WHERE bucket IN (?,?)').bind(accountBucket, pairBucket).run();
  return Response.json({ ok: true }, { headers: { ...privateHeaders, 'Set-Cookie': sessionCookie(secret, sessionSeconds) } });
}

export async function handlePasswordEntry(request: Request, env: AccountEnvironment): Promise<Response | null> {
  const url = new URL(request.url);
  if (!['/api/leadgen/auth/login', '/api/leadgen/auth/logout'].includes(url.pathname)) return null;
  if (request.method !== 'POST') throw new RequestDenied(405, 'password_method', 'Используйте POST.');
  authorizeMutation(request, env);
  if (!env.DB) throw unavailable();
  const bounded = await boundMutationBody(request, 4096);
  if (url.pathname.endsWith('/login')) {
    try {
      return await signIn(bounded, env.DB, normalizedEmail(env.LEADGEN_OWNER_EMAIL));
    } catch (cause) {
      if (!(cause instanceof PasswordThrottled)) throw cause;
      return Response.json({ code: cause.code, message: cause.message }, {
        status: cause.status, headers: { ...privateHeaders, 'Retry-After': String(cause.retryAfter) },
      });
    }
  }
  const sso = teamDigest(bounded);
  if (sso) await env.DB.prepare('DELETE FROM lg_team_sessions WHERE workspace_id=? AND hash=?').bind(workspace, sso).run();
  const digest = passwordSessionDigest(bounded);
  if (digest) await env.DB.prepare('DELETE FROM lg_password_sessions WHERE workspace_id=? AND token_hash=?').bind(workspace, digest).run();
  const chatgptSignOut = Boolean(bounded.headers.get('oai-authenticated-user-id') && bounded.headers.get('oai-authenticated-user-email'));
  return Response.json({ ok: true, chatgptSignOut }, { headers: { ...privateHeaders, 'Set-Cookie': sessionCookie('', 0) } });
}

export async function handlePasswordAdmin(request: Request, env: AccountEnvironment, actor: ResolvedSiteActor): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  const match = /^\/api\/(?:admin\/)?leadgen\/access\/members\/([^/]+)\/password$/.exec(path);
  if (!match) return null;
  if (!['owner', 'admin'].includes(actor.appRole)) throw forbidden();
  if (!env.DB) throw unavailable();
  const db = env.DB, memberId = match[1], isOwner = memberId === 'owner';
  const ownerEmail = normalizedEmail(env.LEADGEN_OWNER_EMAIL);
  if (!ownerEmail) throw unavailable();
  if (isOwner && (actor.appRole !== 'owner' || normalizedEmail(actor.email) !== ownerEmail)) throw forbidden();
  if (!['PUT', 'DELETE'].includes(request.method)) throw new RequestDenied(405, 'password_management_method', 'Используйте PUT или DELETE.');
  const target = isOwner ? null : await db.prepare('SELECT app_role,status,revision FROM lg_members WHERE workspace_id=? AND id=?')
    .bind(workspace, memberId).first<{ app_role: string; status: string; revision: number }>();
  if (!isOwner && !target) throw new RequestDenied(404, 'site_member_not_found', 'Участник не найден.');
  if (target && actor.appRole === 'admin' && executiveRoles.includes(target.app_role)) throw forbidden();
  if (request.method === 'PUT' && target?.status === 'revoked') throw new RequestDenied(409, 'password_member_revoked', 'Доступ участника отозван.');
  const payload = request.method === 'PUT' ? credentialInput.safeParse(await request.json().catch(() => null)) : null;
  if (payload && !payload.success) throw new RequestDenied(422, 'password_fields_invalid', 'Проверьте логин и пароль (12–128 символов).');
  const salt = randomBytes(16).toString('hex');
  const verifier = payload?.success ? (await derive(payload.data.password, salt)).toString('hex') : null;
  await actor.validate(db);
  // The conditional statements re-check both roles and target revision in the same transaction.
  const checks: string[] = [], params: (string | number)[] = [];
  if (actor.appRole === 'admin') {
    checks.push("EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND user_id=? AND app_role=? AND status='active' AND revision=?)");
    params.push(workspace, actor.membershipId || '', actor.userId, actor.membershipRole ?? 'admin', actor.membershipRevision ?? -1);
  }
  if (target) {
    checks.push('EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND revision=?)');
    params.push(workspace, memberId, target.revision);
  }
  const fence = checks.join(' AND ') || '1';
  const action = payload?.success ? 'member.password_set' : 'member.password_disabled';
  const log = db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
    SELECT ?,?,?,?,?,'{}',? WHERE ` + fence).bind(crypto.randomUUID(), workspace, actor.userId, action, memberId, new Date().toISOString(), ...params);
  const mutation = payload?.success
    ? db.prepare(`INSERT INTO lg_password_credentials(workspace_id,member_id,login,salt,verifier,version,owner_email,owner_user_id)
      SELECT ?,?,?,?,?,?,?,? WHERE ` + fence + ` ON CONFLICT(workspace_id,member_id) DO UPDATE
      SET login=excluded.login,salt=excluded.salt,verifier=excluded.verifier,version=excluded.version,
        owner_email=excluded.owner_email,owner_user_id=excluded.owner_user_id`)
      .bind(workspace, memberId, payload.data.login, salt, verifier, crypto.randomUUID(), isOwner ? ownerEmail : null, isOwner ? actor.userId : null, ...params)
    : db.prepare('DELETE FROM lg_password_credentials WHERE workspace_id=? AND member_id=? AND ' + fence).bind(workspace, memberId, ...params);
  try {
    const [, , receipt] = await db.batch([mutation,
      db.prepare('DELETE FROM lg_password_sessions WHERE workspace_id=? AND member_id=? AND ' + fence).bind(workspace, memberId, ...params), log,
    ]);
    if (!receipt.meta.changes) throw new RequestDenied(409, 'password_member_changed', 'Доступ изменился. Обновите список.');
  } catch (error) {
    if (/UNIQUE constraint/i.test(String(error))) throw new RequestDenied(409, 'password_login_taken', 'Этот логин уже используется.');
    throw error;
  }
  return Response.json({ ok: true, login: payload?.success ? payload.data.login : null }, { headers: privateHeaders });
}
