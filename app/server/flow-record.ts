import type {WorkFlow} from '../lib/product-flows.ts'
import {query,type Param} from './bindings.ts'

// These are template keys, scoped by (workspace_id,task_id) in the planner.
// Removing or adding a personal step cannot shift the app for another slot.
export const slots:string[]=[
  '18d1e6ba-e55a-4354-8961-83c55193f58b',
  '3a93ea5a-e1cb-4662-b3a5-4dbf3fdfe9f0',
  '6feecad2-24dd-464a-85b8-ee45b7c29608',
  '3e2e59d8-ed0a-4c1a-8f2e-cba53e2ba739',
  'e9a2947c-686f-4e95-b7e0-91374c53554f',
  '0ad02347-23aa-4cb9-a3f3-1b266c88beb5',
]
export type FlowWrite={
  template:WorkFlow
  member:string
  fence:{sql:string;values:Param[]}
}

export function flowFence(workspace:string,op:FlowWrite,create:boolean){
  const {template,member,fence}=op
  const match=`FROM lg_team_task_links wf JOIN lg_core_plan_entries run
    ON run.workspace_id=wf.workspace_id AND run.id=wf.task_id
    WHERE wf.kind='workflow' AND wf.workspace_id=? AND wf.record_id=?
    AND run.assignee_id=? AND run.kind='task' AND run.status<>'done'`
  const completion=`EXISTS(SELECT 1 ${match} AND run.id=lg_core_plan_entries.id)
    AND NOT EXISTS(SELECT 1 FROM lg_team_task_steps s WHERE s.workspace_id=lg_core_plan_entries.workspace_id
      AND s.task_id=lg_core_plan_entries.id AND s.removed=0 AND s.done=0)
    AND (SELECT COUNT(*) FROM lg_team_task_steps s WHERE s.workspace_id=lg_core_plan_entries.workspace_id
      AND s.task_id=lg_core_plan_entries.id AND s.removed=0 AND s.done=1 AND s.id IN(SELECT value FROM json_each(?)))=?`
  return {
    sql:`AND (${fence.sql}) AND ${create?'NOT EXISTS(SELECT 1 '+match+')':completion}`,
    values:[...fence.values,workspace,template.id,member,
      ...create?[]:[JSON.stringify(slots.slice(0,template.steps.length)),template.steps.length]],
  }
}

export function attachFlow(db:D1Database,workspace:string,id:string,stamp:string,at:string,op:FlowWrite){
  const {member,template}=op
  const from='FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?'
  const guard=[workspace,id,stamp]
  return [
    query(db,`INSERT INTO lg_team_task_links(workspace_id,task_id,kind,record_id)
      SELECT workspace_id,id,'workflow',? ${from}`,template.id,...guard),
    ...template.steps.map(({label},i)=>{
      const time=new Date(Date.parse(at)+i).toISOString()
      return query(db,`INSERT INTO lg_team_task_steps(workspace_id,task_id,id,member_id,label,created_at,updated_at)
        SELECT workspace_id,id,?,?,?,?,? ${from}`,slots[i],member,label,time,time,...guard)
    }),
  ]
}
