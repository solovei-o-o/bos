import {manualContactSql} from './manual-contact.ts';
import {z} from 'zod';
import type {ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';
import {currentDirectionGoal} from './company-direction.ts';
import {launchGoalId} from './core-onboarding.ts';
import {operatingPlanId} from './core-budget.ts';

type Actor=ResolvedSiteActor;
type Kind='callback'|'blocked'|'overdue'|'onboarding'|'budget_draft'|'budget_review';
type Status='planned'|'active'|'blocked'|'done';
export type SymbioticAction={
  id:string;kind:Kind;assignee:string;nodeId:string;title:string;
  sourceHref:string;taskHref:string;sourceDue:string;openedAt:string;clearedAt:string|null;
  status:Status;revision:number;progress:string;advice:string|null;advisedAt:string|null;
  sourceRevision:number|null;sourceProgress:string;
};
type Row=Omit<SymbioticAction,'sourceHref'|'taskHref'> & {sourceId:string;sourceDate:string;taskDate:string};
const settings=z.object({enabled:z.boolean(),revision:z.number().int().nonnegative()}).strict();
const advisory=z.object({id:z.string().regex(/^dot-followup-[0-9a-f]{32}$/),revision:z.number().int().positive(),
  sourceRevision:z.number().int().positive().optional(),brief:z.string().trim().min(4).max(600).regex(/^[^\u0000-\u0008\u000b-\u001f\u007f]+$/)}).strict();
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('run')}).strict(),settings.extend({action:z.literal('settings')}),advisory.extend({action:z.literal('advise')}),
]);
const kyivDay=(date:Date)=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Kyiv'}).format(date);
function owner(a:Actor){
  if(a.appRole!=='owner')throw new RequestDenied(403,'symbiotic_owner','Owner access required.');
}
function planner(id:string,node:string,day:string){
  return '/core?'+new URLSearchParams({tab:'planning',node,entry:id,day,via:'inbox'});
}
function dto(row:Row):SymbioticAction{
  const {sourceId,sourceDate,taskDate,...item}=row;
  let sourceHref;
  switch(item.kind){
    case 'callback': sourceHref='/manager?'+new URLSearchParams({view:'callbacks',lead:sourceId});break;
    case 'onboarding': sourceHref='/core?tab=onboarding';break;
    case 'budget_draft':case 'budget_review': sourceHref='/core?'+new URLSearchParams({tab:'budget',plan:operatingPlanId});break;
    default: sourceHref=planner(sourceId,item.nodeId,sourceDate);
  }
  return {...item,sourceHref,taskHref:planner(item.id,item.nodeId,taskDate)};
}
// Both discovering a condition and validating a personal source link use the same live assignment and access predicates.
const signals=`WITH ctx(w,day,at) AS (SELECT ?,?,?),
  launch AS (SELECT g.* FROM lg_core_goals g JOIN ctx ON ctx.w=g.workspace_id
    WHERE g.id='${launchGoalId}' AND g.stage='active' AND g.node_id='core'),
  budget AS (SELECT v.plan_id,v.status,v.version,v.actor_id FROM lg_core_budget_versions v
    JOIN launch ON launch.workspace_id=v.workspace_id WHERE v.plan_id='${operatingPlanId}' ORDER BY v.version DESC LIMIT 1),
  signals(kind,source_id,source_due,assignee_id,node_id,source_revision) AS (
    SELECT 'callback',l.id,l.callback_at,m.id,coalesce(map.node_id,'core'),l.revision
    FROM lg_leads l JOIN ctx ON l.workspace_id=ctx.w
    JOIN lg_members m ON m.workspace_id=l.workspace_id AND m.user_id=l.operator_id AND m.app_role IN ('manager','desk_supervisor') AND m.status='active'
    JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id AND p.active=1
    LEFT JOIN lg_core_node_projects map ON map.workspace_id=l.workspace_id AND map.project_id=l.project_id
    WHERE l.is_test=0 AND ${manualContactSql('l')} AND l.confirmation_status='callback'
      AND julianday(l.callback_at)<=julianday(ctx.at,'-30 minutes')
      AND NOT EXISTS(SELECT 1 FROM lg_calls logged WHERE logged.workspace_id=l.workspace_id AND logged.lead_id=l.id
        AND logged.outcome='connected' AND julianday(logged.occurred_at) BETWEEN julianday(l.callback_at) AND julianday(ctx.at))
      AND EXISTS(SELECT 1 FROM json_each(m.project_ids_json) g WHERE g.value=l.project_id)
      AND EXISTS(SELECT 1 FROM lg_operator_grants og WHERE og.workspace_id=l.workspace_id AND og.project_id=l.project_id AND og.user_id=m.user_id AND og.active=1)
    UNION ALL
    SELECT CASE WHEN e.status='blocked' THEN 'blocked' ELSE 'overdue' END,e.id,e.end_date,e.assignee_id,e.node_id,e.revision
    FROM lg_core_plan_entries e JOIN ctx ON ctx.w=e.workspace_id
    JOIN lg_core_nodes n ON n.workspace_id=e.workspace_id AND n.id=e.node_id
    LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.id=e.assignee_id
    WHERE e.kind='task' AND e.status IN ('planned','active','blocked') AND (e.status='blocked' OR e.end_date<ctx.day)
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases generated WHERE generated.id=e.id)
      AND (e.goal_id IS NULL OR EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=e.workspace_id AND g.id=e.goal_id AND g.stage='active'))
      AND (e.assignee_id='@owner' OR (m.status='active' AND
        (m.app_role IN ('admin','tech','finance') OR NOT EXISTS(SELECT 1 FROM lg_core_node_projects p WHERE p.workspace_id=e.workspace_id AND p.node_id=e.node_id)
          OR EXISTS(SELECT 1 FROM lg_core_node_projects p JOIN json_each(m.project_ids_json) g ON g.value=p.project_id WHERE p.workspace_id=e.workspace_id AND p.node_id=e.node_id))))
    UNION ALL
    SELECT 'onboarding',g.content_revision||'/'||r.scope_key,'',r.principal_id,'core',2*g.revision+r.role_read
      FROM launch g JOIN lg_core_onboarding_roster r ON r.workspace_id=g.workspace_id
      LEFT JOIN lg_members m ON m.workspace_id=r.workspace_id AND m.id=r.principal_id
      WHERE r.member_state='active' AND r.ready=0 AND (r.principal_id='@owner' OR m.user_id IS NOT NULL)
    UNION ALL
    SELECT CASE b.status WHEN 'draft' THEN 'budget_draft' ELSE 'budget_review' END,b.plan_id,'',
      CASE WHEN b.status='draft' THEN coalesce(m.id,'@owner') ELSE '@owner' END,'core',b.version
      FROM budget b JOIN ctx ON 1 LEFT JOIN lg_members m ON m.workspace_id=ctx.w AND m.user_id=b.actor_id
        AND m.app_role='finance' AND m.status='active' WHERE b.status IN ('draft','submitted')
  )`;
const matches=`s.kind=c.kind AND s.source_id=c.source_id AND s.source_due=c.source_due AND s.node_id=c.node_id AND s.assignee_id=c.assignee_id`;
const projection=`SELECT c.id,c.kind,c.node_id nodeId,CASE WHEN c.assignee_id='@owner' THEN 'Owner' ELSE coalesce(m.name,'Former team member') END assignee,c.source_id sourceId,c.source_due sourceDue,
  CASE c.kind WHEN 'callback' THEN 'Callback' WHEN 'onboarding' THEN 'Complete onboarding'
    WHEN 'budget_draft' THEN 'Prepare the operating budget' WHEN 'budget_review' THEN 'Review the operating budget'
    ELSE coalesce(e.title,'Planning task') END title,
  CASE WHEN c.kind='onboarding' THEN 2*g.revision+roster.role_read WHEN c.kind IN ('budget_draft','budget_review')
    THEN (SELECT max(b.version) FROM lg_core_budget_versions b WHERE b.workspace_id=c.workspace_id AND b.plan_id=c.source_id)
    ELSE coalesce(e.revision,lead.revision) END sourceRevision,substr(coalesce(e.progress,''),1,600) sourceProgress,
  CASE WHEN instr(t.body,adv.brief)>0 THEN adv.brief END advice,CASE WHEN instr(t.body,adv.brief)>0 THEN adv.issued_at END advisedAt,
  coalesce(e.end_date,c.source_due) sourceDate,t.end_date taskDate,t.status,t.revision,t.progress,c.opened_at openedAt,c.cleared_at clearedAt
  FROM lg_symbiotic_cases c JOIN lg_core_plan_entries t ON t.workspace_id=c.workspace_id AND t.id=c.id
  LEFT JOIN lg_symbiotic_advice adv ON adv.workspace_id=c.workspace_id AND adv.case_id=c.id
  LEFT JOIN lg_leads lead ON lead.workspace_id=c.workspace_id AND lead.id=c.source_id AND c.kind='callback'
  LEFT JOIN lg_members m ON m.workspace_id=c.workspace_id AND m.id=c.assignee_id
  LEFT JOIN lg_core_goals g ON c.kind='onboarding' AND g.workspace_id=c.workspace_id AND g.id='${launchGoalId}'
  LEFT JOIN lg_core_onboarding_roster roster ON c.kind='onboarding' AND roster.workspace_id=c.workspace_id AND roster.principal_id=c.assignee_id
  LEFT JOIN lg_core_plan_entries e ON e.workspace_id=c.workspace_id AND e.id=c.source_id AND c.kind IN ('overdue','blocked')`;
function context(w:string,now=new Date()):[string,string,string]{return [w,kyivDay(now),now.toISOString()];}

export async function readSymbiotic(db:D1Database,a:Actor){
  owner(a);await a.validate(db);
  const [config,recent,total,waiting,adviceQueue]=await db.batch([
    db.prepare('SELECT enabled,revision,last_run_at lastRunAt FROM lg_symbiotic_control WHERE workspace_id=?').bind(a.workspaceId),
    db.prepare(projection+' WHERE c.workspace_id=? ORDER BY c.opened_at DESC,c.id DESC LIMIT 20').bind(a.workspaceId),
    db.prepare('SELECT count(*) n FROM lg_symbiotic_cases WHERE workspace_id=? AND cleared_at IS NULL').bind(a.workspaceId),
    db.prepare(signals+` SELECT count(*) n FROM signals s CROSS JOIN ctx WHERE NOT EXISTS
      (SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=ctx.w AND c.cleared_at IS NULL AND ${matches})`).bind(...context(a.workspaceId)),
    db.prepare(signals+' '+projection+` WHERE c.workspace_id=? AND c.cleared_at IS NULL AND adv.case_id IS NULL
      AND t.status='planned' AND t.revision=1 AND t.mutation_id=t.id AND t.assignee_id=c.assignee_id AND t.node_id=c.node_id
      AND EXISTS(SELECT 1 FROM lg_symbiotic_control k WHERE k.workspace_id=c.workspace_id AND k.enabled=1)
      AND EXISTS(SELECT 1 FROM signals s WHERE ${matches}) ORDER BY c.opened_at,c.id LIMIT 24`).bind(...context(a.workspaceId),a.workspaceId),
  ]);
  await a.validate(db);
  const control=config.results[0] as {enabled:number;revision:number;lastRunAt:string|null}|undefined;
  return {enabled:control?.enabled!==0,revision:control?.revision??0,lastRunAt:control?.lastRunAt??null,
    active:Number((total.results[0] as {n:number}).n),waiting:Number((waiting.results[0] as {n:number}).n),recent:(recent.results as Row[]).map(dto),adviceQueue:(adviceQueue.results as Row[]).map(dto)};
}
const mineCondition=`c.workspace_id=? AND c.assignee_id=? AND t.assignee_id=c.assignee_id AND c.cleared_at IS NULL AND t.status<>'done'
  AND EXISTS(SELECT 1 FROM signals s WHERE ${matches})`;
export async function readSymbioticMine(db:D1Database,a:Actor){
  await a.validate(db);
  const rows=await db.prepare(signals+' '+projection+' WHERE '+mineCondition+' ORDER BY c.opened_at,c.id LIMIT 20')
    .bind(...context(a.workspaceId),a.workspaceId,a.appRole==='owner'?'@owner':a.membershipId??'').all<Row>();
  await a.validate(db);return {items:rows.results.map(dto)};
}
export async function setSymbiotic(db:D1Database,a:Actor,raw:unknown){
  owner(a);await a.validate(db);
  const p=settings.safeParse(raw);
  if(!p.success)throw new RequestDenied(422,'symbiotic_input','Check the setting and revision.');
  const {enabled,revision}=p.data;
  const [,written]=await db.batch([
    db.prepare('INSERT OR IGNORE INTO lg_symbiotic_control(workspace_id) VALUES(?)').bind(a.workspaceId),
    db.prepare('UPDATE lg_symbiotic_control SET enabled=?,revision=revision+1 WHERE workspace_id=? AND revision=?')
      .bind(Number(enabled),a.workspaceId,revision),
  ]);
  const current=await readSymbiotic(db,a);
  if(!written.meta.changes && !(current.revision===revision+1 && current.enabled===enabled))
    throw new RequestDenied(409,'symbiotic_changed','Settings changed. Reload the current settings.');
  return current;
}

const signalPriority=(alias:'c'|'s')=>`CASE ${alias}.kind WHEN 'callback' THEN 0 WHEN 'blocked' THEN 1
  WHEN 'budget_review' THEN 2 WHEN 'overdue' THEN 3 WHEN 'onboarding' THEN 4 ELSE 5 END`;

const assignmentTitles=`CASE c.kind WHEN 'callback' THEN 'Dot · Follow up on a missed callback'
  WHEN 'onboarding' THEN 'Dot · Complete onboarding'
  WHEN 'budget_draft' THEN 'Dot · Prepare the operating budget' WHEN 'budget_review' THEN 'Dot · Review the operating budget'
  WHEN 'blocked' THEN 'Dot · Resolve a blocker' ELSE 'Dot · Recover an overdue task' END`;
const assignmentBody=`CASE c.kind WHEN 'callback' THEN 'A promised callback is at least 30 minutes overdue. Review the lead and log the outcome or agree a new time.'
  WHEN 'onboarding' THEN 'Open onboarding, review your role and the current launch objective, and record your own acknowledgements.'
  WHEN 'budget_draft' THEN 'Open the operating plan, check its assumptions and prepare it for owner review.'
  WHEN 'budget_review' THEN 'Open the submitted operating plan and record your decision in the budget workspace.'
  WHEN 'blocked' THEN 'The source task is marked blocked. Identify the dependency, request the missing decision and record the next step.'
  ELSE 'The source task is past its due date. Record what remains, the next action and a realistic date.' END`;

// A single D1 batch owns the full observation, so concurrent runs cannot create two assignments or lose a feed event.
export async function runSymbiotic(db:D1Database,a:Actor){
  owner(a);await a.validate(db);
  const [w,day,at]=context(a.workspaceId),run=crypto.randomUUID();
  const enabled='EXISTS(SELECT 1 FROM lg_symbiotic_control k WHERE k.workspace_id=c.workspace_id AND k.enabled=1 AND (k.last_run_at IS NULL OR k.last_run_at<=(SELECT at FROM ctx)))';
  const results=await db.batch([
    db.prepare('INSERT OR IGNORE INTO lg_symbiotic_control(workspace_id) VALUES(?)').bind(w),
    db.prepare(signals+` UPDATE lg_symbiotic_cases AS c SET cleared_at=?,cleared_run=?
      WHERE c.workspace_id=? AND c.cleared_at IS NULL AND ${enabled} AND NOT EXISTS(SELECT 1 FROM signals s WHERE ${matches})`)
      .bind(w,day,at,at,run,w),
    db.prepare(`UPDATE lg_core_plan_entries AS t SET status='done',updated_at=?,revision=revision+1,mutation_id=?,
      progress=CASE WHEN progress='' THEN 'Dot closed this follow-up. The original condition is no longer present.' ELSE progress END
      WHERE t.workspace_id=? AND t.status<>'done' AND EXISTS(SELECT 1 FROM lg_symbiotic_cases c
        WHERE c.workspace_id=t.workspace_id AND c.id=t.id AND c.cleared_run=? AND c.assignee_id=t.assignee_id)`).bind(at,run,w,run),
    db.prepare(signals+`, candidates AS (
      SELECT s.*,row_number() OVER(PARTITION BY s.assignee_id ORDER BY ${signalPriority('s')},s.source_due,s.source_id) rank,
        (SELECT count(*) FROM lg_symbiotic_cases c WHERE c.workspace_id=ctx.w AND c.assignee_id=s.assignee_id AND c.opened_day=ctx.day) today_count,
        (SELECT count(*) FROM lg_symbiotic_cases c JOIN lg_core_plan_entries t ON t.id=c.id
          WHERE c.workspace_id=ctx.w AND c.assignee_id=s.assignee_id AND c.cleared_at IS NULL AND t.status<>'done') open_count
      FROM signals s CROSS JOIN ctx WHERE NOT EXISTS
        (SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=ctx.w AND c.cleared_at IS NULL AND ${matches}))
      INSERT INTO lg_symbiotic_cases(id,workspace_id,kind,source_id,source_due,assignee_id,node_id,opened_day,opened_at,opened_run)
      SELECT 'dot-followup-'||lower(hex(randomblob(16))),ctx.w,c.kind,c.source_id,c.source_due,c.assignee_id,c.node_id,ctx.day,ctx.at,?
      FROM candidates c CROSS JOIN ctx JOIN lg_symbiotic_control k ON k.workspace_id=ctx.w AND k.enabled=1 AND (k.last_run_at IS NULL OR k.last_run_at<=ctx.at)
      WHERE c.rank<=2-max(c.today_count,c.open_count) ORDER BY c.rank,${signalPriority('c')},c.source_due,c.assignee_id,c.source_id
      LIMIT (SELECT max(0,24-count(*)) FROM lg_symbiotic_cases c CROSS JOIN ctx WHERE c.workspace_id=ctx.w AND c.opened_day=ctx.day)`)
      .bind(w,day,at,run),
    db.prepare(`INSERT INTO lg_core_plan_entries(id,workspace_id,node_id,kind,title,body,start_date,end_date,assignee_id,status,goal_id,progress,revision,mutation_id,created_at,updated_at)
      SELECT c.id,c.workspace_id,c.node_id,'task',${assignmentTitles},${assignmentBody},c.opened_day,c.opened_day,c.assignee_id,'planned',
        CASE WHEN c.kind IN ('onboarding','budget_draft','budget_review') THEN '${launchGoalId}' ELSE
        coalesce((SELECT g.id FROM lg_core_plan_entries src JOIN lg_core_goals g ON g.workspace_id=src.workspace_id AND g.id=src.goal_id AND g.stage='active'
          WHERE src.workspace_id=c.workspace_id AND src.id=c.source_id AND c.kind IN ('blocked','overdue')),
          (SELECT g.id FROM lg_core_goals g WHERE g.workspace_id=c.workspace_id AND ${currentDirectionGoal})) END,
        '',1,c.id,c.opened_at,c.opened_at FROM lg_symbiotic_cases c WHERE c.workspace_id=? AND c.opened_run=?`).bind(w,run),
    db.prepare(`INSERT INTO lg_core_plan_changes(id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at)
      SELECT c.id||'/'||CASE WHEN c.opened_run=? THEN 'open' ELSE 'clear' END,c.workspace_id,'@dot.supervision',
       c.id||'/'||CASE WHEN c.opened_run=? THEN 'open' ELSE 'clear' END,?,c.node_id,c.id,
       CASE WHEN c.opened_run=? THEN 'create_entry' ELSE 'update_task' END,t.title,?
      FROM lg_symbiotic_cases c JOIN lg_core_plan_entries t ON t.id=c.id AND t.workspace_id=c.workspace_id
      WHERE c.workspace_id=? AND (c.opened_run=? OR c.cleared_run=?)`).bind(run,run,run,run,at,w,run,run),
    db.prepare('UPDATE lg_symbiotic_control SET last_run_at=max(coalesce(last_run_at,?),?) WHERE workspace_id=? AND enabled=1').bind(at,at,w),
  ]);
  return {...await readSymbiotic(db,a),created:results[3].meta.changes,cleared:results[1].meta.changes};
}

export async function adviseSymbiotic(db:D1Database,a:Actor,raw:unknown){
  owner(a);await a.validate(db);
  const parsed=advisory.safeParse(raw);
  if(!parsed.success)throw new RequestDenied(422,'symbiotic_advice_input','Check the task, version and brief.');
  const {id,revision,sourceRevision,brief}=parsed.data;
  const [w,day,at]=context(a.workspaceId),stamp=crypto.randomUUID();
  // Only Dot's untouched, still-applicable task can receive this one recommendation.
  // The receipt, task update and inbox/feed event commit together.
  const result=await db.batch([
    db.prepare(signals+` INSERT INTO lg_symbiotic_advice(case_id,workspace_id,brief,base_revision,actor_id,issued_at)
      SELECT c.id,c.workspace_id,?,?,?,? FROM lg_symbiotic_cases c JOIN ctx ON ctx.w=c.workspace_id
      JOIN lg_symbiotic_control policy ON policy.workspace_id=c.workspace_id AND policy.enabled=1
      JOIN lg_core_plan_entries t ON t.workspace_id=c.workspace_id AND t.id=c.id
      WHERE c.id=? AND c.cleared_at IS NULL AND t.assignee_id=c.assignee_id AND t.node_id=c.node_id
        AND t.status='planned' AND t.revision=1 AND t.revision=? AND t.mutation_id=t.id
        AND EXISTS(SELECT 1 FROM signals s WHERE ${matches} AND (? IS NULL OR s.source_revision=?))
      ON CONFLICT(case_id) DO NOTHING`).bind(w,day,at,brief,revision,a.userId,at,id,revision,sourceRevision??null,sourceRevision??null),
    db.prepare(`UPDATE lg_core_plan_entries SET body=body||char(10)||char(10)||'Dot · '||?,revision=revision+1,
      updated_at=?,mutation_id=? WHERE workspace_id=? AND id=? AND revision=1 AND revision=? AND mutation_id=id
      AND EXISTS(SELECT 1 FROM lg_symbiotic_advice adv WHERE adv.case_id=lg_core_plan_entries.id
        AND adv.workspace_id=lg_core_plan_entries.workspace_id AND adv.base_revision=? AND adv.brief=?)`)
      .bind(brief,at,stamp,w,id,revision,revision,brief),
    db.prepare(`INSERT INTO lg_core_plan_changes(id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at)
      SELECT ?,workspace_id,'@dot.supervision',id||'/advice',?,node_id,id,'update_task',title,updated_at
      FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?`).bind(stamp,stamp,w,id,stamp),
    db.prepare('SELECT brief,base_revision baseRevision,issued_at advisedAt FROM lg_symbiotic_advice WHERE workspace_id=? AND case_id=?').bind(w,id),
  ]);
  await a.validate(db);
  const receipt=result[3].results[0] as {brief:string;baseRevision:number;advisedAt:string}|undefined;
  if(!receipt || receipt.brief!==brief || receipt.baseRevision!==revision)
    throw new RequestDenied(409,'symbiotic_advice_changed','The task, source or monitoring settings changed. Read the current assignment.');
  return {id,revision:receipt.baseRevision+1,brief:receipt.brief,advisedAt:receipt.advisedAt,replayed:result[0].meta.changes===0};
}

async function openSource(db:D1Database,a:Actor,id:string){
  await a.validate(db);
  const isOwner=a.appRole==='owner';
  const stmt=isOwner?db.prepare(projection+' WHERE c.workspace_id=? AND c.id=?').bind(a.workspaceId,id)
    :db.prepare(signals+' '+projection+' WHERE '+mineCondition+' AND c.id=?').bind(...context(a.workspaceId),a.workspaceId,a.membershipId??'',id);
  const row=await stmt.first<Row>();
  await a.validate(db);
  if(!row)throw new RequestDenied(404,'symbiotic_missing','This work item is unavailable.');
  return new Response(null,{status:303,headers:{Location:dto(row).sourceHref}});
}
export async function handleSymbiotic(req:Request,db:D1Database,a:Actor){
  const path=new URL(req.url).pathname;
  if(path==='/api/core/symbiotic/mine'&&req.method==='GET')return Response.json(await readSymbioticMine(db,a));
  const source=/^\/api\/core\/symbiotic\/source\/(dot-followup-[0-9a-f]{32})$/.exec(path);
  if(source&&req.method==='GET')return openSource(db,a,source[1]);
  if(path!=='/api/core/symbiotic')return null;
  if(req.method==='GET')return Response.json(await readSymbiotic(db,a));
  if(req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
  const input=action.safeParse(await req.json().catch(()=>null));
  if(!input.success)throw new RequestDenied(422,'symbiotic_input','Check the requested monitor action.');
  const p=input.data;
  if(p.action==='advise'){
    const {id,revision,sourceRevision,brief}=p;
    return Response.json(await adviseSymbiotic(db,a,{id,revision,sourceRevision,brief}));
  }
  return Response.json(p.action==='run'?await runSymbiotic(db,a):await setSymbiotic(db,a,{enabled:p.enabled,revision:p.revision}));
}
