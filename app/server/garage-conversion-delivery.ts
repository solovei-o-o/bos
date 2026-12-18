import {noContactWithdrawal} from './manual-contact.ts';
import { z } from 'zod';

import { openGarageCredential, routeSchema, type KeyEnv, type Route, type GoogleRoute } from './garage-conversion-credentials.ts';
import { metaPhoneConsentVersion, metaPhoneMatchKind } from './garage-conversion-intake.ts';
type Row = {
  id: string; workspace_id: string; source_id: string; campaign_id:string; lead_id: string;
  event_stage: 'submission'|'confirmation'|'legacy_qualification'|'purchase'; event_at:string;
  provider: 'google'|'meta'; destination: string; click_kind: string; click_id: string;
  qualified_value_cents:number|null; captured_at: string; confirmed_at: string; receipt_id: string|null; attempts: number; first_attempt_at:string|null;
};
type Result = {state:'pending'|'accepted'|'failed'|'sent'; code?:string; delay?:number; receipt?:string};
type Http = typeof fetch;
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const datamanager = 'https://datamanager.googleapis.com/v1/';
const table = 'lg_garage_lead_conversions';
// Telegram sales and replays are mutually exclusive. Keeping replay predicates
// independent avoids exceeding the D1 expression limit on nested scoped replays.
const purchaseEligibility = `AND (${table}.event_stage<>'purchase' OR (${table}.provider='meta' AND ${noContactWithdrawal('l')}
    AND l.facebook_form_id IS NULL AND l.quality_reason IS NOT 'review_required'
    AND json_extract(l.consent_json,'$.metaPurchase')='usd-v1'
    AND NOT EXISTS (SELECT 1 FROM lg_buyer_channel_sources ch WHERE ch.workspace_id=l.workspace_id
      AND ch.source_id=l.source_id AND ch.channel_id<>'meta')
    AND EXISTS (SELECT 1 FROM lg_sold_orders s JOIN lg_garage_campaign_leads a ON a.workspace_id=s.workspace_id AND a.lead_id=s.lead_id
      JOIN lg_garage_campaigns c ON c.workspace_id=a.workspace_id AND c.id=a.campaign_id AND c.source_id=l.source_id
      WHERE s.workspace_id=l.workspace_id AND s.lead_id=l.id AND s.project_id=l.project_id
        AND s.total_minor>0 AND ${table}.qualified_value_cents IS NULL AND s.sold_at=${table}.confirmed_at
        AND a.campaign_id=${table}.campaign_id AND c.meta_pixel_id=${table}.destination
        AND ${table}.landing_origin='https://'||c.hostname)))`;
const eligibility = (forSubmission:boolean) => `EXISTS (SELECT 1 FROM lg_leads l WHERE l.id=${table}.lead_id AND l.workspace_id=${table}.workspace_id
  AND l.source_id=${table}.source_id AND (l.confirmation_status='confirmed' OR ${table}.event_stage IN ('submission','purchase'))
  ${forSubmission?'':purchaseEligibility}
  AND (l.quality_status='valid' OR (${table}.event_stage='submission' AND l.quality_reason IN ('out_of_zone','invalid_zip')))
  AND l.is_test=0 AND l.consent_allowed=1 AND l.duplicate_of IS NULL
  AND json_extract(l.consent_json,'$.allowed')=1 AND json_extract(l.consent_json,'$.withdrawnAt') IS NULL
  AND (l.external_id NOT LIKE 'garage-chat-%' OR EXISTS (
    SELECT 1 FROM lg_garage_chat_threads t WHERE t.workspace_id=l.workspace_id AND 'garage-chat-'||t.id=l.external_id
      AND t.is_test=0 AND ((${table}.provider='google' AND json_extract(t.state,'$.googleMeasurement.destination')=${table}.destination)
        OR (${table}.provider='meta' AND json_extract(t.state,'$.metaMeasurement.metaPixelId')=${table}.destination
          AND json_extract(t.state,'$.metaMeasurement.metaPhoneConsentVersion')='${metaPhoneConsentVersion}')))))`;
export type MetaSubmissionScope = {workspaceId:string; campaignId:string; destination:string; submittedBefore:string};

const scopedSubmission = ` AND workspace_id=? AND campaign_id=? AND destination=?
  AND provider='meta' AND event_stage='submission' AND state='pending'
  AND id='meta-submission-'||lead_id AND click_kind IN ('fbclid','${metaPhoneMatchKind}') AND submitted_at<=?
  AND EXISTS (SELECT 1 FROM lg_garage_campaign_credentials k WHERE k.workspace_id=${table}.workspace_id
    AND k.campaign_id=${table}.campaign_id AND k.source_id=${table}.source_id
    AND k.provider='meta' AND k.destination=${table}.destination)
  AND EXISTS (SELECT 1 FROM lg_garage_campaign_leads a
    JOIN lg_garage_campaigns c ON c.workspace_id=a.workspace_id AND c.id=a.campaign_id
    JOIN lg_buyer_channel_sources ch ON ch.workspace_id=c.workspace_id AND ch.source_id=c.source_id AND ch.channel_id='meta'
    JOIN lg_leads l ON l.workspace_id=a.workspace_id AND l.id=a.lead_id
    WHERE a.workspace_id=${table}.workspace_id AND a.campaign_id=${table}.campaign_id
      AND a.lead_id=${table}.lead_id AND a.submitted_at<=? AND c.source_id=${table}.source_id
      AND c.meta_pixel_id=${table}.destination AND json_extract(l.consent_json,'$.allowed')=1
      AND json_extract(l.consent_json,'$.withdrawnAt') IS NULL)`;

// A credential saved after the dispatcher found no route can be tried immediately.
// Provider attempts and unreadable credentials keep their existing retry schedule.
const newlyConfigured = ` OR (attempts=0 AND first_attempt_at IS NULL AND last_error='destination_not_configured')`;

function routeKey(workspace:string,source:string,provider:string,destination:string) {
  return JSON.stringify([workspace,source,provider,destination]);
}
const credentialReference = z.object({
  workspaceId:z.string().min(1),sourceId:z.string().min(1),provider:z.literal('meta'),destination:z.string().regex(/^\d{5,20}$/),
  targetCampaignId:z.string().min(1),credentialCampaignId:z.string().min(1),
}).strict();
function referenceKey(workspace:string,source:string,destination:string,campaign:string) {
  return JSON.stringify([workspace,source,destination,campaign]);
}
export function parseRoutes(value?:string) {
  const routes = new Map<string,Route|null>();
  const references = new Map<string,string|null>();
  try {
    const list:unknown = JSON.parse(value || '[]');
    if (Array.isArray(list)) for (const item of list) {
      if (!item || typeof item!=='object') continue;
      if (item.targetCampaignId !== undefined || item.credentialCampaignId !== undefined) {
        const key=referenceKey(item.workspaceId,item.sourceId,item.destination,item.targetCampaignId);
        const reference=credentialReference.safeParse(item);
        references.set(key,!references.has(key) && reference.success ? reference.data.credentialCampaignId : null);
        continue;
      }
      const key = routeKey(item.workspaceId,item.sourceId,item.provider,item.destination);
      const result = routeSchema.safeParse(item);
      routes.set(key,!routes.has(key) && result.success ? result.data : null);
    }
  } catch { /* A missing or invalid private binding keeps events pending. */ }
  return {routes,references};
}

export function googleEnvironmentRoute(value:string|undefined, workspace:string,source:string,destination:string|null) {
  if (!destination || !value) return null;
  return parseRoutes(value).routes.get(routeKey(workspace,source,'google',destination))?.provider==='google' ? destination : null;
}

export class DeliveryError extends Error {
  constructor(readonly code: string, readonly recoverable: boolean) { super(code); }
}

const providerReply = z.object({
  access_token:z.string().optional(), requestId:z.string().optional(), events_received:z.number().optional(),
  requestStatusPerDestination:z.array(z.object({
    requestStatus:z.string(), destination:z.object({
      operatingAccount:z.object({accountId:z.string()}), productDestinationId:z.string(),
    }),
  })).optional(),
  error:z.object({code:z.number().optional(),is_transient:z.boolean().optional()}).optional(),
});

async function request(http: Http, url:string, init:RequestInit) {
  // Workers supports manual redirects. A 3xx below fails the delivery without forwarding credentials.
  const response = await http(url,{...init,redirect:'manual',signal:AbortSignal.timeout(8_000)});
  const parsed = providerReply.safeParse(await response.json().catch(() => null));
  const body = parsed.success ? parsed.data : null;
  if (!response.ok) {
    // Provider messages may echo tokens, click identifiers or submitted payloads.
    const tokenExpired = url.startsWith('https://graph.facebook.com/') && [102,190].includes(body?.error?.code ?? 0);
    const transient = tokenExpired || [401,403,404,408,409,425,429].includes(response.status) || response.status>=500 || body?.error?.is_transient===true;
    throw new DeliveryError('http_'+response.status,transient);
  }
  return body;
}

function jsonHeaders(token:string) {
  return {'Content-Type':'application/json',Authorization:'Bearer '+token};
}

async function googleToken(route:GoogleRoute,http:Http) {
  const token = await request(http,'https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
    grant_type:'refresh_token',client_id:route.clientId,client_secret:route.clientSecret,refresh_token:route.refreshToken,
  })}).catch(() => { throw new DeliveryError('google_oauth_unavailable',true); });
  if (typeof token?.access_token!=='string' || !token.access_token.length) throw new DeliveryError('google_oauth_unavailable',true);
  return token.access_token;
}

async function google(row:Row,route:GoogleRoute,token:string,http:Http,canSend:()=>Promise<boolean>): Promise<Result> {
  if (row.receipt_id) {
    const lookup = new URL(datamanager+'requestStatus:retrieve');
    lookup.searchParams.set('requestId',row.receipt_id);
    const result = await request(http,lookup.href,{headers:jsonHeaders(token)});
    const entries = result?.requestStatusPerDestination;
    const report = Array.isArray(entries) && entries.length===1 ? entries[0] : undefined;
    if (!report) return {state:'accepted',code:'google_processing',delay:30*minute};
    if (report.destination?.operatingAccount?.accountId!==route.customerId ||
        report.destination?.productDestinationId!==route.actionId) return {state:'failed',code:'google_receipt_destination_mismatch'};
    if (report.requestStatus==='SUCCESS') return {state:'sent'};
    if (['FAILED','PARTIAL_SUCCESS'].includes(report.requestStatus)) return {state:'failed',code:'google_processing_failed'};
    return {state:'accepted',code:'google_processing',delay:30*minute};
  }
  if (!['gclid','gbraid','wbraid'].includes(row.click_kind)) return {state:'failed',code:'invalid_click_type'};
  if (!await canSend()) return {state:'pending',code:'eligibility_changed',delay:hour};
  const destination = {
    operatingAccount:{accountType:'GOOGLE_ADS',accountId:route.customerId},
    loginAccount:{accountType:'GOOGLE_ADS',accountId:route.loginCustomerId ?? route.customerId},
    productDestinationId:route.actionId,
  };
  const response = await request(http,datamanager+'events:ingest',{method:'POST',headers:jsonHeaders(token),
    body:JSON.stringify({destinations:[destination],events:[{
      transactionId:row.id,eventTimestamp:row.event_at,eventSource:'OTHER',adIdentifiers:{[row.click_kind]:row.click_id},
      ...(row.qualified_value_cents == null ? {} : {conversionValue:row.qualified_value_cents / 100,currency:'USD'}),
      consent:{adUserData:'CONSENT_GRANTED'},
    }]}),
  });
  if (typeof response?.requestId!=='string' || !response.requestId.length) throw new DeliveryError('google_missing_receipt',true);
  return {state:'accepted',receipt:response.requestId,delay:30*minute};
}

export async function sendMetaEvent(http:Http,datasetId:string,token:string,event:Record<string,unknown>):Promise<void> {
  const result = await request(http,`https://graph.facebook.com/v26.0/${datasetId}/events`,{
    method:'POST',headers:jsonHeaders(token),body:JSON.stringify({data:[event]}),
  });
  if (result?.events_received!==1) throw new DeliveryError('meta_unacknowledged',true);
}

async function meta(row:Row,token:string,http:Http,totalMinor?:number|null):Promise<Result> {
  if(row.event_stage==='purchase'&&(!Number.isSafeInteger(totalMinor)||!totalMinor||totalMinor<1))
    return {state:'failed',code:'invalid_purchase_total'};
  const userData = row.click_kind==='fbclid' ? {fbc:`fb.1.${Date.parse(row.captured_at)}.${row.click_id}`}
    : (row.event_stage==='submission'||row.event_stage==='purchase') && row.click_kind===metaPhoneMatchKind && /^[a-f0-9]{64}$/.test(row.click_id)
      ? {ph:[row.click_id]} : null;
  if (!userData) return {state:'failed',code:'invalid_match_type'};
  const eventNames={submission:'Lead',confirmation:'CompleteRegistration',legacy_qualification:'QualifiedLead',purchase:'Purchase'} as const;
  const event = {
    event_name:eventNames[row.event_stage],event_id:row.id,event_time:Math.floor(Date.parse(row.event_at)/1000),
    action_source:row.event_stage==='purchase'?'other':'system_generated',user_data:userData,
    // The true sale total goes to the consented pixel only, never the estimate or margin.
    custom_data:row.event_stage==='purchase'
      ? {currency:'USD',value:totalMinor!/100}
      : {event_source:'crm',lead_event_source:'Workspace'},
  };
  await sendMetaEvent(http,row.destination,token,event);
  return {state:'sent'};
}

/** Called only by the Office worker. A claim survives timeouts and expires after a crashed invocation. */
export async function drainGarageConversions(env:Pick<Cloudflare.Env,'DB'|'GARAGE_CONVERSION_ROUTES'> & KeyEnv,
  options:{http?:Http;now?:Date;limit?:number;metaSubmissionScope?:MetaSubmissionScope}={}) {
  const db = env.DB;
  if (!db) return 0;
  const {routes,references} = parseRoutes(env.GARAGE_CONVERSION_ROUTES);
  const http = options.http ?? fetch;
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const token = crypto.randomUUID();
  const limit = Math.min(10,Math.max(1,options.limit ?? 5));
  const filter = options.metaSubmissionScope;
  const eligible = eligibility(Boolean(filter));
  const scopeSql = filter ? scopedSubmission : '';
  const scopeArgs = filter ? [filter.workspaceId,filter.campaignId,filter.destination,filter.submittedBefore,filter.submittedBefore] : [];
  const leased = await db.prepare(`UPDATE ${table} SET lease_token=?,lease_until=?
    WHERE id IN (SELECT id FROM ${table}
      WHERE provider IN ('google','meta') AND state IN ('pending','accepted')
        AND CASE WHEN event_stage='submission' THEN submitted_at ELSE confirmed_at END IS NOT NULL
        AND (next_attempt_at<=?${filter ? newlyConfigured : ''}) AND (lease_until IS NULL OR lease_until<=?)
        AND ${eligible}${scopeSql} ORDER BY next_attempt_at,id LIMIT ?)
    RETURNING id,workspace_id,source_id,campaign_id,lead_id,provider,event_stage,
      CASE WHEN event_stage='submission' THEN submitted_at ELSE confirmed_at END AS event_at,destination,click_kind,click_id,qualified_value_cents,captured_at,confirmed_at,receipt_id,attempts,first_attempt_at`)
    .bind(token,new Date(now.getTime()+2*minute).toISOString(),nowIso,nowIso,...scopeArgs,limit).all<Row>();
  const googleTokens = new Map<GoogleRoute,Promise<string>>();
  await Promise.all(leased.results.map(async row => {
    const canSend = async () => !!await db.prepare(`SELECT 1 FROM ${table} WHERE id=? AND lease_token=?
      AND state IN ('pending','accepted') AND ${eligible}${scopeSql}`).bind(row.id,token,...scopeArgs).first();
    let attempted = 0;
    let result:Result;
    const scope={workspaceId:row.workspace_id,campaignId:row.campaign_id,sourceId:row.source_id,provider:row.provider,destination:row.destination};
    let credentialScope=scope;
    let stored=await db.prepare(`SELECT secret_ciphertext FROM lg_garage_campaign_credentials
      WHERE workspace_id=? AND campaign_id=? AND source_id=? AND provider=? AND destination=?`)
      .bind(scope.workspaceId,scope.campaignId,scope.sourceId,scope.provider,scope.destination).first<string>('secret_ciphertext');
    const reference=scope.provider==='meta' ? references.get(referenceKey(scope.workspaceId,scope.sourceId,scope.destination,scope.campaignId)) : undefined;
    if (!filter && !stored && reference) {
      // Both campaigns must still belong to this source and point to the exact configured dataset.
      stored=await db.prepare(`SELECT k.secret_ciphertext FROM lg_garage_campaign_credentials k
        JOIN lg_garage_campaigns owner ON owner.id=k.campaign_id AND owner.workspace_id=k.workspace_id
          AND owner.source_id=k.source_id AND owner.meta_pixel_id=k.destination
        JOIN lg_garage_campaigns target ON target.workspace_id=k.workspace_id AND target.source_id=k.source_id AND target.meta_pixel_id=k.destination
        WHERE k.workspace_id=? AND k.source_id=? AND k.provider='meta' AND k.destination=? AND k.campaign_id=? AND target.id=?`)
        .bind(scope.workspaceId,scope.sourceId,scope.destination,reference,scope.campaignId).first<string>('secret_ciphertext');
      credentialScope={...scope,campaignId:reference};
    }
    const route=stored ? await openGarageCredential(env,credentialScope,stored)
      : filter || reference!==undefined ? null : routes.get(routeKey(scope.workspaceId,scope.sourceId,scope.provider,scope.destination));
    const age = now.getTime()-Date.parse(row.event_at);
    const clickAge = now.getTime()-Date.parse(row.captured_at);
    if (!Number.isFinite(age) || !Number.isFinite(clickAge) || age<0 || clickAge<age || !/^[A-Za-z0-9._~-]{1,512}$/.test(row.click_id)) {
      result={state:'failed',code:'invalid_attribution'};
    } else if (!row.receipt_id && ((row.provider==='meta' && age>=7*day) || (row.provider==='google' && clickAge>=90*day))) {
      result={state:'failed',code:'attribution_expired'};
    } else if (!route) {
      result={state:row.receipt_id?'accepted':'pending',code:stored?'credential_unavailable':'destination_not_configured',delay:hour};
    } else {
      try {
        if (!await canSend()) return;
        if (route.provider==='google') {
          let auth = googleTokens.get(route);
          if (!auth) {
            auth=googleToken(route,http);
            googleTokens.set(route,auth);
          }
          const accessToken=await auth;
          attempted=1;
          result=await google(row,route,accessToken,http,canSend);
        } else {
          // Beyond Meta's 48-hour deduplication window, an uncertain delivery needs review.
          if (row.first_attempt_at && now.getTime()-Date.parse(row.first_attempt_at)>=48*hour) {
            result={state:'failed',code:'meta_delivery_review'};
          } else {
            // Keep financial data in the sale record, out of the shared conversion queue.
            const total=row.event_stage==='purchase'?await db.prepare(`SELECT total_minor FROM lg_sold_orders
              WHERE workspace_id=? AND lead_id=? AND sold_at=?`)
              .bind(row.workspace_id,row.lead_id,row.event_at).first<number>('total_minor'):null;
            const started=await db.prepare(`UPDATE ${table} SET first_attempt_at=coalesce(first_attempt_at,?)
              WHERE id=? AND lease_token=? AND state='pending' AND ${eligible}${scopeSql}`).bind(nowIso,row.id,token,...scopeArgs).run();
            if (!started.meta.changes) return;
            attempted=1;
            result=await meta(row,route.accessToken,http,total);
          }
        }
      } catch (error) {
        const retryable = !(error instanceof DeliveryError) || error.recoverable;
        const delay=Math.min(6*hour,5*minute*2**Math.min(row.attempts,7));
        result={state:retryable ? (row.receipt_id?'accepted':'pending') : 'failed',
          code:error instanceof DeliveryError ? error.code : 'transport_unavailable',delay};
      }
    }
    const next = result.state==='pending' || result.state==='accepted' ? new Date(now.getTime()+(result.delay ?? hour)).toISOString() : null;
    await db.prepare(`UPDATE ${table} SET state=?,attempts=attempts+?,next_attempt_at=?,lease_token=NULL,lease_until=NULL,
      receipt_id=coalesce(?,receipt_id),sent_at=?,last_error=? WHERE id=? AND lease_token=? AND state IN ('pending','accepted')`)
      .bind(result.state,attempted,next,result.receipt ?? null,result.state==='sent'?nowIso:null,result.code ?? null,row.id,token).run();
  }));
  return leased.results.length;
}
