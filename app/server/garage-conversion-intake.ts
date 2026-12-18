import { createHash } from 'node:crypto';
import { z } from 'zod';
import { garageGoogleAction as defaultGarageAction, garageGoogleSource } from '../lib/garage-campaigns.ts';

const googleChannel = `EXISTS(SELECT 1 FROM lg_buyer_channel_sources g WHERE g.workspace_id=c.workspace_id
  AND g.source_id=c.source_id AND g.channel_id='google')`;
const googleOffline = `(COALESCE(c.google_ads_destination=(SELECT destination FROM environment_route),0) OR EXISTS(SELECT 1 FROM lg_garage_campaign_credentials k WHERE k.workspace_id=c.workspace_id
  AND k.campaign_id=c.id AND k.source_id=c.source_id AND k.provider='google' AND k.destination=c.google_ads_destination))`;
// An empty destination has a known meaning only on the original Garage Search source.
export const garageSearchActionSql = `COALESCE(c.google_ads_destination,
  CASE WHEN c.source_id='${garageGoogleSource}' THEN '${defaultGarageAction}' END)`;

const clickId = z.string().regex(/^[A-Za-z0-9_.~-]{1,512}$/).optional();
export const garageClickIds = z.object({
  gclid: clickId, gbraid: clickId, wbraid: clickId, fbclid: clickId,
}).strict();
export const googleClickIds = garageClickIds.omit({fbclid:true});

export const metaPhoneConsentVersion = 'meta-phone-v1';
// Each stored hash is itself a receipt for this version of the optional disclosure.
export const metaPhoneMatchKind = 'phone_sha256_v1';

export type GarageIntakeCampaign = {
  id: string;
  hostname: string;
  landingVariant?:string;
  envGoogleDestination?:string|null;
  measurement?: { clicks: z.infer<typeof garageClickIds>; capturedAt: string; valueConsent?:boolean; metaSubmissionConsent?:boolean; metaPurchaseConsent?:boolean;
    metaPhoneConsentVersion?:typeof metaPhoneConsentVersion; metaPixelId?:string; chatGoogleDestination?:string };
};

// The public form relay authenticates the campaign, timestamp and click IDs.
// Match destinations at the same transaction boundary as the new lead. A replay
// has a different candidate lead ID and cannot change a past opt-in or destination.
export function garageConversionIntake(db: D1Database, workspaceId: string, leadId: string, campaign: GarageIntakeCampaign, validUSPhone?:string) {
  if (!campaign.measurement) return [];
  const { clicks, capturedAt } = campaign.measurement;
  const google = (['gclid', 'gbraid', 'wbraid'] as const).find(kind => clicks[kind]);
  const stages: {provider:'meta'|'google'; stage:'submission'|'confirmation'; column:string; kind:string; value:string}[] = [];
  if (google) {
    const match = {provider:'google' as const,column:'google_ads_destination',kind:google,value:clicks[google]!};
    if (campaign.measurement.valueConsent || campaign.measurement.metaSubmissionConsent || campaign.measurement.chatGoogleDestination)
      stages.push({...match,stage:'submission'});
    if (!campaign.measurement.chatGoogleDestination) stages.push({...match,stage:'confirmation'});
  }
  const submissionConsent = campaign.measurement.metaSubmissionConsent === true;
  if (clicks.fbclid) {
    const match = {provider:'meta' as const,column:'meta_pixel_id',kind:'fbclid',value:clicks.fbclid};
    if (submissionConsent) stages.push({...match,stage:'submission'});
    stages.push({...match,stage:'confirmation'});
  } else if (submissionConsent && campaign.measurement.metaPhoneConsentVersion===metaPhoneConsentVersion &&
      campaign.measurement.metaPixelId && validUSPhone && /^\+1[2-9]\d{9}$/.test(validUSPhone)) {
    const phoneHash=createHash('sha256').update(validUSPhone.slice(1)).digest('hex');
    stages.push({provider:'meta',stage:'submission',column:'meta_pixel_id',kind:metaPhoneMatchKind,value:phoneHash});
  }
  return stages.map(({ provider, stage, column, kind, value }) => {
    const submission = stage === 'submission';
    const eventId = provider==='meta' ? 'meta-'+stage+'-'+leadId : crypto.randomUUID();
    // Google buyer campaigns choose one delivery route. Other legacy integrations keep their configured stage.
    const pinned = provider==='meta' && campaign.measurement!.metaPhoneConsentVersion===metaPhoneConsentVersion;
    const routeFilter = pinned ? `AND c.meta_pixel_id=? AND EXISTS (SELECT 1 FROM lg_buyer_channel_sources channel
      WHERE channel.workspace_id=c.workspace_id AND channel.source_id=c.source_id AND channel.channel_id='meta')` : provider!=='google' ? '' : submission
      ? `AND ${googleChannel} AND ${googleOffline}` : `AND NOT ${googleChannel}`;
    const chatAction = provider==='google' && campaign.landingVariant==='chat' && campaign.measurement!.chatGoogleDestination;
    const chatConsent = chatAction ? `AND c.archived_at IS NULL AND c.google_ads_destination=? AND EXISTS (
        SELECT 1 FROM lg_garage_chat_threads t WHERE t.workspace_id=l.workspace_id AND t.is_test=0
          AND l.external_id='garage-chat-'||t.id AND json_extract(t.state,'$.googleMeasurement.destination')=c.google_ads_destination)`
      : pinned && campaign.landingVariant==='chat'
      ? `AND EXISTS (SELECT 1 FROM lg_garage_chat_threads t WHERE t.workspace_id=l.workspace_id
          AND l.external_id='garage-chat-'||t.id AND json_extract(t.state,'$.metaMeasurement.metaPixelId')=c.meta_pixel_id
          AND json_extract(t.state,'$.metaMeasurement.metaPhoneConsentVersion')=?)` : '';
    return db.prepare(`
      WITH environment_route(destination) AS (VALUES(?))
      INSERT INTO lg_garage_lead_conversions
        (id,workspace_id,lead_id,campaign_id,source_id,provider,event_stage,destination,landing_origin,click_kind,click_id,
         captured_at,qualified_value_cents,submitted_at,state,next_attempt_at)
      SELECT ?,l.workspace_id,l.id,c.id,l.source_id,?,?,c.${column},'https://'||c.hostname,?,?,?,
        CASE WHEN ? THEN c.qualified_value_cents END,l.created_at,?,CASE WHEN ? THEN l.created_at END
      FROM lg_leads l JOIN lg_garage_campaigns c ON c.workspace_id=l.workspace_id AND c.source_id=l.source_id
      WHERE l.workspace_id=? AND l.id=? AND c.id=? AND c.hostname=? AND c.${column} IS NOT NULL
        ${routeFilter} ${chatConsent}
        AND l.is_test=0 AND (l.quality_status='valid' OR (? AND l.quality_reason IN ('out_of_zone','invalid_zip')))
        AND l.duplicate_of IS NULL AND l.consent_allowed=1 AND l.confirmation_status='new'
        AND json_extract(l.consent_json,'$.allowed')=1 AND json_extract(l.consent_json,'$.withdrawnAt') IS NULL
        AND NOT EXISTS(SELECT 1 FROM lg_buyer_channel_sources channel WHERE channel.workspace_id=c.workspace_id
          AND channel.source_id=c.source_id AND channel.channel_id<>?)`)
      .bind(campaign.envGoogleDestination??null,eventId, provider, stage, kind, value, capturedAt,
        Number(provider==='google' && !submission && campaign.measurement!.valueConsent===true),
        submission?'pending':'awaiting_confirmation', Number(submission), workspaceId, leadId,
        campaign.id, campaign.hostname, ...(pinned ? [campaign.measurement!.metaPixelId??null] : []),
        ...(chatConsent ? [chatAction || metaPhoneConsentVersion] : []), Number(submission && !chatAction), provider);
  });
}

export function confirmGarageConversions(db: D1Database, workspaceId: string, leadId: string, mutation: string, at: string, metaOnly=false) {
  return db.prepare(`UPDATE lg_garage_lead_conversions SET state='pending',confirmed_at=?,next_attempt_at=?,
      event_stage=CASE WHEN provider='meta' AND event_stage='legacy_qualification' AND attempts=0 AND first_attempt_at IS NULL
        THEN 'confirmation' ELSE event_stage END
    WHERE workspace_id=? AND lead_id=? AND state='awaiting_confirmation' AND (?=0 OR provider='meta')
      AND EXISTS (SELECT 1 FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND l.last_mutation_id=?
        AND l.confirmation_status='confirmed' AND l.is_test=0 AND l.quality_status='valid'
        AND l.duplicate_of IS NULL AND l.consent_allowed=1 AND json_extract(l.consent_json,'$.allowed')=1)`)
    .bind(at, at, workspaceId, leadId, Number(metaOnly), workspaceId, leadId, mutation);
}

export function withdrawGarageConversions(db: D1Database, workspaceId: string, leadId: string, mutation: string) {
  return db.prepare(`UPDATE lg_garage_lead_conversions SET state='cancelled',next_attempt_at=NULL
    WHERE workspace_id=? AND lead_id=? AND state IN ('awaiting_confirmation','awaiting_total','pending') AND lease_token IS NULL
      AND EXISTS (SELECT 1 FROM lg_leads l WHERE l.workspace_id=? AND l.id=?
        AND l.last_mutation_id=? AND l.consent_allowed=0)`).bind(workspaceId, leadId, workspaceId, leadId, mutation);
}


export const garageBrowserOrigins = new Set([
  'https://workspace.invalid',
  'https://workspace.invalid',
  'https://workspace.invalid',
  'https://workspace.invalid',
]);

export type GarageBrowserGrant = { origin:string; submissionId:string; pageId:string; valueConsent?:boolean; directGoogle?:boolean; mode?:'adu'|'chatgpt'; landingVariant?:string; chatgptPixelId?:string; envGoogleDestination?:string|null; chatGoogleDestination?:string };
const googleContainer = 'GTM-TEMPLATE';

const eligible = `l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL
  AND l.consent_allowed=1 AND json_extract(l.consent_json,'$.allowed')=1`;

export function garageBrowserIntake(db:D1Database, workspace:string, lead:string, grant:GarageBrowserGrant, campaignId:string|null, at:string) {
  const expires = new Date(Date.parse(at)+7*24*60*60*1000).toISOString();
  if (grant.chatGoogleDestination) {
    // Use the same D1 transaction and mutually exclusive delivery choice as the form.
    // The visitor reads this through their authenticated chat, never the form endpoint.
    return db.prepare(`WITH environment_route(destination) AS (VALUES(?))
      INSERT INTO lg_garage_browser_conversions
        (id,workspace_id,page_id,submission_id,lead_id,landing_origin,created_at,expires_at,state,google_ads_destination)
      SELECT ?,l.workspace_id,?,'chat:'||t.id,l.id,t.origin,?,?,'google_submitted',${garageSearchActionSql}
      FROM lg_leads l JOIN lg_garage_campaigns c ON c.workspace_id=l.workspace_id AND c.source_id=l.source_id
      JOIN lg_garage_chat_threads t ON t.workspace_id=l.workspace_id AND t.id=? AND t.is_test=0
      WHERE l.workspace_id=? AND l.id=? AND l.external_id='garage-chat-'||t.id AND l.confirmation_status='new' AND ${eligible}
        AND c.id=? AND c.archived_at IS NULL AND t.origin=? AND 'https://'||c.hostname=t.origin
        AND json_extract(t.state,'$.googleMeasurement.destination')=? AND ${garageSearchActionSql}=?
        AND ${googleChannel} AND NOT ${googleOffline}`)
      .bind(grant.envGoogleDestination??null,crypto.randomUUID(),grant.pageId,at,expires,grant.submissionId,workspace,lead,
        campaignId,grant.origin,grant.chatGoogleDestination,grant.chatGoogleDestination);
  }
  if (grant.mode === 'chatgpt') {
    return db.prepare(`INSERT INTO lg_garage_browser_conversions
      (id,workspace_id,page_id,submission_id,lead_id,landing_origin,created_at,expires_at,state,chatgpt_pixel_id)
      SELECT ?,l.workspace_id,?,?,l.id,?,?,?,'chatgpt_submitted',c.chatgpt_pixel_id
      FROM lg_leads l JOIN lg_garage_campaigns c ON c.workspace_id=l.workspace_id AND c.source_id=l.source_id
      JOIN lg_buyer_channel_sources ch ON ch.workspace_id=c.workspace_id AND ch.source_id=c.source_id AND ch.channel_id='chatgpt'
      WHERE l.workspace_id=? AND l.id=? AND c.id=? AND 'https://'||c.hostname=? AND c.chatgpt_pixel_id=?
        AND coalesce(?,c.variant) NOT IN ('consultation','chat') AND c.archived_at IS NULL
        AND l.confirmation_status='new' AND ${eligible}`)
      .bind(crypto.randomUUID(),grant.pageId,grant.submissionId,grant.origin,at,expires,
        workspace,lead,campaignId,grant.origin,grant.chatgptPixelId??null,grant.landingVariant??null);
  }
  const adu = grant.mode === 'adu';
  const submissionConsent = adu || grant.valueConsent === true;
  // Capture the destination at intake. A later campaign edit or a manager status change cannot redirect an existing receipt.
  return db.prepare(`WITH environment_route(destination) AS (VALUES(?)), campaign AS (
      SELECT c.workspace_id,c.source_id,c.hostname,c.qualified_value_cents,
        CASE WHEN ? AND ${googleChannel} AND NOT ${googleOffline}
          THEN COALESCE(c.google_ads_destination,?) END AS submission_action,
        c.google_ads_destination IS NULL AND NOT EXISTS (SELECT 1 FROM lg_buyer_channel_sources ch
          WHERE ch.workspace_id=c.workspace_id AND ch.source_id=c.source_id) AS legacy_browser
      FROM lg_garage_campaigns c WHERE c.workspace_id=? AND c.id=?
      UNION ALL SELECT ?,NULL,NULL,NULL,?,0 WHERE ? IS NULL
    )
    INSERT INTO lg_garage_browser_conversions
      (id,workspace_id,page_id,submission_id,lead_id,landing_origin,created_at,expires_at,qualified_value_cents,state,google_ads_destination)
    SELECT ?,l.workspace_id,?,?,l.id,?,?,?,CASE WHEN ? AND c.submission_action IS NULL THEN c.qualified_value_cents END,
      CASE WHEN c.submission_action IS NOT NULL THEN 'google_submitted' ELSE 'pending' END,c.submission_action
    FROM lg_leads l LEFT JOIN campaign c ON c.workspace_id=l.workspace_id AND (c.source_id=l.source_id OR c.source_id IS NULL)
    WHERE l.workspace_id=? AND l.id=? AND l.confirmation_status='new' AND l.is_test=0 AND l.duplicate_of IS NULL
      AND l.consent_allowed=1 AND json_extract(l.consent_json,'$.allowed')=1
      AND (l.quality_status='valid' OR (c.submission_action IS NOT NULL AND l.quality_reason IN ('out_of_zone','invalid_zip')))
      AND ((? IS NULL AND ?) OR ('https://'||c.hostname=? AND
        (c.submission_action IS NOT NULL OR (? AND c.legacy_browser))))`)
    .bind(grant.envGoogleDestination??null,Number(submissionConsent),adu?null:defaultGarageAction,workspace,campaignId,
      workspace,!adu && grant.directGoogle && submissionConsent ? defaultGarageAction : null,campaignId,
      crypto.randomUUID(),grant.pageId,grant.submissionId,grant.origin,at,expires,Number(grant.valueConsent===true),
      workspace,lead,campaignId,Number(!adu),grant.origin,Number(!adu));
}

export function confirmGarageBrowser(db:D1Database,workspace:string,lead:string,mutation:string,at:string) {
  return db.prepare(`UPDATE lg_garage_browser_conversions SET confirmed_at=?,state='confirmed'
    WHERE workspace_id=? AND lead_id=? AND state='pending' AND expires_at>?
    AND EXISTS(SELECT 1 FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND l.last_mutation_id=?
      AND l.confirmation_status='confirmed' AND ${eligible})`).bind(at,workspace,lead,at,workspace,lead,mutation);
}

export async function garageBrowserStatus(db:D1Database, workspace:string, submissionId:string, origin:string, leadId:string|null=null,slug='garage-door-service') {
  const receipt = await db.prepare(`SELECT b.id,b.state,b.chatgpt_pixel_id AS pixelId,b.google_ads_destination AS destination,b.qualified_value_cents AS cents,l.confirmation_status AS leadStatus,
      EXISTS(SELECT 1 FROM lg_buyer_channel_sources ch WHERE ch.workspace_id=l.workspace_id AND ch.workspace_id='leadgen-sites-v1'
        AND ch.source_id=l.source_id AND ch.source_id=? AND ch.channel_id='google') AS buyerGoogleChannel
    FROM lg_garage_browser_conversions b JOIN lg_leads l ON l.workspace_id=b.workspace_id AND l.id=b.lead_id
    WHERE b.workspace_id=? AND b.page_id=(SELECT q.id FROM lg_core_pages q WHERE q.workspace_id=? AND q.slug=?)
      AND b.submission_id=? AND b.landing_origin=? AND b.expires_at>? AND (? IS NULL OR b.lead_id=?)
      AND l.external_id='cms:'||b.page_id||':'||b.submission_id AND l.is_test=0 AND l.duplicate_of IS NULL
      AND l.consent_allowed=1 AND json_extract(l.consent_json,'$.allowed')=1
      AND (l.quality_status='valid' OR (b.state='google_submitted' AND l.quality_reason IN ('out_of_zone','invalid_zip'))) LIMIT 1`)
    .bind(garageGoogleSource, workspace, workspace, slug, submissionId, origin, new Date().toISOString(), leadId, leadId).first<{id:string;state:string;pixelId:string|null;destination:string|null;cents:number|null;buyerGoogleChannel:number;leadStatus:string}>();
  if(!receipt || (receipt.state!=='google_submitted' && receipt.leadStatus==='rejected'))return {state:'closed'} as const;
  if(receipt.state==='chatgpt_submitted' && receipt.pixelId)
    return {state:'submitted',eventId:receipt.id,chatgptPixelId:receipt.pixelId} as const;
  if(receipt.state==='google_submitted' && receipt.destination)
    return {state:'submitted',eventId:receipt.id,googleAdsDestination:receipt.destination} as const;
  if(receipt.state==='submitted_only')return {state:'submitted'} as const;
  if(receipt.state==='confirmed' && receipt.leadStatus==='confirmed')
    return {state:'confirmed',eventId:receipt.id,gtmContainerId:googleContainer,
      ...(receipt.buyerGoogleChannel ? {buyerGoogleChannel:true} : {}),
      ...(receipt.cents == null ? {} : {value:receipt.cents / 100,currency:'USD'})} as const;
  return {state:'pending'} as const;
}
