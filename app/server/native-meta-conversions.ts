import { z } from 'zod';
import { buyerMetaToken, openGarageCredential, type KeyEnv } from './garage-conversion-credentials.ts';
import { DeliveryError, sendMetaEvent } from './garage-conversion-delivery.ts';

const datasetId=z.string().regex(/^\d{5,20}$/);
const routeScope = z.object({
  workspaceId:z.string().min(1), sourceId:z.string().min(1), formId:z.string().regex(/^\d+$/),
});
const routeSchema=z.union([
  routeScope.extend({accessToken:buyerMetaToken,datasetId}).strict(),
  routeScope.extend({credentialCampaignId:z.string().min(1),credentialSourceId:z.string().min(1),datasetId:datasetId.optional()}).strict(),
]);
type Route = z.infer<typeof routeSchema>;
type NativeEvent = {
  id:string; workspace_id:string; source_id:string; form_id:string; facebook_lead_id:string;
  event_name:'Lead'|'CompleteRegistration'; event_time:string; attempts:number; first_attempt_at:string|null;
};
type Outcome = {state:'sent'|'pending'|'failed'; error?:string; delay?:number};
const minute=60_000, hour=60*minute;
const routeKey = (workspaceId:string,sourceId:string,formId:string) => JSON.stringify([workspaceId,sourceId,formId]);

export function nativeRoutes(value:string|undefined) {
  const routes = new Map<string,Route|null>();
  if (!value) return routes;
  let entries:unknown;
  try { entries=JSON.parse(value); } catch { return routes; }
  if (!Array.isArray(entries)) return routes;
  for (const entry of entries) {
    if (!entry || typeof entry!=='object') continue;
    const key=routeKey(entry.workspaceId,entry.sourceId,entry.formId);
    const parsed=routeSchema.safeParse(entry);
    routes.set(key,!routes.has(key) && parsed.success ? parsed.data : null);
  }
  return routes;
}

async function metaDestination(db:D1Database,env:KeyEnv,route:Route) {
  if ('accessToken' in route) return {datasetId:route.datasetId,accessToken:route.accessToken};
  // A private route can delegate an existing campaign credential within the same
  // project. Check its original binding before opening it with that exact scope.
  const stored=await db.prepare(`SELECT k.destination,k.secret_ciphertext FROM lg_garage_campaign_credentials k
    JOIN lg_garage_campaigns c ON c.workspace_id=k.workspace_id AND c.id=k.campaign_id
      AND c.source_id=k.source_id AND c.meta_pixel_id=k.destination
    JOIN lg_sources owner ON owner.workspace_id=c.workspace_id AND owner.id=c.source_id
    JOIN lg_sources native ON native.workspace_id=owner.workspace_id AND native.project_id=owner.project_id AND native.id=?
    WHERE k.workspace_id=? AND k.source_id=? AND k.campaign_id=? AND k.provider='meta' AND (? IS NULL OR k.destination=?)`)
    .bind(route.sourceId,route.workspaceId,route.credentialSourceId,route.credentialCampaignId,route.datasetId??null,route.datasetId??null)
    .first<{destination:string;secret_ciphertext:string}>();
  if (!stored) return null;
  const credential=await openGarageCredential(env,{workspaceId:route.workspaceId,campaignId:route.credentialCampaignId,
    sourceId:route.credentialSourceId,provider:'meta',destination:stored.destination},stored.secret_ciphertext);
  return credential?.provider==='meta'?{datasetId:credential.destination,accessToken:credential.accessToken}:null;
}

const table='lg_native_meta_events';
const eligible=(alias:string)=>`EXISTS (SELECT 1 FROM lg_leads l WHERE l.id=${alias}.lead_id
  AND l.workspace_id=${alias}.workspace_id AND l.source_id=${alias}.source_id
  AND l.facebook_form_id=${alias}.form_id AND l.external_id='fb-'||${alias}.facebook_lead_id
  AND l.is_test=0 AND coalesce(json_extract(l.consent_json,'$.allowed'),1)=1
  AND json_extract(l.consent_json,'$.withdrawnAt') IS NULL)`;

type NativeEnv = {DB?:D1Database;META_LEAD_ADS_ROUTES?:string} & KeyEnv;
type NativeScope = {workspaceId:string;sourceId:string;campaignId:string;destination:string;submittedBefore:string};
type DeliveryOptions = {http?:typeof fetch;now?:Date;limit?:number};
type NativeBinding = {sourceId:string;formId:string;ciphertext:string};
type CredentialRow = {campaignId:string;sourceId:string;ciphertext:string};
const campaignCredential = `FROM lg_garage_campaign_credentials k
  JOIN lg_garage_campaigns c ON c.workspace_id=k.workspace_id AND c.id=k.campaign_id
    AND c.source_id=k.source_id AND c.meta_pixel_id=k.destination
  JOIN lg_buyer_channel_sources ch ON ch.workspace_id=c.workspace_id AND ch.source_id=c.source_id AND ch.channel_id='meta'
  JOIN lg_sources native ON native.workspace_id=c.workspace_id AND native.id=?
  JOIN lg_sources owner ON owner.workspace_id=c.workspace_id AND owner.id=c.source_id AND owner.project_id=native.project_id
  WHERE k.provider='meta' AND k.workspace_id=? AND k.destination=?`;

async function campaignNativeBindings(env:NativeEnv,scope:NativeScope) {
  const bindings:NativeBinding[]=[];
  let unresolvedForms=0;
  const db=env.DB;
  if(!db)return {bindings,unresolvedForms};
  for(const route of nativeRoutes(env.META_LEAD_ADS_ROUTES).values()) {
    if(!route || route.workspaceId!==scope.workspaceId || (route.datasetId && route.datasetId!==scope.destination))continue;
    const delegated='credentialCampaignId' in route;
    if(delegated && (route.credentialCampaignId!==scope.campaignId || route.credentialSourceId!==scope.sourceId))continue;
    const candidates=await db.prepare(`SELECT k.campaign_id AS campaignId,k.source_id AS sourceId,k.secret_ciphertext AS ciphertext
      ${campaignCredential}${delegated?' AND k.campaign_id=? AND k.source_id=?':''} ORDER BY k.campaign_id`)
      .bind(route.sourceId,scope.workspaceId,scope.destination,...(delegated?[scope.campaignId,scope.sourceId]:[])).all<CredentialRow>();
    if(!candidates.results.some(k=>k.campaignId===scope.campaignId && k.sourceId===scope.sourceId)) {
      if(delegated)unresolvedForms++;
      continue;
    }
    // A direct route is linked by the actual credential. Attribute it once when
    // identical tokens were saved for more than one campaign in the project.
    for(const candidate of candidates.results) {
      const credential=await openGarageCredential(env,{workspaceId:scope.workspaceId,sourceId:candidate.sourceId,
        campaignId:candidate.campaignId,provider:'meta',destination:scope.destination},candidate.ciphertext);
      if(credential?.provider!=='meta'){unresolvedForms++;break;}
      if(!delegated && credential.accessToken!==route.accessToken)continue;
      if(candidate.campaignId===scope.campaignId && candidate.sourceId===scope.sourceId)
        bindings.push({sourceId:route.sourceId,formId:route.formId,ciphertext:candidate.ciphertext});
      break;
    }
  }
  return {bindings,unresolvedForms};
}

const nativeOperation=`WITH op(workspace,destination,cutoff,now,oldest,firstAttempt,forms) AS (VALUES(?,?,?,?,?,?,?))`;
function operationValues(scope:NativeScope,bindings:NativeBinding[],now:Date) {
  return [scope.workspaceId,scope.destination,scope.submittedBefore,now.toISOString(),
    new Date(now.getTime()-7*24*hour).toISOString(),new Date(now.getTime()-48*hour).toISOString(),
    JSON.stringify(bindings.map(({sourceId,formId})=>[sourceId,formId]))];
}
const scopedEvents=`FROM ${table} q CROSS JOIN op WHERE q.workspace_id=op.workspace AND q.event_name='Lead'
  AND q.event_time<=op.cutoff AND EXISTS (SELECT 1 FROM json_each(op.forms) f
    WHERE json_extract(f.value,'$[0]')=q.source_id AND json_extract(f.value,'$[1]')=q.form_id)`;
const sameDataset=`NOT EXISTS (SELECT 1 FROM ${table} prior WHERE prior.workspace_id=q.workspace_id
  AND prior.facebook_lead_id=q.facebook_lead_id AND prior.dataset_id IS NOT NULL AND prior.dataset_id<>op.destination)`;
const withinWindow=`q.event_time>op.oldest AND q.event_time<=op.now AND (q.first_attempt_at IS NULL OR q.first_attempt_at>op.firstAttempt)`;
const due=`(q.next_attempt_at<=op.now OR (q.attempts=0 AND q.first_attempt_at IS NULL AND q.last_error='destination_not_configured'))`;
export async function nativeLeadDeliveryStatus(env:NativeEnv,scope:NativeScope,now=new Date()) {
  const {bindings,unresolvedForms}=await campaignNativeBindings(env,scope);
  const result={configuredForms:bindings.length,unresolvedForms,total:0,sent:0,ready:0,waiting:0,processing:0,failed:0,excluded:0};
  if(!env.DB || !bindings.length)return result;
  const counts=await env.DB.prepare(`${nativeOperation} SELECT CASE
    WHEN NOT ${sameDataset} THEN 'excluded' WHEN q.state='sent' THEN 'sent' WHEN q.state='failed' THEN 'failed'
    WHEN q.state<>'pending' OR NOT ${eligible('q')} OR NOT (${withinWindow}) THEN 'excluded'
    WHEN q.lease_until>op.now THEN 'processing' WHEN ${due} THEN 'ready' ELSE 'waiting' END AS bucket,count(*) AS n
    ${scopedEvents} GROUP BY bucket`).bind(...operationValues(scope,bindings,now))
    .all<{bucket:'excluded'|'sent'|'failed'|'ready'|'waiting'|'processing';n:number}>();
  for(const row of counts.results){result[row.bucket]=row.n;result.total+=row.n;}
  return result;
}

export async function deliverNativeCampaignLeads(env:NativeEnv,scope:NativeScope,options:DeliveryOptions={}) {
  const {bindings}=await campaignNativeBindings(env,scope);
  if(!bindings.length)return {claimed:0};
  return drainNativeMetaConversions(env,options,{scope,bindings});
}

export async function drainNativeMetaConversions(env:NativeEnv,options:DeliveryOptions={},
  target?:{scope:NativeScope;bindings:NativeBinding[]}) {
  if (!env.DB) return {claimed:0};
  const database=env.DB;
  const now=options.now??new Date();
  const iso=now.toISOString(), lease=crypto.randomUUID();
  const routes=nativeRoutes(env.META_LEAD_ADS_ROUTES);
  const limit=Math.min(10,Math.max(1,options.limit??5));
  const leaseArgs=[lease,new Date(now.getTime()+2*minute).toISOString()];
  const returning=' RETURNING id,workspace_id,source_id,form_id,facebook_lead_id,event_name,event_time,attempts,first_attempt_at';
  const claim=target ? database.prepare(`${nativeOperation} UPDATE ${table} SET lease_token=?,lease_until=? WHERE id IN (
    SELECT q.id ${scopedEvents} AND q.state='pending' AND ${due} AND (q.lease_until IS NULL OR q.lease_until<=op.now)
    AND ${withinWindow} AND ${sameDataset} AND ${eligible('q')} ORDER BY q.next_attempt_at,q.id LIMIT ?)${returning}`)
    .bind(...operationValues(target.scope,target.bindings,now),...leaseArgs,limit)
    : database.prepare(`UPDATE ${table} SET lease_token=?,lease_until=? WHERE id IN (
    SELECT q.id FROM ${table} q WHERE q.state='pending' AND q.next_attempt_at<=?
    AND (q.lease_until IS NULL OR q.lease_until<=?)
    AND (q.event_name='Lead' OR NOT EXISTS (SELECT 1 FROM ${table} earlier
      WHERE earlier.workspace_id=q.workspace_id AND earlier.facebook_lead_id=q.facebook_lead_id
        AND earlier.event_name='Lead' AND earlier.state='pending'))
    ORDER BY q.next_attempt_at,q.id LIMIT ?)${returning}`)
    .bind(...leaseArgs,iso,iso,limit);
  const claimed=await claim.all<NativeEvent>();

  async function deliver(row:NativeEvent):Promise<Outcome> {
    const age=now.getTime()-Date.parse(row.event_time);
    if (!Number.isFinite(age) || age<0 || age>=7*24*hour) return {state:'failed',error:'event_time_out_of_range'};
    const route=routes.get(routeKey(row.workspace_id,row.source_id,row.form_id));
    if (!route) return {state:'pending',error:'destination_not_configured',delay:hour};
    if (row.first_attempt_at && now.getTime()-Date.parse(row.first_attempt_at)>=48*hour) {
      return {state:'failed',error:'meta_delivery_review'};
    }
    const destination=await metaDestination(database,env,route);
    if (!destination) return {state:'pending',error:'credential_unavailable',delay:hour};
    const binding=target?.bindings.find(b=>b.sourceId===row.source_id && b.formId===row.form_id);
    if(target && (!binding || destination.datasetId!==target.scope.destination))return {state:'pending',error:'eligibility_or_destination_changed',delay:hour};
    // Recheck the exact stored token binding with the lease before contacting Meta.
    const targetFence=target && binding ? {
      sql:` AND EXISTS (SELECT 1 ${campaignCredential} AND k.campaign_id=? AND k.source_id=? AND k.secret_ciphertext=?)`,
      args:[binding.sourceId,target.scope.workspaceId,target.scope.destination,target.scope.campaignId,target.scope.sourceId,binding.ciphertext],
    } : {sql:'',args:[]};
    // Pin the dataset on the first attempt. Both stages of this submission must
    // keep the same destination after token rotations and configuration changes.
    const pin=await database.prepare(`UPDATE ${table} SET dataset_id=?,first_attempt_at=coalesce(first_attempt_at,?),
      attempts=attempts+1 WHERE id=? AND state='pending' AND lease_token=? AND ${eligible(table)}${targetFence.sql}
      AND NOT EXISTS (SELECT 1 FROM ${table} prior WHERE prior.workspace_id=? AND prior.facebook_lead_id=?
        AND prior.dataset_id IS NOT NULL AND prior.dataset_id<>?)`)
      .bind(destination.datasetId,iso,row.id,lease,...targetFence.args,row.workspace_id,row.facebook_lead_id,destination.datasetId).run();
    if (!pin.meta.changes) return {state:'pending',error:'eligibility_or_destination_changed',delay:hour};
    try {
      await sendMetaEvent(options.http??fetch,destination.datasetId,destination.accessToken,{
        event_id:row.id,event_time:Math.floor(Date.parse(row.event_time)/1000),event_name:row.event_name,
        action_source:'system_generated',user_data:{lead_id:row.facebook_lead_id},
        custom_data:{event_source:'crm',lead_event_source:'Workspace'},
      });
      return {state:'sent'};
    } catch(error) {
      if (error instanceof DeliveryError && !error.recoverable) return {state:'failed',error:error.code};
      return {state:'pending',error:error instanceof DeliveryError?error.code:'transport_unavailable',
        delay:Math.min(6*hour,5*minute*2**Math.min(row.attempts,7))};
    }
  }
  await Promise.all(claimed.results.map(async row=>{
    const result=await deliver(row);
    const next=result.state==='pending'?new Date(now.getTime()+(result.delay??hour)).toISOString():null;
    await database.prepare(`UPDATE ${table} SET state=?,last_error=?,sent_at=?,next_attempt_at=?,lease_token=NULL,lease_until=NULL
      WHERE id=? AND state='pending' AND lease_token=?`)
      .bind(result.state,result.error??null,result.state==='sent'?iso:null,next,row.id,lease).run();
  }));
  return {claimed:claimed.results.length};
}
