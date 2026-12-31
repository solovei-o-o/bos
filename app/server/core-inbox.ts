import { utcDateTime } from './date-time.ts';
import {manualContactSql} from './manual-contact.ts';
import {aduWorkerOrderSql} from './adu-partner-handoff.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';
import {launchGoalId} from './core-onboarding.ts';

type Actor=ResolvedSiteActor;
type Param=string|number|null;
const kinds=['callback','job','task','budget','onboarding'] as const;
type Kind=typeof kinds[number];
type Row={kind:Kind;id:string;revision:string;title:string;stage:string;due:string|null;node:string|null;wakeAt:string|null};
const options=z.object({lane:z.enum(['active','snoozed']).default('active'),page:z.coerce.number().int().min(1).max(10000).default(1)}).strict();
const key=z.string().min(1).max(200);
const mutation=z.object({kind:z.enum(kinds),id:key,revision:key,previous:utcDateTime.nullable(),wakeAt:utcDateTime.nullable()}).strict();
const parse=<T>(result:z.ZodSafeParseResult<T>)=>{
  if(!result.success)throw new RequestDenied(422,'inbox_input','Check the inbox item or reminder time.');
  return result.data;
};
const day=(time:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(time);

// Re-readable live work rather than copies of leads, appointments or financial records.
// Every branch enforces current assignment and scope. The same CTE fences snooze writes.
function work(a:Actor,now:Date) {
  const selections:string[]=[],values:Param[]=[];
  const add=(sql:string,...params:Param[])=>{selections.push(sql);values.push(...params);};
  const w=a.workspaceId,self=a.appRole==='owner'?'@owner':a.membershipId!,grants=JSON.stringify(a.projectIds);
  add(`SELECT 'onboarding',r.principal_id,printf('%d/%d/%d',g.content_revision,r.role_read,?), '',
    CASE WHEN r.role_read=1 THEN 'goal' ELSE 'role' END,NULL,NULL,3
    FROM lg_core_onboarding_roster r JOIN lg_core_goals g ON g.workspace_id=r.workspace_id AND g.id=?
    WHERE r.workspace_id=? AND r.principal_id=? AND r.member_state='active' AND r.ready=0 AND g.stage='active'`,
    a.membershipRevision??0,launchGoalId,w,self);
  const grantedNode=`NOT EXISTS(SELECT 1 FROM lg_core_node_projects map WHERE map.workspace_id=e.workspace_id AND map.node_id=e.node_id)
    OR EXISTS(SELECT 1 FROM lg_core_node_projects map JOIN json_each(?) grant_row ON grant_row.value=map.project_id
      WHERE map.workspace_id=e.workspace_id AND map.node_id=e.node_id)`;
  const projectsScoped=['manager','sales_head','worker','buying_head','affiliate','affiliate_manager'].includes(a.appRole);
  add(`SELECT 'task',e.id,cast(e.revision AS text),e.title,e.status,e.end_date,e.node_id,
    CASE WHEN e.status='blocked' THEN 0 ELSE 2 END FROM lg_core_plan_entries e
    JOIN lg_core_nodes n ON n.id=e.node_id AND n.workspace_id=e.workspace_id
    WHERE e.workspace_id=? AND e.kind='task' AND e.assignee_id=? AND e.status<>'done'
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.id=e.id AND c.workspace_id=e.workspace_id
        AND c.assignee_id=e.assignee_id AND c.kind IN ('onboarding','budget_draft','budget_review'))
      AND (e.status='blocked' OR e.end_date<=?) ${projectsScoped?`AND (e.node_id='core' OR ${grantedNode})`:''}`,
    w,self,day(now),...(projectsScoped?[grants]:[]));
  if(['manager','owner','admin'].includes(a.appRole)){
    add(`SELECT 'callback',l.id,cast(l.revision AS text),trim(coalesce(l.first_name,'')||' '||coalesce(l.last_name,'')), 'callback',l.callback_at,l.project_id,0
      FROM lg_leads l WHERE l.workspace_id=? AND l.operator_id=? AND l.is_test=0 AND ${manualContactSql('l')}
        AND l.confirmation_status='callback' AND julianday(l.callback_at)<=julianday(?)
        ${a.appRole==='manager'?'AND l.project_id IN (SELECT value FROM json_each(?))':''}`,
      w,a.userId,now.toISOString(),...(a.appRole==='manager'?[grants]:[]));
  }
  if(a.appRole==='worker'){
    add(`SELECT 'job',j.id,cast(j.revision AS text),j.title,j.status,NULL,j.project_id,2 FROM lg_field_jobs j
      JOIN lg_leads l ON l.workspace_id=j.workspace_id AND l.id=j.lead_id AND l.project_id=j.project_id
      WHERE j.workspace_id=? AND j.worker_member_id=? AND j.project_id IN (SELECT value FROM json_each(?))
        AND l.is_test=0 AND ${manualContactSql('l')} AND ${aduWorkerOrderSql('j')} AND j.status IN ('assigned','in_progress')`,w,self,grants);
  }
  if(a.appRole==='owner'||a.appRole==='finance'){
    add(`SELECT 'budget',v.plan_id,cast(v.version AS text),v.title,v.status,NULL,NULL,CASE WHEN v.status='submitted' THEN 1 ELSE 4 END
      FROM lg_core_budget_versions v WHERE v.workspace_id=? AND v.status IN (${a.appRole==='owner'?"'draft','submitted'":"'draft'"})
        AND NOT EXISTS(SELECT 1 FROM lg_core_budget_versions later WHERE later.workspace_id=v.workspace_id
          AND later.plan_id=v.plan_id AND later.version>v.version)`,w);
  }
  return {sql:'WITH work(kind,id,revision,title,stage,due,node,priority) AS ('+selections.join(' UNION ALL ')+')',values};
}
function link(item:Row){
  const enc=encodeURIComponent;
  switch(item.kind){
    case 'callback':return '/manager?view=leads&lead='+enc(item.id);
    case 'job':return '/operations?tab=jobs&job='+enc(item.id);
    case 'task':return '/core?'+new URLSearchParams({tab:'planning',node:item.node!,entry:item.id,day:item.due!,via:'inbox'});
    case 'budget':return '/core?tab=budget&plan='+enc(item.id);
    case 'onboarding':return '/core?tab=onboarding';
  }
}
export async function readWorkInbox(db:D1Database,a:Actor,args:unknown={}){
  const {lane,page}=parse(options.safeParse(args));
  await a.validate(db);
  const now=new Date(),source=work(a,now),perPage=20;
  const joined=source.sql+`, visible AS (SELECT w.*,NULLIF(s.wake_at,'') AS wakeAt,
    CASE WHEN s.wake_at>? THEN 'snoozed' ELSE 'active' END AS lane FROM work w
    LEFT JOIN lg_core_inbox_snoozes s ON s.workspace_id=? AND s.user_id=? AND s.kind=w.kind
      AND s.entity_id=w.id AND s.revision=w.revision)`;
  const params=[...source.values,now.toISOString(),a.workspaceId,a.userId];
  const [counts,rows]=await db.batch([
    db.prepare(joined+" SELECT count(CASE WHEN lane='active' THEN 1 END) AS active,count(CASE WHEN lane='snoozed' THEN 1 END) AS snoozed FROM visible").bind(...params),
    db.prepare(joined+` SELECT kind,id,revision,title,stage,due,node,wakeAt FROM visible WHERE lane=?
      ORDER BY CASE WHEN lane='snoozed' THEN wakeAt END,priority,julianday(due),title,kind,id LIMIT ? OFFSET ?`).bind(...params,lane,perPage,(page-1)*perPage),
  ]);
  await a.validate(db);
  const totals=counts.results[0] as {active:number;snoozed:number};
  return {observedAt:now.toISOString(),lane,page,counts:totals,more:totals[lane]>page*perPage,
    items:(rows.results as Row[]).map(row=>({...row,href:link(row)}))};
}
export async function snoozeInboxItem(db:D1Database,a:Actor,input:unknown){
  const p=parse(mutation.safeParse(input));
  await a.validate(db);
  const now=new Date(),wake=p.wakeAt?new Date(p.wakeAt).toISOString():'';
  if(wake&&Date.parse(wake)>now.getTime()+65*60_000)throw new RequestDenied(422,'inbox_time','Choose a time within the next hour.');
  const source=work(a,now),fence=membershipFence(a);
  const written=await db.prepare(source.sql+` INSERT INTO lg_core_inbox_snoozes(workspace_id,user_id,kind,entity_id,revision,wake_at,updated_at)
    SELECT ?,?,w.kind,w.id,w.revision,?,? FROM work w WHERE w.kind=? AND w.id=? AND w.revision=? AND ${fence.sql}
      AND (COALESCE((SELECT s.wake_at FROM lg_core_inbox_snoozes s WHERE s.workspace_id=? AND s.user_id=?
        AND s.kind=w.kind AND s.entity_id=w.id AND s.revision=w.revision),'') IN (?,?))
    ON CONFLICT(workspace_id,user_id,kind,entity_id) DO UPDATE SET revision=excluded.revision,wake_at=excluded.wake_at,updated_at=excluded.updated_at`)
    .bind(...source.values,a.workspaceId,a.userId,wake,now.toISOString(),p.kind,p.id,p.revision,...fence.values,a.workspaceId,a.userId,p.previous??'',wake).run();
  await a.validate(db);
  if(!written.meta.changes)throw new RequestDenied(409,'inbox_changed','This item or reminder changed. Refresh the inbox.');
  return {wakeAt:wake||null};
}
export async function handleCoreInbox(req:Request,db:D1Database,a:Actor){
  const url=new URL(req.url);
  if(url.pathname==='/api/core/inbox/next'){
    if(req.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
    const inbox=await readWorkInbox(db,a);
    // Resolve at click time, because the previously displayed work can be completed or reassigned.
    return new Response(null,{status:303,headers:{Location:inbox.items[0]?.href??'/core?tab=inbox'}});
  }
  if(url.pathname!=='/api/core/inbox')return null;
  if(req.method==='GET')return Response.json(await readWorkInbox(db,a,Object.fromEntries(url.searchParams)));
  if(req.method==='POST'){
    const input=await req.json().catch(()=>null);
    return Response.json(await snoozeInboxItem(db,a,input));
  }
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
