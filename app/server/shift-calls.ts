import {z} from 'zod'
import {RequestDenied} from './identity.ts'
import {offsetDateTime} from './date-time.ts'
import {activeShift,callById,commitEvent,conflict,currentShiftState,managerGrant,replay,shiftById,statement,transition,type ShiftRow,type CallRow} from './shift-store.ts'

const id=z.string().min(1).max(512)
const lifecycle=z.object({workspaceId:id,projectId:id,userId:id,callId:id,eventId:id,occurredAt:offsetDateTime,
  direction:z.enum(['inbound','outbound']),type:z.enum(['offered','answered','ended','rona','busy','overflow','failed'])}).strict()
export type ShiftCallEvent=z.infer<typeof lifecycle>
export async function shiftRoutingState(db:D1Database,workspaceId:string,projectId:string,userId:string){
 const [s,allowed]=await Promise.all([activeShift(db,workspaceId,userId),managerGrant(db,workspaceId,userId,projectId)])
 const state=allowed&&s?.project_id===projectId?currentShiftState(s.state):'offline'
 return {state,available:state==='available'}
}
// Only adapters with authenticated provider events or server-verified CRM call ownership invoke this function.
export async function recordShiftCallEvent(db:D1Database,raw:ShiftCallEvent){
 const e=lifecycle.parse(raw),at=new Date(e.occurredAt).toISOString(),{workspaceId:w,projectId:p,userId:u}=e
 const input={...e,at,kind:'call.'+e.type,receipt:'provider:'+e.eventId,signature:JSON.stringify([p,e.callId,e.direction,e.type,at])}
 if(e.direction==='outbound'&&e.type==='answered')throw new RequestDenied(422,'shift_answer_source','Use a verified outbound provider result.')
 for(let attempt=0;attempt<4;attempt++){
  if(await replay(db,input))return {replayed:true}
  const previous=await callById(db,w,u,e.callId)
  if(previous&&(previous.project_id!==p||previous.direction!==e.direction))throw conflict('The call belongs to another desk or direction.')
  if(!previous&&!['offered','overflow','busy'].includes(e.type))throw conflict('Record the offer for this agent leg before the outcome.')
  const shift=previous?(previous.shift_id?await shiftById(db,w,u,previous.shift_id):null)
     :await statement(db,`SELECT * FROM lg_agent_shifts WHERE workspace_id=? AND project_id=? AND user_id=? AND started_at<=?
       AND (ended_at IS NULL OR ended_at>?)
       AND NOT EXISTS(SELECT 1 FROM lg_shift_deadlines d WHERE d.shift_id=lg_agent_shifts.id AND d.workspace_id=lg_agent_shifts.workspace_id AND d.due_at<=?)
       ORDER BY started_at DESC LIMIT 1`,[w,p,u,at,at,at]).first<ShiftRow>()
  const stateAtOffer=shift&&!previous&&shift.state_since>at
    ?(await statement(db,`SELECT state FROM lg_agent_shift_events WHERE shift_id=? AND state IS NOT NULL AND at<=?
        ORDER BY at DESC,rowid DESC LIMIT 1`,[shift.id,at]).first<{state:string}>())?.state
    :shift&&currentShiftState(shift.state)
  const call:CallRow=previous?{...previous}:{workspace_id:w,project_id:p,user_id:u,call_id:e.callId,shift_id:shift?.id??null,
    direction:e.direction,offered_at:at,answered_at:null,verified_answered:null,ended_at:null,state:'offered',eligible_offer:stateAtOffer==='available'?1:['wrap_up','on_call'].includes(stateAtOffer||'')?2:0,disposition:null,disposed_at:null,revision:0}
  if(at<call.offered_at || (call.answered_at&&e.type==='ended'&&at<call.answered_at))throw conflict('Invalid call event sequence.')
  let nextShift=shift?{...shift}:undefined
  const live=shift&&!shift.ended_at&&at>=shift.state_since
  // A repeated notification with a different provider receipt cannot increment RONA or reopen a closed leg.
  if(!previous&&live&&e.direction==='outbound'&&e.type==='offered')nextShift=transition(shift,'on_call',at)
  if(!call.ended_at){
   if(e.type==='answered'&&!call.answered_at){
    call.state='answered';call.answered_at=at
    if(live){nextShift=transition(shift,'on_call',at);if(e.direction==='inbound')nextShift.missed_streak=0}
   }else if(e.type==='ended'||e.type==='failed'||e.type==='rona'||e.type==='busy'||e.type==='overflow'){
    if(call.answered_at&&['rona','busy','overflow'].includes(e.type))throw conflict('An answered call cannot become a missed offer.')
    call.ended_at=at
    if(e.type==='busy'||e.type==='overflow')call.state=e.type==='overflow'?'overflow':'busy'
    else if(e.type==='rona')call.state=e.direction==='inbound'&&call.eligible_offer===1?'rona':call.eligible_offer===2?'busy':'failed'
    else call.state=e.type
    if(live&&nextShift){
     if(call.state==='rona'){
      nextShift.missed_streak++
      if(nextShift.missed_streak>=2&&currentShiftState(shift.state)==='available'){nextShift=transition(nextShift,'away',at);nextShift.auto_away=1}
     }else if(call.answered_at||e.direction==='outbound'&&['ended','failed'].includes(call.state)){
      const concurrent=await statement(db,`SELECT 1 FROM lg_agent_shift_calls WHERE shift_id=? AND call_id<>? AND (direction='outbound' OR answered_at IS NOT NULL) AND ended_at IS NULL LIMIT 1`,[shift.id,e.callId]).first()
      if(!concurrent&&shift.state==='on_call')nextShift=transition(nextShift,'available',at)
     }
    }
   }
  }else if(e.type==='answered'&&!call.answered_at)throw conflict('This agent leg is already closed.')
  if(await commitEvent(db,input,{shift:shift??undefined,nextShift,call:previous??undefined,nextCall:call}))return {replayed:false,callId:e.callId}
 }
 throw conflict('The call changed concurrently. Retry this event.')
}

const cdr=z.object({workspaceId:id,projectId:id,userId:id,callId:id,eventId:id,startedAt:offsetDateTime,answered:z.boolean(),answeredAt:offsetDateTime.nullable(),endedAt:offsetDateTime}).strict()
// A provider CDR can arrive after an agent saved a disposition or clocked out.
// Promote the leg's actual times without reopening a completed call or changing its business result.
export async function recordVerifiedOutboundResult(db:D1Database,raw:z.infer<typeof cdr>){
 const e=cdr.parse(raw),{workspaceId:w,userId:u,projectId:p}=e
 const startedAt=new Date(e.startedAt).toISOString(),endedAt=new Date(e.endedAt).toISOString()
 const answeredAt=e.answeredAt?new Date(e.answeredAt).toISOString():null
 if(endedAt<startedAt||answeredAt&&(!e.answered||answeredAt<startedAt||answeredAt>endedAt))throw conflict('Invalid provider CDR times.')
 const input={workspaceId:w,projectId:p,userId:u,at:endedAt,receipt:'cdr:'+e.eventId,kind:'call.cdr',signature:JSON.stringify([p,e.callId,startedAt,e.answered,answeredAt,endedAt])}
 for(let attempt=0;attempt<4;attempt++){
  if(await replay(db,input))return {replayed:true}
  const call=await callById(db,w,u,e.callId)
  if(!call||call.project_id!==p||call.direction!=='outbound')throw conflict('No matching outbound attempt.')
  if(call.verified_answered!==null){
   if(call.verified_answered===Number(e.answered)&&call.offered_at===startedAt&&call.answered_at===answeredAt&&call.ended_at===endedAt)return {replayed:true}
   throw conflict('A different provider result is already recorded for this leg.')
  }
  const attachedShift=call.shift_id&&!call.ended_at?await shiftById(db,w,u,call.shift_id):null
  // Historical CDRs change only the call. They must not compete over an unchanged shift revision.
  const shift=attachedShift&&!attachedShift.ended_at?attachedShift:undefined
  let nextShift=shift?{...shift}:undefined
  if(shift?.state==='on_call'&&Date.parse(endedAt)+1000>=Date.parse(shift.state_since)){
   // CDR clocks use whole seconds. The state transition must follow the millisecond-precision CRM offer.
   const readyAt=[endedAt,call.offered_at,shift.state_since].sort().at(-1)!
   const other=await statement(db,"SELECT 1 FROM lg_agent_shift_calls WHERE shift_id=? AND call_id<>? AND ended_at IS NULL AND (direction='outbound' OR answered_at IS NOT NULL) LIMIT 1",[shift.id,call.call_id]).first()
   if(!other)nextShift=transition(shift,'available',readyAt)
  }
  const nextCall={...call,state:e.answered?'ended':'failed',offered_at:startedAt,answered_at:answeredAt,verified_answered:Number(e.answered),ended_at:endedAt}
  if(await commitEvent(db,{...input,at:nextShift?.state!==shift?.state?nextShift?.state_since??endedAt:endedAt},{shift,nextShift,call,nextCall}))return {replayed:false}
 }
 throw conflict('Retry this provider result.')
}
