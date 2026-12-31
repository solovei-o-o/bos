import {z} from 'zod'
import {kyivDay} from '../../lib/team.ts'
import {afterHoursBonus,bases,defaultWeek,grades,kyivMinutes,urgentBonus,validWeek,weekdayIndex,type Week,type Weight} from '../../lib/workday.ts'
import {audit,conflict,forbidden,input,line,now,unavailable,type Team} from './access.ts'

export const weightSchema=z.object({tier:z.enum(grades),urgent:z.boolean()}).strict()
export const joinGrade='LEFT JOIN lg_astra_grades ag ON ag.workspace_id=e.workspace_id AND ag.task_id=e.id'
// A reused membership, an exported task or a new assignee cannot inherit the
// previous contributor's XP. The planner remains authoritative on reopening.
const holder=`(ag.closed_at IS NULL OR (ag.member_id=e.assignee_id AND
  (ag.subject IS NULL OR ag.subject=CASE WHEN e.assignee_id='@owner' THEN
    (SELECT subject FROM lg_owner_chatgpt_identity WHERE workspace_id=e.workspace_id)
    ELSE (SELECT user_id FROM lg_members WHERE workspace_id=e.workspace_id AND id=e.assignee_id) END)))`
const value=`CASE WHEN e.kind<>'task' OR NOT COALESCE(${holder},0) THEN 0 ELSE
   CASE ag.tier WHEN 'routine' THEN ${bases.routine} WHEN 'complex' THEN ${bases.complex} ELSE ${bases.standard} END
   + CASE WHEN ag.urgent=1 THEN ${urgentBonus} + CASE WHEN ag.outside=1 THEN ${afterHoursBonus} ELSE 0 END ELSE 0 END END`
export const earned=`CASE WHEN e.status='done' THEN ${value} ELSE 0 END`
export const scoreColumns=`COALESCE(ag.tier,'standard') tier,COALESCE(ag.urgent,0) urgent,
  CASE WHEN ${holder} THEN COALESCE(ag.outside,0) ELSE 0 END outside,
  (ag.closed_at IS NOT NULL) locked,${value} points`
export function recordGrade(db:D1Database,workspace:string,task:string,stamp:string,grade:Weight){
  return db.prepare(`INSERT INTO lg_astra_grades(workspace_id,task_id,tier,urgent)
    SELECT workspace_id,id,?,? FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=? AND kind='task'
    ON CONFLICT(workspace_id,task_id) DO UPDATE SET tier=excluded.tier,urgent=excluded.urgent
    WHERE lg_astra_grades.closed_at IS NULL`).bind(grade.tier,Number(grade.urgent),workspace,task,stamp)
}
export function creditShift(db:D1Database,workspace:string,task:string,stamp:string,member:string,actor:string,at:Date){
  // Only a real first completion by the assignee can carry an after-hours
  // bonus. The receipt is the random mutation id minted by the planner.
  // Read the current schedule within the same write, including night shifts.
  const i=weekdayIndex(kyivDay(at)),minute=kyivMinutes(at)
  return db.prepare(`UPDATE lg_astra_grades SET outside=1
    WHERE workspace_id=? AND task_id=? AND receipt=? AND member_id=? AND subject=? AND urgent=1
    AND NOT EXISTS(
      SELECT 1 FROM json_each(COALESCE((SELECT week_json FROM lg_astra_hours
        WHERE workspace_id=? AND member_id=? AND subject=?),?)) w
      WHERE w.type='array' AND (
        (w.key=? AND ?>=json_extract(w.value,'$[0]') AND (?<json_extract(w.value,'$[1]') OR json_extract(w.value,'$[1]')<json_extract(w.value,'$[0]')))
        OR (w.key=? AND json_extract(w.value,'$[1]')<json_extract(w.value,'$[0]') AND ?<json_extract(w.value,'$[1]'))
      )
    )`).bind(workspace,task,stamp,member,actor,workspace,member,actor,JSON.stringify(defaultWeek(member==='@owner')),i,minute,minute,(i+6)%7,minute)
}

const clock=z.number().int().min(0).max(1439)
const schedule=z.object({member:line(160),week:z.array(z.tuple([clock,clock]).nullable()).length(7).refine(validWeek),
  revision:z.number().int().nonnegative()}).strict()
export async function readHours(t:Team,member=t.key,subject=t.actor.userId){
  const r=await t.db.prepare('SELECT week_json week,revision FROM lg_astra_hours WHERE workspace_id=? AND member_id=? AND subject=?')
    .bind(t.workspace,member,subject).first<{week:string;revision:number}>()
  return {member,week:r?JSON.parse(r.week) as Week:defaultWeek(member==='@owner'),revision:r?.revision??0}
}
export async function hours(req:Request,t:Team){
  const {workspace,actor,db,key}=t
  const data=req.method==='POST'?await input(req,schedule):null
  const member=data?.member||new URL(req.url).searchParams.get('member')||key
  if((data||member!==key)&&!t.owner&&actor.appRole!=='admin')throw forbidden()
  if(!t.owner&&member==='@owner')throw forbidden()
  const target=member==='@owner'?`SELECT subject FROM lg_owner_chatgpt_identity WHERE workspace_id=?`:
    `SELECT user_id FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND app_role NOT IN ('supervisor','shift_lead')`
  const args=member==='@owner'?[workspace]:[workspace,member]
  const subject=await db.prepare(target).bind(...args).first<string>(member==='@owner'?'subject':'user_id')
  if(!subject)throw unavailable()
  if(!data){
    const edit=t.owner||actor.appRole==='admin'
    const roster=edit&&new URL(req.url).searchParams.get('roster')==='1'
    const members=roster?(await db.prepare(`SELECT id,name FROM lg_members WHERE workspace_id=? AND status='active'
      AND app_role NOT IN ('supervisor','shift_lead') ORDER BY name,id`).bind(workspace).all<{id:string;name:string}>()).results:[]
    const people=roster?[{id:'@owner',name:'@owner'},...members]:[]
    return {...await readHours(t,member,subject),edit,people}
  }
  const [result]=await db.batch([
    db.prepare(`INSERT INTO lg_astra_hours(workspace_id,member_id,subject,revision,week_json,updated_at)
      SELECT ?,?,?,?,?,? WHERE ${t.fence.sql} AND (${target})=? AND COALESCE((SELECT revision FROM lg_astra_hours
        WHERE workspace_id=? AND member_id=? AND subject=?),0)=?
      ON CONFLICT(workspace_id,member_id,subject) DO UPDATE SET revision=excluded.revision,week_json=excluded.week_json,updated_at=excluded.updated_at`)
      .bind(workspace,member,subject,data.revision+1,JSON.stringify(data.week),now(),...t.fence.values,...args,subject,workspace,member,subject,data.revision),
    audit(t,'hours.changed',member,{revision:data.revision+1}),
  ])
  if(result.meta.changes!==1)throw conflict()
  return {...data,revision:data.revision+1}
}
