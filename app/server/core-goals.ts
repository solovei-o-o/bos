import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { visibleGoalNodes } from './core-goal-scope.ts';
import { planningCatalog } from './core-planning.ts';

type Actor = ResolvedSiteActor;
type Param = string | number | null;
type Stage = 'idea' | 'active' | 'completed';
type Goal = { id:string; nodeId:string; nodeTitle:string; taskNodeId:string; title:string; outcome:string; stage:Stage; completionNote:string; revision:number; updatedAt:string;
  tasks:number; done:number; open:number; overdue:number; blocked:number };
type Check = { total:number; ready:number; approved:number };
const initialGoalId='office-onboarding-financial-plan';
const owner = (a:Actor) => a.appRole==='owner';
const leadership = (a:Actor) => owner(a) || a.appRole==='admin';
const q=(db:D1Database,sql:string,...bind:Param[])=>db.prepare(sql).bind(...bind);
const invalid=()=>new RequestDenied(422,'goal_input','Check the goal fields.');
const conflict=()=>new RequestDenied(409,'goal_conflict','The goal changed. Reload its latest revision.');
const unavailable=()=>new RequestDenied(404,'goal_unavailable','Goal unavailable.');
const key=z.string().trim().min(1).max(160);
const line=key.regex(/^[^\u0000-\u001f\u007f]+$/);
const notes=z.string().trim().max(2400).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/);
const actions=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),requestId:key,nodeId:key,title:line,outcome:notes,stage:z.enum(['idea','active'])}).strict(),
  z.object({action:z.literal('edit'),requestId:key,id:key,revision:z.number().int().positive(),title:line,outcome:notes,
    stage:z.enum(['idea','active','completed']),completionNote:notes.optional()}).strict(),
]);
const today=()=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Kyiv'}).format(new Date());
const matchesOnboarding = "NOT EXISTS(SELECT 1 FROM lg_core_onboarding_roster o WHERE o.workspace_id=g.workspace_id AND o.ready=0) AND EXISTS(SELECT 1 FROM lg_core_onboarding_roster o WHERE o.workspace_id=g.workspace_id)";
const matchesBudget = "EXISTS(SELECT 1 FROM lg_core_budget_versions b WHERE b.workspace_id=g.workspace_id AND b.plan_id='company-operating-plan' AND b.status='approved')";
async function currentEvidence(db:D1Database,workspace:string):Promise<Check> {
  const [onboarding,budget]=await db.batch<{total:number;ready:number;approved:number}>([
    q(db,'SELECT count(*) AS total,count(CASE WHEN ready=1 THEN 1 END) AS ready FROM lg_core_onboarding_roster WHERE workspace_id=?',workspace),
    q(db,"SELECT EXISTS(SELECT 1 FROM lg_core_budget_versions WHERE workspace_id=? AND plan_id='company-operating-plan' AND status='approved') AS approved",workspace),
  ]);
  return {total:onboarding.results[0].total,ready:onboarding.results[0].ready,approved:budget.results[0].approved};
}
function projection(db:D1Database,a:Actor,nodeIds:string[],select:string,...tail:Param[]) {
  const ids=JSON.stringify(nodeIds);
  return q(db,`WITH RECURSIVE ${visibleGoalNodes}, visible AS (
      SELECT g.id,g.node_id AS nodeId,n.title AS nodeTitle,coalesce(min(CASE WHEN b.task_node=g.node_id THEN b.task_node END),min(b.task_node)) AS taskNodeId,g.title,g.outcome,g.stage,g.completion_note AS completionNote,g.revision,g.updated_at AS updatedAt
      FROM lg_core_goals g JOIN goal_nodes b ON b.goal_node=g.node_id JOIN lg_core_nodes n ON n.workspace_id=g.workspace_id AND n.id=g.node_id
      WHERE g.workspace_id=? ${owner(a)?'':"AND g.stage<>'idea'"} GROUP BY g.id
    ), counts AS (
      SELECT e.goal_id AS id,count(*) AS tasks,count(CASE WHEN e.status='done' THEN 1 END) AS done,
        count(CASE WHEN e.status='blocked' THEN 1 END) AS blocked,
        count(CASE WHEN e.status<>'done' AND e.end_date<? THEN 1 END) AS overdue
      FROM lg_core_plan_entries e JOIN visible v ON v.id=e.goal_id WHERE e.workspace_id=? AND e.kind='task'
        AND e.node_id IN (SELECT value FROM json_each(?)) ${leadership(a)?'':'AND e.assignee_id=?'} GROUP BY e.goal_id
    ), goals AS (
      SELECT v.*,coalesce(c.tasks,0) AS tasks,coalesce(c.done,0) AS done,coalesce(c.tasks-c.done,0) AS open,
        coalesce(c.blocked,0) AS blocked,coalesce(c.overdue,0) AS overdue FROM visible v LEFT JOIN counts c ON c.id=v.id
    ) ${select}`,a.workspaceId,ids,a.workspaceId,a.workspaceId,today(),a.workspaceId,ids,...(leadership(a)?[]:[a.membershipId??'']),...tail);
}
export async function readGoalControl(db:D1Database,a:Actor) {
  await a.validate(db);
  const {nodes}=await planningCatalog(db,a);
  const ids=nodes.map(n=>n.id);
  const [counts,details,evidence]=await Promise.all([
    projection(db,a,ids,`SELECT count(*) AS active,coalesce(sum(open),0) AS open,coalesce(sum(blocked),0) AS blocked,
      coalesce(sum(overdue),0) AS overdue,count(CASE WHEN tasks=0 THEN 1 END) AS withoutTasks FROM goals WHERE stage='active'`).first<{active:number;open:number;blocked:number;overdue:number;withoutTasks:number}>(),
    projection(db,a,ids,`SELECT id,title,nodeId,tasks,done,blocked,overdue,open FROM goals WHERE stage='active'
      ORDER BY blocked DESC,overdue DESC,updatedAt DESC,id LIMIT 20`).all<Pick<Goal,'id'|'title'|'nodeId'|'tasks'|'done'|'blocked'|'overdue'|'open'>>(),
    leadership(a)?currentEvidence(db,a.workspaceId):Promise.resolve(null),
  ]);
  await a.validate(db);
  return {asOf:new Date().toISOString(),dayTimezone:'Europe/Kyiv',scope:leadership(a)?'office':'own_tasks',
    active:counts?.active??0,open:counts?.open??0,blocked:counts?.blocked??0,overdue:counts?.overdue??0,
    withoutTasks:counts?.withoutTasks??0,goals:details.results,currentGoal:evidence};
}
export async function readCoreGoals(db:D1Database,a:Actor,query:unknown={},publishedOnly=false) {
  const parsed=z.object({page:z.coerce.number().int().min(1).max(100000).default(1),id:z.string().min(1).max(160).optional()}).strict().safeParse(query);
  if(!parsed.success) throw invalid();
  await a.validate(db);
  const {nodes}=await planningCatalog(db,a),ids=nodes.map(n=>n.id),{id,page}=parsed.data;
  const visible=publishedOnly?"stage IN ('active','completed')":'1'
  const result=await projection(db,a,ids,`SELECT * FROM goals WHERE ${visible} ${id?'AND id=?':''} ORDER BY CASE stage WHEN 'active' THEN 0 WHEN 'idea' THEN 1 ELSE 2 END,updatedAt DESC,id LIMIT 31 OFFSET ?`,...(id?[id]:[]),(page-1)*30).all<Goal>();
  const evidence=leadership(a)&&result.results.some(g=>g.id===initialGoalId)?await currentEvidence(db,a.workspaceId):null;
  await a.validate(db);
  return {goals:result.results.slice(0,30),nodes,page,more:result.results.length>30,canDefine:owner(a),officeScope:leadership(a),evidence,asOf:new Date().toISOString()};
}
export async function mutateCoreGoals(db:D1Database,a:Actor,input:unknown) {
  if(!owner(a)) throw new RequestDenied(403,'goal_owner_required','Only the owner defines company goals.');
  const parsed=actions.safeParse(input);
  if(!parsed.success)throw invalid();
  const p=parsed.data;
  const completionNote=p.action==='edit' && p.stage==='completed' ? p.completionNote??'' : '';
  if((p.stage!=='idea' && !p.outcome) || (p.stage==='completed' && !completionNote)) throw invalid();
  await a.validate(db);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(p))))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const receipt=()=>q(db,'SELECT goal_id AS id,payload_hash AS hash FROM lg_core_goal_changes WHERE workspace_id=? AND actor_id=? AND request_id=?',a.workspaceId,a.userId,p.requestId).first<{id:string;hash:string}>();
  const prev=await receipt();
  if(prev){if(prev.hash!==hash)throw conflict();return {id:prev.id,replayed:true};}
  const id=p.action==='create'?crypto.randomUUID():p.id,stamp=crypto.randomUUID(),at=new Date().toISOString(),fence=membershipFence(a);
  const guard=`${fence.sql} AND NOT EXISTS(SELECT 1 FROM lg_core_goal_changes WHERE workspace_id=? AND actor_id=? AND request_id=?)`;
  const args=[...fence.values,a.workspaceId,a.userId,p.requestId];
  const mutation=p.action==='create'?q(db,`INSERT INTO lg_core_goals
    (id,workspace_id,node_id,title,outcome,stage,completion_note,revision,mutation_id,created_at,updated_at)
    SELECT ?,?,?,?,?,?,'',1,?,?,? WHERE EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id=?) AND ${guard}`,
    id,a.workspaceId,p.nodeId,p.title,p.outcome,p.stage,stamp,at,at,a.workspaceId,p.nodeId,...args):
    q(db,`UPDATE lg_core_goals AS g SET content_revision=CASE WHEN g.title<>? OR g.outcome<>? THEN g.revision+1 ELSE g.content_revision END,
      title=?,outcome=?,stage=?,completion_note=?,revision=revision+1,mutation_id=?,updated_at=?
      WHERE g.workspace_id=? AND g.id=? AND g.revision=? AND ${guard}
        AND (?<>'idea' OR g.stage='idea')
        AND (?<>'completed' OR (g.stage IN ('active','completed') AND NOT EXISTS(
          SELECT 1 FROM lg_core_plan_entries e WHERE e.workspace_id=g.workspace_id AND e.goal_id=g.id AND e.kind='task' AND e.status<>'done')
          AND (g.id<>? OR (g.title=? AND g.outcome=? AND ${matchesOnboarding} AND ${matchesBudget}))))`,
      p.title,p.outcome,p.title,p.outcome,p.stage,completionNote,stamp,at,a.workspaceId,id,p.revision,...args,p.stage,p.stage,initialGoalId,p.title,p.outcome);
  const [written]=await db.batch([mutation,q(db,`INSERT INTO lg_core_goal_changes(id,workspace_id,goal_id,actor_id,request_id,payload_hash,revision,stage,title,outcome,completion_note,created_at)
    SELECT ?,workspace_id,id,?,?,?,revision,stage,title,outcome,completion_note,? FROM lg_core_goals WHERE workspace_id=? AND id=? AND mutation_id=?`,
    stamp,a.userId,p.requestId,hash,at,a.workspaceId,id,stamp)]);
  const saved=await receipt();
  await a.validate(db);
  if(!saved) {
    if(p.action==='create')throw unavailable();
    const old=await q(db,'SELECT revision FROM lg_core_goals WHERE workspace_id=? AND id=?',a.workspaceId,id).first<{revision:number}>();
    if(!old)throw unavailable();
    if(old.revision===p.revision)throw new RequestDenied(409,'goal_evidence_required','Check the goal stage, linked tasks and completion evidence.');
    throw conflict();
  }
  if(saved.hash!==hash)throw conflict();
  return {id:saved.id,replayed:written.meta.changes===0};
}
export async function handleCoreGoals(request:Request,db:D1Database,a:Actor,publishedOnly=false):Promise<Response|null> {
  const url=new URL(request.url);
  if(url.pathname!=='/api/core/goals')return null;
  if(request.method==='GET')return Response.json(await readCoreGoals(db,a,Object.fromEntries(url.searchParams),publishedOnly));
  if(request.method==='POST'){
    const body=await request.json().catch(()=>{throw invalid()});
    if(publishedOnly&&(body as {stage?:unknown}|null)?.stage==='idea')throw invalid();
    const result=await mutateCoreGoals(db,a,body);
    return Response.json(result,{status:result.replayed?200:201});
  }
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
