import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {chatScope} from './core-chat-context.ts';
import {currentDirectionGoal} from './company-direction.ts';
import {RequestDenied} from './identity.ts';

type Actor=ResolvedSiteActor;
export type AnswerProcessor=Pick<Actor,'workspaceId'|'userId'|'email'|'role'|'appRole'|'validate'>;
export type AiosStatus='queued'|'processing'|'answered'|'cancelled'|'expired';
const one=z.object({id:z.guid()}).strict();
const lease=one.extend({leaseId:z.guid()});
const reply=lease.extend({text:z.string().trim().min(1).max(3000).regex(/^[^\u0000-\u0008\u000b-\u001f\u007f]+$/)});
const invalid=()=>new RequestDenied(422,'aios_input','Check the request and lease.');
const changed=()=>new RequestDenied(409,'aios_changed','The request or its access changed. Read the current queue.');
const missing=()=>new RequestDenied(404,'aios_missing','This request is unavailable.');
const minutes=60_000;
const maxAttempts=4;
const now="strftime('%Y-%m-%dT%H:%M:%fZ','now')";

// Compare with the actual grant even when a project/operator grant is revoked independently
// of a chat membership revision. Neither the snapshot nor these identifiers go to the processor.
export const memberGrantSnapshot=`json_array(m.project_ids_json, (SELECT json_group_array(allowed.project_id)
  FROM (SELECT og.project_id FROM lg_operator_grants og WHERE og.workspace_id=m.workspace_id
    AND og.user_id=m.user_id AND og.active=1 AND m.app_role IN ('manager','desk_supervisor') ORDER BY og.project_id) allowed))`;
const originalGrant=`((c.automation_role='owner' AND c.automation_member IS NULL AND c.access_scope='owner')
  OR EXISTS(SELECT 1 FROM lg_members m WHERE m.workspace_id=c.workspace_id AND m.id=c.automation_member
    AND m.user_id=c.user_id AND m.status='active' AND m.app_role=c.automation_role
    AND c.access_scope=m.id||':'||m.revision AND c.automation_grants=${memberGrantSnapshot}))`;

const myVisibleTask=`e.workspace_id=c.workspace_id AND e.kind='task'
  AND e.assignee_id=coalesce(c.automation_member,'@owner')
  AND (c.automation_role IN ('owner','admin','finance') OR NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases private_case
    WHERE private_case.workspace_id=e.workspace_id AND private_case.id=e.id AND private_case.kind IN ('budget_draft','budget_review')))
  AND EXISTS(SELECT 1 FROM lg_core_nodes n WHERE n.workspace_id=e.workspace_id AND n.id=e.node_id)
  AND (c.automation_role IN ('owner','admin','tech','finance') OR e.node_id='core'
    OR NOT EXISTS(SELECT 1 FROM lg_core_node_projects np WHERE np.workspace_id=e.workspace_id AND np.node_id=e.node_id)
    OR EXISTS(SELECT 1 FROM lg_core_node_projects np JOIN lg_members m ON m.workspace_id=np.workspace_id
      JOIN json_each(m.project_ids_json) grants ON grants.value=np.project_id
      WHERE m.id=c.automation_member AND np.workspace_id=e.workspace_id AND np.node_id=e.node_id
      AND (c.automation_role<>'manager' OR EXISTS(SELECT 1 FROM lg_operator_grants og
        WHERE og.workspace_id=np.workspace_id AND og.project_id=np.project_id AND og.user_id=c.user_id AND og.active=1))))`;

const snapshot=`json_object('role',c.automation_role,
  'goal',json((SELECT json_object('id',g.id,'title',g.title) FROM lg_core_goals g
    WHERE g.workspace_id=c.workspace_id AND ${currentDirectionGoal})),
  'tasks',json((SELECT json_group_array(json_object('id',v.id,'status',v.status,'due',v.end_date))
    FROM (SELECT e.id,e.status,e.end_date FROM lg_core_plan_entries e WHERE ${myVisibleTask}
      AND e.status IN ('planned','active','blocked') ORDER BY e.end_date,e.id LIMIT 3) v)))`;

const sourceAccess=`(${originalGrant} AND c.automation_facts IS NOT NULL
  AND (json_extract(c.automation_facts,'$.goal.id') IS NULL OR EXISTS(SELECT 1 FROM lg_core_goals g
    WHERE g.workspace_id=c.workspace_id AND g.id=json_extract(c.automation_facts,'$.goal.id')
    AND g.node_id='core' AND g.stage IN ('active','completed') AND g.title=json_extract(c.automation_facts,'$.goal.title')))
  AND NOT EXISTS(SELECT 1 FROM json_each(c.automation_facts,'$.tasks') t WHERE NOT EXISTS
    (SELECT 1 FROM lg_core_plan_entries e WHERE e.id=json_extract(t.value,'$.id') AND ${myVisibleTask})))`;

// Re-evaluate visibility when rendering a delivered answer, including its historical pages.
// Manual/native answers follow the personal conversation's existing grant-scoped behavior.
export const visibleAiosReply=`CASE WHEN c.automation_state='answered' AND NOT ${sourceAccess}
  THEN CASE c.locale WHEN 'ru' THEN 'Доступ к исходным данным изменился. Задайте новый вопрос.'
    WHEN 'he' THEN 'הגישה לנתוני המקור השתנתה. אפשר לשאול שאלה חדשה.'
    ELSE 'Access to the source records changed. Ask a new question.' END ELSE c.reply END`;
export const aiosStatusSql=`CASE WHEN c.automation_state IN ('queued','processing')
    AND (c.automation_expires<=${now} OR (c.automation_attempts>=${maxAttempts} AND (c.automation_state='queued' OR c.automation_until<=${now}))) THEN 'expired'
  WHEN c.automation_state='processing' AND c.automation_until<=${now} THEN 'queued' ELSE c.automation_state END`;

function checkOwner(a:AnswerProcessor){
  if(a.appRole!=='owner'||a.role!=='admin'||!a.email)throw new RequestDenied(403,'aios_processor','The workspace processor is required.');
}
// Both the requesting principal and the currently configured processor are checked inside each write.
const workerScope=`c.workspace_id=?1 AND EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity pinned
  WHERE pinned.workspace_id=c.workspace_id AND pinned.subject=?2 AND pinned.email=?3)
  AND (c.automation_role<>'owner' OR c.user_id=?2) AND ${originalGrant}`;
const ownerArgs=(a:AnswerProcessor):[string,string,string]=>[a.workspaceId,a.userId,a.email!];
const eligible=`c.reply IS NULL AND c.automation_expires>${now} AND c.automation_attempts<${maxAttempts}
  AND (c.automation_state='queued' OR (c.automation_state='processing' AND c.automation_until<=${now}))`;

export async function readAiosQueue(db:D1Database,a:AnswerProcessor,raw:unknown={}){
  checkOwner(a);if(!z.object({}).strict().safeParse(raw).success)throw invalid();await a.validate(db);
  // Private questions and answers live only in their original chat. Expired leases discard facts and tokens.
  await db.batch([
    db.prepare(`UPDATE lg_core_conversations SET automation_state='expired',automation_facts=NULL,
      automation_lease=NULL,automation_until=NULL,automation_grants=NULL WHERE automation_job IN (
        SELECT c.automation_job FROM lg_core_conversations c WHERE c.workspace_id=? AND c.automation_state IN ('queued','processing')
          AND (${aiosStatusSql})='expired' LIMIT 100)`).bind(a.workspaceId),
    // Completed chats retain their ordinary private history and its source-visibility fence.
    // Destroy the processor receipt after the original 24-hour delivery window.
    db.prepare(`UPDATE lg_core_conversations SET automation_lease=NULL WHERE automation_job IN (
      SELECT automation_job FROM lg_core_conversations WHERE workspace_id=? AND automation_state='answered'
      AND automation_expires<=${now} AND automation_lease IS NOT NULL LIMIT 100)`).bind(a.workspaceId),
  ]);
  const rows=await db.prepare(`SELECT c.automation_job id FROM lg_core_conversations c WHERE ${workerScope} AND ${eligible}
    ORDER BY c.created_at,c.automation_job LIMIT 3`).bind(...ownerArgs(a)).all<{id:string}>();
  await a.validate(db);return {items:rows.results};
}

type Snapshot={role:string;goal:{id:string;title:string}|null;tasks:{id:string;status:string;due:string}[]};
type Claimed={prompt:string;locale:string|null;context:string|null;expiresAt:string;snapshot:string};
export async function claimAiosQuestion(db:D1Database,a:AnswerProcessor,raw:unknown){
  checkOwner(a);const p=lease.safeParse(raw);if(!p.success)throw invalid();await a.validate(db);
  const {id,leaseId}=p.data,until=new Date(Date.now()+5*minutes).toISOString();
  const args=[...ownerArgs(a),id,leaseId];
  await db.prepare(`UPDATE lg_core_conversations AS c SET automation_state='processing',automation_lease=?5,
    automation_until=min(automation_expires,?6),automation_attempts=automation_attempts+1,automation_facts=${snapshot}
    WHERE ${workerScope} AND c.automation_job=?4 AND ${eligible} AND (automation_lease IS NULL OR automation_lease<>?5)`)
    .bind(...args,until).run();
  const result=await db.prepare(`SELECT prompt,locale,context,automation_until expiresAt,automation_facts snapshot
    FROM lg_core_conversations c WHERE ${workerScope} AND c.automation_job=?4 AND c.automation_lease=?5
      AND c.automation_state='processing' AND c.reply IS NULL AND c.automation_until>${now}
      AND c.automation_facts=${snapshot}`).bind(...args).first<Claimed>();
  await a.validate(db);if(!result)throw changed();
  const facts=JSON.parse(result.snapshot) as Snapshot;
  return {id,leaseId,expiresAt:result.expiresAt,prompt:result.prompt,locale:result.locale,context:result.context,
    facts:{role:facts.role,direction:facts.goal?.title??null,personalTasks:facts.tasks.map(({status,due})=>({status,due}))}};
}

export async function finishAiosQuestion(db:D1Database,a:AnswerProcessor,raw:unknown,source:'chatgpt'|'aios'='chatgpt'){
  checkOwner(a);const p=reply.safeParse(raw);if(!p.success)throw invalid();await a.validate(db);
  const {id,leaseId,text}=p.data,args=[...ownerArgs(a),id,leaseId];
  const written=await db.prepare(`UPDATE lg_core_conversations AS c SET reply=?6,reply_source=?7,answered_at=${now},
      automation_state='answered',automation_until=NULL
    WHERE ${workerScope} AND c.automation_job=?4 AND c.automation_lease=?5 AND c.automation_state='processing'
      AND c.reply IS NULL AND c.automation_until>${now} AND c.automation_facts=${snapshot}`).bind(...args,text,source).run();
  await a.validate(db);
  if(!written.meta.changes){
    const row=await db.prepare(`SELECT 1 ok FROM lg_core_conversations c WHERE ${workerScope} AND c.automation_job=?4 AND c.automation_lease=?5
      AND c.automation_state='answered' AND c.reply=?6 AND c.reply_source=?7 AND ${sourceAccess}`).bind(...args,text,source).first();
    if(!row){
      // If evidence moved mid-generation, allow an immediate fresh lease with the
      // new facts. Keeping the previous nonce prevents a stale retry from reclaiming.
      await db.prepare(`UPDATE lg_core_conversations AS c SET automation_state='queued',automation_facts=NULL,automation_until=NULL
        WHERE ${workerScope} AND c.automation_job=?4 AND c.automation_lease=?5 AND c.automation_state='processing'
          AND c.reply IS NULL AND c.automation_facts<>${snapshot}`).bind(...args).run();
      throw changed();
    }
  }
  return {id,status:'answered' as const,replayed:!written.meta.changes};
}

export async function readMyAiosJob(db:D1Database,a:Actor,raw:unknown){
  const p=one.safeParse(raw);if(!p.success)throw invalid();await a.validate(db);
  const row=await db.prepare(`SELECT c.request_id id,${aiosStatusSql} status FROM lg_core_conversations c
    WHERE c.workspace_id=? AND c.user_id=? AND c.access_scope=? AND c.request_id=? AND c.automation_job IS NOT NULL`)
    .bind(a.workspaceId,a.userId,chatScope(a),p.data.id).first<{id:string;status:AiosStatus}>();
  await a.validate(db);if(!row)throw missing();return row;
}
export async function cancelMyAiosJob(db:D1Database,a:Actor,raw:unknown){
  const p=one.safeParse(raw);if(!p.success)throw invalid();await a.validate(db);
  const fence=membershipFence(a);
  await db.prepare(`UPDATE lg_core_conversations AS c SET automation_state='cancelled',automation_lease=NULL,automation_until=NULL,automation_facts=NULL
    WHERE c.workspace_id=? AND c.user_id=? AND c.access_scope=? AND c.request_id=? AND c.reply IS NULL
    AND c.automation_state IN ('queued','processing') AND ${fence.sql}`)
    .bind(a.workspaceId,a.userId,chatScope(a),p.data.id,...fence.values).run();
  const own=await readMyAiosJob(db,a,p.data);if(own.status!=='cancelled')throw changed();return own;
}
