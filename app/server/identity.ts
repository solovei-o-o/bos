export type IdentityEnvironment = {
  LEADGEN_OWNER_EMAIL?: string;
  LEADGEN_SITE_ORIGIN?: string;
  LEADGEN_CUSTOM_ORIGIN?: string;
};

export type SiteActor = {
  workspaceId: string;
  tenantId: string;
  userId: string;
  role: 'admin';
  label: string;
};

export class RequestDenied extends Error {
  public readonly status: number;
  public readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RequestDenied';
    this.status = status;
    this.code = code;
  }
}

export function normalizedEmail(value: string | null | undefined): string | undefined {
  const email = value?.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    || /[\u0000-\u001f\u007f<>,;"\\]/.test(email)) return undefined;
  return email;
}

export function readNativeSiteIdentity(request: Request, env: IdentityEnvironment) {
  const owner = normalizedEmail(env.LEADGEN_OWNER_EMAIL);
  if (!owner) throw new RequestDenied(503, 'site_identity_unconfigured', 'Доступ владельца ещё не настроен.');
  // Native IDs are opaque Site-scoped identities. Never derive them from an
  // email, accept caller roles or normalize/decode the identity value.
  const userId = request.headers.get('oai-authenticated-user-id');
  const email = normalizedEmail(request.headers.get('oai-authenticated-user-email'));
  if (!userId || userId.length > 512 || /[\u0000-\u0020\u007f]/.test(userId) || !email) {
    throw new RequestDenied(401, 'site_signin_required', 'Войдите через ваш аккаунт ChatGPT.');
  }
  const encodedName = request.headers.get('oai-authenticated-user-full-name');
  let name: string | undefined;
  if (encodedName && encodedName.length <= 2048
    && request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { name = decodeURIComponent(encodedName).trim(); } catch { name = undefined; }
  }
  if (name && /[\u0000-\u001f\u007f]/.test(name)) name = undefined;
  return { userId, email, ownerEmail: owner, label: (name || 'Владелец').slice(0, 160) };
}

export function authorizeSiteRequest(request: Request, env: IdentityEnvironment): SiteActor {
  const identity = readNativeSiteIdentity(request, env);
  if (identity.email !== identity.ownerEmail) throw new RequestDenied(403, 'site_membership_required', 'Этот аккаунт не имеет доступа к CRM.');
  return { workspaceId: 'leadgen-sites-v1', tenantId: 'leadgen-sites-v1', userId: identity.userId, role: 'admin', label: identity.label };
}

function configuredOrigin(value: string | undefined, allowLocalPreview: boolean) {
  const configured = value?.trim() || '';
  const url = new URL(configured);
  const localPreview = allowLocalPreview && url.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !localPreview) || configured !== url.origin || url.username || url.password) {
    throw new Error('Expected an exact origin');
  }
  return url.origin;
}

export function authorizeMutation(request: Request, env: IdentityEnvironment, maxBytes = 131072) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return;
  const origin = request.headers.get('origin');
  let allowedOrigins: string[];
  try {
    allowedOrigins = [configuredOrigin(env.LEADGEN_SITE_ORIGIN, true)];
    if (env.LEADGEN_CUSTOM_ORIGIN?.trim()) allowedOrigins.push(configuredOrigin(env.LEADGEN_CUSTOM_ORIGIN, false));
  }
  catch { throw new RequestDenied(503, 'site_origin_unconfigured', 'Адрес CRM ещё не настроен.'); }
  if (!origin || !allowedOrigins.includes(origin) || new URL(request.url).origin !== origin) {
    throw new RequestDenied(403, 'site_origin_rejected', 'Обновите страницу CRM и повторите действие.');
  }
  const site = request.headers.get('sec-fetch-site');
  if (site && !['same-origin', 'none'].includes(site)) throw new RequestDenied(403, 'site_origin_rejected', 'Недопустимый источник запроса.');
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestDenied(415, 'site_json_required', 'Отправьте данные в формате JSON.');
  }
  const length = request.headers.get('content-length');
  if (length !== null && (!/^[0-9]+$/.test(length) || !Number.isSafeInteger(Number(length)) || Number(length) > maxBytes)) {
    throw new RequestDenied(413, 'site_request_too_large', 'Запрос слишком большой.');
  }
}

export async function boundMutationBody(request: Request, maxBytes = 131072): Promise<Request> {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase()) || !request.body) return request;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RequestDenied(413, 'site_request_too_large', 'Запрос слишком большой.');
      }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new Request(request.url, { method: request.method, headers: request.headers, body });
}

export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

export function deniedResponse(error: unknown): Response {
  if (error instanceof RequestDenied) return Response.json({ code: error.code, message: error.message }, { status: error.status, headers: privateHeaders });
  console.error('Leadgen request failed', error instanceof Error ? error.name : 'unknown');
  return Response.json({ code: 'site_request_failed', message: 'Не удалось выполнить действие. Обновите страницу и повторите.' }, { status: 500, headers: privateHeaders });
}
