import { displayPreferences } from './display-preferences.ts';
import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

export const launchGoalId='office-onboarding-financial-plan';
type Actor=ResolvedSiteActor;
type Member={principalId:string;name:string;appRole:string;memberState:string;roleRead:number;goalRead:number;ready:number};
const selfId=(a:Actor)=>a.appRole==='owner'?'@owner':a.membershipId!;
const leadership=(a:Actor)=>a.appRole==='owner'||a.appRole==='admin';
const memberSelect='principal_id AS principalId,name,app_role AS appRole,member_state AS memberState,role_read AS roleRead,goal_read AS goalRead,ready';

export async function readOnboarding(db:D1Database,a:Actor) {
  await a.validate(db);
  const [people,goal]=await Promise.all([
    db.prepare('SELECT '+memberSelect+' FROM lg_core_onboarding_roster WHERE workspace_id=?'+(leadership(a)?'':' AND principal_id=?')+' ORDER BY ready,member_state,name,principal_id')
      .bind(a.workspaceId,...(leadership(a)?[]:[selfId(a)])).all<Member>(),
    db.prepare("SELECT id,title,outcome,revision,stage FROM lg_core_goals WHERE id=? AND workspace_id=? AND stage IN ('active','completed')").bind(launchGoalId,a.workspaceId).first<{id:string;title:string;outcome:string;revision:number;stage:string}>()
  ]);
  await a.validate(db);
  const me=people.results.find(r=>r.principalId===selfId(a));
  if(!me)throw new RequestDenied(403,'onboarding_unavailable','Onboarding access changed.');
  return {me,goal,roster:leadership(a)?people.results:null,observedAt:new Date().toISOString()};
}
export async function completeCheckpoint(db:D1Database,a:Actor,body:unknown) {
  const input=z.object({step:z.enum(['role','goal']),goalRevision:z.number().int().positive().optional()}).strict().parse(body);
  const fence=membershipFence(a);
  await a.validate(db);
  const eligible=input.step==='goal' ? " AND r.role_read=1 AND r.goal_read=0 AND EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=r.workspace_id AND g.id=? AND g.revision=? AND g.stage IN ('active','completed'))" : '';
  await db.prepare(`INSERT INTO lg_core_onboarding_events(id,workspace_id,principal_id,actor_id,scope_key,step,goal_revision,created_at)
    SELECT ?,r.workspace_id,r.principal_id,?,r.scope_key,?,?,? FROM lg_core_onboarding_roster r
    WHERE r.workspace_id=? AND r.principal_id=? AND r.member_state='active' AND ${fence.sql}${eligible}
    ON CONFLICT DO NOTHING`)
    .bind(crypto.randomUUID(),a.userId,input.step,input.step==='goal'?(input.goalRevision??null):null,new Date().toISOString(),a.workspaceId,selfId(a),
      ...fence.values,...(input.step==='goal'?[launchGoalId,input.goalRevision??-1]:[])).run();
  const state=await readOnboarding(db,a);
  const current=input.step==='role'?state.me.roleRead:state.me.goalRead && state.goal?.revision===input.goalRevision;
  if(!current)throw new RequestDenied(409,'onboarding_changed','Refresh your role and goal before confirming.');
  return state;
}
export async function handleOnboarding(request:Request,db:D1Database,a:Actor) {
  const path = new URL(request.url).pathname;
  if(path==='/api/core/display-preferences') return displayPreferences(request,db,a);
  if(path!=='/api/core/onboarding')return null;
  if(request.method==='GET')return Response.json(await readOnboarding(db,a));
  if(request.method!=='POST')throw new RequestDenied(405,'office_method','Unsupported method.');
  try{return Response.json(await completeCheckpoint(db,a,await request.json()));}
  catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'onboarding_input','Check the checkpoint.');throw e;}
}
