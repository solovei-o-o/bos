import { utcDateTime } from './date-time.ts';
import {manualContactSql} from './manual-contact.ts';
import {aduWorkerOrderSql} from './adu-partner-handoff.ts';
import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

type Actor = ResolvedSiteActor;
export const hasExecutiveChat = (actor: Actor) => ['owner','admin','buying_head'].includes(actor.appRole);
const hasOffice = (actor: Actor) => actor.appRole === 'owner' || actor.appRole === 'admin';
const content = (max: number) => z.string().trim().min(1).max(max);
const key = content(240);
const page = z.object({ before: utcDateTime.optional(), beforeKey: key.optional(), unread: z.enum(['1']).optional() }).strict()
  .refine(value => Boolean(value.before) === Boolean(value.beforeKey));
type EventRow = { eventKey: string; area: string; kind: string; label: string; at: string; readAt: string | null };
type Sql = { sql: string; args: string[] };

// Every branch owns its visibility predicate. No contact, prompt, webhook URL or response body is selected.
function eventSources(a: Actor): Sql[] {
  const office = hasOffice(a), w = a.workspaceId;
  const queries: Sql[] = [];
  const add = (sql: string, ...args: string[]) => { queries.push({sql,args}); };
  if (office || ['sales_head','manager','buying_head','affiliate_manager','affiliate'].includes(a.appRole)) {
    let where = '', restrictions: string[] = [];
    if (!office) {
      where += ' AND l.project_id IN (SELECT value FROM json_each(?))';
      restrictions = [JSON.stringify(a.projectIds)];
      if (a.appRole === 'manager') { where += ' AND l.operator_id=?'; restrictions.push(a.userId); }
      if (['buying_head','affiliate_manager','affiliate'].includes(a.appRole)) {
        const memberColumn = a.appRole === 'affiliate_manager' ? 'manager_member_id' : 'affiliate_member_id';
        where += ' AND EXISTS(SELECT 1 FROM lg_ops_partners b WHERE b.workspace_id=l.workspace_id AND b.project_id=l.project_id AND b.source_id=l.source_id AND b.' + memberColumn + '=?)';
        restrictions.push(a.membershipId || '');

      }
    }
    const partner = ['buying_head','affiliate_manager','affiliate'].includes(a.appRole);
    add(`SELECT 'lead/'||e.id AS eventKey, 'leads' AS area, CASE WHEN e.type='lead.qualify' AND json_extract(e.data_json,'$.status') IN ('confirmed','callback','rejected','new','contacting') THEN 'qualification.'||json_extract(e.data_json,'$.status') ELSE e.type END AS kind, s.name AS label,e.occurred_at AS at
      FROM lg_events e JOIN lg_leads l ON l.workspace_id=e.workspace_id AND l.id=e.lead_id
      JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id WHERE e.workspace_id=? AND l.is_test=0` + where + (partner ? " AND e.type IN ('lead.received','lead.qualify')" : ''),w,...restrictions);
    if (!partner) {
      add(`SELECT 'call/'||c.id,'leads','call.'||c.outcome,s.name,c.created_at FROM lg_calls c
        JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id
        WHERE c.workspace_id=? AND l.is_test=0`+where,w,...restrictions);
      add(`SELECT 'routing/'||d.id,'leads','lead.routed',s.name,d.created_at FROM lg_deliveries d
        JOIN lg_leads l ON l.workspace_id=d.workspace_id AND l.id=d.lead_id JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id
        WHERE d.workspace_id=? AND l.is_test=0`+where,w,...restrictions);
    }
    add(`SELECT 'feedback/'||f.id, 'leads', f.status, s.name, f.created_at FROM lg_feedback f
      JOIN lg_deliveries d ON d.workspace_id=f.workspace_id AND d.id=f.delivery_id JOIN lg_leads l ON l.workspace_id=d.workspace_id AND l.id=d.lead_id
      JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id WHERE f.workspace_id=? AND l.is_test=0`+where,w,...restrictions);
  }
  if (office || a.appRole === 'worker') add(`SELECT 'job/'||j.id||'/'||j.revision,'work',j.status,j.title,j.updated_at
    FROM lg_field_jobs j JOIN lg_leads l ON j.workspace_id=l.workspace_id AND j.lead_id=l.id AND j.project_id=l.project_id AND l.is_test=0
    WHERE j.workspace_id=?` + (office ? '' : ` AND ${manualContactSql('l')} AND ${aduWorkerOrderSql('j')} AND j.worker_member_id=? AND j.project_id IN (SELECT value FROM json_each(?))`),w,...(office ? [] : [a.membershipId || '', JSON.stringify(a.projectIds)]));
  if (office || a.appRole === 'finance') add(`SELECT 'finance/'||f.id,'finance',f.kind,coalesce(s.name,p.name,n.title,'Core'),f.created_at
    FROM lg_core_finance_entries f LEFT JOIN lg_sources s ON s.workspace_id=f.workspace_id AND s.id=f.source_id
    LEFT JOIN lg_projects p ON p.workspace_id=f.workspace_id AND p.id=f.project_id LEFT JOIN lg_core_nodes n ON n.workspace_id=f.workspace_id AND n.id=f.node_id WHERE f.workspace_id=?`,w);
  if (office || a.appRole==='finance') add("SELECT 'spend/'||f.id,'finance','spend',coalesce(s.name,p.name),f.created_at FROM lg_spend f JOIN lg_projects p ON p.workspace_id=f.workspace_id AND p.id=f.project_id LEFT JOIN lg_sources s ON s.workspace_id=f.workspace_id AND s.id=f.source_id WHERE f.workspace_id=? AND NOT EXISTS(SELECT 1 FROM lg_core_finance_entries ce WHERE ce.workspace_id=f.workspace_id AND ce.id=f.id AND ce.kind='media_spend')",w);
  if (a.appRole==='owner') add("SELECT 'goal/'||id,'goals',stage,title,created_at FROM lg_core_goal_changes WHERE workspace_id=?",w);
  if (office || a.appRole==='finance') add("SELECT 'budget/'||id,'budget',action,'',created_at FROM lg_core_budget_versions WHERE workspace_id=?",w);
  add("SELECT 'onboarding/'||id,'onboarding',step,'',created_at FROM lg_core_onboarding_events WHERE workspace_id=?"+(office?'':' AND actor_id=?'),w,...(office?[]:[a.userId]));
  if (office) {
    for (const [table,area] of [['lg_projects','planning'],['lg_sources','materials'],['lg_teams','office'],['lg_clients','office'],['lg_technical_tools','integration']] as const) {
      add(`SELECT '${table}/'||id||'/'||revision,'${area}',CASE WHEN revision=1 THEN 'created' ELSE 'updated' END,name,updated_at FROM ${table} WHERE workspace_id=?`,w);
    }
    add("SELECT 'access/'||id, CASE WHEN action LIKE 'material.%' THEN 'materials' ELSE 'office' END, action, coalesce(json_extract(data_json,'$.name'),''), created_at FROM lg_access_audit WHERE workspace_id=?", w);
    add("SELECT 'plan/'||id,'planning',kind,title,created_at FROM lg_core_plan_changes WHERE workspace_id=?", w);
    add("SELECT 'integration/'||id||'/'||state||'/'||attempts,'integration',state,coalesce(error_code,''),updated_at FROM lg_event_queue WHERE workspace_id=? AND state IN ('failed','dead','unknown','blocked','retry','suspended')",w);
  } else {
    add("SELECT 'plan/'||id,'planning',kind,title,created_at FROM lg_core_plan_changes WHERE workspace_id=? AND (actor_id=? OR EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE e.workspace_id=lg_core_plan_changes.workspace_id AND e.id=lg_core_plan_changes.entity_id AND e.assignee_id=? AND (?='0' OR NOT EXISTS(SELECT 1 FROM lg_core_node_projects p WHERE p.workspace_id=e.workspace_id AND p.node_id=e.node_id) OR EXISTS(SELECT 1 FROM lg_core_node_projects p WHERE p.workspace_id=e.workspace_id AND p.node_id=e.node_id AND p.project_id IN (SELECT value FROM json_each(?))))))", w,a.userId,a.membershipId || '', ['finance','tech'].includes(a.appRole)?'0':'1',JSON.stringify(a.projectIds));
  }
  return queries;
}
export async function readCoreFeed(db: D1Database, actor: Actor, query: unknown = {}) {
  const input = page.parse(query);
  await actor.validate(db);
  const queries = eventSources(actor).map(src => db.prepare(`WITH news(eventKey,area,kind,label,at) AS (${src.sql})
    SELECT n.*,r.read_at AS readAt FROM news n LEFT JOIN lg_core_read_receipts r
    ON r.workspace_id=? AND r.user_id=? AND r.event_key=n.eventKey
    WHERE 1=1 ${input.before ? 'AND (n.at,n.eventKey)<(?,?)' : ''} ${input.unread ? 'AND r.read_at IS NULL' : ''}
    ORDER BY n.at DESC,n.eventKey DESC LIMIT 41`).bind(...src.args,actor.workspaceId,actor.userId,...(input.before ? [input.before,input.beforeKey!] : [])));
  // D1 caps compound SELECT terms. Fetch bounded source pages in one consistent batch.
  const batches = await db.batch<EventRow>(queries);
  await actor.validate(db);
  const compare = (left:string,right:string) => left===right?0:left>right?-1:1;
  const ordered = batches.flatMap(result=>result.results).sort((a,b)=>compare(a.at,b.at)||compare(a.eventKey,b.eventKey));
  const events = ordered.slice(0,40);
  const last = events.at(-1);
  return {events, next: ordered.length>40 && last ? {before:last.at,beforeKey:last.eventKey} : null, observedAt:new Date().toISOString()};
}
async function markRead(db: D1Database, actor: Actor, body: unknown) {
  const {keys} = z.object({keys:z.array(key).min(1).max(40)}).strict().parse(body);
  const fence = membershipFence(actor), at=new Date().toISOString();
  await actor.validate(db);
  await db.batch(eventSources(actor).map(src=>db.prepare(`WITH news(eventKey,area,kind,label,at) AS (${src.sql})
    INSERT OR IGNORE INTO lg_core_read_receipts(workspace_id,user_id,event_key,read_at)
    SELECT ?,?,eventKey,? FROM news WHERE eventKey IN (SELECT value FROM json_each(?)) AND ${fence.sql}`)
    .bind(...src.args,actor.workspaceId,actor.userId,at,JSON.stringify(keys),...fence.values)));
  await actor.validate(db);
  return {ok:true};
}
export async function handleCoreDesk(request:Request,db:D1Database,actor:Actor) {
  const url=new URL(request.url);
  if (url.pathname!=='/api/core/feed') return null;
  try {
    if (request.method==='GET') return Response.json(await readCoreFeed(db,actor,Object.fromEntries(url.searchParams)));
    if (request.method==='POST') return Response.json(await markRead(db,actor,await request.json()));
    throw new RequestDenied(405,'core_method','Unsupported method.');
  } catch(error) { if (error instanceof z.ZodError || error instanceof SyntaxError) throw new RequestDenied(422,'core_input','Invalid request.'); throw error; }
}
