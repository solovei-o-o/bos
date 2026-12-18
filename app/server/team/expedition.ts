import {readPrivate} from './private-records.ts'
import {dayOffset,kyivDay} from '../../lib/team.ts'
import {blankBook,type Job,type Notebook,type Evidence,type StepSnapshot} from '../../lib/journey.ts'
import {planningCatalog,personalPlanningScope} from '../core-planning.ts'
import {who} from './astra.ts'
import {joinGrade,scoreColumns,earned} from './scores.ts'
import type {Score} from '../../lib/workday.ts'
import {planningHours} from './rhythm.ts'
import {meetingId} from './slots.ts'
import type {Team} from './access.ts'

export const privateRow='workspace_id=? AND member_id=? AND identity=?'
export const personalKey=(t:Team)=>[t.workspace,t.key,who(t)]
export function midnight(day:string){
  const base=Date.parse(day+'T00:00:00Z')
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hourCycle:'h23',hour:'2-digit'}).format(base))
  return new Date(base-hour*3600000).toISOString()
}

export async function notebook(t:Team){
  const stored=await t.db.prepare('SELECT state_json AS data,revision FROM lg_astra_journeys WHERE '+privateRow)
    .bind(...personalKey(t)).first<{data:string;revision:number}>()
  return {book:stored?readPrivate<Notebook>(t,'journey',stored.revision,stored.data):blankBook(),revision:stored?.revision??0}
}

type RawTask=Score&Omit<Job,'steps'|'protected'|'needsReport'|'linked'>&{protected:number;needsReport:number;linked:number}
type Step=Omit<StepSnapshot,'done'>&{done:number;task:string}
export async function workbench(t:Team,goalIds:string[],day=kyivDay()){
  const {db,workspace,key,actor}=t
  const [{nodes},personal,hours]=await Promise.all([planningCatalog(db,actor),personalPlanningScope(actor),planningHours(t)])
  const scope=`e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?)) AND (${personal.sql})`
  const args=[workspace,JSON.stringify(nodes.map(n=>n.id)),...personal.args]
  const ids=JSON.stringify(goalIds)
  const rank=[...args,ids,day,day,day]
  const recent=`SELECT e.id FROM lg_core_plan_entries e ${joinGrade} WHERE ${scope}
    ORDER BY (e.id IN (SELECT value FROM json_each(?))) DESC,e.status='done',
    CASE WHEN e.status='done' THEN e.updated_at END DESC,
    (e.status='active' OR (e.status='planned' AND e.start_date<=?)) DESC,COALESCE(ag.urgent,0) DESC,
    (e.end_date<?) DESC,(e.end_date=?) DESC,(e.status='active') DESC,e.end_date,e.id LIMIT 56`
  const slotIds=new Map(goalIds.map(id=>[meetingId(t,id),id]))
  const [jobs,steps,completed,daily,totals,slots]=await db.batch([
    db.prepare(`SELECT e.id,e.title,e.start_date start,e.end_date day,e.status,e.revision,e.progress,e.node_id node,e.sprint_id sprint,${scoreColumns},
        EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id
          AND c.kind IN ('onboarding','budget_draft','budget_review')) AS protected,
        (e.goal_id IS NOT NULL) AS needsReport,
        (EXISTS(SELECT 1 FROM lg_team_task_links r WHERE r.workspace_id=e.workspace_id AND r.task_id=e.id)
         OR EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id)) AS linked
      FROM lg_core_plan_entries e ${joinGrade} WHERE e.workspace_id=? AND e.id IN (${recent})
      ORDER BY e.status='done',e.end_date,e.status='active' DESC,e.title,e.id`).bind(workspace,...rank),
    db.prepare(`SELECT task_id task,id,label,done,revision FROM lg_team_task_steps
      WHERE workspace_id=? AND removed=0 AND task_id IN (${recent}) ORDER BY created_at,id`).bind(workspace,...rank),
    // Collapse the historical ledger inside D1. Only hours near local midnight
    // need Kyiv's zone rules, including summer time, in the Worker.
    db.prepare(`WITH completions AS (SELECT COALESCE(ag.due,e.end_date) due,COALESCE(ag.closed_at,e.updated_at) finished,
        EXISTS(SELECT 1 FROM lg_team_task_steps s WHERE s.workspace_id=e.workspace_id AND s.task_id=e.id AND s.done=1 AND s.removed=0) checked
      FROM lg_core_plan_entries e ${joinGrade}
      WHERE ${scope} AND e.status='done' AND (${earned})>0)
      SELECT count(*) n,sum(checked) checked,
        CASE WHEN date(finished)<due OR (date(finished)=due AND time(finished)<'20:00:00') THEN 'early'
             WHEN date(finished)=due THEN strftime('%Y-%m-%dT%H:00:00Z',finished)
             ELSE 'late' END AS bucket
      FROM completions GROUP BY bucket`).bind(...args),
    db.prepare(`SELECT count(CASE WHEN f.step_id='' THEN 1 END) today,
      count(CASE WHEN f.step_id='' AND COALESCE(ag.due,e.end_date)>=? THEN 1 END) early,
      COALESCE(sum(CASE WHEN f.step_id='' THEN ${earned} ELSE 0 END),0) dailyXP,
      count(CASE WHEN f.step_id<>'' THEN 1 END) ticks
      FROM lg_astra_firsts f JOIN lg_core_plan_entries e ON e.workspace_id=f.workspace_id AND e.id=f.task_id
      ${joinGrade}
      WHERE f.member_id=? AND f.created_at>=? AND f.created_at<? AND ${scope}
      AND ((f.step_id='' AND e.status='done' AND (${earned})>0) OR EXISTS (SELECT 1 FROM lg_team_task_steps s
        WHERE s.workspace_id=f.workspace_id AND s.task_id=f.task_id AND s.id=f.step_id AND s.done=1 AND s.removed=0))`)
      .bind(day,key,midnight(day),midnight(dayOffset(day,1)),...args),
    db.prepare(`SELECT count(*) n,count(CASE WHEN e.status<>'done' THEN 1 END) open,count(CASE WHEN e.status<>'done' AND e.end_date<? THEN 1 END) late,
        count(CASE WHEN e.status<>'done' AND e.end_date=? THEN 1 END) due
      FROM lg_core_plan_entries e WHERE ${scope}`).bind(day,day,...args),
    ...(goalIds.length?[db.prepare(`SELECT id,starts,ends FROM lg_team_meetings WHERE workspace_id=? AND member_id=?
      AND id IN (SELECT value FROM json_each(?)) ORDER BY starts`).bind(workspace,key,JSON.stringify([...slotIds.keys()]))]:[]),
  ])
  const byId=new Map<string,StepSnapshot[]>()
  for(const {task,...s} of steps.results as Step[]){
    const list=byId.get(task)??[]
    list.push({...s,done:!!s.done})
    byId.set(task,list)
  }
  const tasks:(Job&Score)[]=(jobs.results as RawTask[]).map(j=>({...j,protected:!!j.protected,needsReport:!!j.needsReport,linked:!!j.linked,steps:byId.get(j.id)??[]}))
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'})
  const {early,ticks,today,dailyXP}=daily.results[0] as Pick<Evidence,'today'|'early'|'ticks'>&{dailyXP:number}
  const evidence:Evidence={done:0,onTime:0,withSteps:0,early,ticks,today}
  for(const {n,bucket,checked} of completed.results as {n:number;bucket:string;checked:number}[]){
    evidence.done+=n
    evidence.withSteps+=checked
    if(bucket==='early'||(bucket!=='late'&&fmt.format(new Date(bucket))===bucket.slice(0,10)))evidence.onTime+=n
  }
  const bookings=((slots?.results??[]) as {id:string;starts:string;ends:string}[]).map(row=>({...row,job:slotIds.get(row.id)!}))
  const {n:total,open,late,due}=totals.results[0] as {n:number;open:number;late:number;due:number}
  return {tasks,day,evidence,dailyXP,bookings,hours,total,open,late,due,hasRoot:nodes.some(n=>n.id==='core')}
}
export type Bench=Awaited<ReturnType<typeof workbench>>
