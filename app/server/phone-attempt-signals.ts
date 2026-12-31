import { z } from 'zod'
import { signalReasons,signalStages } from '../lib/shift-review.ts'
import { membershipFence,type ResolvedSiteActor } from './accounts.ts'
import { privateHeaders,RequestDenied } from './identity.ts'
import { id } from './telnyx-gateway.ts'

const input=z.object({
  id, projectId:z.string().min(1).max(160),
  stage:z.enum(signalStages), reason:z.enum(signalReasons).optional(),
}).strict().refine(v=>(v.stage==='blocked')===(v.reason!==undefined))
const deny=()=>new RequestDenied(403,'phone_signal_forbidden','Attempt diagnostics are limited to your desks.')
export const keepSignalDays=14

export async function saveAttemptSignal(request:Request,db:D1Database|undefined,actor:ResolvedSiteActor) {
  if(!db)throw new RequestDenied(503,'site_database_unavailable','Database unavailable.')
  if(request.method!=='POST')throw new RequestDenied(405,'phone_signal_method','Use POST.')
  if(actor.role!=='operator'||actor.appRole!=='manager'||!actor.membershipId||actor.membershipRole==='desk_supervisor')throw deny()
  const parsed=input.safeParse(await request.json().catch(()=>null))
  if(!parsed.success||new URL(request.url).search)throw new RequestDenied(422,'invalid_phone_signal','Invalid attempt diagnostic.')
  const {id,projectId,stage,reason}=parsed.data
  if(!actor.projectIds.includes(projectId))throw deny()
  await actor.validate(db)
  const w=actor.workspaceId,u=actor.userId,fence=membershipFence(actor),at=Date.now()
  const guard=`EXISTS(SELECT 1 FROM lg_operator_grants g JOIN lg_projects p
      ON p.workspace_id=g.workspace_id AND p.id=g.project_id AND p.active=1
    WHERE g.workspace_id=? AND g.user_id=? AND g.project_id=? AND g.active=1) AND ${fence.sql}`
  // A final packet can precede or outlive the original press. In either order keep
  // the first server timestamp, whether a click was observed, and the first final state.
  const insert=db.prepare(`INSERT INTO lg_phone_attempt_signals
      (workspace_id,user_id,id,project_id,received_at,pressed,stage,reason)
    SELECT ?,?,?,?,?,?,?,? WHERE ${guard}
      AND (EXISTS(SELECT 1 FROM lg_phone_attempt_signals WHERE workspace_id=? AND user_id=? AND id=?)
        OR (SELECT count(*) FROM lg_phone_attempt_signals WHERE workspace_id=? AND user_id=? AND received_at>=?)<600)
    ON CONFLICT(workspace_id,user_id,id) DO UPDATE SET
      pressed=max(pressed,excluded.pressed),
      stage=CASE WHEN stage='pressed' THEN excluded.stage ELSE stage END,
      reason=CASE WHEN stage='pressed' THEN excluded.reason ELSE reason END
    WHERE project_id=excluded.project_id`)
    .bind(w,u,id,projectId,new Date(at).toISOString(),Number(stage==='pressed'),stage,reason??null,
      w,u,projectId,...fence.values,w,u,id,w,u,new Date(at-3_600_000).toISOString())
  // Bounded, opportunistic cleanup on new traffic. No timer or polling.
  const writes=[insert]
  if(stage==='pressed')writes.push(db.prepare(`DELETE FROM lg_phone_attempt_signals WHERE rowid IN
    (SELECT rowid FROM lg_phone_attempt_signals WHERE workspace_id=? AND received_at<? AND ${guard}
      ORDER BY received_at LIMIT 100)`).bind(w,new Date(at-keepSignalDays*86_400_000).toISOString(),w,u,projectId,...fence.values))
  const [result]=await db.batch(writes)
  if(!result.meta.changes)throw deny()
  return Response.json({ok:true},{headers:privateHeaders})
}
