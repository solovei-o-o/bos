import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

const version = 1;
const input = z.union([
  z.object({theme: z.enum(['dark','light','system'])}).strict(),
  z.object({tour: z.enum(['finished','skipped']), version: z.literal(version)}).strict(),
]);

async function read(db: D1Database, actor: ResolvedSiteActor) {
  const row = await db.prepare('SELECT theme,tour_role,tour_version,tour_state FROM lg_staff_display_preferences WHERE workspace_id=? AND user_id=?')
    .bind(actor.workspaceId, actor.userId).first<{theme: string; tour_role: string | null; tour_version: number; tour_state: string | null}>();
  await actor.validate(db);
  return {theme: row?.theme ?? 'dark', tour: row?.tour_role === actor.appRole && row.tour_version === version ? row.tour_state : null, version};
}

export async function displayPreferences(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  await actor.validate(db);
  if (request.method === 'GET') return Response.json(await read(db, actor));
  if (request.method !== 'POST') throw new RequestDenied(405, 'display_method', 'Use GET or POST.');
  const values = input.safeParse(await request.json().catch(() => null));
  if (!values.success) throw new RequestDenied(422, 'display_input', 'Invalid preference.');
  const grant = membershipFence(actor);
  const key = [actor.workspaceId, actor.userId], p = values.data;
  if ('theme' in p) {
    await db.prepare('INSERT INTO lg_staff_display_preferences(workspace_id,user_id,theme) SELECT ?,?,? WHERE '+grant.sql+
      ' ON CONFLICT(workspace_id,user_id) DO UPDATE SET theme=excluded.theme')
      .bind(...key, p.theme, ...grant.values).run();
  } else {
    await db.prepare('INSERT INTO lg_staff_display_preferences(workspace_id,user_id,tour_role,tour_version,tour_state) SELECT ?,?,?,?,? WHERE '+grant.sql+
      ' ON CONFLICT(workspace_id,user_id) DO UPDATE SET tour_role=excluded.tour_role,tour_version=excluded.tour_version,tour_state=excluded.tour_state')
      .bind(...key, actor.appRole, version, p.tour, ...grant.values).run();
  }
  return Response.json(await read(db, actor));
}
