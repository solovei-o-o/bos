import { z } from 'zod';
import { clickUpPlanningId, clickUpPlanningTitle, configuredLists, getClickUpSyncConfig, readClickUpSyncPage } from './clickup.ts';
import { RequestDenied } from './identity.ts';

type Config = NonNullable<ReturnType<typeof getClickUpSyncConfig>>;
type RemoteTask = Awaited<ReturnType<typeof readClickUpSyncPage>>['tasks'][number];
type LoadPage = (page: number) => Promise<{tasks: RemoteTask[]; hasMore: boolean}>;
type Source = { title: string; dueDate: string | null; completed: boolean; updatedAt: number | null };
type Entry = {
  id: string; title: string; startDate: string; endDate: string; status: string; revision: number;
  source: string | null; sprintId: string | null; sprintStart: string | null; sprintEnd: string | null;
  goalId: string | null; goalStage: string | null; progress: string;
};
const kyivDay = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Kyiv', year:'numeric', month:'2-digit', day:'2-digit'});
const leaseMs = 120_000;

function taskPatch(remote: RemoteTask, id: string, entry: Entry | undefined, today: string) {
  if ((!entry && remote.completed) || (entry?.goalId && entry.goalStage !== 'active')) return null;
  const previous: Source | null = entry?.source ? JSON.parse(entry.source) : null;
  if (previous?.updatedAt != null && remote.updatedAt != null && previous.updatedAt > remote.updatedAt) return null;
  // The previous importer did not store a source snapshot. Keep an edited legacy plan on first adoption.
  const editedBeforeSync = entry && !previous && entry.revision > 1;
  const source: Source = {
    title: clickUpPlanningTitle(remote.name), dueDate: remote.dueDate, completed: remote.completed,
    updatedAt: remote.updatedAt ?? previous?.updatedAt ?? null,
  };
  // Keep a locally scheduled undated task on its original day. A linked sprint owns its date range.
  let start = entry?.startDate ?? today, end = entry?.endDate ?? today;
  if (!editedBeforeSync && source.dueDate && previous?.dueDate !== source.dueDate) {
    if (entry?.sprintId && !(entry.sprintStart && entry.sprintEnd && entry.sprintStart <= source.dueDate && source.dueDate <= entry.sprintEnd)) {
      source.dueDate = previous?.dueDate ?? null;
    } else {
      start = end = source.dueDate;
    }
  }
  let status = entry?.status ?? 'planned';
  if (source.completed !== previous?.completed) {
    if (source.completed && entry?.goalId && !entry.progress) {
      // Goal completion requires progress evidence. Recheck when the local report is filled in.
      source.completed = false;
    } else if (source.completed) {
      status = 'done';
    } else if (previous?.completed && status === 'done') {
      status = 'planned';
    }
  }
  const title = entry && (editedBeforeSync || previous?.title === source.title) ? entry.title : source.title;
  const snapshot = JSON.stringify(source);
  const changed = !entry || entry.title !== title || entry.startDate !== start || entry.endDate !== end || entry.status !== status;
  if (!changed && entry.source === snapshot) return null;
  return {id, url:remote.url, title, start, end, status, source:snapshot, revision:entry?.revision ?? null, previousSource:entry?.source ?? null, changed};
}

async function syncPage(db: D1Database, config: Config, page: number, run: string, loadPage: LoadPage) {
  const {workspaceId, listId, nodeId} = config;
  const allowed = await db.prepare(`SELECT EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=?1 AND id=?2)
    OR (?2='core' AND NOT EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=?1)) AS valid`)
    .bind(workspaceId,nodeId).first<number>('valid');
  if (!allowed) throw new RequestDenied(422, 'clickup_node_unavailable', 'Узел плана для ClickUp недоступен.');

  const remote = await loadPage(page);
  const unique = new Map<string, RemoteTask>();
  for (const task of remote.tasks) {
    const prior = unique.get(task.id);
    if (!prior || (task.updatedAt ?? 0) >= (prior.updatedAt ?? 0)) unique.set(task.id,task);
  }
  const tasks = [...unique.values()];
  const {hasMore} = remote;
  const ids = await Promise.all(tasks.map(task => clickUpPlanningId(workspaceId,task.id)));
  const entries = await db.prepare(`SELECT e.id,e.title,e.start_date AS startDate,e.end_date AS endDate,e.status,
    e.revision,e.clickup_source AS source,e.sprint_id AS sprintId,s.start_date AS sprintStart,s.end_date AS sprintEnd,
    e.goal_id AS goalId,g.stage AS goalStage,e.progress FROM lg_core_plan_entries e
    LEFT JOIN lg_core_plan_entries s ON s.workspace_id=e.workspace_id AND s.id=e.sprint_id AND s.kind='sprint'
    LEFT JOIN lg_core_goals g ON g.workspace_id=e.workspace_id AND g.id=e.goal_id
    WHERE e.workspace_id=? AND e.kind='task' AND e.id IN (SELECT value FROM json_each(?))`)
    .bind(workspaceId,JSON.stringify(ids)).all<Entry>();
  const byId = new Map(entries.results.map(entry => [entry.id,entry]));
  const at = new Date(), stamp = at.toISOString(), today = kyivDay.format(at);
  const patches = tasks.map((task,i) => taskPatch(task,ids[i],byId.get(ids[i]),today)).filter(patch => patch !== null);
  const rows = JSON.stringify(patches);
  // The lease ID fences an expired worker. Entry revisions fence concurrent changes from the planner.
  // A page of up to 100 tasks costs a fixed number of D1 statements.
  const held = 'EXISTS(SELECT 1 FROM lg_clickup_sync_state WHERE workspace_id=?2 AND list_id=?3 AND generation=?4)';
  const target = 'EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=?2 AND id=?6)';
  const insert = db.prepare(`INSERT INTO lg_core_plan_entries
    (id,workspace_id,node_id,kind,title,body,start_date,end_date,assignee_id,status,progress,
     revision,mutation_id,created_at,updated_at,clickup_source)
    SELECT value->>'id',?2,?6,'task',value->>'title',value->>'url',value->>'start',value->>'end',
      '@owner','planned','',1,?4||':'||(value->>'id'),?5,?5,value->>'source'
    FROM json_each(?1) WHERE value->>'revision' IS NULL AND ${held} AND ${target} ON CONFLICT(id) DO NOTHING`)
    .bind(rows,workspaceId,listId,run,stamp,nodeId);
  const update = db.prepare(`UPDATE lg_core_plan_entries AS e SET
    title=p.value->>'title',start_date=p.value->>'start',end_date=p.value->>'end',status=p.value->>'status',
    clickup_source=p.value->>'source',revision=e.revision+(p.value->>'changed'),
    mutation_id=CASE WHEN p.value->>'changed' THEN ?4||':'||e.id ELSE e.mutation_id END,
    updated_at=CASE WHEN p.value->>'changed' THEN ?5 ELSE e.updated_at END
    FROM json_each(?1) AS p
    WHERE e.workspace_id=?2 AND e.id=p.value->>'id' AND e.kind='task' AND e.revision=p.value->>'revision'
      AND e.clickup_source IS (p.value->>'previousSource') AND ${held}
      AND (e.goal_id IS NULL OR EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=e.workspace_id AND g.id=e.goal_id AND g.stage='active'))
      AND (e.sprint_id IS NULL OR (e.start_date=p.value->>'start' AND e.end_date=p.value->>'end') OR EXISTS(
        SELECT 1 FROM lg_core_plan_entries s WHERE s.workspace_id=e.workspace_id AND s.id=e.sprint_id AND s.kind='sprint'
        AND s.start_date<=p.value->>'start' AND s.end_date>=p.value->>'end'))`)
    .bind(rows,workspaceId,listId,run,stamp);
  const receipt = db.prepare(`INSERT INTO lg_core_plan_changes
    (id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at)
    SELECT e.mutation_id,e.workspace_id,'@clickup',e.mutation_id,e.id,e.node_id,e.id,
      CASE WHEN e.revision=1 THEN 'create_entry' ELSE 'update_task' END,e.title,?5
    FROM json_each(?1) p JOIN lg_core_plan_entries e ON e.id=p.value->>'id'
    WHERE e.workspace_id=?2 AND e.mutation_id=?4||':'||e.id AND ${held}`).bind(rows,workspaceId,listId,run,stamp);
  const cursor = db.prepare(`UPDATE lg_clickup_sync_state SET next_page=?5,
    completed_at=CASE WHEN ?5=0 THEN ?7 ELSE completed_at END,lease_until=0
    WHERE workspace_id=?2 AND list_id=?3 AND generation=?4 AND ${target} AND NOT EXISTS(
      SELECT 1 FROM json_each(?1) p LEFT JOIN lg_core_plan_entries e ON e.id=p.value->>'id' AND e.workspace_id=?2
      WHERE e.clickup_source IS NOT (p.value->>'source'))`).bind(rows,workspaceId,listId,run,hasMore?page+1:0,nodeId,stamp);
  const statements = [];
  if (nodeId === 'core') {
    statements.push(db.prepare(`INSERT INTO lg_core_nodes(workspace_id,id,parent_id,title)
      SELECT ?1,'core',NULL,'Core' WHERE NOT EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=?1)
      AND EXISTS(SELECT 1 FROM lg_clickup_sync_state WHERE workspace_id=?1 AND list_id=?2 AND generation=?3)
      ON CONFLICT(workspace_id,id) DO NOTHING`).bind(workspaceId,listId,run));
  }
  statements.push(insert,update,receipt,cursor);
  const results = await db.batch(statements);
  // If a person edited an entry during the fetch, resume the same page on the next trigger.
  return {status:hasMore || !results[results.length-1].meta.changes ? 'progress' : 'complete'} as const;
}

async function runPage(db: D1Database, config: Config, loadPage: LoadPage, expectedPage: number | null) {
  const run = crypto.randomUUID(), now = Date.now();
  const lock = await db.prepare(`INSERT INTO lg_clickup_sync_state(workspace_id,list_id,generation,lease_until,attempted_at)
    SELECT ?1,?2,?3,?4,?5 WHERE ?6 IS NULL OR ?6=0 OR EXISTS(
      SELECT 1 FROM lg_clickup_sync_state WHERE workspace_id=?1 AND list_id=?2)
    ON CONFLICT(workspace_id,list_id) DO UPDATE SET generation=excluded.generation,lease_until=excluded.lease_until,attempted_at=excluded.attempted_at
      WHERE lease_until<=?5 AND (?6 IS NULL OR next_page=?6)
    RETURNING next_page AS page`).bind(config.workspaceId,config.listId,run,now+leaseMs,now,expectedPage).first<{page:number}>();
  if (!lock) {
    if (expectedPage !== null && (await readCursor(db,config)).page !== expectedPage) {
      throw new RequestDenied(409,'clickup_cursor_conflict','Перечитайте позицию синхронизации ClickUp.');
    }
    return {status:'busy'} as const;
  }
  try {
    return await syncPage(db, config, lock.page, run, loadPage);
  } finally {
    await db.prepare('UPDATE lg_clickup_sync_state SET lease_until=0 WHERE workspace_id=? AND list_id=? AND generation=? AND lease_until<>0')
      .bind(config.workspaceId,config.listId,run).run();
  }
}

export async function runClickUpSync(env: {DB?: D1Database; LEADGEN_CLICKUP_CONFIG?: string}) {
  const raw = env.LEADGEN_CLICKUP_CONFIG;
  const config = getClickUpSyncConfig(raw);
  if (!config || !raw) return {status:'disabled'} as const;
  const db = env.DB;
  if (!db) throw new RequestDenied(503,'clickup_database_unavailable','Хранилище планирования недоступно.');
  const lists=configuredLists(raw,config.workspaceId).filter(row=>row.sync);
  let selected=config;
  if (lists.length>1) {
    // Stay within the existing one-page budget per invocation. A busy or
    // failing list must not block the others, and each keeps its own cursor.
    const candidate=await db.prepare(`SELECT j.value AS id FROM json_each(?) j
      LEFT JOIN lg_clickup_sync_state s ON s.workspace_id=? AND s.list_id=j.value
      WHERE coalesce(s.lease_until,0)<=? ORDER BY coalesce(s.attempted_at,0),j.key LIMIT 1`)
      .bind(JSON.stringify(lists.map(l=>l.listId)),config.workspaceId,Date.now()).first<{id:string}>();
    const source=lists.find(l=>l.listId===candidate?.id);
    if (!source) return {status:'busy'} as const;
    selected={workspaceId:config.workspaceId,listId:source.listId,nodeId:source.nodeId};
  }
  return runPage(db,selected,page => readClickUpSyncPage(raw,selected.workspaceId,page,selected.listId),null);
}

const pluginList = z.object({listId:z.string().regex(/^[1-9]\d{0,24}$/)}).strict();
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
});
const pluginPage = pluginList.extend({
  page:z.number().int().nonnegative().safe(),
  hasMore:z.boolean(),
  tasks:z.array(z.object({
    id:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/),
    name:z.string().trim().min(1).max(2000), dueDate:isoDay.nullable(), completed:z.boolean(),
    updatedAt:z.number().int().nonnegative().safe().nullish(),
  }).strict()).max(100),
}).strict();

const invalidPluginInput = () => new RequestDenied(422,'clickup_plugin_input','Проверьте данные страницы ClickUp.');
function pluginConfig(listId: string): Config {
  // The plugin can paginate in a different order from the HTTP API. Both sources share planning entry IDs.
  return {workspaceId:'leadgen-sites-v1', listId:'plugin:'+listId, nodeId:'core'};
}
async function readCursor(db: D1Database, config: Config) {
  const row = await db.prepare('SELECT next_page AS page,completed_at AS lastCompletedAt FROM lg_clickup_sync_state WHERE workspace_id=? AND list_id=?')
    .bind(config.workspaceId,config.listId).first<{page:number;lastCompletedAt:string|null}>();
  return row ?? {page:0,lastCompletedAt:null};
}

// Only exposed through the owner-authorized office MCP tools.
export async function readClickUpPluginCursor(db: D1Database, raw: unknown) {
  const result = pluginList.safeParse(raw);
  if (!result.success) throw invalidPluginInput();
  return readCursor(db,pluginConfig(result.data.listId));
}

export async function applyClickUpPluginPage(db: D1Database, raw: unknown) {
  const result = pluginPage.safeParse(raw);
  if (!result.success) throw invalidPluginInput();
  const {listId,page,hasMore,tasks} = result.data;
  if (new Set(tasks.map(task => task.id)).size !== tasks.length ||
      new TextEncoder().encode(JSON.stringify(result.data)).byteLength > 131072) throw invalidPluginInput();
  const incoming = tasks.map(task => ({
    ...task, url:'https://app.clickup.com/t/'+task.id, updatedAt:task.updatedAt ?? null,
  }));
  return runPage(db,pluginConfig(listId),async () => ({tasks:incoming,hasMore}),page);
}

// An owner-initiated single page uses the configured REST account and the
// scheduler's cursor/lease. The browser cannot choose a token or supply tasks.
export async function listProgress(db:D1Database,raw:string|undefined,workspaceId:string,listId:string){
  const list=configuredLists(raw,workspaceId).find(row=>row.listId===listId)
  if(!list)throw new RequestDenied(404,'clickup_unknown_list','List not configured.')
  const config={workspaceId,listId,nodeId:list.nodeId}
  return {...await readCursor(db,config),listId,name:list.name,nodeId:list.nodeId}
}
export async function syncSelected(db:D1Database,raw:string|undefined,workspaceId:string,listId:string,page:number,nodeId:string){
  const current=await listProgress(db,raw,workspaceId,listId)
  if(current.page!==page||current.nodeId!==nodeId)throw new RequestDenied(409,'clickup_cursor_conflict','Refresh the selected list.')
  const result=await runPage(db,{workspaceId,listId,nodeId},page=>readClickUpSyncPage(raw,workspaceId,page,listId),page)
  return {...result,cursor:await listProgress(db,raw,workspaceId,listId)}
}
