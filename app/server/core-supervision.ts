import type {ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';
import {readDirection} from './company-direction.ts';
import {runSymbiotic} from './symbiotic-monitor.ts';
import {readOnboarding,launchGoalId} from './core-onboarding.ts';
import {readGoalControl} from './core-goals.ts';
import {readBudgetProgress} from './core-budget.ts';

export async function officeFocus(db:D1Database,actor:ResolvedSiteActor) {
  const canBudget=['owner','admin','finance'].includes(actor.appRole);
  const [onboarding,goals,budget,direction]=await Promise.all([readOnboarding(db,actor),readGoalControl(db,actor),
    canBudget?readBudgetProgress(db,actor.workspaceId):null,readDirection(db,actor)]);
  const last=actor.appRole==='owner'?await db.prepare('SELECT day,created_at AS at FROM lg_core_control_runs WHERE workspace_id=? ORDER BY day DESC LIMIT 1').bind(actor.workspaceId).first<{day:string;at:string}>():null;
  await actor.validate(db);
  return {...direction,observedAt:new Date().toISOString(),me:onboarding.me,goal:onboarding.goal,launchGoalId,goals,budget,lastReview:last,
    roster:onboarding.roster?{total:onboarding.roster.length,ready:onboarding.roster.filter(m=>m.ready).length,
      pendingAccess:onboarding.roster.filter(m=>m.memberState==='pending').length}:null};
}
// Scheduled owner reviews route observed exceptions using the same policy as an on-demand run.
export async function reviewExecution(db:D1Database,actor:ResolvedSiteActor) {
  if(actor.appRole!=='owner')throw new RequestDenied(403,'review_requires_owner','Owner execution review required.');
  const monitor=await runSymbiotic(db,actor);
  const focus=await officeFocus(db,actor),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const summary={active:focus.goals.active,open:focus.goals.open,blocked:focus.goals.blocked,overdue:focus.goals.overdue,withoutTasks:focus.goals.withoutTasks,
    onboarding:focus.roster,budget:focus.budget,directionId:focus.direction?.id??null,goalId:focus.goal?.id??null};
  await db.prepare('INSERT INTO lg_core_control_runs(workspace_id,day,actor_id,created_at,summary_json) VALUES(?,?,?,?,?) ON CONFLICT(workspace_id,day) DO NOTHING')
    .bind(actor.workspaceId,day,actor.userId,focus.observedAt,JSON.stringify(summary)).run();
  const saved=await db.prepare('SELECT created_at AS at,summary_json AS evidence FROM lg_core_control_runs WHERE workspace_id=? AND day=?').bind(actor.workspaceId,day).first<{at:string;evidence:string}>();
  if(!saved)throw new Error('Review missing.');
  return {day,at:saved.at,recorded:JSON.parse(saved.evidence),current:summary,monitor};
}
export async function handleFocus(req:Request,db:D1Database,a:ResolvedSiteActor){
  if(new URL(req.url).pathname!=='/api/core/focus')return null;
  if(req.method!=='GET')throw new RequestDenied(405,'office_method','Unsupported method.');
  return Response.json(await officeFocus(db,a));
}
