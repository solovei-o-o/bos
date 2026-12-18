import { z } from 'zod';
import { buyerGoogleAuth, buyerMetaToken, sealGarageCredential, type KeyEnv, type Route } from './garage-conversion-credentials.ts';
import { aduFunnelLength, aduHostname, chatgptPixelIdPattern, doorwayNotesCustomHost, doorwayNotesPlatformHost,
  isDoorwayNotesHostname, type GarageVariant, type GarageCampaign, type GarageCampaignCatalog } from '../lib/garage-campaigns.ts';
import type { BuyerChannel } from './buyer-channels.ts';
import { buyerCampaignScope, buyerSources, resolveBuyerCabinet } from './buyer-cabinets.ts';
import type { ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

const googleTag = /^AW-[0-9]{1,20}\/[A-Za-z0-9_-]{1,100}$/;
const metaTag = /^[0-9]{5,20}$/;
export const garageServiceSlug = 'garage-door-service';
export const aduServiceSlug = 'adu-consultation';
export { aduHostname };
export function isCampaignHostname(host:string) { return !isDoorwayNotesHostname(host) && (host===aduHostname || garageHostname.test(host)); }
export const garageHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+click$/;
const landingVariant=z.enum(['repair', 'replacement', 'service', 'chat', 'consultation', 'adu-short', 'adu', 'adu-long']);
const payload = z.object({
  id: z.string().uuid(), revision: z.number().int().min(0).max(2147483646),
  sourceId: z.string().min(1).max(160), name: z.string().trim().min(1).max(120),
  hostname: z.string().max(253), variant: landingVariant,
  landingVariants:z.array(landingVariant).min(1).max(4).optional(),
  googleAdsDestination: z.string().regex(googleTag).nullable(), metaPixelId: z.string().regex(metaTag).nullable(),
  chatgptPixelId: z.string().regex(chatgptPixelIdPattern).nullable().optional(),
  qualifiedValueCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  metaAccessToken:buyerMetaToken.optional(), googleCredentials:buyerGoogleAuth.optional(),
  hasGoogleCredentials:z.boolean().optional(),hasMetaCredentials:z.boolean().optional(),
  archivedAt:z.string().nullable().optional(),consultationDraft:z.boolean().optional(),activateConsultation:z.literal(true).optional(),
}).strict().refine(v=>{
  const variants=v.landingVariants;
  if (!variants) return true;
  return variants[0]===v.variant && new Set(variants).size===variants.length &&
    variants.every(item=>item==='consultation' || v.variant==='consultation' ? item===v.variant : !!aduFunnelLength(item)===!!aduFunnelLength(v.variant));
}).refine(v=>v.variant === 'consultation' ? isDoorwayNotesHostname(v.hostname) : isCampaignHostname(v.hostname))
  .refine(v=>v.qualifiedValueCents == null || (!aduFunnelLength(v.variant) && v.variant !== 'chat')).refine(v=>(!!aduFunnelLength(v.variant))===(v.hostname===aduHostname)).refine(v=>(!v.metaAccessToken || !!v.metaPixelId) && (!v.googleCredentials || !!v.googleAdsDestination));

const campaignPage = `JOIN lg_core_pages q ON q.workspace_id=s.workspace_id AND q.project_id=s.project_id
  AND q.slug IN ('${garageServiceSlug}','${aduServiceSlug}') AND q.live IS NOT NULL
  JOIN lg_sources base ON base.workspace_id=q.workspace_id AND base.project_id=q.project_id
    AND base.id=json_extract(q.live,'$.sourceId') AND base.active=1
  JOIN lg_teams base_team ON base_team.workspace_id=q.workspace_id AND base_team.id=base.team_id AND base_team.active=1`;

// A published campaign survives a personnel change in its channel. A legacy personal
// campaign still requires its original partner, project grant, active source and team.
export const garageCampaignJoins = `FROM lg_garage_campaigns c
  JOIN lg_garage_domains d ON d.workspace_id=c.workspace_id AND d.hostname=c.hostname AND d.active=1
  JOIN lg_sources s ON s.workspace_id=c.workspace_id AND s.id=c.source_id AND s.active=1
  JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id AND t.active=1
  JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id AND p.active=1
  ${campaignPage}
    AND ((q.slug='${aduServiceSlug}' AND c.variant IN ('adu-short','adu','adu-long') AND c.hostname='${aduHostname}') OR
         (q.slug='${garageServiceSlug}' AND c.variant IN ('repair','replacement','service','chat') AND c.hostname LIKE '%.click'))
    AND (EXISTS(SELECT 1 FROM lg_buyer_channel_sources channel WHERE channel.workspace_id=c.workspace_id
      AND channel.project_id=s.project_id AND channel.source_id=s.id)
      OR EXISTS(SELECT 1 FROM lg_ops_partners link JOIN lg_members m ON m.workspace_id=link.workspace_id
        AND m.id=link.affiliate_member_id AND m.status='active' AND m.app_role IN ('affiliate','buying_head')
        AND s.project_id IN (SELECT value FROM json_each(m.project_ids_json))
        WHERE link.workspace_id=s.workspace_id AND link.project_id=s.project_id AND link.source_id=s.id
          AND link.team_id=t.id AND m.id=c.buyer_member_id))`;

export async function resolveCampaignLanding(db:D1Database, workspaceId:string, publicId:string) {
  const alias=await db.prepare('SELECT campaign_id AS campaignId, variant FROM lg_campaign_landing_routes WHERE workspace_id=? AND id=?')
    .bind(workspaceId,publicId).first<{campaignId:string;variant:GarageVariant}>();
  return alias ?? {campaignId:publicId,variant:null};
}

export async function getGarageCampaign(db: D1Database, workspaceId: string, pageId: string, campaignId: string, landingOrigin: string) {
  const host = landingOrigin.replace(/^https:\/\//, '');
  if (!isCampaignHostname(host) || landingOrigin !== 'https://' + host) return null;
  const route=await resolveCampaignLanding(db,workspaceId,campaignId);
  const row=await db.prepare(`SELECT c.source_id AS sourceId,c.name,c.variant,c.meta_pixel_id AS metaPixelId,c.google_ads_destination AS googleAdsDestination,c.chatgpt_pixel_id AS chatgptPixelId,
    (SELECT channel_id FROM lg_buyer_channel_sources channel WHERE channel.workspace_id=c.workspace_id AND channel.source_id=c.source_id) AS channel
    ${garageCampaignJoins} WHERE c.workspace_id=? AND q.id=? AND c.id=? AND c.hostname=?`)
    .bind(workspaceId, pageId, route.campaignId, host)
    .first<Pick<GarageCampaign, 'sourceId' | 'name' | 'variant' | 'metaPixelId' | 'googleAdsDestination' | 'chatgptPixelId'> & {channel:BuyerChannel|null}>();
  if(!row) return null;
  const {channel,chatgptPixelId,...campaign}=row;
  if (route.variant) campaign.variant=route.variant;
  const aduFunnel=aduFunnelLength(campaign.variant);
  return {...campaign,...(route.variant?{parentCampaignId:route.campaignId}:{}),...(channel?{channel}:{}),...(channel==='chatgpt' && chatgptPixelId ? {chatgptPixelId} : {}),...(aduFunnel ? {aduFunnel} : {})};
}

const campaignColumns = `c.id,c.source_id AS sourceId,c.name,c.hostname,c.variant,c.landing_variants AS landingVariants,
  c.google_ads_destination AS googleAdsDestination,c.qualified_value_cents AS qualifiedValueCents,c.chatgpt_pixel_id AS chatgptPixelId,c.meta_pixel_id AS metaPixelId,c.archived_at AS archivedAt,c.revision,
  EXISTS (SELECT 1 FROM lg_garage_campaign_credentials k WHERE k.workspace_id=c.workspace_id AND k.campaign_id=c.id
    AND k.source_id=c.source_id AND k.provider='google' AND k.destination=c.google_ads_destination) AS hasGoogleCredentials,
  EXISTS (SELECT 1 FROM lg_garage_campaign_credentials k WHERE k.workspace_id=c.workspace_id AND k.campaign_id=c.id
    AND k.source_id=c.source_id AND k.provider='meta' AND k.destination=c.meta_pixel_id) AS hasMetaCredentials`;
function campaignDto(row:Record<string,unknown>, consultationDomain:string, channel:BuyerChannel|null) {
  const consultation = row.variant === 'consultation'
    ? {hostname:consultationDomain,consultationDraft:row.hostname !== doorwayNotesPlatformHost} : {};
  const {landingVariants,...fields}=row;
  return {...fields,...(typeof landingVariants==='string'?{landingVariants:JSON.parse(landingVariants)}:{}),...consultation,chatgptPixelId:channel==='chatgpt' ? row.chatgptPixelId : null,hasGoogleCredentials:!!row.hasGoogleCredentials,hasMetaCredentials:!!row.hasMetaCredentials} as GarageCampaign;
}

export async function handleGarageCampaigns(request: Request, db: D1Database, actor: ResolvedSiteActor,env:KeyEnv & {DOORWAY_NOTES_CUSTOM_DOMAIN?:string}={}) {
  const buyer = await resolveBuyerCabinet(request, db, actor);
  const consultationDomain = env.DOORWAY_NOTES_CUSTOM_DOMAIN === doorwayNotesCustomHost ? doorwayNotesCustomHost : doorwayNotesPlatformHost;
  const sourcesScope=buyerSources(buyer);
  const campaignsScope=buyerCampaignScope(buyer);
  if (buyer.channel !== 'google') campaignsScope.sql += " AND c.variant<>'consultation'";
  const access=`FROM lg_sources s ${campaignPage} WHERE s.workspace_id=? AND s.id IN (
    SELECT id FROM (${sourcesScope.sql}) WHERE active=1)`;
  const scope=[actor.workspaceId,...sourcesScope.values];

  if (request.method === 'GET') {
    const [sources, domains, campaigns] = await db.batch<Record<string,unknown>>([
      db.prepare(`SELECT DISTINCT s.id,s.name,CASE WHEN q.slug='${aduServiceSlug}' THEN 'adu' ELSE 'garage' END AS offer
        ${access} ORDER BY s.name,s.id,offer`).bind(...scope),
      db.prepare(`SELECT hostname FROM lg_garage_domains WHERE workspace_id=? AND active=1 AND (
        (hostname LIKE '%.click' AND EXISTS(SELECT 1 ${access} AND q.slug=?)) OR
        (hostname=? AND EXISTS(SELECT 1 ${access} AND q.slug=?))) ORDER BY hostname`)
        .bind(actor.workspaceId,...scope,garageServiceSlug,aduHostname,...scope,aduServiceSlug),
      db.prepare(`SELECT ${campaignColumns} FROM lg_garage_campaigns c WHERE ${campaignsScope.sql}
        AND c.source_id IN (SELECT s.id ${access}) ORDER BY c.name,c.id`).bind(...campaignsScope.values,...scope),
    ]);
    const hosts = (domains.results as {hostname:string}[]).map(row => row.hostname);
    const catalog: GarageCampaignCatalog = {
      sources: sources.results as GarageCampaignCatalog['sources'],
      domains: hosts.filter(host => host !== aduHostname && !isDoorwayNotesHostname(host)),
      aduDomain: hosts.includes(aduHostname) ? aduHostname : null,
      consultationDomain: buyer.channel === 'google' ? consultationDomain : null,
      campaigns: campaigns.results.map(row=>campaignDto(row,consultationDomain,buyer.channel)),
    };
    return Response.json(catalog, {headers:privateHeaders});
  }
  if (request.method === 'PATCH') {
    const state = z.object({id:z.uuid(),revision:z.number().int().min(1),archived:z.boolean()}).strict().safeParse(await request.json().catch(()=>null));
    if (!state.success) throw new RequestDenied(422, 'garage_input', 'Check the campaign status.');
    const {id,revision,archived}=state.data;
    const [update, read] = await db.batch<Record<string,unknown>>([
      db.prepare(`UPDATE lg_garage_campaigns AS c SET archived_at=?,revision=revision+1 WHERE c.id=? AND ${campaignsScope.sql}
        AND c.revision=? AND c.source_id IN (SELECT s.id ${access})`).bind(archived?new Date().toISOString():null,id,...campaignsScope.values,revision,...scope),
      db.prepare(`SELECT ${campaignColumns} FROM lg_garage_campaigns c WHERE c.id=? AND ${campaignsScope.sql}
        AND c.source_id IN (SELECT s.id ${access})`).bind(id,...campaignsScope.values,...scope),
    ]);
    if (!update.meta.changes || !read.results.length) throw new RequestDenied(409,'garage_conflict','Campaign changed. Refresh the campaign list.');
    return Response.json(campaignDto(read.results[0],consultationDomain,buyer.channel),{headers:privateHeaders});
  }
  if (request.method !== 'POST') return new Response(null, {status:405,headers:{...privateHeaders,Allow:'GET, POST, PATCH'}});
  const data = payload.safeParse(await request.json().catch(() => null));
  if (!data.success) throw new RequestDenied(422, 'garage_input', 'Check the domain, landing page and conversion IDs.');
  const input = data.data;
  if ((input.landingVariants?.length ?? 0)>1 && !aduFunnelLength(input.variant) &&
      (buyer.channel==='google' || input.googleAdsDestination || input.googleCredentials)) {
    throw new RequestDenied(422,'campaign_google_domain','Choose one Garage landing page for a direct Google Ads final URL.');
  }
  if (input.variant === 'consultation') {
    if (buyer.channel !== 'google') throw new RequestDenied(422,'consultation_channel','Choose the Google Ads cabinet for this consultation.');
    if (input.hostname !== consultationDomain) throw new RequestDenied(422,'consultation_domain','Refresh to use the current Doorway Notes domain.');
    if (input.googleCredentials || input.metaPixelId || input.chatgptPixelId || input.qualifiedValueCents != null) {
      throw new RequestDenied(422,'consultation_tracking','Doorway Notes supports a Google Ads web conversion ID and label.');
    }
  }
  if (input.chatgptPixelId && buyer.channel !== 'chatgpt') {
    throw new RequestDenied(422,'campaign_provider','Open the ChatGPT Ads cabinet to configure this pixel.');
  }
  if (buyer.channel && ((buyer.channel!=='google' && (input.googleAdsDestination || input.googleCredentials || input.qualifiedValueCents != null)) ||
      (buyer.channel!=='meta' && (input.metaPixelId || input.metaAccessToken)))) {
    throw new RequestDenied(422,'campaign_provider','Choose the conversion provider for this source.');
  }
  // Keep the first-party platform hostname as the storage identity even after a custom-domain change.
  const hostname = input.variant === 'consultation' ? doorwayNotesPlatformHost : input.hostname;
  const sourceAllowed = `EXISTS(SELECT 1 ${access} AND s.id=? AND q.slug=?)`;
  const sourceChecks = [...scope,input.sourceId,aduFunnelLength(input.variant)?aduServiceSlug:garageServiceSlug];
  let allowed = sourceAllowed + ' AND EXISTS(SELECT 1 FROM lg_garage_domains WHERE hostname=? AND workspace_id=? AND active=1)';
  const checks = [...sourceChecks,hostname,actor.workspaceId];
  const routeScope={workspaceId:actor.workspaceId,sourceId:input.sourceId};
  const routes:Route[]=[];
  if (input.googleCredentials && input.googleAdsDestination) {
    routes.push({...routeScope,provider:'google',destination:input.googleAdsDestination,...input.googleCredentials});
    allowed+=` AND NOT EXISTS (SELECT 1 FROM lg_garage_campaign_credentials k WHERE k.workspace_id=? AND k.campaign_id=?
      AND k.source_id=? AND k.provider='google' AND k.destination=? AND k.binding<>?)`;
    checks.push(actor.workspaceId,input.id,input.sourceId,input.googleAdsDestination,input.googleCredentials.customerId+'/'+input.googleCredentials.actionId);
  }
  if (input.metaAccessToken && input.metaPixelId) routes.push({...routeScope,provider:'meta',destination:input.metaPixelId,accessToken:input.metaAccessToken});
  const sealed=await Promise.all(routes.map(async route=>[route.provider,route.destination,
    route.provider==='google'?route.customerId+'/'+route.actionId:route.destination,await sealGarageCredential(env,input.id,route)]));

  const settings = [input.name,hostname,input.variant,input.googleAdsDestination,input.metaPixelId];
  // An older buyer client may omit the value when editing an existing campaign.
  const writesValue = input.qualifiedValueCents !== undefined || !!aduFunnelLength(input.variant) || input.variant === 'chat';
  const cents = input.qualifiedValueCents ?? null;
  const writesPixel = buyer.channel === 'chatgpt' && input.chatgptPixelId !== undefined;
  const pixelId = input.chatgptPixelId ?? null;
  // Only the buyer's activation action can publish a legacy draft onto the branded host.
  const samePurpose = input.variant === 'consultation'
    ? `c.variant='consultation' AND (c.hostname='${doorwayNotesPlatformHost}' OR (${input.activateConsultation ? 1 : 0}=1 AND c.archived_at IS NULL))`
    : "c.variant<>'consultation'";
  const selected=input.landingVariants ? JSON.stringify(input.landingVariants) : null;
  const write = input.revision === 0
    ? db.prepare(`INSERT INTO lg_garage_campaigns(id,workspace_id,buyer_member_id,source_id,name,hostname,variant,google_ads_destination,meta_pixel_id,qualified_value_cents,chatgpt_pixel_id,landing_variants)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${allowed} AND NOT EXISTS (SELECT 1 FROM lg_campaign_landing_routes WHERE id=?) ON CONFLICT(id) DO NOTHING`)
      .bind(input.id,actor.workspaceId,buyer.membershipId,input.sourceId,...settings,cents,pixelId,selected,...checks,input.id)
    : db.prepare(`UPDATE lg_garage_campaigns AS c SET name=?,hostname=?,variant=?,google_ads_destination=?,meta_pixel_id=?,
        qualified_value_cents=CASE WHEN ? THEN ? ELSE qualified_value_cents END,
        chatgpt_pixel_id=CASE WHEN ? THEN ? ELSE chatgpt_pixel_id END,
        landing_variants=CASE WHEN ? IS NOT NULL OR variant<>? THEN ? ELSE landing_variants END,revision=revision+1
        WHERE c.id=? AND ${campaignsScope.sql} AND c.source_id=? AND c.revision=? AND ${samePurpose} AND ${allowed}`)
      .bind(...settings,Number(writesValue),cents,Number(writesPixel),pixelId,selected,input.variant,selected,input.id,...campaignsScope.values,input.sourceId,input.revision,...checks);
  // Read the exact desired revision inside the write transaction, including retries.
  const statements=[write];
  if (input.variant === 'consultation') {
    statements.unshift(db.prepare(`INSERT INTO lg_garage_domains(workspace_id,hostname,active)
      SELECT ?,?,1 WHERE ${sourceAllowed} ON CONFLICT(hostname) DO NOTHING`).bind(actor.workspaceId,hostname,...sourceChecks));
  }
  if (sealed.length) {
    // SQLite changes() refers to the campaign write immediately before this one in the same D1 batch.
    // A stale revision, replay or inaccessible campaign can never overwrite another credential.
    statements.push(db.prepare(`WITH credentials(provider,destination,binding,cipher) AS
      (VALUES ${sealed.map(()=>'(?,?,?,?)').join(',')})
      INSERT INTO lg_garage_campaign_credentials(workspace_id,campaign_id,source_id,provider,destination,binding,secret_ciphertext)
      SELECT ?,?,?,provider,destination,binding,cipher FROM credentials WHERE changes()=1
      ON CONFLICT(workspace_id,campaign_id,source_id,provider,destination) DO UPDATE SET secret_ciphertext=excluded.secret_ciphertext
      WHERE binding=excluded.binding`).bind(...sealed.flat(),actor.workspaceId,input.id,input.sourceId));
  }
  // Keep issued landing IDs readable even after a buyer removes a variant from rotation.
  if (input.variant !== 'consultation') {
    for (const variant of input.landingVariants ?? [input.variant]) statements.push(db.prepare(`INSERT INTO lg_campaign_landing_routes(id,workspace_id,campaign_id,variant)
      SELECT ?,c.workspace_id,c.id,? FROM lg_garage_campaigns c WHERE c.id=? AND c.revision=? AND c.source_id=?
        AND c.variant=? AND (? IS NULL OR c.landing_variants=?) AND ${campaignsScope.sql} AND ${allowed}
      ON CONFLICT(workspace_id,campaign_id,variant) DO NOTHING`)
      .bind(crypto.randomUUID(),variant,input.id,input.revision+1,input.sourceId,input.variant,selected,selected,...campaignsScope.values,...checks));
  }
  statements.push(db.prepare(`SELECT ${campaignColumns} FROM lg_garage_campaigns c
    WHERE c.id=? AND ${campaignsScope.sql} AND c.source_id=? AND c.revision=? AND name=? AND hostname=? AND variant=?
      AND google_ads_destination IS ? AND meta_pixel_id IS ? AND (?=0 OR qualified_value_cents IS ?)
      AND (?=0 OR chatgpt_pixel_id IS ?) AND (? IS NULL OR landing_variants=?) AND ${allowed}`)
    .bind(input.id,...campaignsScope.values,input.sourceId,input.revision+1,...settings,Number(writesValue || input.revision===0),cents,Number(writesPixel || input.revision===0),pixelId,selected,selected,...checks));
  const results=await db.batch<Record<string,unknown>>(statements);
  const stored=results[results.length-1];
  if (sealed.length && !results[0].meta.changes) throw new RequestDenied(409,'garage_conflict','Campaign settings changed. Refresh before replacing credentials.');
  if (!stored.results.length) throw new RequestDenied(409, 'garage_conflict', 'Campaign, source or domain changed. Refresh the campaign list.');
  return Response.json(campaignDto(stored.results[0],consultationDomain,buyer.channel),{headers:privateHeaders});
}
