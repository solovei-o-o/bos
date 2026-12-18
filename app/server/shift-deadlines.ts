import {shiftWindow,type ShiftPlan} from '../lib/shift-schedule.ts'
import {statement,transition,type ShiftRow} from './shift-store.ts'

type PlanRow={days_json:string;grace_minutes:number;revision:number}
export function schedule(row?:PlanRow|null):ShiftPlan{
  return row?{days:JSON.parse(row.days_json),graceMinutes:row.grace_minutes,revision:row.revision}:
    {days:[],graceMinutes:5,revision:0}
}
const receipt='EXISTS(SELECT 1 FROM lg_agent_shift_events WHERE id=?)'
export async function deadlineAtStart(db:D1Database,shift:ShiftRow){
  const key=[shift.workspace_id,shift.project_id,shift.user_id]
  const where='workspace_id=? AND project_id=? AND user_id=?'
  const row=await statement(db,'SELECT * FROM lg_shift_plans WHERE '+where+' ORDER BY revision DESC LIMIT 1',key).first<PlanRow>()
  const plan=schedule(row)
  const window=shiftWindow(plan,shift.started_at)
  return {
    guard:{sql:'(SELECT coalesce(max(revision),0) FROM lg_shift_plans WHERE '+where+')=?',values:[...key,plan.revision]},
    afterReceipt:(token:string)=>plan.days.length?[statement(db,`INSERT INTO lg_shift_deadlines
      (shift_id,workspace_id,project_id,user_id,plan_revision,planned_start,planned_end,due_at,pending)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${receipt}`,
      [shift.id,...key,plan.revision,window?.plannedStart??null,window?.plannedEnd??null,window?.dueAt??null,
        Number(!window||shift.started_at<window.plannedStart),token])]:[]
  }
}

// A late clock-out is evidence for review. Credit only up to the scheduled end
// until a supervisor approves a later instant. Never manufacture a punch time.
export async function finishShift(db:D1Database,shift:ShiftRow,at:string){
  const limit=await statement(db,`SELECT planned_end,due_at FROM lg_shift_deadlines WHERE shift_id=? AND workspace_id=?`,
    [shift.id,shift.workspace_id]).first<{planned_end:string|null;due_at:string|null}>()
  const late=!!limit?.planned_end && at>limit.planned_end
  const scheduled=!!limit?.due_at && at>=limit.due_at
  const end=late?limit!.planned_end!:at
  const nextShift=transition(shift,'offline',end)
  function afterReceipt(token:string){
    if(!limit)return []
    const steps=[statement(db,`UPDATE lg_shift_deadlines SET due_at=NULL,observed_end=?,auto_closed=?,
      pending=CASE WHEN ? THEN 1 ELSE pending END WHERE shift_id=? AND workspace_id=? AND ${receipt}`,
      [at,Number(scheduled),Number(late||scheduled),shift.id,shift.workspace_id,token])]
    if(late||scheduled)steps.push(statement(db,`INSERT INTO lg_shift_edits
      (id,workspace_id,project_id,user_id,shift_id,actor_id,request_id,kind,at,before_start,before_end,after_start,after_end,before_revision,after_revision)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${receipt}`,[crypto.randomUUID(),shift.workspace_id,shift.project_id,shift.user_id,shift.id,
        scheduled?'system':shift.user_id,token,scheduled?'auto':'late',at,shift.started_at,null,shift.started_at,end,shift.revision,shift.revision+1,token]))
    return steps
  }
  return {nextShift,afterReceipt}
}

// Server time only. The regular manager and team refreshes settle expired
// shifts even after the manager closes their browser. The deadline is also
// enforced by the telephony availability queries, independent of refresh.
export async function closeDueShifts(db:D1Database,w:string,scope:{user?:string;projects?:string[]},now=new Date()){
  const at=now.toISOString()
  const lookup=`FROM lg_shift_deadlines d
    JOIN lg_agent_shifts s ON s.id=d.shift_id AND s.workspace_id=d.workspace_id AND s.user_id=d.user_id AND s.project_id=d.project_id
    WHERE d.workspace_id=? AND d.due_at<=? AND d.planned_end>s.started_at AND s.ended_at IS NULL
      ${scope.user?'AND d.user_id=?':''} ${scope.projects?'AND d.project_id IN (SELECT value FROM json_each(?))':''}`
  const params=[w,at,...(scope.user?[scope.user]:[]),...(scope.projects?[JSON.stringify(scope.projects)]:[])]
  if(!await statement(db,'SELECT 1 '+lookup+' LIMIT 1',params).first())return

  // One batch for a whole desk. The insert reevaluates eligibility after a
  // concurrent manual change. Only the audit rows inserted by this transaction
  // authorize a change to attendance. A carrier leg can still end normally.
  const prefix=crypto.randomUUID()
  const range=[prefix+':',prefix+';']
  const proof="e.id>=? AND e.id<? AND e.kind='auto' AND e.workspace_id=?"
  await db.batch([
    statement(db,`INSERT INTO lg_shift_edits
      (id,workspace_id,project_id,user_id,shift_id,actor_id,request_id,kind,at,before_start,before_end,after_start,after_end,before_revision,after_revision)
      SELECT ?||s.id,s.workspace_id,s.project_id,s.user_id,s.id,'system','auto:'||s.id,'auto',?,
        s.started_at,NULL,s.started_at,d.planned_end,s.revision,s.revision+1 ${lookup}`,[range[0],at,...params]),
    statement(db,`INSERT INTO lg_agent_shift_events(id,workspace_id,project_id,user_id,shift_id,receipt,signature,kind,state,at)
      SELECT e.id,e.workspace_id,e.project_id,e.user_id,e.shift_id,e.request_id,e.shift_id,'auto_clock_out','offline',e.after_end
      FROM lg_shift_edits e WHERE ${proof}`,[...range,w]),
    statement(db,`UPDATE lg_agent_shifts SET ended_at=e.after_end,state_since=e.after_end,state='offline',auto_away=0,revision=e.after_revision
      FROM lg_shift_edits e WHERE ${proof} AND lg_agent_shifts.id=e.shift_id AND lg_agent_shifts.workspace_id=e.workspace_id`,[...range,w]),
    statement(db,`UPDATE lg_shift_deadlines SET due_at=NULL,auto_closed=1,pending=1
      FROM lg_shift_edits e WHERE ${proof} AND lg_shift_deadlines.shift_id=e.shift_id AND lg_shift_deadlines.workspace_id=e.workspace_id`,[...range,w])
  ])
}
