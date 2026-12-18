import { utcDateTime } from './date-time.ts';
import {manualContactSql} from './manual-contact.ts';
import {aduPartnerDesk} from '../lib/adu-partner.ts';
import {aduWorkerOrderSql} from './adu-partner-handoff.ts';
import {clientDayBounds} from '../lib/callback-time.ts';
import {deskStatuses, type StatusCounts} from '../lib/desk-status.ts';
import {ensureDeskNumbers,leadSearch,joins,displayColumns,coldSql,effectiveZip,zipFilters,zipOrders,zipCoverage,zipOrdering} from './desk-outcomes.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {callDto,callOperatorNameSql,configDto,deliveryDto,leadDto,leadScope,managerDeskStaff,submittedFormCommentFrom} from './leadgen.ts';
import {privateHeaders,RequestDenied} from './identity.ts';
import {enrichGarageCallSummaries} from './garage-call-history.ts';

const query=z.object({
  tab:z.enum(['work','leads','callbacks','pipeline','calls']).default('work'),focus:z.enum(['all','work','contact','handoff','feedback','partner','duplicate','cold']).default('all'),
  area:z.enum(zipFilters).optional(),zipSort:z.enum(zipOrders).optional(),
  period:z.enum(['all','today','overdue']).default('all'),
  status:z.enum(['all',...deskStatuses]).default('all'),
  scope:z.enum(['mine','workload','unassigned','all']).optional(),projectId:z.string().max(160).default(''),
  search:z.string().trim().max(180).default(''),page:z.coerce.number().int().min(1).max(1000000).default(1),
  dayStart:utcDateTime.optional(),dayEnd:utcDateTime.optional(),
}).strict().refine(q=>Boolean(q.dayStart)===Boolean(q.dayEnd)&&(!q.dayStart||Math.abs(Date.parse(q.dayEnd!)-Date.parse(q.dayStart)-86400000)<=7200000));
type Actor=ResolvedSiteActor;
type Value=string|number|null;
type Row=Record<string,unknown>;
const liveDelivery="d.state IN ('queued','accepted','unknown')";
const contactable=manualContactSql('l');
const rank=`CASE
  WHEN sold_at IS NOT NULL OR cold=1 THEN 8
  WHEN NOT contactable OR confirmation_status='rejected' THEN 7
  WHEN confirmation_status NOT IN ('confirmed','bypassed') THEN
    CASE WHEN confirmation_status='callback' THEN
      CASE WHEN julianday(callback_at) IS NULL THEN 2 WHEN julianday(callback_at)<=julianday(now_at) THEN 0 ELSE 6 END
      WHEN last_call_id IS NOT NULL OR confirmation_status IN ('contacting','no_answer') THEN 2 ELSE 1 END
  WHEN delivery_id IS NULL AND partner_status IS NOT NULL THEN 5
  WHEN delivery_id IS NULL THEN 3
  WHEN delivery_state<>'unknown' AND outcome IN ('sale','rejected') THEN 8 ELSE 4 END`;
// One primary status powers the register badge, its filter and the unpaginated totals.
const registerStatus=`CASE
  WHEN sold_at IS NOT NULL THEN 'sold'
  WHEN quality_reason='review_required' THEN 'review'
  WHEN duplicate_of IS NOT NULL OR quality_status='duplicate' THEN 'duplicate'
  WHEN consent_allowed=0 AND (json_extract(consent_json,'$.allowed')=0 OR json_extract(consent_json,'$.withdrawnAt') IS NOT NULL) THEN 'withdrawn'
  WHEN NOT contactable AND coalesce(json_extract(consent_json,'$.allowed'),0)<>1 THEN 'blocked'
  WHEN quality_status<>'valid' THEN 'invalid'
  WHEN NOT contactable THEN 'blocked'
  WHEN confirmation_status IN ('new','pending','not_started') THEN CASE WHEN first_call_at IS NULL THEN 'new' ELSE 'contacting' END
  WHEN confirmation_status IN ('callback','no_answer','confirmed','rejected','bypassed','contacting') THEN confirmation_status
  ELSE 'invalid' END`;
const stage=`CASE WHEN sold_at IS NOT NULL OR cold=1 OR NOT contactable OR confirmation_status='rejected' THEN 'closed'
  WHEN confirmation_status IN ('confirmed','bypassed') THEN 'confirmed' WHEN confirmation_status='callback' THEN 'callback'
  WHEN confirmation_status IN ('contacting','no_answer') OR first_call_at IS NOT NULL THEN 'contacting' ELSE 'new' END`;
const bucket=`CASE WHEN sold_at IS NULL AND contactable AND confirmation_status='callback' AND julianday(callback_at) IS NOT NULL THEN
  CASE WHEN julianday(callback_at)<=julianday(now_at) THEN 'overdue' WHEN julianday(callback_at)<julianday(day_end)
  AND julianday(callback_at)>=julianday(day_start) THEN 'today' ELSE 'upcoming' END END`;
const focusFilter={cold:'cold=1',all:'1=1',work:'priority<=4',contact:'priority<=2',handoff:'priority=3',feedback:'priority=4',partner:'partner_status IS NOT NULL',duplicate:"(quality_status='duplicate' OR duplicate_of IS NOT NULL)"};
// Today's callbacks include already overdue appointments from this LA day,
// but not yesterday's backlog. Match the count and the list before pagination.
const callbackToday='bucket IS NOT NULL AND julianday(callback_at)>=julianday(day_start) AND julianday(callback_at)<julianday(day_end)';
const priorityOrder="CASE WHEN stage='new' AND confirmation_status IN ('pending','new','not_started') THEN 0 ELSE 1 END,priority,coalesce(julianday(CASE WHEN confirmation_status='callback' THEN callback_at END),julianday(created_at)),id";
function callProjection(alias:'logged'|'last'){
  return `${alias}.id AS call_id,${alias}.outcome AS call_outcome,${alias}.note AS call_note,
    ${alias}.duration_seconds AS call_duration,${alias}.occurred_at AS call_at,${alias}.created_at AS call_created,
    ${alias}.operator_id AS call_operator_id,${callOperatorNameSql(alias)} AS call_operator_name`;
}
async function catalog(db:D1Database,a:Actor){
  const f=membershipFence(a),staff=a.appRole==='manager';
  const scope=f.sql+(staff?' AND EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=p.workspace_id AND g.project_id=p.id AND g.user_id=? AND g.active=1)':'');
  const args=[a.workspaceId,...f.values,...(staff?[a.userId]:[])];
  const projectSql='SELECT p.id FROM lg_projects p WHERE p.workspace_id=? AND '+scope;
  const [projects,teams,sources,clients,members]=await db.batch<Row>([
    db.prepare('SELECT p.* FROM lg_projects p WHERE p.workspace_id=? AND '+scope+' ORDER BY p.name,p.id').bind(...args),
    db.prepare('SELECT t.* FROM lg_teams t WHERE t.workspace_id=? AND EXISTS(SELECT 1 FROM lg_sources s WHERE s.workspace_id=t.workspace_id AND s.team_id=t.id AND s.project_id IN ('+projectSql+')) ORDER BY t.name,t.id').bind(a.workspaceId,...args),
    db.prepare('SELECT s.* FROM lg_sources s WHERE s.workspace_id=? AND s.project_id IN ('+projectSql+') ORDER BY s.name,s.id').bind(a.workspaceId,...args),
    db.prepare('SELECT c.* FROM lg_clients c WHERE c.workspace_id=? AND c.project_id IN ('+projectSql+') ORDER BY c.name,c.id').bind(a.workspaceId,...args),
    db.prepare("SELECT user_id AS id,name,project_ids_json AS grants FROM lg_members WHERE workspace_id=? AND status='active' AND app_role IN ('manager','desk_supervisor') AND user_id IS NOT NULL AND "+f.sql+(staff?' AND user_id=?':'')+' ORDER BY name,id').bind(a.workspaceId,...f.values,...(staff?[a.userId]:[])),
  ]);
  return {projects:projects.results.map(r=>configDto('projects',r)),teams:teams.results.map(r=>configDto('teams',r)),
    sources:sources.results.map(r=>configDto('sources',r)),clients:clients.results.map(r=>configDto('clients',r)),
    operators:members.results.map(r=>({id:r.id,name:r.name,projectIds:JSON.parse(String(r.grants))}))};
}
export async function handleManagerDesk(req:Request,db:D1Database,a:Actor){
  const url=new URL(req.url);
  if(!['/api/leadgen/manager-desk','/api/admin/leadgen/manager-desk'].includes(url.pathname))return null;
  if(req.method!=='GET')throw new RequestDenied(405,'manager_desk_method','Use GET.');
  if(!['owner','admin','buying_head','manager'].includes(a.appRole))throw new RequestDenied(403,'manager_desk_role','Sales workspace access required.');
  const parsed=query.safeParse(Object.fromEntries(url.searchParams));
  if(!parsed.success)throw new RequestDenied(422,'manager_desk_input','Check the worklist filters.');
  await a.validate(db);
  const q=parsed.data,scope=leadScope(a),now=new Date(),defaults=clientDayBounds(now),dayStart=q.dayStart??defaults.dayStart,
    dayEnd=q.dayEnd??defaults.dayEnd;
  const searchFields=['l.first_name','l.last_name','l.phone','l.email','l.external_id','l.zip','l.address','l.campaign','l.creative','l.subid','p.name','s.name'];
  const predicate=leadSearch(searchFields,q.search);
  const coverage=await zipCoverage(db,a.workspaceId,q.area);
  const args:Value[]=[now.toISOString(),dayStart,dayEnd,...predicate.values,a.workspaceId,...scope.args];
  let where="l.workspace_id=? AND (l.is_test=0 OR l.quality_status='duplicate' OR l.duplicate_of IS NOT NULL) AND "+scope.sql;
  if(q.area){where+=' AND '+coverage.sql;args.push(...coverage.values);}
  if(q.projectId){where+=' AND l.project_id=?';args.push(q.projectId);}
  const selectedScope=q.scope??(['owner','manager'].includes(a.appRole)?'all':'workload');
  if(selectedScope==='mine'){where+=' AND l.operator_id=?';args.push(a.userId);}
  if(selectedScope==='unassigned')where+=' AND l.operator_id IS NULL';
  if(selectedScope==='workload'){where+=' AND (l.operator_id IS NULL OR l.operator_id=?)';args.push(a.userId);}
  // Partner dispatch creates a field job, not a client delivery. A saved draft
  // or an order with an unverified recipient must not count as a handoff.
  const partnerStatus=`CASE WHEN l.project_id='${aduPartnerDesk}' THEN
    (SELECT j.status FROM lg_field_jobs j
      WHERE j.workspace_id=l.workspace_id AND j.lead_id=l.id AND j.project_id=l.project_id
        AND j.worker_member_id IS NOT NULL AND j.status IN ('assigned','in_progress','completed')
        AND ${aduWorkerOrderSql('j')}) END`;
  const cte=`WITH settings(now_at,day_start,day_end) AS (SELECT ?,?,?),
    scoped AS MATERIALIZED (SELECT l.*,now_at,day_start,day_end,(${contactable}) AS contactable,${predicate.sql} AS matched,
      ${partnerStatus} AS partner_status,${displayColumns},${coldSql} AS cold,${effectiveZip} AS desk_zip,
      d.id AS delivery_id,d.state AS delivery_state,d.outcome,d.client_id,d.created_at AS delivery_created,d.updated_at AS delivery_updated,d.reason AS delivery_reason,
      c.name AS client_name,(SELECT call.id FROM lg_calls call WHERE call.workspace_id=l.workspace_id AND call.lead_id=l.id AND julianday(call.occurred_at)<=julianday(now_at)
        ORDER BY julianday(call.occurred_at) DESC,call.id DESC LIMIT 1) AS last_call_id
      FROM lg_leads l CROSS JOIN settings JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id
      JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id
      ${joins}
      LEFT JOIN lg_deliveries d ON d.workspace_id=l.workspace_id AND d.lead_id=l.id AND ${liveDelivery}
      LEFT JOIN lg_clients c ON c.workspace_id=d.workspace_id AND c.id=d.client_id WHERE ${where}),
    categorized AS (SELECT scoped.*,${registerStatus} AS desk_status FROM scoped),
    desk AS (SELECT categorized.*,${rank} AS priority,${stage} AS stage,${bucket} AS bucket FROM categorized WHERE is_test=0) `;
  // Only the duplicates register includes test submissions. KPIs and actionable queues use the non-test desk.
  const duplicateRegister=q.tab==='leads'&&q.focus==='duplicate';
  const duplicateCount="(SELECT count(*) FROM scoped WHERE matched AND (quality_status='duplicate' OR duplicate_of IS NOT NULL))";
  const filter=focusFilter[q.focus],size=q.tab==='work'?8:25;
  let listFilter='matched',order=priorityOrder;
  if(q.tab==='work')listFilter+=' AND priority<=4 AND '+filter;
  if(q.tab==='leads'){
    listFilter+=' AND '+filter;
    if(q.focus!=='cold'&&!q.search)listFilter+=' AND cold=0';
    if(duplicateRegister)order='created_at DESC,id DESC';
    if(q.focus==='cold')order='created_at ASC,id';
    order=zipOrdering('desk.desk_zip',q.zipSort)+order;
  }
  const callbackFilter=q.tab!=='callbacks'?'':q.period==='today'?callbackToday:q.period==='overdue'?"bucket='overdue'":'';
  if(q.tab==='callbacks'){listFilter+=' AND '+(callbackFilter||'bucket IS NOT NULL');order='julianday(callback_at),id';}
  if(q.tab==='pipeline')order='created_at DESC,id DESC';
  const listSource=duplicateRegister?'categorized':'desk';
  const statusArgs=q.tab==='leads'&&q.status!=='all'?[q.status]:[];
  const statusFilter=statusArgs.length?' AND desk.desk_status=?':'';
  const formMarker=q.tab==='leads'&&managerDeskStaff(a)?`,EXISTS(SELECT 1 ${submittedFormCommentFrom('desk')}) AS has_form_comment`:'';
  const select=q.tab==='calls'?
    `SELECT desk.*,${callProjection('logged')} FROM desk JOIN lg_calls logged ON logged.workspace_id=desk.workspace_id AND logged.lead_id=desk.id
      WHERE matched ORDER BY julianday(logged.occurred_at) DESC,logged.id DESC`:
    `SELECT desk.*,${callProjection('last')}${formMarker} FROM ${listSource} AS desk LEFT JOIN lg_calls last ON last.workspace_id=desk.workspace_id AND last.id=desk.last_call_id
      WHERE ${listFilter}${statusFilter} ORDER BY ${order.replace(/\bid\b/g,'desk.id').replace(/\bcreated_at\b/g,'desk.created_at')}`;
  const counts=`SELECT count(*) AS total,count(CASE WHEN matched AND ${q.search?'1':'cold=0'} THEN 1 END) AS matchAll,
    count(CASE WHEN matched AND cold=1 THEN 1 END) AS matchCold,
    count(CASE WHEN matched AND priority<=2 THEN 1 END) AS matchContact,count(CASE WHEN matched AND priority=3 THEN 1 END) AS matchHandoff,
    count(CASE WHEN matched AND partner_status IS NOT NULL THEN 1 END) AS matchPartner,
    count(CASE WHEN matched AND priority=4 THEN 1 END) AS matchFeedback,${duplicateCount} AS matchDuplicate,count(CASE WHEN priority<=4 THEN 1 END) AS work,
    count(CASE WHEN priority<=2 THEN 1 END) AS contact,count(CASE WHEN priority=3 THEN 1 END) AS handoff,
    count(CASE WHEN contactable AND confirmation_status='confirmed' THEN 1 END) AS confirmed,
    count(CASE WHEN booked_by IS NOT NULL OR (delivery_state='accepted' AND outcome IN ('appointment_scheduled','appointment_held')) THEN 1 END) AS appointments,
    count(CASE WHEN sold_at IS NOT NULL OR (delivery_state='accepted' AND outcome='sale') THEN 1 END) AS sales,
    count(CASE WHEN bucket='overdue' THEN 1 END) AS overdueCallbacks,
    count(CASE WHEN ${callbackToday} THEN 1 END) AS callbacksToday,
    count(CASE WHEN matched AND bucket IS NOT NULL THEN 1 END) AS matchCallbacks,
    count(CASE WHEN matched AND ${callbackToday} THEN 1 END) AS matchCallbacksToday,
    count(CASE WHEN matched AND bucket='overdue' THEN 1 END) AS matchOverdue,
    count(CASE WHEN matched AND bucket='overdue' AND ${callbackToday} THEN 1 END) AS matchOverdueToday,
    ${['overdue','today','upcoming'].map(k=>`count(CASE WHEN matched AND bucket='${k}'${callbackFilter?' AND '+callbackFilter:''} THEN 1 END) AS bucket_${k}`).join(',')},
    ${['new','contacting','callback','confirmed','closed'].map(k=>`count(CASE WHEN matched AND stage='${k}' THEN 1 END) AS stage_${k}`).join(',')},
    ${duplicateRegister?duplicateCount:'count(CASE WHEN '+listFilter+' THEN 1 END)'} AS listTotal FROM desk`;
  // Calculate status, cold and call counters against the same materialized
  // rows. Repeating the worklist query for each counter multiplies the cost
  // of checking contact history. Only the paginated list needs a second read.
  const callCounts=`SELECT count(CASE WHEN matched THEN 1 END) AS callTotal,
    count(CASE WHEN julianday(call.occurred_at)>=julianday(day_start) AND julianday(call.occurred_at)<julianday(day_end) THEN 1 END) AS callsToday,
    count(CASE WHEN julianday(call.occurred_at)>=julianday(day_start) AND julianday(call.occurred_at)<julianday(day_end) AND call.outcome='connected' THEN 1 END) AS connectedToday
    FROM desk JOIN lg_calls call ON call.workspace_id=desk.workspace_id AND call.lead_id=desk.id`;
  const breakdown=q.tab==='leads'?`(SELECT json_group_object(desk_status,n) FROM (
    SELECT desk_status,count(*) AS n FROM ${listSource} WHERE ${listFilter} GROUP BY desk_status))`:"'{}'";
  const summary=cte+`, totals AS (${counts}), phone AS (${callCounts})
    SELECT totals.*,phone.*,${breakdown} AS by_status FROM totals CROSS JOIN phone`;
  const [result,config]=await Promise.all([db.batch<Row>([
    db.prepare(summary).bind(...args),
    db.prepare(cte+select+' LIMIT ? OFFSET ?').bind(...args,...statusArgs,size+1,(q.page-1)*size),
  ]),catalog(db,a)]);
  await a.validate(db);
  const {by_status,...stats}=result[0].results[0],pageRows=result[1].results.slice(0,size);
  const statusCounts=Object.fromEntries(['all',...deskStatuses].map(status=>[status,0])) as StatusCounts;
  if(q.tab==='leads'){
    const grouped=JSON.parse(String(by_status)) as Record<string,number>;
    for(const key of deskStatuses){const n=grouped[key]??0;statusCounts[key]=n;statusCounts.all+=n;}
    stats.listTotal=statusCounts[q.status];
  }
  const distinct=Array.from(new Map(pageRows.map(r=>[r.id,r])).values());
  await ensureDeskNumbers(db,a.workspaceId,distinct);
  const calls=pageRows.filter(r=>r.call_id).map(r=>callDto(a,{id:r.call_id,lead_id:r.id,outcome:r.call_outcome,
    note:r.call_note,duration_seconds:r.call_duration,occurred_at:r.call_at,created_at:r.call_created,
    operator_id:r.call_operator_id,operator_name:r.call_operator_name}));
  const deliveries=distinct.filter(r=>r.delivery_id).map(r=>deliveryDto(a,{id:r.delivery_id,lead_id:r.id,client_id:r.client_id,client_name:r.client_name,state:r.delivery_state,
    outcome:r.outcome,reason:r.delivery_reason,created_at:r.delivery_created,updated_at:r.delivery_updated}));
  const leadsWithCalls=await enrichGarageCallSummaries(db,a.workspaceId,distinct.map(r=>({...leadDto(a,r),...coverage.decorate(r),deskStatus:r.desk_status,
    ...(r.partner_status?{partnerStatus:r.partner_status}:{}),...(r.has_form_comment?{hasFormComment:true}:{})})));
  return Response.json({...config,leads:leadsWithCalls,...(q.tab==='leads'?{statusCounts}:{}),calls,deliveries,events:[],
    report:{totals:{},byProject:[],byTeam:[],bySource:[],byClient:[],rejectionReasons:[]},
    stats,total:q.tab==='calls'?stats.callTotal:stats.listTotal,page:q.page,pageSize:size,more:result[1].results.length>size,observedAt:now.toISOString()},{headers:privateHeaders});
}
