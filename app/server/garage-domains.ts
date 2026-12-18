import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';
import { garageHostname } from './garage-campaigns.ts';

const update = z.object({
  hostname:z.string().trim().toLowerCase().max(253).regex(garageHostname),
  active:z.boolean(), revision:z.number().int().min(0).max(2147483646),
  verified:z.boolean(),
}).strict().refine(row => !row.active || row.verified);
const conflict = () => new RequestDenied(409,'garage_domain_conflict','Domain unavailable or changed. Refresh the list.');

export async function handleGarageDomains(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if (!['owner','admin','tech'].includes(actor.appRole)) {
    throw new RequestDenied(403,'garage_domains_forbidden','Only technical staff, administrators and the owner can manage advertising domains.');
  }
  await actor.validate(db);
  const fence = membershipFence(actor);
  if (request.method === 'GET') {
    const rows = await db.prepare(`SELECT hostname,active,revision FROM lg_garage_domains WHERE workspace_id=? AND hostname LIKE '%.click' AND ${fence.sql} ORDER BY hostname`)
      .bind(actor.workspaceId,...fence.values).all<{hostname:string;active:number;revision:number}>();
    return Response.json({domains:rows.results.map(row => ({...row,active:!!row.active}))},{headers:privateHeaders});
  }
  if (request.method !== 'POST') return new Response(null,{status:405,headers:{...privateHeaders,Allow:'GET, POST'}});
  const parsed = update.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new RequestDenied(422,'garage_domain_invalid','Enter the .click hostname and confirm its HTTPS landing pages before activation.');
  const {hostname, active, revision} = parsed.data;
  const change = revision === 0
    ? db.prepare(`INSERT INTO lg_garage_domains(workspace_id,hostname,active,revision)
        SELECT ?,?,?,1 WHERE ?=1 AND ${fence.sql} ON CONFLICT(hostname) DO NOTHING`)
      .bind(actor.workspaceId,hostname,Number(active),Number(active),...fence.values)
    : db.prepare(`UPDATE lg_garage_domains SET active=?,revision=revision+1
        WHERE workspace_id=? AND hostname=? AND revision=? AND active<>? AND ${fence.sql}`)
      .bind(Number(active),actor.workspaceId,hostname,revision,Number(active),...fence.values);
  const [,result] = await db.batch<{hostname:string;active:number;revision:number}>([change,
    db.prepare(`SELECT hostname,active,revision FROM lg_garage_domains WHERE workspace_id=? AND hostname=? AND active=?
      AND revision IN (?,?) AND ${fence.sql}`).bind(actor.workspaceId,hostname,Number(active),revision,revision+1,...fence.values)]);
  if (!result.results.length) throw conflict();
  return Response.json({...result.results[0],active},{headers:privateHeaders});
}
