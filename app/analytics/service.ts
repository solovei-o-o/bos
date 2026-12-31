import {createHash} from 'node:crypto';
import {z} from 'zod';
import {RequestDenied} from '../server/identity.ts';
import {membershipFence,type ResolvedSiteActor} from '../server/accounts.ts';
import charter from '../office-surface/lib/founder-principles.json' with {type:'json'};
import {selectShortcut,selectTip,summarizeRow,workflows,type Counters,type Shortcut,type Workflow} from './model.ts';

const windowDays = 28;
const minimumGroup = 5;
const today = () => new Date().toISOString().slice(0,10);
const fromDay = () => new Date(Date.now() - (windowDays - 1) * 86_400_000).toISOString().slice(0,10);
const sums = 'workflow, sum(saved) AS saved, sum(invalid) AS invalid, sum(conflict) AS conflict, sum(unavailable) AS unavailable';
const empty = {state:'unset', shortcut:'automatic'} as const;

function identity(actor: ResolvedSiteActor) {
  return createHash('sha256').update(JSON.stringify(['workflow-statistics-v1',actor.workspaceId,actor.userId])).digest('hex');
}
export const preferencesInput = z.object({
  consent:z.boolean(), shortcut:z.enum(['automatic','planning','goals','handoffs','hidden']), reset:z.boolean().optional(),
}).strict();

export async function purgeOldUsage(db:D1Database) {
  await db.prepare('DELETE FROM corporation_usage_days WHERE day < ?').bind(fromDay()).run();
}
export async function readPreferences(db:D1Database,actor:ResolvedSiteActor) {
  await actor.validate(db);
  const subject = identity(actor);
  const [,prefs,stats] = await db.batch([
    db.prepare('DELETE FROM corporation_usage_days WHERE day < ?').bind(fromDay()),
    db.prepare('SELECT consent, shortcut FROM corporation_usage_preferences WHERE workspace_id=? AND subject_key=?').bind(actor.workspaceId,subject),
    db.prepare(`SELECT ${sums} FROM corporation_usage_days WHERE workspace_id=? AND subject_key=? AND day BETWEEN ? AND ? GROUP BY workflow`)
      .bind(actor.workspaceId,subject,fromDay(),today()),
  ]);
  const row = prefs.results[0] as {consent:number;shortcut:Shortcut} | undefined;
  const pref = row ? {state:row.consent === 1 ? 'on' : 'off', shortcut:row.shortcut} : empty;
  await actor.validate(db);
  const recent = pref.state === 'on' ? stats.results as Counters[] : [];
  return {
    ...pref, recommended: selectShortcut(pref.shortcut, recent), tip: selectTip(pref.shortcut, recent),
    owner: actor.appRole === 'owner', days: windowDays,
  };
}
export async function savePreferences(db:D1Database,actor:ResolvedSiteActor,raw:unknown) {
  const parsed = preferencesInput.safeParse(raw);
  if (!parsed.success) throw new RequestDenied(422,'usage_invalid','Перевірте вибрані налаштування.');
  const {consent,shortcut,reset} = parsed.data;
  const subject = identity(actor);
  await actor.validate(db);
  const access = membershipFence(actor);
  const queries = [db.prepare(`INSERT INTO corporation_usage_preferences (workspace_id,subject_key,consent,shortcut)
    SELECT ?,?,?,? WHERE ${access.sql}
    ON CONFLICT(workspace_id,subject_key) DO UPDATE SET consent=excluded.consent,shortcut=excluded.shortcut`)
    .bind(actor.workspaceId,subject,consent?1:0,shortcut,...access.values)];
  if (!consent || reset) {
    queries.push(db.prepare(`DELETE FROM corporation_usage_days WHERE workspace_id=? AND subject_key=? AND ${access.sql}`)
      .bind(actor.workspaceId,subject,...access.values));
  }
  await db.batch(queries);
  return readPreferences(db,actor);
}

const outcomes = ['saved','invalid','conflict','unavailable'] as const;
type Outcome = (typeof outcomes)[number];
export function outcomeForStatus(status:number):Outcome|null {
  if(status >= 200 && status < 300) return 'saved';
  if(status === 409) return 'conflict';
  if(status === 422) return 'invalid';
  return status >= 500 && status < 600 ? 'unavailable' : null;
}
export async function recordOutcome(db:D1Database,actor:ResolvedSiteActor,workflow:Workflow,outcome:Outcome) {
  if (!workflows.includes(workflow) || !outcomes.includes(outcome)) return;
  const subject = identity(actor);
  await actor.validate(db);
  const access = membershipFence(actor);
  await db.batch([
    db.prepare('DELETE FROM corporation_usage_days WHERE day < ?').bind(fromDay()),
    db.prepare(`INSERT INTO corporation_usage_days(workspace_id,subject_key,day,workflow,${outcome})
      SELECT workspace_id,subject_key,?,?,1 FROM corporation_usage_preferences WHERE workspace_id=? AND subject_key=? AND consent=1 AND ${access.sql}
      ON CONFLICT(workspace_id,subject_key,day,workflow) DO UPDATE SET ${outcome}=${outcome}+1`)
      .bind(today(),workflow,actor.workspaceId,subject,...access.values),
  ]);
}
export async function readUsabilitySummary(db:D1Database,actor:ResolvedSiteActor) {
  if (actor.appRole !== 'owner') throw new RequestDenied(403,'usage_owner','Зведення доступне власнику.');
  await actor.validate(db);
  await purgeOldUsage(db);
  const from = fromDay(), to=today();
  const [activity, tasks] = await Promise.all([
    db.prepare(`SELECT ${sums} FROM corporation_usage_days WHERE workspace_id=? AND day BETWEEN ? AND ?
      GROUP BY workflow HAVING COUNT(DISTINCT subject_key)>=? ORDER BY workflow`)
      .bind(actor.workspaceId,from,to,minimumGroup).all<Counters>(),
    db.prepare(`SELECT COUNT(*) AS total, COUNT(CASE WHEN status='done' THEN 1 END) AS done
      FROM lg_core_plan_entries WHERE workspace_id=? AND kind='task'`)
      .bind(actor.workspaceId).first<{total:number;done:number}>(),
  ]);
  await actor.validate(db);
  return {
    from,to,minimumGroup,unit:'CRM save requests',periodDays:windowDays,
    workflows:activity.results.map(summarizeRow),
    tasks:tasks && {total:tasks.total, done:tasks.done, open:tasks.total-tasks.done, basis:'current CRM task status'},
    interpretation:'Лічильники показують результати спроб зберегти зміни у CRM через вебінтерфейс або Dot. Кожна повторна спроба рахується окремо. Причини труднощів перевіряють із командою.',
    charter:{url:'/charter.html',version:charter.version,goals:charter.principles.map(({id,title,trajectory,measurement})=>({id,title,trajectory,measurement}))},
  };
}
