import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { drainGarageConversions } from './garage-conversion-delivery.ts';
import { privateHeaders, RequestDenied } from './identity.ts';
import { deliverNativeCampaignLeads, nativeLeadDeliveryStatus } from './native-meta-conversions.ts';

export const metaCampaignSubmissionsPath = '/api/leadgen/buying/meta-submissions';

const selection = z.object({
  campaignId: z.uuid(),
  pixelId: z.string().regex(/^\d{5,20}$/),
  submittedBefore: z.iso.datetime({ precision: 3 }).optional(),
}).strict();

const unavailable = () => new RequestDenied(404, 'meta_campaign_missing', 'Meta campaign unavailable.');
const invalid = () => new RequestDenied(400, 'meta_submission_selection', 'Select a campaign, pixel and valid snapshot time.');
const pixelChanged = () => new RequestDenied(409, 'meta_pixel_changed', 'The campaign uses a different pixel.');

export async function handleMetaCampaignSubmissions(
  request: Request, db: D1Database, actor: ResolvedSiteActor,
  env: Parameters<typeof drainGarageConversions>[0] & Parameters<typeof nativeLeadDeliveryStatus>[0],
) {
  if (actor.appRole !== 'owner') throw new RequestDenied(403, 'meta_submission_forbidden', 'Owner access required.');
  const execute = request.method === 'POST';
  if (request.method !== 'GET' && !execute) {
    return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: 'GET, POST' } });
  }
  const params = new URL(request.url).searchParams;
  if (execute ? params.size > 0 : [...params.keys()].some(key => params.getAll(key).length !== 1)) throw invalid();
  const input = selection.safeParse(execute ? await request.json().catch(() => null) : Object.fromEntries(params));
  if (!input.success || (execute && !input.data.submittedBefore)) throw invalid();
  const { campaignId, pixelId } = input.data;
  const now = new Date().toISOString();
  const submittedBefore = input.data.submittedBefore ?? now;
  if (submittedBefore > now) throw invalid();

  await actor.validate(db);
  const fence = membershipFence(actor);
  const campaign = await db.prepare(`SELECT c.meta_pixel_id AS pixelId,c.source_id AS sourceId FROM lg_garage_campaigns c
    JOIN lg_buyer_channel_sources m ON m.workspace_id=c.workspace_id AND m.source_id=c.source_id AND m.channel_id='meta'
    WHERE c.workspace_id=? AND c.id=? AND ${fence.sql}`)
    .bind(actor.workspaceId, campaignId, ...fence.values).first<{ pixelId: string | null; sourceId: string }>();
  if (!campaign) throw unavailable();
  if (campaign.pixelId !== pixelId) throw pixelChanged();

  const runtime = { ...env, DB: db };
  const scope = { workspaceId: actor.workspaceId, campaignId, destination: pixelId, submittedBefore };
  const nativeScope = { ...scope, sourceId: campaign.sourceId };
  const claimed = execute ? await drainGarageConversions(runtime, {
    metaSubmissionScope: scope, limit: 5,
  }) : 0;
  const claimedNative = execute ? (await deliverNativeCampaignLeads(runtime, nativeScope, { limit: 5 })).claimed : 0;
  const native = await nativeLeadDeliveryStatus(runtime, nativeScope);

  // The signed campaign attribution exists even when there was no advertising opt-in or click ID.
  // Keep those leads visible in the denominator without creating any new conversion records.
  const rows = await db.prepare(`SELECT
      CASE WHEN r.id IS NULL THEN 'noSubmission' WHEN r.destination<>? THEN 'otherDestination'
        WHEN r.state IN ('sent','pending','failed','cancelled','accepted','awaiting_confirmation') THEN r.state
        ELSE 'other' END AS bucket, count(a.lead_id) AS count
    FROM lg_garage_campaigns c
    JOIN lg_buyer_channel_sources m ON m.workspace_id=c.workspace_id AND m.source_id=c.source_id AND m.channel_id='meta'
    LEFT JOIN lg_garage_campaign_leads a ON a.workspace_id=c.workspace_id AND a.campaign_id=c.id AND a.submitted_at<=?
    LEFT JOIN lg_garage_lead_conversions r ON r.workspace_id=a.workspace_id AND r.campaign_id=a.campaign_id
      AND r.lead_id=a.lead_id AND r.source_id=c.source_id AND r.provider='meta' AND r.event_stage='submission'
    WHERE c.workspace_id=? AND c.id=? AND c.meta_pixel_id=? AND ${fence.sql}
    GROUP BY bucket`).bind(pixelId, submittedBefore, actor.workspaceId, campaignId, pixelId, ...fence.values)
    .all<{ bucket: string; count: number }>();
  await actor.validate(db);
  if (!rows.results.length) throw pixelChanged();
  const counts = Object.fromEntries(rows.results.map(row => [row.bucket, row.count]));
  const states = Object.fromEntries(['sent','pending','failed','cancelled','accepted','awaiting_confirmation','other']
    .map(state => [state, counts[state] ?? 0]));
  return Response.json({
    campaignId, pixelId, submittedBefore, claimed, total: rows.results.reduce((sum, row) => sum + row.count, 0),
    noSubmission: counts.noSubmission ?? 0, otherDestination: counts.otherDestination ?? 0, states, claimedNative, native,
  }, { headers: privateHeaders });
}
