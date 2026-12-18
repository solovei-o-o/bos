import { z } from 'zod';
import { chatgptPixelIdPattern } from '../lib/garage-campaigns.ts';
import { membershipFence, resolveSiteActor, type AccountEnvironment, type ResolvedSiteActor } from './accounts.ts';
import { garageSearchActionSql, metaPhoneConsentVersion, type googleClickIds } from './garage-conversion-intake.ts';
import { googleEnvironmentRoute } from './garage-conversion-delivery.ts';
import { garageCampaignJoins, garageServiceSlug, resolveCampaignLanding } from './garage-campaigns.ts';
import { RequestDenied } from './identity.ts';
import { handleLeadgenRequest, receiveBuyerLead } from './leadgen.ts';

const missing = () => new RequestDenied(404, 'garage_chat_unavailable', 'This Garage conversation is unavailable.');
const denied = () => new RequestDenied(403, 'garage_chat_staff', 'Sign in to an authorized Garage service desk.');
const consentVersion = 'garage-service-followup-v1';

export type GarageChatRoute = {
  projectId:string; sourceId:string; pageId:string; edition:number; campaignId:string|null; landingId?:string;
  hostname:string; isTest:boolean; chatgptPixelId?:string|null; channelId?:string|null; metaPixelId?:string|null; googleAdsDestination?:string|null;
};

const chatgptSource = `EXISTS(SELECT 1 FROM lg_buyer_channel_sources channel
  WHERE channel.workspace_id=c.workspace_id AND channel.project_id=s.project_id
    AND channel.source_id=s.id AND channel.channel_id='chatgpt')`;
const googleSource = `EXISTS(SELECT 1 FROM lg_buyer_channel_sources channel
  WHERE channel.workspace_id=c.workspace_id AND channel.project_id=s.project_id
    AND channel.source_id=s.id AND channel.channel_id='google')`;

export async function garageChatRoute(db:D1Database, workspaceId:string, origin:string, attribution:Record<string,string>, isTest:boolean):Promise<GarageChatRoute> {
  let url:URL;
  try { url = new URL(origin); } catch { throw missing(); }
  if (url.protocol !== 'https:' || url.origin !== origin || !workspaceId) throw missing();
  const cid = attribution.cid;
  if (!isTest) {
    if (!z.uuid().safeParse(cid).success) throw missing();
    const landing=await resolveCampaignLanding(db,workspaceId,cid);
    const row = await db.prepare(`SELECT p.id AS projectId, s.id AS sourceId, q.id AS pageId, q.published_revision AS edition,
      (SELECT CASE WHEN count(DISTINCT ch.channel_id)=1 THEN min(ch.channel_id) END FROM lg_buyer_channel_sources ch
        WHERE ch.workspace_id=c.workspace_id AND ch.project_id=p.id AND ch.source_id=s.id) AS channelId,
      CASE WHEN c.archived_at IS NULL AND ${chatgptSource} THEN c.chatgpt_pixel_id END AS chatgptPixelId,
      CASE WHEN c.archived_at IS NULL AND ${googleSource} THEN ${garageSearchActionSql} END AS googleAdsDestination,
      CASE WHEN c.archived_at IS NULL AND EXISTS(SELECT 1 FROM lg_buyer_channel_sources ch WHERE ch.workspace_id=c.workspace_id
        AND ch.project_id=s.project_id AND ch.source_id=s.id AND ch.channel_id='meta') THEN c.meta_pixel_id END AS metaPixelId
      ${garageCampaignJoins} WHERE c.workspace_id=? AND c.id=? AND c.hostname=? AND coalesce(?,c.variant)='chat' AND q.slug=?`)
      .bind(workspaceId,landing.campaignId,url.host,landing.variant,garageServiceSlug).first<Pick<GarageChatRoute,'projectId'|'sourceId'|'pageId'|'edition'|'chatgptPixelId'|'channelId'|'metaPixelId'|'googleAdsDestination'>>();
    if (!row || !row.edition) throw missing();
    return { ...row, campaignId:landing.campaignId,...(landing.variant?{landingId:cid}:{}), hostname:url.host, isTest:false };
  }
  // Native test submissions never attach a buyer campaign or measurement. A
  // paired private review room is handled separately and cannot use this path.
  if (cid) throw missing();
  const row = await db.prepare(`SELECT p.id AS projectId, s.id AS sourceId, q.id AS pageId, q.published_revision AS edition
    FROM lg_core_pages q JOIN lg_projects p ON p.workspace_id=q.workspace_id AND p.id=q.project_id AND p.active=1
    JOIN lg_sources s ON s.workspace_id=p.workspace_id AND s.project_id=p.id AND s.id=json_extract(q.live,'$.sourceId') AND s.active=1
    JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id AND t.active=1
    WHERE q.workspace_id=? AND q.slug=? AND q.live IS NOT NULL`)
    .bind(workspaceId,garageServiceSlug).first<Pick<GarageChatRoute,'projectId'|'sourceId'|'pageId'|'edition'>>();
  if (!row || !row.edition) throw missing();
  return { ...row, campaignId:null, hostname:url.host, isTest:true };
}

export type ChatMeasurementConsent = {
  eventId:string; pixelId:string; capturedAt:string; oppref?:string;
};
export type ChatGoogleConsent = {
  destination:string; capturedAt:string; clicks:z.infer<typeof googleClickIds>;
};

// Only the authenticated visitor can request this receipt. Check the current
// CRM row and the original campaign again in case consent or routing changed.
export async function garageChatMeasurement(db:D1Database, workspaceId:string, thread:GarageChatSubmission, consent?:ChatMeasurementConsent|null) {
  const {route,handoff}=thread;
  const receipt=handoff.receipt as {leadId?:string;qualityStatus?:string;isTest?:boolean}|null;
  if (route.isTest || !route.campaignId || handoff.state!=='received' || !receipt?.leadId ||
      receipt.qualityStatus!=='valid' || receipt.isTest!==false) return null;
  const google=thread.googleMeasurement;
  if (google) {
    if (consent || google.destination!==route.googleAdsDestination) return null;
    const action=await db.prepare(`SELECT b.id AS eventId,b.google_ads_destination AS destination ${garageCampaignJoins}
      JOIN lg_garage_campaign_leads link ON link.workspace_id=c.workspace_id AND link.campaign_id=c.id
      JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=link.lead_id AND l.project_id=p.id AND l.source_id=s.id
      JOIN lg_garage_browser_conversions b ON b.workspace_id=l.workspace_id AND b.lead_id=l.id AND b.page_id=q.id
      WHERE c.workspace_id=? AND c.id=? AND c.hostname=? AND c.archived_at IS NULL AND ${googleSource}
        AND coalesce(link.landing_variant,c.variant)='chat' AND q.id=? AND s.id=? AND p.id=?
        AND b.landing_origin='https://'||c.hostname AND b.state='google_submitted' AND b.expires_at>?
        AND b.google_ads_destination=? AND b.google_ads_destination=${garageSearchActionSql} AND b.submission_id=?
        AND l.id=? AND l.external_id=? AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL
        AND l.consent_allowed=1 AND json_extract(l.consent_json,'$.allowed')=1 AND json_extract(l.consent_json,'$.withdrawnAt') IS NULL`)
      .bind(workspaceId,route.campaignId,route.hostname,route.pageId,route.sourceId,route.projectId,new Date().toISOString(),
        google.destination,'chat:'+thread.id,receipt.leadId,'garage-chat-'+thread.id).first<{eventId:string;destination:string}>();
    return action ? {...action,googleClicks:google.clicks} : null;
  }
  if (!consent || !chatgptPixelIdPattern.test(consent.pixelId) || consent.pixelId!==route.chatgptPixelId ||
      !z.uuid().safeParse(consent.eventId).success) return null;
  const found = await db.prepare(`SELECT 1 ${garageCampaignJoins}
    JOIN lg_garage_campaign_leads link ON link.workspace_id=c.workspace_id AND link.campaign_id=c.id
    JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=link.lead_id AND l.project_id=p.id AND l.source_id=s.id
    WHERE c.workspace_id=? AND c.id=? AND c.hostname=? AND coalesce(link.landing_variant,c.variant)='chat' AND c.archived_at IS NULL
      AND c.chatgpt_pixel_id=? AND ${chatgptSource} AND q.id=? AND s.id=? AND p.id=?
      AND l.id=? AND l.external_id=? AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL AND l.consent_allowed=1
      AND EXISTS(SELECT 1 FROM lg_events e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id
        AND e.type='lead.received' AND e.actor_id=?)`)
    .bind(workspaceId,route.campaignId,route.hostname,consent.pixelId,route.pageId,route.sourceId,route.projectId,
      receipt.leadId,'garage-chat-'+thread.id,'garage-chat:'+thread.id).first();
  return found ? {pixelId:consent.pixelId,eventId:consent.eventId,...(consent.oppref?{oppref:consent.oppref}:{})} : null;
}

function staffRole(actor:ResolvedSiteActor) {
  if (!((actor.role==='admin' && ['owner','admin'].includes(actor.appRole)) ||
    (actor.role==='operator' && actor.appRole==='manager' && actor.membershipRole!=='desk_supervisor') || (actor.role==='sales_head' && actor.appRole==='sales_head'))) throw denied();
}

// Worker calls this after its standard withTabSession middleware selected the
// HttpOnly CRM cookie. Public host callers cannot assert a native CRM identity.
export async function resolveGarageChatStaff(req:Request, env:AccountEnvironment) {
  const headers = new Headers(req.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('oai-authenticated-')) headers.delete(name);
  const actor = await resolveSiteActor(new Request(req.url,{headers}),env);
  staffRole(actor);
  if (!env.DB) throw new RequestDenied(503,'database_unavailable','Garage storage is unavailable.');
  await actor.validate(env.DB);
  return actor;
}

// projectColumn is a trusted SQL column supplied by the caller. Keeping it on
// the outer side of IN also permits an unqualified project_id in single-table queries.
export function garageChatStaffFence(actor:ResolvedSiteActor, projectColumn:string) {
  staffRole(actor);
  const member = membershipFence(actor);
  const values = [...member.values,actor.workspaceId];
  let grants = '';
  if (actor.role==='operator' || actor.role==='sales_head') {
    grants = ` AND EXISTS(SELECT 1 FROM lg_members m,json_each(m.project_ids_json) permission
      WHERE m.workspace_id=p.workspace_id AND m.id=? AND permission.value=p.id)`;
    values.push(actor.membershipId ?? '');
  }
  if (actor.role==='operator') {
    grants += ' AND EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=p.workspace_id AND g.project_id=p.id AND g.user_id=? AND g.active=1)';
    values.push(actor.userId);
  }
  return { sql:`(${member.sql} AND ${projectColumn} IN (SELECT p.id FROM lg_projects p WHERE p.workspace_id=? AND p.active=1${grants}))`, values };
}

type Receipt = { leadId:string; sourceId:string; projectId:string; qualityStatus:string; qualityReason:string|null;
  confirmationStatus:string; isTest:boolean; createdAt:string; replayed:boolean };
type Outcome = Omit<Receipt,'replayed'|'createdAt'> & { testRoutingBlocked:boolean; delivery:object|null; service:object|null };
export type GarageChatHandoff = {
  state:'unqualified'|'pending'|'received'|'failed'; qualifiedAt:string|null; externalId:string|null; error:string|null;
  receipt:object|null; outcome:object|null; configured:boolean; eligible:boolean;
};
export type ChatMetaConsent = {
  metaPhoneConsentVersion:typeof metaPhoneConsentVersion; metaPixelId:string; capturedAt:string; fbclid?:string;
};
export type GarageChatSubmission = {
  metaMeasurement?:ChatMetaConsent|null;
  googleMeasurement?:ChatGoogleConsent|null;
  id:string; route:GarageChatRoute; attribution:Record<string,string>; issue:string;
  serviceContact:{name:string;phone:string;zip:string;consentCapturedAt:string;textVersion:string}|null;
  handoff:GarageChatHandoff;
};

type StoredReceipt = Omit<Receipt,'replayed'|'isTest'> & {isTest:number};
async function storedReceipt(db:D1Database, actor:ResolvedSiteActor, thread:GarageChatSubmission, externalId:string) {
  const {route} = thread;
  const fence = garageChatStaffFence(actor,'l.project_id');
  const row = await db.prepare(`SELECT l.id AS leadId,l.source_id AS sourceId,l.project_id AS projectId,l.quality_status AS qualityStatus,
    l.quality_reason AS qualityReason,l.confirmation_status AS confirmationStatus,l.is_test AS isTest,l.created_at AS createdAt
    FROM lg_leads l WHERE l.workspace_id=? AND l.source_id=? AND l.project_id=? AND l.external_id=? AND l.is_test=?
      AND l.submission_key='' AND EXISTS(SELECT 1 FROM lg_events e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id
        AND e.type='lead.received' AND e.actor_id=?) AND ${fence.sql}`)
    .bind(actor.workspaceId,route.sourceId,route.projectId,externalId,Number(route.isTest),'garage-chat:'+thread.id,...fence.values).first<StoredReceipt>();
  return row ? {...row,isTest:Boolean(row.isTest)} : null;
}

const tags = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','subid'] as const;
const contactSchema = z.object({ name:z.string().trim().min(1).max(80), phone:z.string().trim().min(1).max(40),
  zip:z.string().regex(/^\d{5}$/), consentCapturedAt:z.iso.datetime(), textVersion:z.literal(consentVersion) });

async function submit(db:D1Database, actor:ResolvedSiteActor, thread:GarageChatSubmission, externalId:string, envRoutes?:string) {
  const {route} = thread;
  const contact = contactSchema.safeParse(thread.serviceContact);
  if (!contact.success || !thread.issue.trim() || !thread.handoff.qualifiedAt || Date.parse(contact.data.consentCapturedAt)>Date.now()+300000) {
    throw new RequestDenied(409,'garage_consent_required','A service issue, ZIP and permission to contact the visitor are required.');
  }
  const origin = 'https://'+route.hostname;
  const current = await garageChatRoute(db,actor.workspaceId,origin,route.campaignId?{cid:route.landingId??route.campaignId}:{},route.isTest);
  if (current.pageId!==route.pageId || current.sourceId!==route.sourceId || current.edition!==route.edition || current.projectId!==route.projectId) {
    throw new RequestDenied(409,'garage_source_changed','The published Garage service source has changed.');
  }
  const attribution:Partial<Record<(typeof tags)[number],string>> = {};
  if (!route.isTest) for (const key of tags) {
    const value = thread.attribution[key];
    if (typeof value==='string' && value.length && new TextEncoder().encode(value).length<=128 && !/[\u0000-\u001f\u007f]/.test(value)) attribution[key]=value;
  }
  // The CRM transaction rechecks the page/campaign, active grants and project.
  // Pin the current campaign variant as well as its source if a buyer edits it mid-request.
  const staff = garageChatStaffFence(actor,'pinned.projectId');
  const staffGrant = {sql:`EXISTS(SELECT 1 FROM (SELECT ? AS projectId) pinned WHERE ${staff.sql})`,values:[route.projectId,...staff.values]};
  if (route.campaignId) {
    staffGrant.sql += " AND EXISTS(SELECT 1 FROM lg_garage_campaigns c WHERE c.workspace_id=? AND c.id=? AND (c.variant='chat' OR EXISTS(SELECT 1 FROM lg_campaign_landing_routes a WHERE a.id=? AND a.campaign_id=c.id AND a.workspace_id=c.workspace_id AND a.variant='chat')))";
    staffGrant.values.push(actor.workspaceId,route.campaignId,route.landingId??null);
  }
  const grant=thread.metaMeasurement;
  const google=thread.googleMeasurement;
  const sendGoogle=google && !route.isTest && google.destination===route.googleAdsDestination &&
    google.destination===current.googleAdsDestination;
  const envGoogleDestination=sendGoogle ? googleEnvironmentRoute(envRoutes,actor.workspaceId,route.sourceId,google.destination) : null;
  const browser=sendGoogle ? {origin,pageId:route.pageId,submissionId:thread.id,chatGoogleDestination:google.destination,envGoogleDestination} : undefined;
  const measurement=sendGoogle ? {clicks:google.clicks,capturedAt:google.capturedAt,chatGoogleDestination:google.destination}
    : grant?.metaPhoneConsentVersion===metaPhoneConsentVersion && !route.isTest &&
    grant.metaPixelId===route.metaPixelId && grant.metaPixelId===current.metaPixelId
    ? {clicks:grant.fbclid?{fbclid:grant.fbclid}:{},capturedAt:grant.capturedAt,metaSubmissionConsent:true,
       metaPhoneConsentVersion:grant.metaPhoneConsentVersion,metaPixelId:grant.metaPixelId} : undefined;
  const result = await receiveBuyerLead(db,{workspaceId:actor.workspaceId,userId:'garage-chat:'+thread.id,role:'integration',
    validate:actor.validate,sourceIntake:{sourceId:route.sourceId,pageId:route.pageId,edition:route.edition,requiresConfirmation:true,staffGrant,
      issueDescription:thread.issue,browser, ...(route.campaignId?{campaign:{id:route.campaignId,hostname:route.hostname,landingVariant:'chat',measurement,envGoogleDestination}}:{}),
      ...(Object.keys(attribution).length?{attribution}:{})}},
    {externalId,firstName:contact.data.name,phone:contact.data.phone,zip:contact.data.zip,test:route.isTest,
      campaign:route.isTest?'':(attribution.utm_campaign||''),creative:route.isTest?'':(attribution.utm_content||''),subid:attribution.subid||'',
      consent:{allowed:true,capturedAt:contact.data.consentCapturedAt,textVersion:contact.data.textVersion}});
  const stored = await storedReceipt(db,actor,thread,externalId);
  if (!stored || result.lead.id!==stored.leadId) throw new RequestDenied(502,'garage_receipt_unverified','Workspace bOS could not verify this conversation.');
  return {...stored,replayed:result.replayed};
}

const delivery = z.object({id:z.string(),clientId:z.string(),clientName:z.string(),state:z.string(),outcome:z.string().nullable()});
const detail = z.object({id:z.string(),externalId:z.string(),sourceId:z.string(),projectId:z.string(),isTest:z.boolean(),
  revision:z.number(),confirmationStatus:z.string(),qualityStatus:z.string(),qualityReason:z.string().nullable(),operatorId:z.string().nullable(),deliveries:z.array(delivery)});
const service = z.object({meeting:z.string(),feedback:z.string(),currency:z.string(),collectedMinor:z.number().nullable(),
  actualCostMinor:z.number().nullable(),finalPriceMinor:z.number().nullable(),revision:z.number()});

async function native(db:D1Database, actor:ResolvedSiteActor, leadId:string, suffix='', body?:unknown, method?:string) {
  const request = new Request('https://workspace.internal/api/leadgen/leads/'+encodeURIComponent(leadId)+suffix,
    { method:method || (body===undefined?'GET':'POST'),...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}) });
  return handleLeadgenRequest(request,{DB:db},actor);
}

async function responseBody(response:Response) {
  const payload = await response.json() as {code?:string;message?:string};
  if (!response.ok) throw new RequestDenied(response.status,payload.code||'garage_crm_failed',payload.message||'Workspace bOS could not complete this operation.');
  return payload;
}

export async function syncGarageChatHandoff(db:D1Database, actor:ResolvedSiteActor, thread:GarageChatSubmission,
  action:'qualify'|'crm'|'crm-qualify'|'crm-outcome', body:unknown, envRoutes?:string):Promise<GarageChatHandoff> {
  await actor.validate(db);
  const gate = garageChatStaffFence(actor,'pinned.projectId');
  if (!await db.prepare(`SELECT 1 FROM (SELECT ? AS projectId) pinned WHERE ${gate.sql}`).bind(thread.route.projectId,...gate.values).first()) throw missing();
  const externalId = 'garage-chat-'+thread.id;
  if (!thread.handoff.qualifiedAt || thread.handoff.externalId!==externalId) throw new RequestDenied(409,'garage_unqualified','Qualify the conversation first.');
  const row = await storedReceipt(db,actor,thread,externalId);
  let receipt:Receipt;
  if (!row) {
    if (action!=='qualify') throw new RequestDenied(409,'garage_receipt_required','Workspace bOS has not verified this conversation yet.');
    receipt = await submit(db,actor,thread,externalId,envRoutes);
  } else {
    receipt = {...row,replayed:true};
  }
  const crmLead = await native(db,actor,receipt.leadId);
  let outcome:Outcome|null = null;
  // On a project with per-lead assignment, another operator may see a chat
  // receipt but may not read that assignee's private CRM details.
  if (crmLead.ok || !['qualify','crm'].includes(action) || ![403,404].includes(crmLead.status)) {
    let lead = detail.parse(await responseBody(crmLead));
    if (lead.externalId!==externalId || lead.sourceId!==receipt.sourceId || lead.projectId!==receipt.projectId || lead.isTest!==receipt.isTest) throw missing();
    if (action==='crm-qualify' && lead.confirmationStatus!=='confirmed') {
      lead = detail.parse(await responseBody(await native(db,actor,lead.id,'/qualify',{status:'confirmed',revision:lead.revision,answers:{}})));
    }
    if (action==='crm-outcome') {
      if (lead.isTest) throw new RequestDenied(409,'test_routing_blocked','Workspace bOS excludes test leads from service financial results.');
      await responseBody(await native(db,actor,lead.id,'/sales-result',body,'PUT'));
    }
    let result = null;
    if (['owner','admin'].includes(actor.appRole) || (actor.appRole==='manager' && lead.operatorId===actor.userId)) {
      const saved = service.parse(await responseBody(await native(db,actor,lead.id,'/sales-result')));
      if (saved.revision) result = saved;
    }
    const target = lead.deliveries.find(v=>['queued','accepted','unknown'].includes(v.state)) || lead.deliveries.at(-1) || null;
    outcome = {leadId:lead.id,projectId:lead.projectId,sourceId:lead.sourceId,isTest:lead.isTest,confirmationStatus:lead.confirmationStatus,
      qualityStatus:lead.qualityStatus,qualityReason:lead.qualityReason,testRoutingBlocked:lead.isTest,delivery:target,service:result};
  }
  await actor.validate(db);
  return {...thread.handoff,configured:true,state:'received',eligible:true,receipt,outcome,error:null};
}
