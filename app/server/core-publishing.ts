import {garageQuizQuestions, normalizeGarageQuiz} from '../office-surface/gateway/garage-quiz-schema.js';
import {aduQuizQuestions, normalizeAduQuiz} from '../office-surface/gateway/adu-quiz-schema.js';
import {garageAddressZip, garageIssues, garageServiceCompany, normalizeGarageEmergency} from '../office-surface/gateway/garage-emergency.js';
import {collectCampaignVisit} from './campaign-performance.ts';
import {googleEnvironmentRoute} from './garage-conversion-delivery.ts';
import {garageBrowserOrigins,garageBrowserStatus,garageClickIds,metaPhoneConsentVersion} from './garage-conversion-intake.ts';
import {aduServiceSlug,garageServiceSlug,getGarageCampaign,isCampaignHostname} from './garage-campaigns.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {boundMutationBody,privateHeaders,RequestDenied} from './identity.ts';
import {ApiError,receiveBuyerLead} from './leadgen.ts';

const slug=z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const reference=z.string().trim().min(1).max(160);
const content=z.object({
  title:z.string().trim().min(1).max(150).refine(s=>!/[\u0000-\u001F\u007F]/.test(s)),
  body:z.string().trim().min(1).max(12000).refine(s=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s)),
  cover:z.enum(['garage','adu']).nullable().optional(),locale:z.enum(['en','ru','he']),sourceId:reference.nullable(),
}).strict();
const edit=z.discriminatedUnion('action',[
  content.extend({action:z.literal('save'),id:z.guid(),revision:z.number().int().min(0),projectId:reference,slug}).strict(),
  z.object({action:z.enum(['publish','unpublish']),id:z.guid(),revision:z.number().int().positive()}).strict(),
]);
const pageParams=z.object({page:z.coerce.number().int().positive().max(100000).default(1)}).strict();
const garageFormatFor=(variant:string)=>variant==='replacement'?'simple':variant==='service'?'quiz':null;
const tag=z.string().trim().min(1).max(128).refine(s=>new TextEncoder().encode(s).length<=128&&!/[\u0000-\u001F\u007F]/.test(s)).optional();
export const campaignAttribution=z.object({utm_source:tag,utm_medium:tag,utm_campaign:tag,utm_content:tag,utm_term:tag,subid:tag}).strict().refine(v=>Object.keys(v).length>0);
const campaignContext=z.object({id:z.uuid(),origin:z.string().max(260).refine(value=>value.startsWith('https://')&&isCampaignHostname(value.slice(8)))}).strict();
const garageVisitInput=z.object({address:z.string().max(500),date:z.string().max(10),window:z.string().max(5),
  company:z.literal(garageServiceCompany),issues:z.array(z.enum(garageIssues)).max(garageIssues.length),notes:z.string().max(500)}).strict();
const inquiry=z.object({id:z.guid(),edition:z.number().int().positive(),firstName:z.string().trim().min(1).max(100).refine(s=>!/[\u0000-\u001F\u007F]/.test(s)),
  garageFormat:z.enum(['simple','quiz']).optional(),
  garageQuiz:z.record(z.string(),z.string()).refine(answers=>normalizeGarageQuiz(answers)!==null).optional(),
  aduQuiz:z.record(z.string().max(20),z.string().max(100)).optional(),aduFunnel:z.enum(['short','medium','long']).optional(),
  aduQuestionSet:z.literal('consultation').optional(),
  garageVisit:garageVisitInput.optional(),issueDescription:z.string().max(500).regex(/^[^\u0000-\u001F\u007F\u0085\u2028\u2029]*$/u).trim().optional(),
  phone:z.string().trim().min(1).max(40),email:z.string().trim().email().max(254).optional(),zip:z.string().regex(/^\d{5}$/),
  consent:z.literal(true),garageBrowser:z.object({origin:z.string().max(260)}).strict().optional(),campaign:campaignContext.extend({clicks:garageClickIds.optional(),capturedAt:z.iso.datetime().optional()}).optional(),chatgptConsent:z.literal(true).optional(),measureAds:z.literal(true).optional(),metaSubmissionConsent:z.literal(true).optional(),metaPurchaseConsent:z.literal(true).optional(),
  metaPhoneConsentVersion:z.literal(metaPhoneConsentVersion).optional(),metaPixelId:z.string().regex(/^\d{5,20}$/).optional(),garageValueConsent:z.literal(true).optional(),attribution:campaignAttribution.optional(),bucket:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const fields='q.id,q.project_id AS projectId,q.slug,q.draft,q.live,q.revision,q.published_revision AS edition';
type PageRow={id:string;projectId:string;slug:string;draft:string;live:string|null;revision:number;edition:number|null;leads:number};
const projects=' FROM lg_projects p WHERE p.active=1 AND p.workspace_id=?';
const sources=' FROM lg_sources s JOIN lg_projects p ON s.workspace_id=p.workspace_id AND s.project_id=p.id JOIN lg_teams t ON s.workspace_id=t.workspace_id AND s.team_id=t.id WHERE s.workspace_id=? AND s.active=1 AND p.active=1 AND t.active=1';
const unavailable=()=>new RequestDenied(404,'page_missing','Page unavailable.');
const conflict=()=>new RequestDenied(409,'page_changed','The page, address or source changed. Refresh the editor.');
export function publicPagesOrigin(configured?:string){
  try{const u=new URL(configured??'');if(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/v1/leads'&&!u.search&&!u.hash)return u.origin;}catch{}
  return null;
}
// Domain owners bind each alias to the public gateway and verify TLS before adding it here.
export function publicationOrigins(base:string|null,configured?:string){
  if(!base)return [];
  const origins=new Set([base]);
  for(const value of (configured??'').slice(0,4000).split(',').slice(0,32)){
    const origin=value.trim();
    if(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(origin))origins.add(origin);
  }
  return [...origins];
}
async function campaignResults(db:D1Database,a:ResolvedSiteActor,params:URLSearchParams){
  const q=z.object({campaignPage:z.guid(),page:z.coerce.number().int().positive().max(100000).default(1)}).strict().parse(Object.fromEntries(params));
  const fence=membershipFence(a);
  if(!await db.prepare('SELECT 1 FROM lg_core_pages WHERE workspace_id=? AND id=? AND '+fence.sql).bind(a.workspaceId,q.campaignPage,...fence.values).first())throw unavailable();
  const rows=await db.prepare(`WITH cohort AS (SELECT l.id,l.workspace_id,l.confirmation_status,e.data_json
    FROM lg_leads l JOIN lg_events e ON e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.type='lead.received' AND e.actor_id=?
    WHERE l.workspace_id=? AND l.creative=? AND l.is_test=0 AND `+fence.sql+` GROUP BY l.id), outcomes AS (
    SELECT c.id,max(f.status IN ('appointment_scheduled','appointment_held')) AS meeting,max(f.status='sale') AS sale
    FROM cohort c JOIN lg_deliveries d ON d.workspace_id=c.workspace_id AND d.lead_id=c.id
    JOIN lg_feedback f ON f.workspace_id=d.workspace_id AND f.delivery_id=d.id GROUP BY c.id)
    SELECT coalesce(json_extract(c.data_json,'$.attribution.utm_campaign'),'') AS campaign,
    coalesce(json_extract(c.data_json,'$.attribution.utm_source'),'') AS network,
    coalesce(json_extract(c.data_json,'$.attribution.subid'),'') AS buyer,
    coalesce(json_extract(c.data_json,'$.attribution.utm_content'),'') AS creative,
    count(*) AS leads,sum(c.confirmation_status='confirmed' OR EXISTS(SELECT 1 FROM lg_events h
      WHERE h.workspace_id=c.workspace_id AND h.lead_id=c.id AND h.type='lead.qualify' AND json_extract(h.data_json,'$.status')='confirmed')) AS qualified,
    sum(coalesce(o.meeting,0)) AS meetings,sum(coalesce(o.sale,0)) AS sales
    FROM cohort c LEFT JOIN outcomes o ON o.id=c.id GROUP BY campaign,network,buyer,creative ORDER BY leads DESC,campaign,network,buyer,creative LIMIT 21 OFFSET ?`)
    .bind('form:'+q.campaignPage,a.workspaceId,'cms:'+q.campaignPage,...fence.values,(q.page-1)*20).all();
  await a.validate(db);return Response.json({items:rows.results.slice(0,20),more:rows.results.length>20,page:q.page});
}
async function buyerPages(req:Request,db:D1Database,a:ResolvedSiteActor,intakeUrl?:string,verifiedOrigins?:string) {
  if(!['buying_head','affiliate_manager','affiliate'].includes(a.appRole)||!a.membershipId)
    throw new RequestDenied(403,'campaign_role','Buyer access is required.');
  if(req.method!=='GET')throw new RequestDenied(405,'publishing_method','Use GET.');
  await a.validate(db);
  const query=z.object({projectId:reference.optional(),page:z.coerce.number().int().min(1).max(100000).default(1)}).strict()
    .safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if(!query.success)throw new RequestDenied(422,'publishing_invalid','Check the project or page.');
  const base=publicPagesOrigin(intakeUrl),fence=membershipFence(a),{projectId,page}=query.data;
  const relationship=a.appRole==='affiliate_manager'?'k.manager_member_id':'k.affiliate_member_id';
  const rows=await db.prepare(`SELECT q.id,p.name AS project,q.slug,json_extract(q.live,'$.title') AS title,k.id AS partner
    FROM lg_core_pages q JOIN lg_projects p ON p.workspace_id=q.workspace_id AND p.id=q.project_id AND p.active=1
    JOIN lg_sources s ON s.workspace_id=q.workspace_id AND s.project_id=p.id AND s.id=json_extract(q.live,'$.sourceId') AND s.active=1
    JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id AND t.active=1
    JOIN lg_ops_partners k ON k.workspace_id=q.workspace_id AND k.project_id=p.id AND k.source_id=s.id AND k.team_id=t.id
    WHERE q.workspace_id=? AND q.live IS NOT NULL AND `+relationship+`=?
    AND EXISTS(SELECT 1 FROM lg_members m,json_each(m.project_ids_json) grant_id WHERE m.workspace_id=q.workspace_id AND m.id=? AND grant_id.value=p.id)
    AND `+fence.sql+(projectId?' AND p.id=?':'')+' ORDER BY p.name,q.slug LIMIT 21 OFFSET ?')
    .bind(a.workspaceId,a.membershipId,a.membershipId,...fence.values,...(projectId?[projectId]:[]),(page-1)*20).all<{id:string;project:string;slug:string;title:string;partner:string}>();
  await a.validate(db);
  return Response.json({page,more:rows.results.length>20,origins:publicationOrigins(base,verifiedOrigins),items:base?rows.results.slice(0,20).map(p=>({
    id:p.id,title:p.title,project:p.project,slug:p.slug,url:base+'/p/'+p.slug,buyer:'buyer-'+p.partner.slice(-12),
  })):[]});
}
export async function handlePublishing(req:Request,db:D1Database,a:ResolvedSiteActor,intakeUrl?:string,verifiedOrigins?:string){
  const url=new URL(req.url);
  if(url.pathname==='/api/core/campaign-links')return await buyerPages(req,db,a,intakeUrl,verifiedOrigins);
  if(url.pathname!=='/api/core/publishing')return null;
  if(!['owner','admin'].includes(a.appRole))throw new RequestDenied(403,'publishing_role','The owner or an administrator can manage pages.');
  await a.validate(db);
  const fence=membershipFence(a),permitted=' AND '+fence.sql,w=a.workspaceId,base=publicPagesOrigin(intakeUrl);
  try{
    if(req.method==='GET'){
      if(url.searchParams.has('campaignPage'))return await campaignResults(db,a,url.searchParams);
      const {page}=pageParams.parse(Object.fromEntries(url.searchParams));
      const [p,s,items]=await db.batch([
        db.prepare('SELECT p.id,p.name'+projects+permitted+' ORDER BY p.name,p.id').bind(w,...fence.values),
        db.prepare('SELECT s.id,s.name,s.project_id AS projectId'+sources+permitted+' ORDER BY s.name,s.id').bind(w,...fence.values),
        db.prepare('SELECT '+fields+",(SELECT count(*) FROM lg_leads l WHERE l.workspace_id=q.workspace_id AND l.creative='cms:'||q.id AND l.is_test=0 AND EXISTS(SELECT 1 FROM lg_events e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND e.type='lead.received' AND e.actor_id='form:'||q.id)) AS leads FROM lg_core_pages q WHERE q.workspace_id=?"+permitted+' ORDER BY q.updated_at DESC,q.id DESC LIMIT 21 OFFSET ?').bind(w,...fence.values,(page-1)*20),
      ]);
      await a.validate(db);return Response.json({projects:p.results,sources:s.results,origins:publicationOrigins(base,verifiedOrigins),page,more:items.results.length>20,items:items.results.slice(0,20).map(r=>{
        const row=r as unknown as PageRow;return {id:row.id,projectId:row.projectId,slug:row.slug,...content.parse(JSON.parse(row.draft)),revision:row.revision,published:!!row.live,hasChanges:row.draft!==row.live,leads:row.leads,publicUrl:base?base+'/p/'+row.slug:''};
      })});
    }
    if(req.method!=='POST')throw new RequestDenied(405,'publishing_method','Use GET or POST.');
    const v=edit.parse(await req.json());
    const previous=await db.prepare('SELECT '+fields+' FROM lg_core_pages q WHERE q.workspace_id=? AND q.id=?'+permitted).bind(w,v.id,...fence.values).first<PageRow>();
    let sql:string;
    type P=string|number|null;
    let args:P[];
    if(v.action==='save'){
      const cover=v.cover===undefined&&previous?content.parse(JSON.parse(previous.draft)).cover:v.cover;
      const data=JSON.stringify(content.parse({title:v.title,body:v.body,locale:v.locale,sourceId:v.sourceId,...(cover?{cover}:{})}));
      if(previous&&(previous.projectId!==v.projectId||previous.slug!==v.slug))throw conflict();
      if(previous?.draft===data&&previous.revision===v.revision+1)return Response.json({ok:true});
      const guard='EXISTS(SELECT 1'+projects+' AND p.id=?) AND (? IS NULL OR EXISTS(SELECT 1'+sources+' AND s.project_id=? AND s.id=?))'+permitted;
      const guardArgs=[w,v.projectId,v.sourceId,w,v.projectId,v.sourceId,...fence.values];
      if(v.revision===0){
        sql='INSERT INTO lg_core_pages(id,workspace_id,project_id,slug,draft,revision,updated_at) SELECT ?,?,?,?,?,1,? WHERE '+guard+' ON CONFLICT DO NOTHING';
        args=[v.id,w,v.projectId,v.slug,data,new Date().toISOString(),...guardArgs];
      }else{
        sql='UPDATE lg_core_pages SET draft=?,revision=revision+1,updated_at=? WHERE workspace_id=? AND id=? AND revision=? AND '+guard;
        args=[data,new Date().toISOString(),w,v.id,v.revision,...guardArgs];
      }
    }else{
      if(!previous)throw unavailable();
      const publishing=v.action==='publish';
      if(previous.revision===v.revision+1&&(publishing?previous.live===previous.draft:!previous.live))return Response.json({ok:true});
      if(publishing&&!base)throw new RequestDenied(503,'publishing_origin','Configure the public intake endpoint before publishing.');
      const d=content.parse(JSON.parse(previous.draft));
      const active=publishing?' AND EXISTS(SELECT 1'+projects+' AND p.id=?) AND (? IS NULL OR EXISTS(SELECT 1'+sources+' AND s.project_id=? AND s.id=?))':'';
      sql='UPDATE lg_core_pages SET live='+(publishing?'draft':'NULL')+',published_revision='+(publishing?'revision+1':'NULL')+',revision=revision+1,updated_at=? WHERE workspace_id=? AND id=? AND revision=?'+permitted+active;
      args=[new Date().toISOString(),w,v.id,v.revision,...fence.values,...(publishing?[w,previous.projectId,d.sourceId,w,previous.projectId,d.sourceId]:[])];
    }
    if(!(await db.prepare(sql).bind(...args).run()).meta.changes)throw conflict();
    await a.validate(db);return Response.json({ok:true});
  }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'publishing_invalid','Check the page fields.');throw e;}
}

export const publicPagePrefix='/api/core/public-pages/';
export async function servePublishedPage(req:Request,db:D1Database,envRoutes?:string){
  const url=new URL(req.url),route=slug.safeParse(url.pathname.slice(publicPagePrefix.length));
  const workspace='leadgen-sites-v1';
  if(!url.search && ['garage-door-service','adu-consultation'].some(slug=>url.pathname===publicPagePrefix+slug+'/visit'))
    return collectCampaignVisit(req,db,workspace,url.pathname.slice(publicPagePrefix.length,-'/visit'.length));
  if(!url.search && url.pathname===publicPagePrefix+garageServiceSlug+'/conversion'){
    if(req.method!=='POST')throw new RequestDenied(405,'page_method','Use POST.');
    if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new RequestDenied(415,'page_format','Send JSON.');
    const params=z.object({id:z.uuid(),origin:z.string().min(1).max(260)}).strict()
      .safeParse(await (await boundMutationBody(req,1024)).json().catch(()=>null));
    if(!params.success)throw new RequestDenied(422,'page_input','Invalid receipt.');
    const status=await garageBrowserStatus(db,workspace,params.data.id,params.data.origin);
    return Response.json(status,{headers:privateHeaders});
  }
  if(!route.success||url.search)throw unavailable();
  const row=await db.prepare(`SELECT q.id,q.live,q.published_revision AS edition,
    EXISTS(SELECT 1 `+sources+" AND s.id=json_extract(q.live,'$.sourceId') AND s.project_id=q.project_id) AS hasForm "+
    'FROM lg_core_pages q JOIN lg_projects p ON p.workspace_id=q.workspace_id AND p.id=q.project_id AND p.active=1 WHERE q.workspace_id=? AND q.slug=? AND q.live IS NOT NULL')
    .bind(workspace,workspace,route.data).first<{id:string;live:string;edition:number;hasForm:number}>();
  if(!row)throw unavailable();
  const live=content.parse(JSON.parse(row.live));
  if(req.method==='GET'){
    const id=req.headers.get('X-Garage-Campaign'),origin=req.headers.get('X-Garage-Landing-Origin');
    let measurementEnabled=false,chatgptMeasurement=false,garageFormat:string|null=null;
    let aduFunnel: 'short'|'medium'|'long'|undefined;
    let metaPixelId:string|null=null;
    if(!id && origin){
      if(route.data!==garageServiceSlug || !garageBrowserOrigins.has(origin))throw unavailable();
      measurementEnabled=true;
    }else if(id){
      const context=campaignContext.safeParse({id,origin});
      if(!context.success)throw unavailable();
      const campaign=await getGarageCampaign(db,workspace,row.id,context.data.id,context.data.origin);
      if(!campaign)throw unavailable();
      if(route.data===garageServiceSlug)garageFormat=garageFormatFor(campaign.variant);
      aduFunnel=campaign.aduFunnel;
      if(campaign.channel==='meta' && (route.data===garageServiceSlug || (route.data===aduServiceSlug && live.locale==='en')))
        metaPixelId=campaign.metaPixelId;
      chatgptMeasurement=campaign.channel==='chatgpt' && campaign.variant!=='chat' && !!campaign.chatgptPixelId;
      measurementEnabled=chatgptMeasurement || !campaign.channel || (campaign.channel==='meta' && !!campaign.metaPixelId) ||
        (campaign.channel==='google' && (route.data===garageServiceSlug || !!campaign.googleAdsDestination));
    }
    return Response.json({...(aduFunnel?{aduFunnel}:{}),...(garageFormat?{garageFormat}:{}),...(measurementEnabled?{measurementEnabled:true}:{}),...(chatgptMeasurement?{measurementProvider:'chatgpt'}:{}),...(metaPixelId?{measurementProvider:'meta',metaPixelId}:{}),title:live.title,body:live.body,locale:live.locale,...(live.cover?{cover:live.cover}:{}),hasForm:!!row.hasForm,edition:row.edition},{headers:privateHeaders});
  }
  if(req.method!=='POST')throw new RequestDenied(405,'page_method','Use GET or POST.');
  if(!row.hasForm||!live.sourceId)throw unavailable();
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new RequestDenied(415,'page_format','Send JSON.');
  try{
    const input=inquiry.parse(await (await boundMutationBody(req,8192)).json());
    if((input.issueDescription!==undefined||input.garageVisit||input.garageFormat||input.garageQuiz)&&route.data!==garageServiceSlug)throw new RequestDenied(422,'page_input','Unexpected form field.');
    const aduQuiz=input.aduQuiz;
    const funnel=input.aduFunnel??'medium';
    const questions=input.aduQuestionSet==='consultation'?'medium':funnel;
    if((aduQuiz || input.aduFunnel || input.aduQuestionSet) && (route.data!==aduServiceSlug || live.locale!=='en' || !normalizeAduQuiz(aduQuiz,questions)))
      throw new RequestDenied(422,'page_input','Check the ADU project answers.');
    const garageQuiz=input.garageQuiz;
    if((input.garageFormat==='quiz')!==!!garageQuiz || (input.garageFormat && (input.garageVisit||input.email)) || (garageQuiz && input.issueDescription!==undefined))
      throw new RequestDenied(422,'page_input','Check the garage request fields.');
    const questionnaire=garageQuiz?garageQuizQuestions.map(({key,title})=>({question:title,answers:[garageQuiz[key]]})):
      aduQuiz && aduQuizQuestions(questions).map(({key,title})=>({question:title,answers:[aduQuiz[key]]}));
    if(input.edition!==row.edition)throw conflict();
    const campaign=input.campaign?await getGarageCampaign(db,workspace,row.id,input.campaign.id,input.campaign.origin):null;
    if(input.campaign&&!campaign)throw conflict();
    if(campaign && input.garageFormat && input.garageFormat!==garageFormatFor(campaign.variant))throw conflict();
    if(campaign?.aduFunnel && campaign.aduFunnel!==funnel)throw conflict();
    const now=new Date(),cutoff=new Date(now.getTime()-86400000).toISOString();
    const [, ,record]=await db.batch<{accepted_at:string}>([
      db.prepare('DELETE FROM lg_core_form_requests WHERE rowid IN (SELECT rowid FROM lg_core_form_requests WHERE accepted_at<? ORDER BY accepted_at LIMIT 64)').bind(cutoff),
      db.prepare('INSERT INTO lg_core_form_requests(workspace_id,page_id,id,bucket,accepted_at) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM lg_core_form_requests WHERE workspace_id=? AND bucket=?)<12 ON CONFLICT DO NOTHING').bind(workspace,row.id,input.id,input.bucket,now.toISOString(),workspace,input.bucket),
      db.prepare('SELECT accepted_at FROM lg_core_form_requests WHERE workspace_id=? AND page_id=? AND id=?').bind(workspace,row.id,input.id),
    ]);
    const acceptedAt=record.results[0]?.accepted_at;
    if(typeof acceptedAt!=='string')throw new RequestDenied(429,'page_rate_limit','Please try again later.');
    const visit=input.garageVisit ? normalizeGarageEmergency(input.garageVisit,new Date(acceptedAt)) : null;
    if(input.garageVisit && (!visit || garageAddressZip(visit.address)!==input.zip || input.issueDescription!==undefined))
      throw new RequestDenied(422,'garage_request','Check the address, visit window and service notes.');
    const browserOrigin = input.garageBrowser?.origin;
    const browserEligible = browserOrigin && input.measureAds && route.data===garageServiceSlug &&
      (!campaign?.channel || campaign.channel==='google') &&
      (input.campaign ? browserOrigin===input.campaign.origin : garageBrowserOrigins.has(browserOrigin));
    const valueConsent = route.data===garageServiceSlug && input.measureAds===true && input.garageValueConsent===true;
    const aduGoogleBrowser = route.data===aduServiceSlug && campaign?.channel==='google' && !!campaign.googleAdsDestination &&
      input.measureAds===true && input.campaign?.origin==='https://workspace.invalid';
    const envGoogleDestination=campaign?.channel==='google' ? googleEnvironmentRoute(envRoutes,workspace,campaign.sourceId,campaign.googleAdsDestination) : null;
    const chatgptBrowser = input.chatgptConsent===true && !input.measureAds && campaign?.channel==='chatgpt' &&
      campaign.variant!=='chat' && !!campaign.chatgptPixelId && !!input.campaign;
    const browser = chatgptBrowser
      ? {origin:input.campaign!.origin,pageId:row.id,submissionId:input.id,landingVariant:campaign.variant,chatgptPixelId:campaign.chatgptPixelId!,mode:'chatgpt' as const}
      : aduGoogleBrowser
      ? {origin:'https://workspace.invalid',pageId:row.id,submissionId:input.id,envGoogleDestination,mode:'adu' as const}
      : browserEligible ? {origin:browserOrigin,pageId:row.id,submissionId:input.id,valueConsent,envGoogleDestination,
        directGoogle:!campaign && input.attribution?.utm_source?.toLowerCase()==='google'} : undefined;
    const measured = input.measureAds && req.headers.get('Sec-GPC')!=='1' && campaign && input.campaign?.capturedAt
      ? {clicks:input.campaign.clicks??{},capturedAt:input.campaign.capturedAt,valueConsent,metaSubmissionConsent:input.metaSubmissionConsent===true,
        ...(input.metaPhoneConsentVersion && campaign.channel==='meta' &&
          (route.data===garageServiceSlug || (route.data===aduServiceSlug && live.locale==='en'))
          ? {metaPhoneConsentVersion:input.metaPhoneConsentVersion,metaPixelId:input.metaPixelId,
            ...(input.metaSubmissionConsent&&input.metaPurchaseConsent&&input.metaPixelId===campaign.metaPixelId?
              {metaPurchaseConsent:true}:{})} : {})} : undefined;
    const result=await receiveBuyerLead(db,{workspaceId:workspace,userId:'form:'+row.id,role:'integration',sourceIntake:{sourceId:campaign?.sourceId??live.sourceId,...(input.campaign?{campaign:{id:campaign?.parentCampaignId??input.campaign.id,landingVariant:campaign?.variant,hostname:new URL(input.campaign.origin).hostname,envGoogleDestination,measurement:measured}}:{}),pageId:row.id,edition:row.edition,requiresConfirmation:route.data===garageServiceSlug||(route.data===aduServiceSlug && (!!campaign || !!aduQuiz)),questionnaire,issueDescription:input.issueDescription,garageVisit:visit??undefined,attribution:input.attribution,browser}},
      {externalId:'cms:'+row.id+':'+input.id,firstName:input.firstName,phone:input.phone,email:input.email,zip:input.zip,...(visit?{address:visit.address}:{}),
       campaign:input.attribution?.utm_campaign??campaign?.name??route.data,subid:input.attribution?.subid??'',creative:'cms:'+row.id,consent:{allowed:true,capturedAt:acceptedAt,textVersion:'cms-contact-v1-'+live.locale}});
    if(result.replayed&&!await db.prepare("SELECT 1 FROM lg_events WHERE workspace_id=? AND lead_id=? AND type='lead.received' AND actor_id=?")
      .bind(workspace,result.lead.id,'form:'+row.id).first())throw conflict();
    const browserStatus = browser && typeof result.lead.id==='string' &&
      await garageBrowserStatus(db,workspace,input.id,browser.origin,result.lead.id,route.data);
    if (chatgptBrowser) {
      const event = browserStatus && browserStatus.state==='submitted' && 'chatgptPixelId' in browserStatus
        ? {pixelId:browserStatus.chatgptPixelId,eventId:browserStatus.eventId} : null;
      return Response.json({ok:true,...(event?{chatgptSubmission:event}:{})},{status:result.replayed?200:201,headers:privateHeaders});
    }
    if (aduGoogleBrowser && browserStatus && browserStatus.state==='submitted' && 'googleAdsDestination' in browserStatus && browserStatus.googleAdsDestination) {
      return Response.json({ok:true,aduGoogleSubmission:{destination:browserStatus.googleAdsDestination,transactionId:browserStatus.eventId}},
        {status:result.replayed?200:201,headers:privateHeaders});
    }
    const submittedReceipt = valueConsent && browserStatus && browserStatus.state !== 'closed';
    const browserReceipt = browserStatus && (browserStatus.state === 'pending' || browserStatus.state === 'confirmed');
    return Response.json({ok:true,...(submittedReceipt?{submittedReceipt:true}:{}),...(browserReceipt?{browserReceipt:true}:{})},{status:result.replayed?200:201,headers:privateHeaders});
  }catch(e){
    if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'page_input','Check the contact fields and consent.');
    if(e instanceof ApiError)throw new RequestDenied(e.status===401?409:e.status,'page_intake_changed','Refresh the form and retry.');
    throw e;
  }
}
