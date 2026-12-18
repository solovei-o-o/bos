import { z } from 'zod';
import { isCrmExecutive, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

const recipientRoles = ['sales_head', 'manager', 'worker', 'affiliate_manager', 'affiliate'];
const recipientRoleSql = "('sales_head','manager','worker','affiliate_manager','affiliate')";
const id = z.string().trim().min(1).max(160);
const content = (limit: number) => z.string().trim().min(1).max(limit)
  .refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const assignment = z.object({ requestId: id, recipientId: id, title: content(160), instruction: content(6000) }).strict();
const changes = z.object({
  id, revision: z.number().int().positive(), status: z.enum(['in_progress', 'completed']), result: content(6000).optional(),
}).strict().refine(input => input.status === 'completed' ? Boolean(input.result) : input.result === undefined);

type Row = Record<string, unknown>;
const eligible = (actor: ResolvedSiteActor) => Boolean(actor.membershipId && recipientRoles.includes(actor.appRole));
const taskDto = (row: Row) => ({
  id: String(row.id), recipientId: String(row.recipient_member_id), recipientName: String(row.recipient_name),
  title: String(row.title), instruction: String(row.instruction), status: String(row.status), result: row.result ?? null,
  revision: Number(row.revision), createdAt: String(row.created_at), updatedAt: String(row.updated_at), completedAt: row.completed_at ?? null,
});
const base = `SELECT task.*, member.name AS recipient_name FROM lg_team_dot_tasks task
  JOIN lg_members member ON member.workspace_id=task.workspace_id AND member.id=task.recipient_member_id`;

export async function teamDotContext(db: D1Database, actor: ResolvedSiteActor, limit = 200) {
  const canAssign = isCrmExecutive(actor);
  if (!canAssign && !eligible(actor)) throw new RequestDenied(403, 'team_dot_forbidden', 'Эта роль не имеет доступа к поручениям ассистента.');
  await actor.validate(db);
  const scope = canAssign ? '' : ' AND task.recipient_member_id=?';
  const tasks = db.prepare(`${base} WHERE task.workspace_id=?${scope}
    ORDER BY (task.status='completed'), task.updated_at DESC,task.id DESC LIMIT ?`)
    .bind(actor.workspaceId, ...(canAssign ? [] : [actor.membershipId!]), limit + 1).all<Row>();
  const recipients = canAssign ? db.prepare(`SELECT id,name,app_role,project_ids_json FROM lg_members
    WHERE workspace_id=? AND status='active' AND user_id IS NOT NULL AND app_role IN ${recipientRoleSql}
    ORDER BY name,id LIMIT 501`).bind(actor.workspaceId).all<Row>() : Promise.resolve({ results: [] as Row[] });
  const [taskRows, memberRows] = await Promise.all([tasks, recipients]);
  await actor.validate(db);
  return {
    canAssign,
    tasks: taskRows.results.slice(0, limit).map(taskDto), moreTasks: taskRows.results.length > limit,
    recipients: memberRows.results.map(row => ({ id: String(row.id), name: String(row.name), appRole: String(row.app_role),
      projectIds: JSON.parse(String(row.project_ids_json)) as string[] })),
  };
}

export async function assignTeamDotTask(db: D1Database, actor: ResolvedSiteActor, body: unknown) {
  if (!isCrmExecutive(actor)) throw new RequestDenied(403, 'team_dot_assign_forbidden', 'Назначать задачи может владелец или администратор.');
  const input = assignment.parse(body);
  await actor.validate(db);
  const taskId = crypto.randomUUID();
  const now = new Date().toISOString();
  const fence = membershipFence(actor);
  await db.prepare(`INSERT INTO lg_team_dot_tasks(id,workspace_id,request_id,recipient_member_id,created_by,title,instruction,status,revision,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,'queued',1,?,? WHERE ${fence.sql} AND EXISTS(
      SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND user_id IS NOT NULL AND app_role IN ${recipientRoleSql})
    ON CONFLICT(workspace_id,created_by,request_id) DO NOTHING`)
    .bind(taskId, actor.workspaceId, input.requestId, input.recipientId, actor.userId, input.title, input.instruction,
      now, now, ...fence.values, actor.workspaceId, input.recipientId).run();
  const saved = await db.prepare(`${base} WHERE task.workspace_id=? AND task.created_by=? AND task.request_id=?`)
    .bind(actor.workspaceId, actor.userId, input.requestId).first<Row>();
  await actor.validate(db);
  if (!saved) throw new RequestDenied(409, 'team_dot_recipient_unavailable', 'Исполнитель неактивен или его роль изменилась.');
  if (saved.recipient_member_id !== input.recipientId || saved.title !== input.title || saved.instruction !== input.instruction) {
    throw new RequestDenied(409, 'team_dot_request_conflict', 'Этот запрос уже использован для другой задачи.');
  }
  return { task: taskDto(saved), replayed: saved.id !== taskId };
}

async function updateTeamDotTask(db: D1Database, actor: ResolvedSiteActor, body: unknown) {
  if (!eligible(actor)) throw new RequestDenied(403, 'team_dot_update_forbidden', 'Задачу может обновить назначенный исполнитель.');
  const input = changes.parse(body);
  const recipientId = actor.membershipId!;
  await actor.validate(db);
  const now = new Date().toISOString();
  const resultText = input.result ?? null;
  const previous = input.status === 'completed' ? 'in_progress' : 'queued';
  const fence = membershipFence(actor);
  const update = await db.prepare(`UPDATE lg_team_dot_tasks SET status=?, result=?, revision=revision+1, updated_at=?, completed_at=?
    WHERE workspace_id=? AND recipient_member_id=? AND id=? AND status=? AND revision=? AND ${fence.sql}`)
    .bind(input.status, resultText, now, input.status === 'completed' ? now : null,
      actor.workspaceId, recipientId, input.id, previous, input.revision, ...fence.values).run();
  const task = await db.prepare(`${base} WHERE task.workspace_id=? AND task.recipient_member_id=? AND task.id=?`)
    .bind(actor.workspaceId, recipientId, input.id).first<Row>();
  await actor.validate(db);
  if (!task) throw new RequestDenied(404, 'team_dot_task_unavailable', 'Задача недоступна.');
  if (!update.meta.changes && (task.revision !== input.revision + 1 || task.status !== input.status || task.result !== resultText)) {
    throw new RequestDenied(409, 'team_dot_task_changed', 'Задача изменилась. Обновите список.');
  }
  return { task: taskDto(task), replayed: !update.meta.changes };
}

export async function handleTeamDotRequest(request: Request, db: D1Database, actor: ResolvedSiteActor): Promise<Response | null> {
  if (!/^\/api\/(?:admin\/)?leadgen\/ops\/dot\/?$/.test(new URL(request.url).pathname)) return null;
  if (request.method === 'GET') return Response.json(await teamDotContext(db, actor));
  if (request.method !== 'POST') throw new RequestDenied(405, 'team_dot_method', 'Действие недоступно.');
  try {
    const { action, ...body } = z.object({ action: z.enum(['assign', 'update']) }).passthrough().parse(await request.json());
    return Response.json(action === 'assign' ? await assignTeamDotTask(db, actor, body) : await updateTeamDotTask(db, actor, body));
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      throw new RequestDenied(422, 'team_dot_input_invalid', 'Проверьте поля поручения ассистента.');
    }
    throw error;
  }
}
