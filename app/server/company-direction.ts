import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';

export type Direction = {id:string;title:string;outcome:string;revision:number};
// An explicit owner selection takes precedence over the initially published Core goal.
export const currentDirectionGoal = `g.node_id='core' AND g.stage='active' AND g.id=COALESCE(
  (SELECT d.goal_id FROM lg_core_directions d WHERE d.workspace_id=g.workspace_id ORDER BY d.revision DESC LIMIT 1),
  (SELECT c.goal_id FROM lg_core_goal_changes c WHERE c.workspace_id=g.workspace_id
    AND c.request_id IN ('astra-garage-visits-v1','corporate-profit-direction-v1')
    ORDER BY CASE c.request_id WHEN 'astra-garage-visits-v1' THEN 0 ELSE 1 END,c.created_at DESC,c.id LIMIT 1))`;
export async function readDirection(db:D1Database,a:ResolvedSiteActor) {
  await a.validate(db);
  const [selected,goals]=await db.batch([
    db.prepare('SELECT COALESCE(max(revision),0) AS revision FROM lg_core_directions WHERE workspace_id=?').bind(a.workspaceId),
    db.prepare('SELECT g.id,g.title,g.outcome,g.revision FROM lg_core_goals g WHERE g.workspace_id=? AND '+currentDirectionGoal).bind(a.workspaceId),
  ]);
  await a.validate(db);
  return {directionRevision:Number((selected.results[0] as {revision:number}).revision),direction:(goals.results[0] as Direction|undefined)??null};
}
export async function selectDirection(db:D1Database,a:ResolvedSiteActor,raw:unknown){
  if(a.appRole!=='owner')throw new RequestDenied(403,'direction_owner','Only the owner can select the company direction.');
  const p=z.object({goalId:z.string().min(1).max(160),revision:z.number().int().nonnegative()}).strict().safeParse(raw);
  if(!p.success)throw new RequestDenied(422,'direction_input','Choose an active Core goal.');
  await a.validate(db);
  const {goalId,revision}=p.data, fence=membershipFence(a);
  const changed=await db.prepare(`INSERT INTO lg_core_directions(workspace_id,revision,goal_id,selected_by,selected_at)
    SELECT ?,?,?,?,? WHERE ${fence.sql} AND EXISTS(SELECT 1 FROM lg_core_goals
    WHERE workspace_id=? AND id=? AND node_id='core' AND stage='active')
    AND (SELECT COALESCE(max(revision),0) FROM lg_core_directions WHERE workspace_id=?)=?`)
    .bind(a.workspaceId,revision+1,goalId,a.userId,new Date().toISOString(),...fence.values,a.workspaceId,goalId,a.workspaceId,revision).run();
  const current=await readDirection(db,a);
  if(!changed.meta.changes && !(current.directionRevision===revision+1 && current.direction?.id===goalId))
    throw new RequestDenied(409,'direction_changed','The direction or goal changed. Refresh the current goals.');
  return current;
}
export async function handleDirection(req:Request,db:D1Database,a:ResolvedSiteActor){
  if(new URL(req.url).pathname!=='/api/core/direction')return null;
  if(req.method==='GET')return Response.json(await readDirection(db,a));
  if(req.method==='POST')return Response.json(await selectDirection(db,a,await req.json().catch(()=>null)));
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
