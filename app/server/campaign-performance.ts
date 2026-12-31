import {z} from 'zod';
import {campaignVisitsCTE} from './campaign-visit-sql.ts';
import type {ResolvedSiteActor} from './accounts.ts';
import {buyerCampaignScope,resolveBuyerCabinet} from './buyer-cabinets.ts';
import {garageCampaignJoins,garageHostname,resolveCampaignLanding} from './garage-campaigns.ts';
import {boundMutationBody,privateHeaders,RequestDenied} from './identity.ts';

const visitInput = z.object({
  cid:z.uuid(), visitId:z.uuid(), origin:z.string().max(260),
  utm_source:z.string().max(256).optional(), utm_medium:z.string().max(256).optional(),
  utm_content:z.string().max(256).optional(), device:z.enum(['desktop','mobile','tablet','unknown']).default('unknown'),
}).strict();

// Only campaign labels are retained. Full URLs, query strings and contact fields do not belong in the report.
export function campaignDimension(value:string|undefined) {
  return value && /^[a-z0-9][a-z0-9_.~:| -]{0,119}$/i.test(value) ? value : null;
}

export function markCampaignCoverage(db:D1Database, workspace:string, at:string) {
  return db.prepare('INSERT INTO lg_garage_analytics_coverage(workspace_id,started_at) VALUES(?,?) ON CONFLICT(workspace_id) DO NOTHING')
    .bind(workspace,at);
}

export async function collectCampaignVisit(req:Request, db:D1Database, workspace:string, slug:string) {
  if(req.method!=='POST') throw new RequestDenied(405,'page_method','Use POST.');
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
    throw new RequestDenied(415,'page_format','Send JSON.');
  const input=visitInput.safeParse(await (await boundMutationBody(req,2048)).json().catch(()=>null));
  if(!input.success) throw new RequestDenied(422,'visit_input','Invalid campaign visit.');
  const v=input.data, host=v.origin.replace(/^https:\/\//,''), now=new Date().toISOString();
  const unavailable=()=>new RequestDenied(404,'campaign_unavailable','Campaign unavailable.');
  if((slug==='adu-consultation' ? host!=='workspace.invalid' : !garageHostname.test(host)) || v.origin!=='https://'+host) throw unavailable();
  const available= `${garageCampaignJoins} WHERE c.workspace_id=? AND c.id=? AND c.hostname=? AND q.slug=?`;
  const landing=await resolveCampaignLanding(db,workspace,v.cid);
  const args=[workspace,landing.campaignId,host,slug];
  const [match]=await db.batch([
    db.prepare(`SELECT 1 ${available} LIMIT 1`).bind(...args),
    db.prepare(`INSERT INTO lg_garage_analytics_coverage(workspace_id,started_at)
      SELECT c.workspace_id,? ${available} ON CONFLICT(workspace_id) DO NOTHING`).bind(now,...args),
    db.prepare(`INSERT INTO lg_garage_campaign_visits(workspace_id,campaign_id,visit_id,visited_at,utm_source,utm_medium,utm_content,device,landing_variant)
      SELECT c.workspace_id,c.id,?,?,?,?,?,?,coalesce(?,c.variant) ${available} ON CONFLICT(workspace_id,campaign_id,visit_id) DO NOTHING`)
      .bind(v.visitId,now,campaignDimension(v.utm_source),campaignDimension(v.utm_medium),campaignDimension(v.utm_content),v.device,landing.variant,...args),
  ]);
  if(!match.results.length) throw unavailable();
  return Response.json({ok:true},{headers:privateHeaders});
}

// The signed public form already checks the campaign and source within the lead insert's fence.
// Keeping this binding separately makes attribution independent of optional ad measurement.
export function attributeCampaignLead(db:D1Database, workspace:string, leadId:string, campaignId:string, landingVariant?:string) {
  return db.prepare(`INSERT INTO lg_garage_campaign_leads(workspace_id,lead_id,campaign_id,submitted_at,landing_variant)
    SELECT l.workspace_id,l.id,c.id,l.created_at,coalesce(?,c.variant) FROM lg_leads l JOIN lg_garage_campaigns c
      ON c.workspace_id=l.workspace_id AND c.source_id=l.source_id AND c.id=?
    WHERE l.workspace_id=? AND l.id=? AND l.is_test=0 ON CONFLICT(workspace_id,lead_id) DO NOTHING`)
    .bind(landingVariant??null,campaignId,workspace,leadId);
}

export function confirmCampaignLead(db:D1Database, workspace:string, leadId:string, mutation:string, at:string) {
  return db.prepare(`UPDATE lg_garage_campaign_leads SET confirmed_at=?
    WHERE workspace_id=? AND lead_id=? AND confirmed_at IS NULL AND EXISTS(
      SELECT 1 FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND l.last_mutation_id=?
      AND l.is_test=0 AND l.duplicate_of IS NULL AND l.quality_status='valid' AND l.confirmation_status='confirmed')`)
    .bind(at,workspace,leadId,workspace,leadId,mutation);
}

function readSingle(params:URLSearchParams,key:string) {
  const values=params.getAll(key);
  if(values.length>1) throw new RequestDenied(400,'campaign_filter','Invalid campaign filter.');
  return values[0];
}
const dayMs=86_400_000;
export async function campaignPerformance(request:Request,db:D1Database,actor:ResolvedSiteActor,includeHours=false) {
  if(request.method!=='GET') return new Response(null,{status:405,headers:{...privateHeaders,Allow:'GET'}});
  const buyer=await resolveBuyerCabinet(request,db,actor), scope=buyerCampaignScope(buyer);
  const params=new URL(request.url).searchParams, days=readSingle(params,'days')??'30', id=readSingle(params,'campaignId');
  if(!['1','7','14','30','90'].includes(days)||(id!==undefined&&!z.uuid().safeParse(id).success))
    throw new RequestDenied(400,'campaign_filter','Invalid campaign or date range.');
  const now=new Date().toISOString(), endDate=readSingle(params,'to')??now.slice(0,10);
  const first=readSingle(params,'from');
  if(!z.iso.date().safeParse(endDate).success||endDate>now.slice(0,10)||first!==undefined&&
    (!z.iso.date().safeParse(first).success||first>endDate||Date.parse(endDate)-Date.parse(first)>=90*dayMs))
    throw new RequestDenied(400,'campaign_range','Select up to 90 days.');
  const midnight=Date.parse(endDate+'T00:00:00Z'), from=first?first+'T00:00:00.000Z':new Date(midnight-(Number(days)-1)*dayMs).toISOString();
  const until=new Date(midnight+dayMs).toISOString(), startDate=from.slice(0,10);
  const visible=`WITH visible AS (SELECT c.workspace_id,c.id,c.source_id,c.name,c.hostname,s.project_id,s.team_id,coalesce(c.landing_variants,json_array(c.variant)) AS landing_variants
    FROM lg_garage_campaigns c JOIN lg_sources s ON s.workspace_id=c.workspace_id AND s.id=c.source_id WHERE ${scope.sql}${id?' AND c.id=?':''})`;
  const scopeArgs=[...scope.values,...(id?[id]:[])];
  const joined=(table:string,row:string) => `FROM visible c JOIN ${table} ${row} ON ${row}.workspace_id=c.workspace_id AND ${row}.campaign_id=c.id`;
  // Match a sale through the immutable landing receipt and exact source.
  // Never project an amount, manager identity or customer contact into these aggregates.
  const leads=joined('lg_garage_campaign_leads','l')+` JOIN lg_leads x
    ON x.workspace_id=c.workspace_id AND x.project_id=c.project_id AND x.id=l.lead_id AND x.source_id=c.source_id AND x.team_id=c.team_id AND x.is_test=0`;
  const sales=` LEFT JOIN lg_sold_orders so ON so.workspace_id=x.workspace_id AND so.project_id=x.project_id AND so.lead_id=x.id`;
  const range=(col:string)=>`${col}>=? AND ${col}<?`;
  const reportVisits=`${visible}, ${campaignVisitsCTE(range)}`;
  const visitArgs=[...scopeArgs,from,until,from,until];
  const filterEvents=`events AS (
    SELECT campaignId,visited_at AS at,'visit' AS kind,NULL AS leadId,0 AS qualified,0 AS converted,landing_variant AS variant FROM report_visits
    UNION ALL SELECT c.id,l.submitted_at,'submitted',l.lead_id,l.confirmed_at IS NOT NULL,so.lead_id IS NOT NULL,l.landing_variant ${leads} ${sales} WHERE ${range('l.submitted_at')}
    UNION ALL SELECT c.id,l.confirmed_at,'confirmed',l.lead_id,0,0,l.landing_variant ${leads} WHERE ${range('l.confirmed_at')}
    UNION ALL SELECT c.id,so.sold_at,'sold',l.lead_id,0,0,l.landing_variant ${leads} ${sales} WHERE ${range('so.sold_at')})`;
  const eventQuery=(sql:string)=>db.prepare(`${reportVisits},${filterEvents} ${sql}`).bind(...visitArgs,from,until,from,until,from,until);
  const counts="count(CASE WHEN kind='visit' THEN 1 END) AS visits,count(CASE WHEN kind='submitted' THEN 1 END) AS submitted,count(CASE WHEN kind='confirmed' THEN 1 END) AS confirmed,count(CASE WHEN kind='sold' THEN 1 END) AS sold";
  // Expand the four dimensions together so the date- and buyer-scoped visits are read once for the breakdown.
  // Apply the same public label rules as campaignDimension to historical chat attribution.
  const breakdown=db.prepare(`${reportVisits}, dimensions(dimension) AS (VALUES ('source'),('medium'),('content'),('device')),
    labels AS (SELECT dimension,CASE dimension WHEN 'source' THEN utm_source WHEN 'medium' THEN utm_medium
      WHEN 'content' THEN utm_content ELSE device END AS value FROM report_visits CROSS JOIN dimensions),
    totals AS (SELECT dimension,CASE WHEN typeof(value)='text' AND length(value) BETWEEN 1 AND 120
      AND value GLOB '[a-zA-Z0-9]*' AND value NOT GLOB '*[^a-zA-Z0-9_.~:| -]*' AND instr(value,char(0))=0
      THEN value ELSE '(not set)' END AS label,count(*) AS visits FROM labels GROUP BY dimension,label),
    ranked AS (SELECT *,row_number() OVER (PARTITION BY dimension ORDER BY visits DESC,label) AS rank FROM totals)
    SELECT dimension,CASE WHEN rank<=30 THEN label ELSE '(others)' END AS label,sum(visits) AS visits FROM ranked
    GROUP BY 1,2 ORDER BY dimension,visits DESC,label`).bind(...visitArgs);
  const [,coverage,summary,dailyRows,recent,landingRows,groups]=await db.batch<Record<string,unknown>>([
    markCampaignCoverage(db,buyer.workspaceId,now),
    db.prepare('SELECT started_at FROM lg_garage_analytics_coverage WHERE workspace_id=?').bind(buyer.workspaceId),
    eventQuery(`SELECT c.id,c.name,${counts},coalesce(sum(qualified),0) AS confirmedFromSubmitted,
        coalesce(sum(converted),0) AS soldFromSubmitted
      FROM visible c LEFT JOIN events e ON e.campaignId=c.id GROUP BY c.id,c.name ORDER BY c.name,c.id`),
    // The buyer report rolls these UTC buckets back up to the same daily
    // totals, avoiding a separate scan of traffic and attributed leads.
    eventQuery(includeHours
      ? `SELECT substr(at,1,13) AS hour,${counts},sum(qualified) AS qualified FROM events GROUP BY 1 ORDER BY 1`
      : `SELECT substr(at,1,10) AS date,${counts} FROM events GROUP BY 1 ORDER BY 1`),
    db.prepare(`${visible}, signals AS (
      SELECT c.id AS campaignId,l.lead_id AS leadId,'submitted' AS kind,l.submitted_at AS at ${leads} WHERE ${range('l.submitted_at')}
      UNION ALL SELECT c.id,l.lead_id,'confirmed',l.confirmed_at ${leads} WHERE ${range('l.confirmed_at')}
      UNION ALL SELECT c.id,l.lead_id,'sold',so.sold_at ${leads} ${sales} WHERE ${range('so.sold_at')})
      SELECT * FROM signals ORDER BY at DESC,leadId,kind LIMIT 50`).bind(...scopeArgs,from,until,from,until,from,until),
    eventQuery(`, variants AS (
      SELECT c.id AS campaignId,v.value AS variant FROM visible c,json_each(c.landing_variants) v
      UNION SELECT campaignId,variant FROM events)
      SELECT v.campaignId,v.variant,${counts},coalesce(sum(qualified),0) AS confirmedFromSubmitted,
        coalesce(sum(converted),0) AS soldFromSubmitted
      FROM variants v LEFT JOIN events e ON e.campaignId=v.campaignId AND e.variant IS v.variant
      GROUP BY v.campaignId,v.variant ORDER BY v.campaignId,v.variant`),
    breakdown,
  ]);
  await actor.validate(db);
  if(id && !summary.results.length) throw new RequestDenied(404,'campaign_unavailable','Campaign unavailable.');
  const coverageStartedAt=String(coverage.results[0].started_at);
  const byDate=new Map<string,{date:string;visits:number;submitted:number;confirmed:number}>();
  const hourly=[];
  for(const row of dailyRows.results){
    const date=String(row.date??row.hour).slice(0,10);
    const totals=byDate.get(date)??{date,visits:0,submitted:0,confirmed:0};
    const visits=Number(row.visits),submitted=Number(row.submitted);
    totals.visits+=visits;totals.submitted+=submitted;totals.confirmed+=Number(row.confirmed);
    byDate.set(date,totals);
    if(includeHours)hourly.push({start:String(row.hour)+':00:00Z',visits,submitted,qualified:Number(row.qualified)});
  }
  const daily=[];
  for(let d=Date.parse(from);d<=midnight;d+=dayMs){
    const date=new Date(d).toISOString().slice(0,10);
    if(byDate.has(date)||date>=coverageStartedAt.slice(0,10)) daily.push(byDate.get(date)??{date,visits:0,submitted:0,confirmed:0,sold:0});
  }
  const campaigns=summary.results.map(r=>({...r,confirmationRate:r.submitted?100*Number(r.confirmedFromSubmitted)/Number(r.submitted):null}));
  const landings=landingRows.results.map(r=>({...r,confirmationRate:r.submitted?100*Number(r.confirmedFromSubmitted)/Number(r.submitted):null}));
  return Response.json({startDate,endDate,coverageStartedAt,campaigns,landings,daily,...(includeHours?{hourly,asOf:now}:{}),recent:recent.results,
    breakdowns:Object.fromEntries(['source','medium','content','device'].map(key=>[key,groups.results
      .filter(row=>row.dimension===key).map(({label,visits})=>({label,visits}))]))},{headers:privateHeaders});
}
