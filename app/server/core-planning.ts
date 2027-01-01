import {attachFlow,flowFence,type FlowWrite} from './flow-record.ts'
import {parser} from './parse-input.ts'
import {query, all, type Param} from './bindings.ts'
import {calendarDate as day} from './calendar-date.ts';
import {receiptDigest as digest} from './fingerprint.ts';
import {buyingLead} from '../lib/team-roles.ts';
import {cardPatch,cardMutation} from './work-cards.ts';
import { z } from 'zod';
import {creditShift,joinGrade,recordGrade,scoreColumns,weightSchema} from './team/scores.ts';
import type {Score} from '../lib/workday.ts';
import {recordAccess,taskReference} from './team/record-link.ts';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { visibleGoalNodes, appliesToTaskNode } from './core-goal-scope.ts';
import { RequestDenied } from './identity.ts';
import { configuredLists, clickUpPlanningId, clickUpPlanningTitle, readClickUpDetails, readClickUpTask, readClickUpTasks } from './clickup.ts';

type Actor = ResolvedSiteActor;
type PlanningReader = Pick<Actor,'workspaceId'|'membershipId'|'projectIds'|'appRole'> & Partial<Pick<Actor,'membershipRole'|'capabilities'>>;
type Node = { id: string; parentId: string | null; title: string };
type Project = { id: string; name: string; nodeId: string | null };
type Recipient = { id: string; name: string; projectIds: string[]; appRole: string };
type Entry = Score & { id: string; nodeId: string; kind: 'task'|'sprint'|'report'; title: string; body: string; startDate: string; endDate: string;
  launchFollowup:boolean|number; goalId:string|null; goalTitle:string|null; goalStage:string|null; sprintId: string | null; assigneeId: string; assignee: string; status: string; progress: string; revision: number };
const execRole = (a: Pick<Actor,'appRole'>) => a.appRole === 'owner' || a.appRole === 'admin';
const self = (a: Pick<Actor,'appRole'|'membershipId'>) => a.appRole === 'owner' ? '@owner' : a.membershipId ?? '';
const scopedProjects = new Set(['manager','worker','sales_head','affiliate_manager','affiliate','buying_head']);
const invalid = () => new RequestDenied(422, 'plan_input_invalid', 'Проверьте даты, параметры и доступ к выбранному узлу.');
const unavailable = () => new RequestDenied(404, 'plan_unavailable', 'Запись недоступна.');
const forbidden = () => new RequestDenied(403, 'plan_forbidden', 'Для этой операции нужны права руководителя.');
const conflict = () => new RequestDenied(409, 'plan_conflict', 'Данные изменились. Обновите страницу.');
const key = z.string().trim().min(1).max(160);
const small = z.string().trim().min(1).max(160).regex(/^[^\u0000-\u001f\u007f]+$/);
const body = z.string().trim().max(3000).regex(/^[^\u0000-\u0008\u000b-\u001f\u007f]*$/);
const actions = z.discriminatedUnion('action', [
  z.object({action:z.literal('create_node'),requestId:key,parentId:key,title:small}).strict(),
  z.object({action:z.literal('link_project'),requestId:key,nodeId:key,projectId:key,previousNodeId:key.nullable()}).strict(),
  z.object({action:z.literal('create_entry'),requestId:key,nodeId:key,kind:z.enum(['task','sprint','report']),title:small,
    body:body.default(''),startDate:day,endDate:day,assigneeId:key.optional(),sprintId:key.optional(),goalId:key.optional(),reference:taskReference.optional(),card:cardPatch.optional(),weight:weightSchema.optional()}).strict(),
  z.object({action:z.literal('update_sprint'),requestId:key,id:key,revision:z.number().int().positive(),
    title:small,body,startDate:day,endDate:day}).strict(),
  z.object({action:z.literal('update_task'),card:cardPatch.optional(),title:small.optional(),body:body.optional(),requestId:key,id:key,revision:z.number().int().positive(),
    status:z.enum(['planned','active','blocked','done']),progress:body,startDate:day.optional(),endDate:day.optional(),
    assigneeId:key.optional(),sprintId:key.nullable().optional(),goalId:key.nullable().optional(),weight:weightSchema.optional()}).strict(),
]);
const optionSchema = z.object({assigneeId:key.optional(),entryId:key.optional(),from:day.optional(),to:day.optional(),nodeId:key.optional(),
  focus:z.enum(['tasks','upcoming','deadlines']).optional(),sprintId:key.optional(),
  taskStatus:z.enum(['planned','active','done','blocked','overdue']).optional(),page:z.coerce.number().int().min(1).max(10000).default(1)}).strict();
type Options = z.input<typeof optionSchema>;
const safe=parser(invalid);
function range(input: Options) {
  const opts = safe(optionSchema, input);
  const today = new Date();
  const from = opts.from ?? (opts.to ?? today.toISOString()).slice(0,7) + '-01';
  const anchor = new Date(from + 'T00:00:00Z');
  const to = opts.to ?? new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth()+1, 0)).toISOString().slice(0,10);
  if (from > to || Date.parse(to)-Date.parse(from) > 366*86400000) throw invalid();
  return {...opts,from,to};
}

export async function planningCatalog(db: D1Database, a: PlanningReader) {
  const [nodes,projects,assigned] = await Promise.all([
    all<Node>(db,'SELECT id,parent_id AS parentId,title FROM lg_core_nodes WHERE workspace_id=? ORDER BY title,id',a.workspaceId),
    all<Project>(db,`SELECT p.id,p.name,np.node_id AS nodeId FROM lg_projects p LEFT JOIN lg_core_node_projects np
      ON np.workspace_id=p.workspace_id AND np.project_id=p.id WHERE p.workspace_id=? ORDER BY p.name,p.id`,a.workspaceId),
    execRole(a) ? Promise.resolve([]) : all<{id:string}>(db,'SELECT DISTINCT node_id AS id FROM lg_core_plan_entries WHERE workspace_id=? AND assignee_id=?',a.workspaceId,self(a)),
  ]);
  if (execRole(a)) return { nodes, projects };
  const grants = new Set(a.projectIds);
  const grantedNodes = new Set(projects.filter(p=>grants.has(p.id)).map(p=>p.nodeId));
  const ownNodes = new Set(assigned.map(r=>r.id));
  const linked = new Set(projects.map(p=>p.nodeId));
  const visible = nodes.filter(n=>n.id==='core' || grantedNodes.has(n.id) ||
    (ownNodes.has(n.id) && (!linked.has(n.id) || !scopedProjects.has(a.appRole))) ||
    ((buyingLead(a)||a.appRole==='buying_head') && ['media','meta','google'].includes(n.id)));
  return {nodes:visible,projects:projects.filter(p=>grants.has(p.id))};
}
function subtree(nodes: Node[], selected?: string) {
  if (!selected || selected==='core') return nodes.map(n=>n.id);
  if (!nodes.some(n=>n.id===selected)) throw unavailable();
  const result = new Set([selected]);
  for (let size=0; size!==result.size;) {
    size = result.size;
    for (const node of nodes) if (node.parentId && result.has(node.parentId)) result.add(node.id);
  }
  return [...result];
}
export function personalPlanningScope(a: PlanningReader) {
  const financeVisible=execRole(a)||a.appRole==='finance'?'':` AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c
    WHERE c.workspace_id=e.workspace_id AND c.id=e.id AND c.kind IN ('budget_draft','budget_review'))`;
  return {
    sql:`(e.assignee_id=? OR (e.kind='sprint' AND EXISTS(SELECT 1 FROM lg_core_plan_entries t
      WHERE t.workspace_id=e.workspace_id AND t.node_id=e.node_id AND t.kind='task' AND t.sprint_id=e.id AND t.assignee_id=?)))${financeVisible}`, args:[self(a),self(a)] as Param[] };
}

export function visibleEntries(a:Actor) {
  return execRole(a)?{sql:'1',args:[] as Param[]}:personalPlanningScope(a);
}

export async function readCorePlanning(db:D1Database, a:Actor, options:Options={}, clickUpConfig?:string) {
  await a.validate(db);
  const {from,to,page,nodeId,entryId,assigneeId,focus,sprintId,taskStatus} = range(options);
  if ((sprintId||taskStatus) && focus!=='tasks') throw invalid();
  if(assigneeId&&!execRole(a)&&assigneeId!==self(a))throw forbidden();
  const {nodes,projects} = await planningCatalog(db,a);
  const ids = subtree(nodes,nodeId);
  // Lower-level accounts receive only their own work and the sprints that contain it.
  const visible = visibleEntries(a), allArgs:Param[]=[a.workspaceId,JSON.stringify(ids),...visible.args];
  const base = `e.workspace_id=? AND e.node_id IN (SELECT value FROM json_each(?)) AND ${visible.sql}` + (assigneeId?' AND e.assignee_id=?':'');
  if(assigneeId)allArgs.push(assigneeId);
  const within = base+' AND e.end_date>=? AND e.start_date<=?';
  const period = [...allArgs,from,to];
  // Filter before pagination. A busy month must not hide tasks on later pages.
  const sprintWhere=sprintId?' AND e.sprint_id=?':'';
  const scopedPeriod=sprintId?[...period,sprintId]:period;
  const dayInKyiv=kyivDay.format(new Date());
  const statusFilter=taskStatus==='overdue'?" AND e.status<>'done' AND e.end_date<?":taskStatus?' AND e.status=?':'';
  const selectEntries=focus==='tasks'?" AND e.kind='task'"+sprintWhere+statusFilter:
    focus==='upcoming'?" AND e.kind='task' AND e.status<>'done'":
    focus==='deadlines'?" AND e.kind IN ('sprint','task') AND e.end_date<=?":'';
  const order=focus?'e.end_date,e.start_date':'e.start_date,e.end_date';
  const limit=focus==='deadlines'?250:50;
  // Managers can filter the tasks by employee while retaining the sprint menu.
  const fullSprintList=!!assigneeId&&focus==='tasks'&&execRole(a);
  const sprintScope=fullSprintList?'e.workspace_id=? AND e.node_id IN (SELECT value FROM json_each(?)) AND e.end_date>=? AND e.start_date<=?':within;
  const sprintRange=fullSprintList?[a.workspaceId,JSON.stringify(ids),from,to]:period;
  const canSeeLeads = !assigneeId && (execRole(a) || a.appRole==='sales_head');
  const grantedProjects = projects.filter(p=>!nodeId || nodeId==='core' || (p.nodeId && ids.includes(p.nodeId))).map(p=>p.id);
  const sources=execRole(a)?configuredLists(clickUpConfig,a.workspaceId):[];
  const [states,entries,summary,crm,sprints,recipients,calendar,goals] = await Promise.all([
    execRole(a) ? all<{listId:string;lastSync:string|null}>(db,`SELECT list_id AS listId, completed_at AS lastSync FROM lg_clickup_sync_state
      WHERE workspace_id=? AND (?=0 OR list_id IN (SELECT value FROM json_each(?))) ORDER BY completed_at DESC LIMIT ?`,
      a.workspaceId,sources.length,JSON.stringify(sources.map(s=>s.listId)),sources.length||1) : Promise.resolve([]),
    all<Entry>(db,`SELECT e.id,e.node_id AS nodeId,e.kind,e.title,e.body,e.start_date AS startDate,e.end_date AS endDate,
      EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id
        AND c.kind IN ('onboarding','budget_draft','budget_review')) AS launchFollowup,
      e.goal_id AS goalId,(SELECT g.stage FROM lg_core_goals g WHERE g.workspace_id=e.workspace_id AND g.id=e.goal_id AND g.stage IN ('active','completed')) AS goalStage,(SELECT g.title FROM lg_core_goals g WHERE g.workspace_id=e.workspace_id AND g.id=e.goal_id AND g.stage IN ('active','completed')) AS goalTitle,
      e.sprint_id AS sprintId,e.assignee_id AS assigneeId,CASE WHEN e.assignee_id='@owner' THEN '@owner' ELSE coalesce(m.name,'') END AS assignee,
      e.status,e.progress,e.revision,${scoreColumns} FROM lg_core_plan_entries e ${joinGrade} LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.id=e.assignee_id
      WHERE ${within}${selectEntries}${entryId?' AND e.id=?':''} ORDER BY ${order},e.title,e.id LIMIT ? OFFSET ?`,
      ...scopedPeriod,...(taskStatus?[taskStatus==='overdue'?dayInKyiv:taskStatus]:focus==='deadlines'?[to]:[]),...(entryId?[entryId]:[]),limit+1,(page-1)*limit),
    query(db,`SELECT COUNT(CASE WHEN kind='task' THEN 1 END) AS tasks,COUNT(CASE WHEN kind='task' AND status='done' THEN 1 END) AS done,
      COUNT(CASE WHEN kind='task' AND status<>'done' AND end_date<? THEN 1 END) AS overdue,
      COUNT(CASE WHEN kind='report' THEN 1 END) AS reports FROM lg_core_plan_entries e WHERE ${within}${sprintWhere}`,focus?dayInKyiv:new Date().toISOString().slice(0,10),...scopedPeriod).first<{tasks:number;done:number;overdue:number;reports:number}>(),
    canSeeLeads ? query(db,`SELECT count(*) AS leads,COUNT(CASE WHEN confirmation_status='confirmed' THEN 1 END) AS confirmed FROM lg_leads
      WHERE workspace_id=? AND project_id IN (SELECT value FROM json_each(?)) AND is_test=0 AND created_at>=? AND created_at<strftime('%Y-%m-%d',?,'+1 day')`,
      a.workspaceId,JSON.stringify(grantedProjects),from,to).first<{leads:number;confirmed:number}>() : Promise.resolve(null),
    all<{id:string;nodeId:string;title:string;startDate:string;endDate:string}>(db,`SELECT e.id,e.node_id AS nodeId,e.title,e.start_date AS startDate,e.end_date AS endDate
      FROM lg_core_plan_entries e WHERE ${sprintScope} AND e.kind='sprint' ORDER BY e.start_date,e.id`,...sprintRange),
    execRole(a) ? all<{id:string;name:string;appRole:string;grants:string}>(db,`SELECT id,name,app_role AS appRole,project_ids_json AS grants FROM lg_members
      WHERE workspace_id=? AND status IN ('active','pending') ORDER BY name,id`,a.workspaceId) : Promise.resolve([]),
    all<{date:string;starts:number}>(db,`SELECT e.start_date AS date,count(*) AS starts FROM lg_core_plan_entries e
      WHERE ${base} AND e.start_date>=? AND e.start_date<=? GROUP BY e.start_date ORDER BY e.start_date`,...period),
    all<{id:string;title:string;nodeId:string;scope:string}>(db,`WITH RECURSIVE ${visibleGoalNodes}
      SELECT g.id,g.title,g.node_id AS nodeId,json_group_array(b.task_node) AS scope FROM lg_core_goals g
      JOIN goal_nodes b ON b.goal_node=g.node_id WHERE g.workspace_id=? AND g.stage='active' GROUP BY g.id ORDER BY g.title,g.id`,
      a.workspaceId,JSON.stringify(nodes.map(n=>n.id)),a.workspaceId,a.workspaceId),
  ]);
  await a.validate(db);
  const clickUpLists=sources.map(s=>({...s,lastSync:states.find(r=>r.listId===s.listId)?.lastSync??null}));
  const mostRecent=sources.length?states.find(s=>s.listId===sources[0].listId):states[0];
  const clickUpState=mostRecent?{lastSync:mostRecent.lastSync}:null;
  const people: Recipient[] = execRole(a)
    ? [{id:'@owner',name:'@owner',appRole:'owner',projectIds:[]},...recipients.map(p=>({id:p.id,name:p.name,appRole:p.appRole,projectIds:JSON.parse(p.grants) as string[]}))]
    : [{id:self(a),name:a.label,appRole:a.appRole,projectIds:a.projectIds}];
  return {nodes,projects,goals:goals.map(({scope,...g})=>({...g,nodeIds:JSON.parse(scope) as string[]})),recipients:people,sprints,calendar,entries:entries.slice(0,limit),more:entries.length>limit,page,range:{from,to},
    canManage:execRole(a),clickUpConfigured:!!sources.length,clickUpLists,clickUpState,selfId:self(a),report:{tasks:summary?.tasks??0,done:summary?.done??0,overdue:summary?.overdue??0,
      reports:summary?.reports??0,leads:crm?.leads??null,confirmed:crm?.confirmed??null}};
}

export function taskTarget(a:Actor,nodeId:string,assignee:string,sprintId:string|null,startDate:string,endDate:string) {
    // A project-bound assignment can only target an employee with the corresponding grant.
    const personGuard=`(?='@owner' OR EXISTS(SELECT 1 FROM lg_members m WHERE m.workspace_id=? AND m.id=? AND m.status IN ('active','pending') AND
      (m.app_role NOT IN ('manager','worker','sales_head','affiliate_manager','affiliate','buying_head') OR
      NOT EXISTS(SELECT 1 FROM lg_core_node_projects np WHERE np.workspace_id=m.workspace_id AND np.node_id=?) OR
      EXISTS(SELECT 1 FROM lg_core_node_projects np JOIN json_each(m.project_ids_json) grant_row ON grant_row.value=np.project_id
        WHERE np.workspace_id=m.workspace_id AND np.node_id=?))))`;
    const sprintVisibility=visibleEntries(a);
    const sprintGuard=`(? IS NULL OR EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE e.workspace_id=? AND e.id=? AND e.node_id=? AND e.kind='sprint'
      AND e.start_date<=? AND e.end_date>=? AND ${sprintVisibility.sql}))`;
  return {sql:`${personGuard} AND ${sprintGuard}`,values:[assignee,a.workspaceId,assignee,nodeId,nodeId,
    sprintId,a.workspaceId,sprintId,nodeId,startDate,endDate,...sprintVisibility.args]};
}

export async function mutateCorePlanning(db:D1Database,a:Actor,input:unknown, importedTaskId?:string, flow?:FlowWrite) {
  await a.validate(db);
  const p = safe(actions,input);
  if(flow&&(importedTaskId||flow.member!==self(a)||
    !(p.action==='create_entry'&&p.kind==='task'&&!p.reference&&!p.assigneeId&&p.nodeId==='core'||
      p.action==='update_task'&&p.status==='done'&&!p.assigneeId)))throw invalid();
  const hash = await digest(flow?{p,workflow:flow.template.id}:p), stamp=crypto.randomUUID(), at=new Date().toISOString();
  const lookup = () => query(db,`SELECT entity_id AS id,payload_hash AS hash FROM lg_core_plan_changes
    WHERE workspace_id=? AND actor_id=? AND request_id=?`,a.workspaceId,a.userId,p.requestId).first<{id:string;hash:string}>();
  const prior = await lookup();
  if (prior) { if(prior.hash!==hash)throw conflict(); return {id:prior.id,replayed:true}; }
  if (['create_node','link_project'].includes(p.action) && !execRole(a)) throw forbidden();
  const {nodes,projects} = await planningCatalog(db,a);
  const fence=membershipFence(a);
  const condition=flow?flowFence(a.workspaceId,flow,p.action==='create_entry'):{sql:'',values:[]};
  const guard=fence.sql+' AND NOT EXISTS(SELECT 1 FROM lg_core_plan_changes WHERE workspace_id=? AND actor_id=? AND request_id=?) '+condition.sql;
  const g=[...fence.values,a.workspaceId,a.userId,p.requestId,...condition.values];
  let details:Awaited<ReturnType<typeof cardMutation>>={writes:[],params:[],sql:''};
  let nodeId:string, id:string, title:string, mutation:D1PreparedStatement, table:string, idColumn='id';
  if (p.action==='create_node') {
    if (!nodes.some(n=>n.id===p.parentId)) throw unavailable();
    id=nodeId=crypto.randomUUID(); title=p.title; table='lg_core_nodes';
    mutation=query(db,`INSERT INTO lg_core_nodes(workspace_id,id,parent_id,title,mutation_id) SELECT ?,?,?,?,? WHERE ${guard}`,
      a.workspaceId,id,p.parentId,title,stamp,...g);
  } else if (p.action==='link_project') {
    const project=projects.find(v=>v.id===p.projectId);
    if (!project || !nodes.some(n=>n.id===p.nodeId)) throw unavailable();
    if (project.nodeId!==p.previousNodeId) throw conflict();
    id=p.projectId;nodeId=p.nodeId;title=project.name;table='lg_core_node_projects';idColumn='project_id';
    mutation=query(db,`INSERT INTO lg_core_node_projects(workspace_id,project_id,node_id,mutation_id) SELECT ?,?,?,? WHERE ${guard}
      AND (SELECT node_id FROM lg_core_node_projects WHERE workspace_id=? AND project_id=?) IS ?
      ON CONFLICT(workspace_id,project_id) DO UPDATE SET node_id=excluded.node_id,mutation_id=excluded.mutation_id`,
      a.workspaceId,id,nodeId,stamp,...g,a.workspaceId,id,p.previousNodeId);
  } else if (p.action==='create_entry') {
    if (!nodes.some(n=>n.id===p.nodeId)) throw unavailable();
    if (p.kind==='sprint' && !execRole(a)) throw forbidden();
    if (p.startDate>p.endDate || Date.parse(p.endDate)-Date.parse(p.startDate)>366*86400000 || (p.kind==='report' && p.body.length===0)) throw invalid();
    if(p.weight&&!execRole(a)&&(p.weight.urgent||p.weight.tier==='complex'))throw forbidden();
    if ((p.sprintId || p.goalId || p.reference || p.weight || p.card) && p.kind!=='task') throw invalid();
    const ref=p.reference?await recordAccess(db,a,p.reference):null;
    if(p.reference&&!ref)throw unavailable();
    const assignee=p.assigneeId??self(a);
    if ((!execRole(a) || p.kind==='report') && assignee!==self(a)) throw forbidden();
    const target=taskTarget(a,p.nodeId,assignee,p.sprintId??null,p.startDate,p.endDate);
    id=importedTaskId??crypto.randomUUID();nodeId=p.nodeId;title=p.title;table='lg_core_plan_entries';
    const goalId=p.goalId??null;
    if(p.kind==='task')details=await cardMutation(db,a,id,stamp,at,true,p.card,'planned',visibleEntries(a),nodes.map(n=>n.id));
    mutation=query(db,`INSERT INTO lg_core_plan_entries(id,workspace_id,node_id,kind,title,body,start_date,end_date,sprint_id,assignee_id,status,goal_id,
      progress,revision,mutation_id,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'',1,?,?,? WHERE ${guard} AND ${target.sql}
      AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=? AND g.id=? AND g.stage='active' AND ${appliesToTaskNode}))
      ${ref?'AND '+ref.sql:''} ${details.sql} ${importedTaskId?'ON CONFLICT(id) DO NOTHING':''}`,
      id,a.workspaceId,nodeId,p.kind,title,p.body,p.startDate,p.endDate,p.sprintId??null,assignee,p.kind==='report'?'done':'planned',goalId,stamp,at,at,...g,
      ...target.values,goalId,a.workspaceId,goalId,nodeId,...(ref?.values??[]),...details.params);
  } else if(p.action==='update_sprint') {
    if(!execRole(a))throw forbidden();
    if(p.startDate>p.endDate || Date.parse(p.endDate)-Date.parse(p.startDate)>366*86400000)throw invalid();
    const sprint=await query(db,"SELECT node_id AS nodeId FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND kind='sprint'",a.workspaceId,p.id).first<{nodeId:string}>();
    if(!sprint||!nodes.some(node=>node.id===sprint.nodeId))throw unavailable();
    id=p.id;nodeId=sprint.nodeId;title=p.title;table='lg_core_plan_entries';
    mutation=query(db,`UPDATE lg_core_plan_entries SET title=?,body=?,start_date=?,end_date=?,updated_at=?,mutation_id=?,revision=revision+1
      WHERE workspace_id=? AND id=? AND kind='sprint' AND revision=? AND ${guard} AND NOT EXISTS
      (SELECT 1 FROM lg_core_plan_entries t WHERE t.workspace_id=? AND t.sprint_id=? AND (t.start_date<? OR t.end_date>?))`,
      p.title,p.body,p.startDate,p.endDate,at,stamp,a.workspaceId,id,p.revision,...g,a.workspaceId,id,p.startDate,p.endDate);
  } else {
    if((p.title!==undefined||p.body!==undefined||p.weight)&&!execRole(a))throw forbidden();
    const entry=await query(db,`SELECT e.id,e.node_id AS nodeId,e.title,e.assignee_id AS assignee,e.kind,e.start_date AS startDate,e.end_date AS endDate,
      e.goal_id AS goalId,e.sprint_id AS sprintId,e.revision,e.status,c.kind sourceKind FROM lg_core_plan_entries e
      LEFT JOIN lg_symbiotic_cases c ON c.workspace_id=e.workspace_id AND c.id=e.id WHERE e.workspace_id=? AND e.id=?`,a.workspaceId,p.id)
      .first<{id:string;nodeId:string;title:string;assignee:string;kind:string;startDate:string;endDate:string;goalId:string|null;sprintId:string|null;revision:number;status:string;sourceKind:string|null}>();
    if (!entry || entry.kind!=='task' || !nodes.some(n=>n.id===entry.nodeId) || (!execRole(a) && entry.assignee!==self(a))) throw unavailable();
    if(p.weight){
      if(p.status==='done'||entry.sourceKind||entry.status==='done')throw invalid();
      if(await query(db,'SELECT 1 FROM lg_astra_grades WHERE workspace_id=? AND task_id=? AND closed_at IS NOT NULL',a.workspaceId,p.id).first())throw conflict();
    }
    if(entry.sourceKind==='budget_draft'||entry.sourceKind==='budget_review'){
      if(!execRole(a)&&a.appRole!=='finance')throw unavailable();
    }
    if(entry.sourceKind==='onboarding'||entry.sourceKind==='budget_draft'||entry.sourceKind==='budget_review'){
      // The underlying checkpoint or budget decision controls completion and responsibility.
      // Source metadata stays suitable for the scoped activity feed.
      if(p.status==='done'||entry.status==='done'||p.title!==undefined||p.body!==undefined||
        (p.assigneeId!==undefined&&p.assigneeId!==entry.assignee)||(p.goalId!==undefined&&p.goalId!==entry.goalId))throw invalid();
    }
    id=p.id;nodeId=entry.nodeId;title=p.title??entry.title;table='lg_core_plan_entries';
    const start=p.startDate??entry.startDate,end=p.endDate??entry.endDate,assignee=p.assigneeId??entry.assignee;
    const sprintId=p.sprintId===undefined?entry.sprintId:p.sprintId;
    if(start>end || Date.parse(end)-Date.parse(start)>366*86400000)throw invalid();
    if(!execRole(a)&&assignee!==self(a))throw forbidden();
    if(p.status==='done'&&assignee!==entry.assignee)throw invalid();
    const target=taskTarget(a,nodeId,assignee,sprintId,start,end);
    if(p.card&&entry.sourceKind)throw invalid();
    details=await cardMutation(db,a,id,stamp,at,false,p.card,p.status,visibleEntries(a),nodes.map(n=>n.id));
    const goalId=p.goalId===undefined?entry.goalId:p.goalId;
    if (goalId && (p.status==='done' || p.status==='blocked') && !p.progress) throw invalid();
    if (goalId!==entry.goalId && !execRole(a)) throw forbidden();
    // The classic card must obey the same completion and single-open-run
    // rules on reassignment and reopening as the guided planner.
    const retainFlow=p.status==='done'?`AND NOT EXISTS(
      SELECT 1 FROM lg_team_task_links wf JOIN lg_team_task_steps s ON s.workspace_id=wf.workspace_id AND s.task_id=wf.task_id
      WHERE wf.workspace_id=lg_core_plan_entries.workspace_id AND wf.task_id=lg_core_plan_entries.id
        AND wf.kind='workflow' AND s.done=0 AND s.removed=0)`:
      `AND NOT EXISTS(SELECT 1 FROM lg_team_task_links wf
        JOIN lg_team_task_links other ON other.workspace_id=wf.workspace_id AND other.kind=wf.kind
          AND other.record_id=wf.record_id AND other.task_id<>wf.task_id
        JOIN lg_core_plan_entries run ON run.workspace_id=other.workspace_id AND run.id=other.task_id
        WHERE wf.workspace_id=lg_core_plan_entries.workspace_id AND wf.task_id=lg_core_plan_entries.id
          AND wf.kind='workflow' AND run.assignee_id=? AND run.status<>'done')`
    mutation=query(db,`UPDATE lg_core_plan_entries SET title=COALESCE(?,title),body=COALESCE(?,body),status=?,progress=?,start_date=?,end_date=?,assignee_id=?,sprint_id=?,goal_id=?,
      updated_at=?,mutation_id=?,revision=revision+1 WHERE workspace_id=? AND id=? AND revision=? AND ${guard} AND ${target.sql}
      AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=? AND g.id=? AND g.stage='active' AND ${appliesToTaskNode}))
      AND (goal_id IS NULL OR NOT EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=? AND g.id=lg_core_plan_entries.goal_id AND g.stage='completed')) ${details.sql} ${retainFlow}`,
      p.title??null,p.body??null,p.status,p.progress,start,end,assignee,sprintId,goalId,at,stamp,a.workspaceId,id,p.revision,...g,...target.values,goalId,a.workspaceId,goalId,nodeId,a.workspaceId,...details.params,...(p.status==='done'?[]:[assignee]));
  }
  // The change doubles as the idempotency receipt and is inserted only by the successful writer.
  const linked=flow&&p.action==='create_entry'?attachFlow(db,a.workspaceId,id,stamp,at,flow):
    p.action==='create_entry'&&p.reference?[query(db,`INSERT INTO lg_team_task_links(workspace_id,task_id,kind,record_id)
    SELECT workspace_id,id,?,? FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?`,
    p.reference.kind,p.reference.record,a.workspaceId,id,stamp)]:[];
  const scores=(p.action==='create_entry'||p.action==='update_task')&&p.weight?[recordGrade(db,a.workspaceId,id,stamp,p.weight)]:
    p.action==='update_task'&&p.status==='done'?[creditShift(db,a.workspaceId,id,stamp,self(a),a.userId,new Date(at))]:[];
  const [result]=await db.batch([mutation,...scores,...linked,...details.writes,query(db,`INSERT INTO lg_core_plan_changes
    (id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at) SELECT ?,?,?,?,?,?,?,?,?,?
    FROM ${table} WHERE workspace_id=? AND ${idColumn}=? AND mutation_id=?`,stamp,a.workspaceId,a.userId,p.requestId,hash,nodeId,id,p.action,title,at,a.workspaceId,id,stamp)]);
  const stored=await lookup();
  if (!stored) {
    await a.validate(db);
    if(flow)throw conflict();
    if (importedTaskId && p.action==='create_entry' && await importedTaskDay(db,a,importedTaskId)) {
      return {id:importedTaskId,replayed:true};
    }
    if (p.action==='create_entry')throw invalid();
    if (p.action==='update_task'||p.action==='update_sprint') {
      const current=await query(db,'SELECT revision FROM lg_core_plan_entries WHERE workspace_id=? AND id=?',a.workspaceId,id).first<{revision:number}>();
      if(current?.revision===p.revision)throw invalid();
    }
    throw conflict();
  }
  if (stored.hash!==hash) throw conflict();
  return {id:stored.id,replayed:result.meta.changes===0};
}

function importedTaskDay(db:D1Database, actor:Actor, id:string) {
  return query(db,"SELECT start_date FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND kind='task'",
    actor.workspaceId,id).first<string>('start_date');
}

const clickUpSource = z.string().regex(/^[1-9]\d{0,24}$/).optional();
const clickUpImport = z.object({source:clickUpSource,taskId:z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),nodeId:key}).strict();
const clickUpDetail = z.object({source:clickUpSource,detail:z.string().regex(/^[a-zA-Z0-9-]{1,128}$/)}).strict();
const clickUpPage = z.object({source:clickUpSource,page:z.string().regex(/^(0|[1-9]\d{0,5})$/).default('0')}).strict();
const kyivDay = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'});

async function handleClickUp(request:Request, db:D1Database, actor:Actor, config:string|undefined, isImport:boolean) {
  if (!execRole(actor)) throw forbidden();
  await actor.validate(db);
  const url = new URL(request.url);
  const method = isImport?'POST':'GET';
  if (request.method!==method) return new Response(null,{status:405,headers:{Allow:method}});
  if (!isImport) {
    if (url.searchParams.has('detail')) {
      const {source,detail}=safe(clickUpDetail,Object.fromEntries(url.searchParams));
      const preview=await readClickUpDetails(config,actor.workspaceId,detail,source);
      await actor.validate(db);
      return Response.json(preview,{headers:{'Cache-Control':'private, no-store'}});
    }
    const {page,source} = safe(clickUpPage,Object.fromEntries(url.searchParams));
    const result = await readClickUpTasks(config,actor.workspaceId,Number(page),source);
    await actor.validate(db);
    return Response.json(result);
  }
  if (url.search) throw invalid();
  const {taskId,nodeId,source} = safe(clickUpImport,await request.json().catch(()=>{throw invalid()}));
  const task = await readClickUpTask(config,actor.workspaceId,taskId,source);
  const id = await clickUpPlanningId(actor.workspaceId,task.id);
  const day = task.dueDate??kyivDay.format(new Date());
  const title = clickUpPlanningTitle(task.name);
  const result = await mutateCorePlanning(db,actor,{action:'create_entry',requestId:crypto.randomUUID(),
    kind:'task',nodeId,title,body:task.url,startDate:day,endDate:day},id);
  // A previous import may have been rescheduled since it was first added.
  const savedDay = result.replayed?await importedTaskDay(db,actor,id):day;
  await actor.validate(db);
  if (!savedDay) throw unavailable();
  return Response.json({...result,day:savedDay},{status:result.replayed?200:201});
}

export async function handleCorePlanning(request:Request,db:D1Database,actor:Actor,clickUpConfig?:string,afterSave?:(id:string)=>Promise<void>):Promise<Response|null> {
  const url=new URL(request.url);
  if (url.pathname==='/api/core/planning/clickup') return handleClickUp(request,db,actor,clickUpConfig,false);
  if (url.pathname==='/api/core/planning/clickup/import') return handleClickUp(request,db,actor,clickUpConfig,true);
  if (url.pathname!=='/api/core/planning') return null;
  if (request.method==='GET') return Response.json(await readCorePlanning(db,actor,Object.fromEntries(url.searchParams),clickUpConfig));
  if (request.method==='POST') {
    const input=await request.json().catch(()=>{throw invalid()});
    const result=await mutateCorePlanning(db,actor,input);
    if(afterSave&&input&&typeof input==='object'&&'action' in input&&input.action==='update_task')await afterSave(result.id).catch(()=>undefined);
    return Response.json(result,{status:result.replayed?200:201});
  }
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
