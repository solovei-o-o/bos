import {z} from 'zod'
import {hasDeskSupervision,membershipFence,type ResolvedSiteActor} from './accounts.ts'
import {privateHeaders,RequestDenied} from './identity.ts'
import {activeShift,callById,commitEvent,conflict,currentShiftState,replay,statement,transition,unavailable,type ShiftRow} from './shift-store.ts'
import {shiftReport} from './shift-reports.ts'
import {closeDueShifts,deadlineAtStart,finishShift} from './shift-deadlines.ts'
import {handleShiftControls} from './shift-controls.ts'
import type {ShiftCarrier} from './shift-call-ledger.ts'
export {recordShiftCallEvent,recordVerifiedOutboundResult,shiftRoutingState,type ShiftCallEvent} from './shift-calls.ts'

const id=z.string().min(1).max(512)
const dispositions=z.enum(['booked','callback','not_qualified','no_answer','hang_up','wrong_number'])
const actionInput=z.discriminatedUnion('action',[
 z.object({action:z.literal('start'),projectId:id,requestId:id}).strict(),
 z.object({action:z.enum(['ready','break','lunch','away','end']),shiftId:id,requestId:id}).strict(),
 z.object({action:z.literal('dispose'),callId:id,shiftId:id.optional(),disposition:dispositions,requestId:id}).strict(),
])
function deskGrant(a:ResolvedSiteActor,projectId:string){
 const f=membershipFence(a)
 return {sql:`(${f.sql}) AND EXISTS (SELECT 1 FROM lg_operator_grants g JOIN lg_projects p ON p.workspace_id=g.workspace_id AND p.id=g.project_id
   WHERE g.workspace_id=? AND g.user_id=? AND g.project_id=? AND g.active=1 AND p.active=1)`,values:[...f.values,a.workspaceId,a.userId,projectId]}
}
async function me(db:D1Database,a:ResolvedSiteActor){
 const w=a.workspaceId,u=a.userId,f=membershipFence(a)
 const results=await db.batch<Record<string,unknown>>([
  statement(db,`SELECT p.id,p.name FROM lg_projects p JOIN lg_operator_grants g ON g.workspace_id=p.workspace_id AND g.project_id=p.id WHERE p.workspace_id=? AND g.user_id=? AND g.active=1 AND p.active=1 AND ${f.sql} ORDER BY p.name,p.id`,[w,u,...f.values]),
  statement(db,`SELECT s.*,d.planned_end AS plannedEnd,d.due_at AS dueAt FROM lg_agent_shifts s
    LEFT JOIN lg_shift_deadlines d ON d.workspace_id=s.workspace_id AND d.shift_id=s.id
    WHERE s.workspace_id=? AND s.user_id=? AND s.ended_at IS NULL`,[w,u]),
  statement(db,`SELECT c.call_id AS id FROM lg_agent_shift_calls c
    JOIN lg_agent_shifts s ON s.id=c.shift_id AND s.project_id=c.project_id AND s.user_id=c.user_id AND s.workspace_id=c.workspace_id
    JOIN lg_operator_grants g ON g.workspace_id=c.workspace_id AND g.project_id=c.project_id AND g.user_id=c.user_id AND g.active=1
    JOIN lg_projects p ON p.workspace_id=g.workspace_id AND p.id=g.project_id AND p.active=1
    WHERE s.workspace_id=? AND s.user_id=? AND s.ended_at IS NULL AND c.direction='outbound' AND c.ended_at IS NULL
    ORDER BY c.offered_at,c.call_id LIMIT 1`,[w,u]),
 ])
 const s=results[1].results[0] as unknown as (ShiftRow&{plannedEnd:string|null;dueAt:string|null})|undefined
 return {projects:results[0].results,shift:s?{id:s.id,projectId:s.project_id,state:currentShiftState(s.state),startedAt:s.started_at,stateSince:s.state_since,autoAway:!!s.auto_away,plannedEnd:s.plannedEnd,dueAt:s.dueAt}:null,pendingDispositions:[],activeOutboundCallId:results[2].results[0]?.id??null,serverTime:new Date().toISOString()}
}
async function act(db:D1Database,a:ResolvedSiteActor,data:z.infer<typeof actionInput>){
 const w=a.workspaceId,u=a.userId,receipt='agent:'+data.requestId
 // Ignore an optional shiftId in a call disposition; the call itself determines its shift.
 const signature=JSON.stringify(data.action==='dispose'?[data.action,data.callId,data.disposition]:[data.action,data.action==='start'?data.projectId:data.shiftId])
 const key={workspaceId:w,userId:u,receipt,signature}
 if(await replay(db,key))return
 for(let retry=0;retry<3;retry++){
  const shift=await activeShift(db,w,u),at=new Date().toISOString()
  if(await replay(db,key))return
  if(data.action==='dispose'){
   const call=await callById(db,w,u,data.callId)
   if(!call)throw unavailable()
   const guard=deskGrant(a,call.project_id)
   if(!await statement(db,'SELECT 1 WHERE '+guard.sql,guard.values).first())throw unavailable()
   if(!call.ended_at||(!call.answered_at&&!(call.direction==='outbound'&&['ended','failed'].includes(call.state))))throw conflict('This call does not require a disposition.')
   if(call.disposition)throw conflict('A disposition has already been recorded.')
   const sameShift=shift?.id===call.shift_id?shift:null
   if(await commitEvent(db,{...key,projectId:call.project_id,kind:'dispose.'+data.disposition,at},
     {shift:sameShift??undefined,call,nextCall:{...call,disposed_at:at,disposition:data.disposition},guards:[guard]}))return
  }else if(data.action==='start'){
   if(shift)throw conflict('Clock out of the current shift first.')
   const guard=deskGrant(a,data.projectId)
   if(!await statement(db,'SELECT 1 WHERE '+guard.sql,guard.values).first())throw unavailable()
   const nextShift:ShiftRow={id:crypto.randomUUID(),workspace_id:w,project_id:data.projectId,user_id:u,state:'available',started_at:at,state_since:at,ended_at:null,missed_streak:0,auto_away:0,revision:1}
   const deadline=await deadlineAtStart(db,nextShift)
   if(await commitEvent(db,{...key,projectId:data.projectId,kind:'clock_in',at},{nextShift,guards:[guard,deadline.guard],afterReceipt:deadline.afterReceipt}))return
  }else{
   if(!shift||shift.id!==data.shiftId){
    if(data.action==='end'&&await statement(db,`SELECT 1 FROM lg_shift_deadlines WHERE workspace_id=? AND shift_id=? AND user_id=? AND auto_closed=1`,
      [w,data.shiftId,u]).first())return
    throw unavailable()
   }
   const projectId=shift.project_id,guard=deskGrant(a,projectId)
   const granted=await statement(db,'SELECT 1 WHERE '+guard.sql,guard.values).first()
   if(!granted){
    if(data.action!=='end')throw unavailable()
    if(await commitEvent(db,{...key,projectId,kind:'end',at},{shift,...await finishShift(db,shift,at),guards:[membershipFence(a)]}))return
    continue
   }
   if(shift.state==='on_call')throw conflict('Finish the active call first.')
   const state=data.action==='end'?'offline':data.action==='ready'?'available':data.action
   if(shift.state===state)throw conflict('This status is already active.')
   const next=state==='offline'?await finishShift(db,shift,at):{nextShift:transition(shift,state,at)}
   // Keep protecting live calls if a late event has left the shift's state out of sync.
   const clear={sql:`NOT EXISTS(SELECT 1 FROM lg_agent_shift_calls WHERE workspace_id=? AND user_id=? AND shift_id=?
     AND ended_at IS NULL AND (direction='outbound' OR answered_at IS NOT NULL))`,values:[w,u,shift.id]}
   if(!await statement(db,'SELECT 1 WHERE '+clear.sql,clear.values).first())
    throw conflict('Finish the active call first.')
   if(await commitEvent(db,{...key,projectId,kind:data.action,at},{shift,...next,guards:[guard,clear]}))return
  }
  if(await replay(db,key))return
 }
 throw conflict('The shift changed. Refresh and try again.')
}
export async function handleShifts(request:Request,db:D1Database,a:ResolvedSiteActor,recordingsKey?:string,config?:ShiftCarrier|null):Promise<Response>{
 const url=new URL(request.url),prefix='/api/leadgen/shifts/'
 if(!url.pathname.startsWith(prefix))throw unavailable()
 const path=url.pathname.slice(prefix.length)
 await a.validate(db)
 if(['plans','edits'].includes(path)){
  const result=await handleShiftControls(db,a,request,path)
  await a.validate(db)
  return result
 }
 if(['wallboard','report','export.csv','calls','attendance'].includes(path)){
  if(request.method!=='GET'||(!hasDeskSupervision(a)&&!['owner','admin'].includes(a.appRole)))throw new RequestDenied(403,'shift_forbidden','Shift reporting access required.')
  await closeDueShifts(db,a.workspaceId,hasDeskSupervision(a)?{projects:a.projectIds}:{})
  const result=await shiftReport(db,a,path,url.searchParams,undefined,recordingsKey,config)
  await a.validate(db)
  return result
 }
 if(a.appRole!=='manager'||a.role!=='operator'||a.membershipRole==='desk_supervisor')throw new RequestDenied(403,'shift_forbidden','Manager access required.')
 if(path==='action'&&request.method==='POST'){
  const data=actionInput.safeParse(await request.json().catch(()=>null))
  if(!data.success)throw new RequestDenied(422,'shift_input','Check the action and its required fields.')
  await closeDueShifts(db,a.workspaceId,{user:a.userId})
  await act(db,a,data.data)
 }else if(path!=='me'||request.method!=='GET')throw unavailable()
 let result=await me(db,a)
 if(result.shift?.dueAt&&result.shift.dueAt<=result.serverTime){
  await closeDueShifts(db,a.workspaceId,{user:a.userId})
  result=await me(db,a)
 }
 await a.validate(db)
 return Response.json(result,{headers:privateHeaders})
}
