import {kyivDay,type planStatus} from '../../lib/team.ts'
import {buyingLead} from '../../lib/team-roles.ts'
import {forbidden,invalid,unavailable,type Team} from './access.ts'

type WorkRow={id:string;title:string;status:keyof typeof planStatus;due:string;assignee:string;person:string;sprint:string|null}
type Totals={total:number;done:number;blocked:number;late:number;today:number}
const pageSize=40
const filters={
  all:'1',open:"status<>'done'",blocked:"status='blocked'",late:"status<>'done' AND due<day",
  today:"status<>'done' AND due=day",done:"status='done'",
}
type Filter=keyof typeof filters

// A monitor sees only the delivery commitments of the team. Never use the
// executive planner scope to achieve this: that also exposes notes, private
// work, protected cases, record links, change bodies and edit controls.
function progressScope(t:Team){
  const buying=buyingLead(t.actor)
  if(!t.monitor&&!t.full&&!buying)throw forbidden()
  const day=kyivDay()
  const sql=`WITH work AS (
    SELECT e.id,e.title,e.status,e.end_date due,e.assignee_id assignee,
      CASE WHEN e.assignee_id='@owner' THEN 'Founder' ELSE m.name END person,s.title sprint,? day
    FROM lg_core_plan_entries e
    LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.id=e.assignee_id AND m.status='active'
    LEFT JOIN lg_core_plan_entries s ON s.workspace_id=e.workspace_id AND s.node_id=e.node_id
      AND s.kind='sprint' AND s.id=e.sprint_id
    WHERE e.workspace_id=? AND e.kind='task' AND e.status IN ('active','planned','blocked','done')
      AND (e.assignee_id='@owner' OR m.id IS NOT NULL)
      AND (s.id IS NOT NULL OR EXISTS(SELECT 1 FROM lg_core_plan_changes c
        WHERE c.workspace_id=e.workspace_id AND c.entity_id=e.id AND c.kind='create_entry'
          AND c.actor_id<>m.user_id))
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id
        AND c.kind IN ('onboarding','budget_draft','budget_review'))
      ${buying?`AND m.app_role IN ('buying_head','affiliate') AND (m.id=? OR EXISTS(
        SELECT 1 FROM lg_buyer_channel_members mine JOIN lg_buyer_channel_members peer
          ON peer.workspace_id=mine.workspace_id AND peer.channel_id=mine.channel_id
        WHERE mine.workspace_id=e.workspace_id AND mine.member_id=? AND peer.member_id=m.id))`:''}
  )`
  const params=[day,t.workspace,...(buying?[t.key,t.key]:[])]
  return {sql,params,day,buying}
}

// Resolve the user from the current task, never from a display name. This
// endpoint cannot expose notes, private work or a different user's contacts.
export async function deliveryTarget(t:Team,id:string){
  const {sql,params}=progressScope(t)
  type Assignment={id:string;title:string;assignee:string;due:string}
  const row=await (t.full?
    t.db.prepare(`SELECT e.id,e.title,e.assignee_id AS assignee,e.end_date AS due FROM lg_core_plan_entries e
      WHERE e.workspace_id=? AND e.id=? AND e.kind='task'
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases pc WHERE pc.workspace_id=e.workspace_id AND pc.id=e.id
        AND pc.kind IN ('onboarding','budget_draft','budget_review')) AND ${t.fence.sql}`).bind(t.workspace,id,...t.fence.values):
    t.db.prepare(sql+` SELECT id,title,assignee,due FROM work WHERE id=? AND ${t.fence.sql}`).bind(...params,id,...t.fence.values)
  ).first<Assignment>()
  if(!row?.assignee||t.key===row.assignee)throw unavailable()
  return row
}
export async function teamProgress(t:Team,filter:Filter='all',offset=0){
  const {sql,params,day,buying}=progressScope(t)
  const stmt=(query:string)=>t.db.prepare(sql+query).bind(...params)
  const [totals,rows]=await t.db.batch([
    stmt(` SELECT count(*) total,count(*) FILTER(WHERE ${filters.done}) done,
      count(*) FILTER(WHERE ${filters.blocked}) blocked,count(*) FILTER(WHERE ${filters.late}) late,
      count(*) FILTER(WHERE ${filters.today}) today FROM work`),
    t.db.prepare(sql+` SELECT id,title,status,due,assignee,person,sprint FROM work WHERE ${filters[filter]}
      ORDER BY status='done',status='blocked' DESC,due,id LIMIT ? OFFSET ?`).bind(...params,pageSize+1,offset)
  ])
  return {day,scope:buying?'buying' as const:'team' as const,filter,totals:totals.results[0] as Totals,
    rows:rows.results.slice(0,pageSize) as WorkRow[],offset,more:rows.results.length>pageSize,pageSize}
}
export type Progress=Awaited<ReturnType<typeof teamProgress>>
export function control(req:Request,t:Team){
  if(req.method!=='GET')throw forbidden()
  const params=new URL(req.url).searchParams
  const filter=params.get('filter')??'all',offset=Number(params.get('offset')??0)
  if(!Object.hasOwn(filters,filter)||!Number.isSafeInteger(offset)||offset<0||offset>100000)throw invalid()
  return teamProgress(t,filter as Filter,offset)
}
