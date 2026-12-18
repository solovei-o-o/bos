import {z} from 'zod'
import {validSchedule} from '../lib/shift-schedule.ts'
import {hasDeskSupervision,membershipFence,type ResolvedSiteActor as Actor} from './accounts.ts'
import {offsetDateTime} from './date-time.ts'
import {privateHeaders,RequestDenied} from './identity.ts'
import {schedule} from './shift-deadlines.ts'
import {conflict,statement,unavailable,type ShiftRow} from './shift-store.ts'

const id=z.string().trim().min(1).max(512)
const revision=z.number().int().nonnegative().safe()
const wall=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const savePlan=z.object({
  projectId:id,userId:id,revision,requestId:z.uuid(),graceMinutes:z.number().int().min(5).max(10),
  days:z.array(z.object({day:z.number().int().min(0).max(6),start:wall,end:wall}).strict()).max(7).refine(validSchedule)
}).strict()
const changeTime=z.object({
  shiftId:id,revision,requestId:z.uuid(),action:z.enum(['correct','approve']),
  startedAt:offsetDateTime,endedAt:offsetDateTime.nullable()
}).strict()
const invalid=()=>new RequestDenied(422,'shift_control','Check the schedule or time range.')
const duplicate=()=>conflict('This request ID was already used with different values.')
const stale=()=>conflict('This record changed or overlaps another shift. Refresh before saving.')
const response=(data:unknown)=>Response.json(data,{headers:privateHeaders})
const globalDesk=(a:Actor)=>a.appRole==='owner'||a.appRole==='admin'
function checkScope(a:Actor,p:string){
  if(!globalDesk(a)&&!a.projectIds.includes(p))throw unavailable()
}

async function plans(db:D1Database,a:Actor,q:URLSearchParams){
  const w=a.workspaceId,f=membershipFence(a),project=q.get('projectId'),user=q.get('userId')
  if(project)checkScope(a,project)
  const filter=globalDesk(a)?'':' AND p.id IN (SELECT value FROM json_each(?))'
  const filterArgs=globalDesk(a)?[]:[JSON.stringify(a.projectIds)]
  const {results}=await statement(db,`SELECT p.id AS projectId,p.name AS projectName,m.user_id AS userId,m.name,
    r.days_json,r.grace_minutes,r.revision,r.saved_at AS savedAt,r.actor_id AS actorId,author.name AS actorName
    FROM lg_projects p JOIN lg_operator_grants g ON g.workspace_id=p.workspace_id AND g.project_id=p.id AND g.active=1
    JOIN lg_members m ON m.workspace_id=g.workspace_id AND m.user_id=g.user_id AND m.status='active' AND m.app_role='manager'
    LEFT JOIN lg_shift_plans r ON r.workspace_id=g.workspace_id AND r.project_id=g.project_id AND r.user_id=g.user_id
      ${user?'':'AND r.revision=(SELECT max(t.revision) FROM lg_shift_plans t WHERE t.workspace_id=g.workspace_id AND t.project_id=g.project_id AND t.user_id=g.user_id)'}
    LEFT JOIN lg_members author ON author.workspace_id=r.workspace_id AND author.user_id=r.actor_id
    WHERE p.workspace_id=? AND p.active=1 ${filter} ${project?'AND p.id=?':''} ${user?'AND m.user_id=? AND r.revision IS NOT NULL':''}
      AND ${f.sql} ORDER BY p.name,m.name,r.revision DESC`,
    [w,...filterArgs,...(project?[project]:[]),...(user?[user]:[]),...f.values])
    .all<{days_json:string|null;revision:number|null;grace_minutes:number|null}>()
  return response({rows:results.map(({days_json,grace_minutes,revision,...row})=>({
    ...row,...schedule(days_json&&revision&&grace_minutes?{days_json,grace_minutes,revision}:null)
  }))})
}

async function changePlan(db:D1Database,a:Actor,body:unknown,now:string){
  const check=savePlan.safeParse(body)
  if(!check.success)throw invalid()
  const {projectId:p,userId:u,revision,requestId,days,graceMinutes}=check.data
  checkScope(a,p)
  if(a.userId===u)throw unavailable()
  const w=a.workspaceId,f=membershipFence(a),data=JSON.stringify(days.sort((l,r)=>l.day-r.day))
  const changed=await statement(db,`INSERT INTO lg_shift_plans
    (workspace_id,project_id,user_id,revision,days_json,grace_minutes,actor_id,saved_at,request_id)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ${f.sql} AND EXISTS(
      SELECT 1 FROM lg_operator_grants g JOIN lg_projects p ON p.workspace_id=g.workspace_id AND p.id=g.project_id
      JOIN lg_members m ON m.workspace_id=g.workspace_id AND m.user_id=g.user_id
      WHERE g.workspace_id=? AND g.project_id=? AND g.user_id=? AND g.active=1 AND p.active=1
        AND m.app_role='manager' AND m.status='active')
    AND (SELECT coalesce(max(revision),0) FROM lg_shift_plans WHERE workspace_id=? AND project_id=? AND user_id=?)=?
    ON CONFLICT DO NOTHING`,[w,p,u,revision+1,data,graceMinutes,a.userId,now,requestId,...f.values,w,p,u,w,p,u,revision]).run()
  if(!changed.meta.changes){
    const old=await statement(db,'SELECT * FROM lg_shift_plans WHERE workspace_id=? AND actor_id=? AND request_id=?',
      [w,a.userId,requestId]).first()
    if(!old)throw stale()
    if(old.project_id!==p||old.user_id!==u||old.revision!==revision+1||old.days_json!==data||old.grace_minutes!==graceMinutes)throw duplicate()
  }
  return response({revision:revision+1})
}

async function findShift(db:D1Database,a:Actor,sid:string){
  const f=membershipFence(a)
  const shift=await statement(db,`SELECT s.*,coalesce(d.pending,0) AS pending,d.planned_end
    FROM lg_agent_shifts s LEFT JOIN lg_shift_deadlines d ON d.shift_id=s.id AND d.workspace_id=s.workspace_id
    WHERE s.workspace_id=? AND s.id=? AND ${f.sql}`,[a.workspaceId,sid,...f.values])
    .first<ShiftRow&{pending:number;planned_end:string|null}>()
  if(!shift)throw unavailable()
  checkScope(a,shift.project_id)
  return shift
}
async function history(db:D1Database,a:Actor,q:URLSearchParams){
  const shift=await findShift(db,a,q.get('shiftId')??''),f=membershipFence(a)
  const {results}=await statement(db,`SELECT e.id,e.kind,e.at,e.actor_id AS actorId,m.name AS actorName,
    e.before_start AS beforeStart,e.before_end AS beforeEnd,e.after_start AS afterStart,e.after_end AS afterEnd,
    e.after_revision AS revision
    FROM lg_shift_edits e LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.user_id=e.actor_id
    WHERE e.workspace_id=? AND e.project_id=? AND e.user_id=? AND e.shift_id=? AND ${f.sql}
    ORDER BY e.after_revision DESC,e.id`,[a.workspaceId,shift.project_id,shift.user_id,shift.id,...f.values]).all()
  return response({rows:results})
}

async function edit(db:D1Database,a:Actor,body:unknown,now:string){
  const check=changeTime.safeParse(body)
  if(!check.success)throw invalid()
  const {shiftId:sid,revision,requestId,action}=check.data
  const shift=await findShift(db,a,sid),w=a.workspaceId,f=membershipFence(a)
  if(shift.user_id===a.userId)throw unavailable()
  const start=new Date(check.data.startedAt).toISOString()
  const end=check.data.endedAt===null?null:new Date(check.data.endedAt).toISOString()
  if(start>now||end!==null&&(end>now||end<=start))throw invalid()
  const replay=async()=>{
    const old=await statement(db,'SELECT * FROM lg_shift_edits WHERE workspace_id=? AND actor_id=? AND request_id=?',
      [w,a.userId,requestId]).first()
    if(!old)return false
    if(old.shift_id!==sid||old.before_revision!==revision||old.kind!==action||old.after_start!==start||old.after_end!==end)throw duplicate()
    return true
  }
  const result={revision:revision+1}
  if(await replay())return response(result)
  if(shift.revision!==revision)throw stale()
  if(!end&&(shift.ended_at||shift.planned_end&&start>=shift.planned_end))throw invalid()
  const changed=shift.started_at!==start||shift.ended_at!==end
  if(action==='approve'?(changed||!shift.pending||!end):!changed)throw invalid()
  if(!shift.ended_at&&shift.state==='on_call')throw conflict('Finish the active call first.')
  const recordId=crypto.randomUUID()
  const proof='EXISTS(SELECT 1 FROM lg_shift_edits WHERE id=?)'
  // First write the before and after values with the membership + revision fence.
  // All other writes require that exact new record in the same atomic D1 batch.
  const [saved]=await db.batch([
    statement(db,`INSERT INTO lg_shift_edits
      (id,workspace_id,project_id,user_id,shift_id,actor_id,request_id,kind,at,before_start,before_end,after_start,after_end,before_revision,after_revision)
      SELECT ?,s.workspace_id,s.project_id,s.user_id,s.id,?,?,?,?,s.started_at,s.ended_at,?,?,s.revision,s.revision+1
      FROM lg_agent_shifts s WHERE s.workspace_id=? AND s.id=? AND s.project_id=? AND s.user_id=? AND s.revision=? AND ${f.sql}
        AND NOT EXISTS(SELECT 1 FROM lg_agent_shifts other WHERE other.workspace_id=s.workspace_id
          AND other.user_id=s.user_id AND other.id<>s.id AND (? IS NULL OR other.started_at<?)
          AND (other.ended_at IS NULL OR other.ended_at>?))
        AND (s.ended_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM lg_agent_shift_calls c WHERE c.workspace_id=s.workspace_id
          AND c.shift_id=s.id AND c.ended_at IS NULL AND (c.direction='outbound' OR c.answered_at IS NOT NULL)))
      ON CONFLICT DO NOTHING`,[recordId,a.userId,requestId,action,now,start,end,w,sid,shift.project_id,shift.user_id,revision,...f.values,end,end,start]),
    statement(db,`UPDATE lg_agent_shifts SET started_at=?,ended_at=?,revision=revision+1,
      state=CASE WHEN ? IS NULL THEN state ELSE 'offline' END,state_since=coalesce(?,max(state_since,?)),
      auto_away=CASE WHEN ? IS NULL THEN auto_away ELSE 0 END
      WHERE workspace_id=? AND id=? AND ${proof}`,[start,end,end,end,start,end,w,sid,recordId]),
    statement(db,`UPDATE lg_shift_deadlines SET pending=CASE WHEN ? IS NULL THEN pending ELSE 0 END,
      due_at=CASE WHEN ? IS NULL THEN due_at ELSE NULL END,reviewed_at=CASE WHEN ? IS NULL THEN reviewed_at ELSE ? END
      WHERE workspace_id=? AND shift_id=? AND ${proof}`,[end,end,end,now,w,sid,recordId]),
    statement(db,`INSERT INTO lg_agent_shift_events(id,workspace_id,project_id,user_id,shift_id,receipt,signature,kind,state,at)
      SELECT ?,?,?,?,?,?,?,?,NULL,? WHERE ${proof}`,[crypto.randomUUID(),w,shift.project_id,shift.user_id,sid,
        'review:'+recordId,recordId,'review.'+action,now,recordId])
  ])
  if(!saved.meta.changes&&!await replay())throw stale()
  return response(result)
}

export async function handleShiftControls(db:D1Database,a:Actor,request:Request,path:string,now=new Date()){
  if(!globalDesk(a)&&!hasDeskSupervision(a))throw new RequestDenied(403,'shift_forbidden','Shift supervision required.')
  const q=new URL(request.url).searchParams
  if(request.method==='GET')return path==='plans'?plans(db,a,q):history(db,a,q)
  if(request.method!=='POST')throw unavailable()
  const body=await request.json().catch(()=>null)
  return path==='plans'?changePlan(db,a,body,now.toISOString()):edit(db,a,body,now.toISOString())
}
