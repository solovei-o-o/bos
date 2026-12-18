import { RequestDenied } from './identity.ts'

export type ShiftState='available'|'on_call'|'wrap_up'|'break'|'lunch'|'away'|'offline'
export type ShiftRow={id:string;workspace_id:string;project_id:string;user_id:string;state:ShiftState;started_at:string;state_since:string;ended_at:string|null;missed_streak:number;auto_away:number;revision:number}
export type CallRow={workspace_id:string;project_id:string;user_id:string;call_id:string;shift_id:string|null;direction:'inbound'|'outbound';state:string;offered_at:string;answered_at:string|null;verified_answered:number|null;ended_at:string|null;eligible_offer:number;disposition:string|null;disposed_at:string|null;revision:number}
type Param=string|number|null
export const conflict=(message:string)=>new RequestDenied(409,'shift_conflict',message)
export const unavailable=()=>new RequestDenied(404,'shift_unavailable','The requested shift or call is unavailable.')
export const currentShiftState=(state:ShiftState):ShiftState=>state==='wrap_up'?'available':state
export const statement=(db:D1Database,sql:string,values:Param[]=[])=>db.prepare(sql).bind(...values)
export const activeShift=(db:D1Database,w:string,u:string)=>statement(db,`SELECT * FROM lg_agent_shifts s WHERE workspace_id=? AND user_id=? AND ended_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM lg_shift_deadlines d WHERE d.workspace_id=s.workspace_id AND d.shift_id=s.id AND d.due_at<=?)`,[w,u,new Date().toISOString()]).first<ShiftRow>()
export const shiftById=(db:D1Database,w:string,u:string,id:string)=>statement(db,'SELECT * FROM lg_agent_shifts WHERE workspace_id=? AND user_id=? AND id=?',[w,u,id]).first<ShiftRow>()
export const callById=(db:D1Database,w:string,u:string,id:string)=>statement(db,'SELECT * FROM lg_agent_shift_calls WHERE workspace_id=? AND user_id=? AND call_id=?',[w,u,id]).first<CallRow>()
export const managerGrant=(db:D1Database,w:string,u:string,p:string)=>statement(db,`SELECT 1 FROM lg_operator_grants g JOIN lg_projects p ON p.workspace_id=g.workspace_id AND p.id=g.project_id
  JOIN lg_members m ON m.workspace_id=g.workspace_id AND m.user_id=g.user_id
  WHERE g.workspace_id=? AND g.user_id=? AND g.project_id=? AND g.active=1 AND p.active=1 AND m.status='active' AND m.app_role IN ('manager','desk_supervisor')`,[w,u,p]).first()

export type Receipt={workspaceId:string;projectId:string;userId:string;receipt:string;signature:string;kind:string;at:string}
export async function replay(db:D1Database,i:Pick<Receipt,'workspaceId'|'userId'|'receipt'|'signature'>){
  const prior=await statement(db,'SELECT signature FROM lg_agent_shift_events WHERE workspace_id=? AND user_id=? AND receipt=?',[i.workspaceId,i.userId,i.receipt]).first<{signature:string}>()
  if(prior&&prior.signature!==i.signature)throw conflict('The request ID has already been used for another action.')
  return !!prior
}
type Guard={sql:string;values:Param[]}
type Change={shift?:ShiftRow;nextShift?:ShiftRow;call?:CallRow;nextCall?:CallRow;guards?:Guard[];afterReceipt?:(id:string)=>D1PreparedStatement[]}
export async function commitEvent(db:D1Database,input:Receipt,change:Change){
  const {shift,nextShift,call,nextCall}=change
  const guards:Guard[]=[...(change.guards||[])]
  if(shift)guards.push({sql:'EXISTS(SELECT 1 FROM lg_agent_shifts WHERE id=? AND revision=?)',values:[shift.id,shift.revision]})
  else if(nextShift)guards.push({sql:'NOT EXISTS(SELECT 1 FROM lg_agent_shifts WHERE workspace_id=? AND user_id=? AND ended_at IS NULL)',values:[input.workspaceId,input.userId]})
  if(call)guards.push({sql:'EXISTS(SELECT 1 FROM lg_agent_shift_calls WHERE workspace_id=? AND user_id=? AND call_id=? AND revision=?)',values:[call.workspace_id,call.user_id,call.call_id,call.revision]})
  else if(nextCall)guards.push({sql:'NOT EXISTS(SELECT 1 FROM lg_agent_shift_calls WHERE workspace_id=? AND user_id=? AND call_id=?)',values:[nextCall.workspace_id,nextCall.user_id,nextCall.call_id]})
  const id=crypto.randomUUID(),proof='EXISTS(SELECT 1 FROM lg_agent_shift_events WHERE id=?)'
  const changedState=nextShift&&nextShift.state!==shift?.state?nextShift.state:null
  const steps=[statement(db,`INSERT INTO lg_agent_shift_events(id,workspace_id,project_id,user_id,shift_id,call_id,receipt,signature,kind,state,at)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${guards.map(g=>g.sql).join(' AND ')||'1'} ON CONFLICT DO NOTHING`,
    [id,input.workspaceId,input.projectId,input.userId,nextShift?.id??shift?.id??nextCall?.shift_id??call?.shift_id??null,nextCall?.call_id??call?.call_id??null,input.receipt,input.signature,input.kind,changedState,input.at,...guards.flatMap(g=>g.values)])]
  if(nextShift)steps.push(statement(db,`INSERT INTO lg_agent_shifts(id,workspace_id,project_id,user_id,state,started_at,state_since,ended_at,missed_streak,auto_away,revision)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${proof} ON CONFLICT(id) DO UPDATE SET state=excluded.state,state_since=excluded.state_since,ended_at=excluded.ended_at,
    missed_streak=excluded.missed_streak,auto_away=excluded.auto_away,revision=excluded.revision`,[nextShift.id,nextShift.workspace_id,nextShift.project_id,nextShift.user_id,nextShift.state,nextShift.started_at,nextShift.state_since,nextShift.ended_at,nextShift.missed_streak,nextShift.auto_away,(shift?.revision??0)+1,id]))
  if(nextCall)steps.push(statement(db,`INSERT INTO lg_agent_shift_calls(workspace_id,project_id,user_id,call_id,shift_id,direction,state,offered_at,answered_at,verified_answered,ended_at,eligible_offer,disposition,disposed_at,revision)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${proof} ON CONFLICT(workspace_id,user_id,call_id) DO UPDATE SET state=excluded.state,offered_at=excluded.offered_at,
    answered_at=excluded.answered_at,verified_answered=excluded.verified_answered,ended_at=excluded.ended_at,disposition=excluded.disposition,disposed_at=excluded.disposed_at,revision=excluded.revision`,
    [nextCall.workspace_id,nextCall.project_id,nextCall.user_id,nextCall.call_id,nextCall.shift_id,nextCall.direction,nextCall.state,nextCall.offered_at,nextCall.answered_at,nextCall.verified_answered,nextCall.ended_at,nextCall.eligible_offer,nextCall.disposition,nextCall.disposed_at,(call?.revision??0)+1,id]))
  if(change.afterReceipt)steps.push(...change.afterReceipt(id))
  const result=await db.batch(steps)
  return !!result[0].meta.changes || await replay(db,input)
}
export function transition(s:ShiftRow,state:ShiftState,at:string):ShiftRow{
 return {...s,state,state_since:state===s.state?s.state_since:at,ended_at:state==='offline'?at:null,auto_away:state==='away'?s.auto_away:0}
}
