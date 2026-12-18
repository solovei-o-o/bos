import {mediaFilter} from './admin-media-filter.ts';
import {readConfig,type TelnyxEnvironment} from './telnyx-gateway.ts';
import { offsetDateTime } from './date-time.ts';
import {ensureDeskNumbers,leadSearch,joins,displayColumns,coldSql,effectiveZip,zipFilters,zipOrders,zipCoverage,zipOrdering} from './desk-outcomes.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {configDto,leadDto} from './leadgen.ts';
import {RequestDenied,privateHeaders} from './identity.ts';
import {enrichGarageCallSummaries} from './garage-call-history.ts';

type Value=string|number|null;
type Row=Record<string,unknown>;
const filterId=z.string().min(1).max(160);
const query=z.object({view:z.enum(['dashboard','leads','catalog']).default('dashboard'),projectId:z.string().min(1).max(160).optional(),
  area:z.enum(zipFilters).optional(),zipSort:z.enum(zipOrders).optional(),
  status:z.enum(['sold','new','contacting','no_answer','callback','confirmed','rejected','bypassed']).optional(),
  quality:z.enum(['valid','duplicate','invalid','out_of_area','rejected']).optional(),
  sourceId:filterId.optional(), assignee:filterId.optional(), recording:z.enum(['with','without','telnyx','voicemom']).optional(),
  from:offsetDateTime.optional(),to:offsetDateTime.optional(),
  page:z.coerce.number().int().min(1).max(1_000_000).default(1),search:z.string().trim().max(150).default(''),
  filter:z.enum(['all','cold','real','awaiting','confirmed','callback','duplicate','rejected','test','first_call','unassigned']).default('all')}).strict().refine(q=>!q.from||!q.to||Date.parse(q.from)<=Date.parse(q.to));
const openJob="NOT EXISTS (SELECT 1 FROM lg_sold_orders closed WHERE closed.workspace_id=l.workspace_id AND closed.lead_id=l.id)";
const waiting=openJob+" AND l.is_test=0 AND l.first_call_at IS NULL AND l.confirmation_status IN ('pending','new','not_started','contacting') AND l.quality_status NOT IN ('duplicate','invalid','rejected')";
const statuses={cold:'('+coldSql+')=1',all:'1=1',real:'l.is_test=0',awaiting:"l.confirmation_status IN ('pending','new','not_started','contacting','no_answer')",confirmed:"l.is_test=0 AND l.confirmation_status='confirmed'",
  duplicate:"(l.quality_status='duplicate' OR l.duplicate_of IS NOT NULL)",callback:"l.is_test=0 AND l.confirmation_status='callback'",first_call:waiting,unassigned:"l.is_test=0 AND l.operator_id IS NULL",rejected:"l.quality_status IN ('duplicate','invalid','out_of_area','rejected')",test:'l.is_test=1'};

export async function handleAdminDesk(req:Request,db:D1Database,a:ResolvedSiteActor,env:TelnyxEnvironment={}){
  const url=new URL(req.url);if(!['/api/leadgen/admin-desk','/api/admin/leadgen/admin-desk'].includes(url.pathname))return null;
  if(!['owner','admin'].includes(a.appRole))throw new RequestDenied(403,'admin_desk_forbidden','Executive CRM access required.');
  if(req.method!=='GET')throw new RequestDenied(405,'admin_desk_method','Use GET.');
  const input=query.safeParse(Object.fromEntries(url.searchParams));if(!input.success)throw new RequestDenied(422,'admin_desk_input','Check the filters.');
  await a.validate(db);
  const q=input.data,w=a.workspaceId,fence=membershipFence(a);
  const stmt=(sql:string,...p:Value[])=>db.prepare(sql).bind(...p);
  const catalog=await db.batch<Row>([
    ...(['projects','teams','sources','clients'] as const).map(k=>stmt('SELECT * FROM lg_'+k+' WHERE workspace_id=?'+(q.projectId&&(k==='sources'||k==='clients')?' AND project_id=?':'')+' AND '+fence.sql+' ORDER BY name,id',w,...(q.projectId&&(k==='sources'||k==='clients')?[q.projectId]:[]),...fence.values)),
    stmt("SELECT user_id id,name,project_ids_json grants FROM lg_members WHERE workspace_id=? AND status='active' AND app_role IN ('manager','desk_supervisor') AND user_id IS NOT NULL AND "+fence.sql+' ORDER BY name,id',w,...fence.values),
  ]);
  const cfg=(i:number,k:string)=>catalog[i].results.map(r=>configDto(k,r));
  const projects=cfg(0,'projects');
  const result={projectCatalog:projects.map(({id,name})=>({id,name})),projects:q.projectId?projects.filter(project=>project.id===q.projectId):projects,teams:cfg(1,'teams'),sources:cfg(2,'sources'),clients:cfg(3,'clients'),operators:[{id:a.userId,name:a.label,projectIds:[]},...catalog[4].results.map(m=>({id:m.id,name:m.name,projectIds:JSON.parse(String(m.grants))}))],
    leads:[] as Row[],deliveries:[],events:[],calls:[],operatorGrants:[],report:{totals:{} as Row,bySource:[] as Row[],byClient:[] as Row[],byProject:[] as Row[],byTeam:[],rejectionReasons:[] as Row[]},
    salesByManager:[] as Row[],testCount:0,telnyxIndex:false,total:null as number|null,page:q.page,more:false,waitingCount:0,waitingLead:null as Row|null};
  if(q.view!=='catalog'){
    const base='l.workspace_id=?'+(q.projectId?' AND l.project_id=?':'')+(q.from?' AND l.created_at>=?':'')+(q.to?' AND l.created_at<=?':'');
    const args=[w,...(q.projectId?[q.projectId]:[]),...(q.from?[new Date(q.from).toISOString()]:[]),...(q.to?[new Date(q.to).toISOString()]:[])];
    if(q.view==='leads'){
      const fields=['l.first_name','l.last_name','l.phone','l.email','l.external_id','l.campaign','l.zip'];
      const search=leadSearch(fields,q.search);
      const coverage=await zipCoverage(db,w,q.area);
      const conditions=[q.status==='sold'?base.replaceAll('l.created_at','sold.sold_at'):base,statuses[q.filter],search.sql],params=[...args,...search.values];
      if(['awaiting','callback','unassigned'].includes(q.filter))conditions.push('sold.lead_id IS NULL');
      if(q.area){conditions.push(coverage.sql);params.push(...coverage.values);}
      if(q.status==='sold')conditions.push('sold.lead_id IS NOT NULL');
      else if(q.status==='new')conditions.push('sold.lead_id IS NULL',"l.confirmation_status IN ('pending','new','not_started')");
      else if(q.status){conditions.push('sold.lead_id IS NULL AND l.confirmation_status=?');params.push(q.status);}
      if(q.quality==='duplicate')conditions.push(statuses.duplicate);
      else if(q.quality){conditions.push('l.quality_status=?');params.push(q.quality);}
      if(q.sourceId){conditions.push('l.source_id=?');params.push(q.sourceId);}
      if(q.assignee==='unassigned')conditions.push('l.operator_id IS NULL');
      else if(q.assignee){conditions.push('l.operator_id=?');params.push(q.assignee);}
      const raw=readConfig(env),telnyx=raw?.workspaceId===w?raw:null;
      result.telnyxIndex=!!telnyx;
      if(q.recording){
        if(!telnyx&&(q.recording==='telnyx'||q.recording==='without'))
          throw new RequestDenied(409,'recording_index_unavailable','Telnyx recording index unavailable. Reset the recording filter.');
        const match=mediaFilter(q.recording,telnyx);
        conditions.push(match.sql);params.push(...match.values);
      }
      const where=conditions.join(' AND '),size=40;
      const [count,records]=await db.batch<Row>([
        stmt('SELECT count(*) n,count(*) FILTER(WHERE l.is_test=1) tests FROM lg_leads l '+joins+' WHERE '+where,...params),
        stmt(`SELECT l.*,${displayColumns},${effectiveZip} AS desk_zip,${coldSql} AS cold FROM lg_leads l ${joins} WHERE ${where} ORDER BY ${zipOrdering('desk_zip',q.zipSort)}${q.status==='sold'?'sold.sold_at':'l.created_at'} DESC,l.id DESC LIMIT 41 OFFSET ?`,...params,(q.page-1)*size),
      ]);
      result.total=Number(count.results[0].n);result.testCount=Number(count.results[0].tests);
      await ensureDeskNumbers(db,w,records.results);
      result.leads=await enrichGarageCallSummaries(db,w,records.results.slice(0,size).map(l=>({...leadDto(a,l),...coverage.decorate(l)})));
      result.more=records.results.length>size;
    }else{
      const cohort='WITH cohort AS MATERIALIZED (SELECT l.workspace_id,l.id,l.project_id,l.source_id,l.is_test,l.quality_status,l.confirmation_status,l.created_at,l.first_call_at,l.operator_id,l.quality_reason,l.cost_minor,l.currency FROM lg_leads l WHERE '+base+') ';
      const outcomes=`, outcomes AS (
        SELECT d.lead_id,d.client_id,d.id,EXISTS(SELECT 1 FROM lg_feedback f WHERE f.workspace_id=d.workspace_id AND f.delivery_id=d.id AND f.status='appointment_scheduled') appointment,d.outcome='sale' sale
        FROM cohort l JOIN lg_deliveries d ON d.workspace_id=l.workspace_id AND d.lead_id=l.id WHERE l.is_test=0
      )`;
      const stats=`, per_lead AS (SELECT l.id AS lead_id,
          max(coalesce(max(x.appointment),0),book.lead_id IS NOT NULL) AS appointments,
          max(coalesce(max(x.sale),0),sold.lead_id IS NOT NULL) AS sales
          FROM cohort l ${joins} LEFT JOIN outcomes x ON x.lead_id=l.id WHERE l.is_test=0 GROUP BY l.id)`;
      const counts="count(CASE WHEN l.is_test=0 THEN 1 END) leads,count(CASE WHEN l.is_test=0 AND l.confirmation_status='confirmed' THEN 1 END) confirmed,coalesce(sum(x.appointments),0) appointments,coalesce(sum(x.sales),0) sales";
      const operational = `,count(CASE WHEN l.is_test=0 AND l.quality_status='valid' THEN 1 END) valid,
        count(CASE WHEN ${waiting} THEN 1 END) waiting,
        count(CASE WHEN l.is_test=0 AND l.confirmation_status='callback' AND ${openJob} THEN 1 END) callbacks,
        count(CASE WHEN l.is_test=0 AND l.operator_id IS NULL AND ${openJob} THEN 1 END) unassigned`;
      const expenseWhere='workspace_id=?'+(q.projectId?' AND project_id=?':'')+(q.from?' AND julianday(occurred_at)>=julianday(?)':'')+(q.to?' AND julianday(occurred_at)<=julianday(?)':'');
      // The CRM's aggregate override is by project/source for the selected period, matching its historical dashboard.
      const costs=cohort+`, facts AS MATERIALIZED (SELECT project_id,source_id,currency,sum(amount_minor) amount FROM lg_spend WHERE ${expenseWhere} GROUP BY project_id,source_id,currency),
        amounts AS (SELECT f.currency,f.amount FROM facts f WHERE f.source_id IS NULL OR NOT EXISTS(SELECT 1 FROM facts p WHERE p.project_id=f.project_id AND p.source_id IS NULL)
          UNION ALL SELECT l.currency,sum(l.cost_minor) FROM cohort l WHERE l.is_test=0 AND l.cost_minor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM facts p WHERE p.project_id=l.project_id AND (p.source_id=l.source_id OR p.source_id IS NULL)) GROUP BY l.currency)
        SELECT currency,sum(amount) amount,(SELECT count(*) FROM cohort l WHERE l.is_test=0 AND l.cost_minor IS NULL AND NOT EXISTS(SELECT 1 FROM facts p WHERE p.project_id=l.project_id AND (p.source_id=l.source_id OR p.source_id IS NULL))) missing FROM amounts GROUP BY currency`;
      const [tot,source,clients,waitingRow,latest,earliest,reasons,media,desks]=await db.batch<Row>([
        stmt(cohort+outcomes+stats+' SELECT '+counts+operational+",count(CASE WHEN l.is_test=1 THEN 1 END) tests,count(CASE WHEN l.is_test=0 AND l.quality_status='duplicate' THEN 1 END) duplicates,count(CASE WHEN l.is_test=0 AND l.quality_status NOT IN ('valid','duplicate') THEN 1 END) junk,avg(CASE WHEN l.is_test=0 AND l.first_call_at IS NOT NULL THEN max(0,(julianday(l.first_call_at)-julianday(l.created_at))*86400) END) averageFirstCallSeconds FROM cohort l LEFT JOIN per_lead x ON x.lead_id=l.id",...args),
        stmt(cohort+outcomes+stats+' SELECT l.source_id id,'+counts+' FROM cohort l LEFT JOIN per_lead x ON x.lead_id=l.id GROUP BY l.source_id',...args),
        stmt(cohort+outcomes+`, per_client AS (SELECT lead_id,client_id,sum(appointment) appointments,sum(sale) sales FROM outcomes GROUP BY lead_id,client_id) SELECT x.client_id id,`+counts+' FROM cohort l JOIN per_client x ON x.lead_id=l.id GROUP BY x.client_id',...args),
        stmt('SELECT count(*) n FROM lg_leads l WHERE '+base+' AND '+waiting,...args),
        stmt(`SELECT l.*,${displayColumns},${effectiveZip} AS desk_zip,${coldSql} AS cold FROM lg_leads l ${joins} WHERE ${base} ORDER BY l.created_at DESC,l.id DESC LIMIT 5`,...args),
        stmt('SELECT l.* FROM lg_leads l WHERE '+base+' AND '+waiting+' ORDER BY l.created_at,l.id LIMIT 1',...args),
        stmt(cohort+`, reasons AS (SELECT quality_reason reason FROM cohort WHERE is_test=0 UNION ALL
          SELECT json_extract(e.data_json,'$.reason') FROM cohort l JOIN lg_events e ON e.workspace_id=l.workspace_id AND e.lead_id=l.id
          WHERE e.type='lead.qualify' AND json_extract(e.data_json,'$.status')='rejected' UNION ALL
          SELECT f.reason FROM cohort l JOIN lg_deliveries d ON d.workspace_id=l.workspace_id AND d.lead_id=l.id JOIN lg_feedback f ON f.workspace_id=d.workspace_id AND f.delivery_id=d.id WHERE f.status='rejected')
          SELECT reason,count(*) count FROM reasons WHERE reason IS NOT NULL AND reason<>'' GROUP BY reason ORDER BY count DESC,reason`,...args),
        stmt(costs,...args,...args),
        stmt(cohort+outcomes+stats+' SELECT l.project_id id,'+counts+operational+' FROM cohort l LEFT JOIN per_lead x ON x.lead_id=l.id GROUP BY l.project_id',...args),
      ]);
      if(a.role==='admin'&&(a.appRole==='admin'||a.appRole==='owner')){
        // Actual closing dates. The acquisition funnel above keeps its creation-date cohort.
        result.salesByManager=(await stmt(`SELECT sold.project_id projectId,sold.manager_id managerId,
          max(sold.manager_name) managerName,count(*) sales,count(*)-count(sold.total_minor) awaitingPrice,
          sum(sold.total_minor) totalMinor FROM lg_sold_orders sold JOIN lg_leads l
          ON l.workspace_id=sold.workspace_id AND l.id=sold.lead_id AND l.project_id=sold.project_id
          WHERE ${base.replaceAll('l.created_at','sold.sold_at')} AND l.is_test=0
          GROUP BY sold.project_id,sold.manager_id ORDER BY sales DESC,managerName`,...args).all<Row>()).results
      }
      result.report.totals=tot.results[0];const t=result.report.totals,m=media.results[0];
      if(Number(t.leads)>0&&media.results.length===1&&m?.missing===0&&Number.isSafeInteger(m.amount)){t.currency=m.currency;t.costPerLead=Number(m.amount)/100/Number(t.leads);t.costPerAppointment=Number(t.appointments)>0?Number(m.amount)/100/Number(t.appointments):null;}
      const withNames=(rows:Row[],items:Row[])=>{const names=new Map(items.map(r=>[r.id,r.name]));return rows.map(r=>({...r,name:names.get(r.id)??''}));};
      const projectNames=new Map(result.projects.map(project=>[project.id,project.name]));
      const sourceNames=result.sources.map(source=>({
        id:source.id, name:[source.name,projectNames.get(source.projectId)].filter(Boolean).join(' · ')
      }));
      result.report.byProject=withNames(desks.results,result.projects);
      result.report.bySource=withNames(source.results,sourceNames);result.report.byClient=withNames(clients.results,result.clients);
      const coverage=await zipCoverage(db,w);
      await ensureDeskNumbers(db,w,latest.results);
      result.report.rejectionReasons=reasons.results;result.leads=latest.results.map(l=>({...leadDto(a,l),...coverage.decorate(l)}));result.waitingCount=Number(waitingRow.results[0].n);result.waitingLead=earliest.results[0]?leadDto(a,earliest.results[0]):null;
      result.total=Number(t.leads)+Number(t.tests);
    }
  }
  await a.validate(db);return Response.json(result,{headers:privateHeaders});
}
