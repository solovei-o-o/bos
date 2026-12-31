import {z} from 'zod'
import {slots} from '../flow-record.ts'
import {taskScope} from './task-scope.ts'
import {audit,conflict,input,line,now,parse,unavailable,type Team} from './access.ts'
import {recordAccess,taskReference,type TaskReference} from './record-link.ts'


type Step={id:string;label:string;done:number;revision:number}
type Task={id:string;day:string;title:string;status:string}
const key=line(160),version=z.number().int().positive()
const base={task:key,id:z.uuid(),taskRevision:version}
const edit=z.discriminatedUnion('action',[
  z.object({...base,action:z.literal('add'),label:line(200)}).strict(),
  z.object({...base,action:z.literal('toggle'),revision:version,done:z.boolean()}).strict(),
  z.object({...base,action:z.literal('remove'),revision:version}).strict(),
])
async function changeStep(req:Request,t:Team){
  const data=await input(req,edit)
  const {db,workspace}=t
  const allowed=await taskScope(t),at=now()
  // Include both versions in the write fence. A concurrent transfer to
  // another assignee invalidates the previous editor's request.
  // Required template steps are editable as regular steps after conversion.
  // Never let an old open card invalidate a completed workflow.
  const protectedSlot=data.action==='remove'&&slots.includes(data.id)
  const guard=`EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE e.id=? AND e.revision=? AND ${allowed.sql}
    AND NOT EXISTS(SELECT 1 FROM lg_team_task_links w WHERE w.workspace_id=e.workspace_id
      AND w.task_id=e.id AND w.kind='workflow'${protectedSlot?'':" AND e.status='done'"}))`
  const ids=[workspace,data.task,data.id]
  const permission=[data.task,data.taskRevision,...allowed.args]
  const write=data.action==='add'?db.prepare(`INSERT INTO lg_team_task_steps(workspace_id,task_id,id,member_id,label,created_at,updated_at)
    SELECT ?,?,?,?,?,?,? WHERE ${guard} AND
      (SELECT count(*) FROM lg_team_task_steps WHERE workspace_id=? AND task_id=? AND removed=0)<100
    ON CONFLICT(workspace_id,task_id,id) DO NOTHING`)
    .bind(...ids,t.key,data.label,at,at,...permission,workspace,data.task)
    :db.prepare(`UPDATE lg_team_task_steps SET ${data.action==='toggle'?'done=?':'removed=?'},revision=revision+1,updated_at=?
      WHERE workspace_id=? AND task_id=? AND id=? AND revision=? AND removed=0 AND ${guard}`)
      .bind(data.action==='toggle'?Number(data.done):1,at,...ids,data.revision,...permission)
  const [result]=await db.batch([write,audit(t,'task.step.'+data.action,data.task,{step:data.id})])
  if(result.meta.changes)return {ok:true}
  if(data.action==='add'&&await db.prepare(`SELECT 1 FROM lg_team_task_steps WHERE workspace_id=? AND task_id=? AND id=?
    AND label=? AND member_id=? AND removed=0 AND ${guard}`).bind(...ids,data.label,t.key,...permission).first())return {ok:true}
  throw conflict()
}

export async function taskDetails(req:Request,t:Team){
  if(req.method!=='GET')return changeStep(req,t)
  const search=Object.fromEntries(new URL(req.url).searchParams)
  const {db}=t,scope=await taskScope(t)
  if(!Object.hasOwn(search,'task')){
    const ref=parse(taskReference,search)
    const visible=await recordAccess(db,t.actor,ref)
    if(!visible)throw unavailable()
    const linked=await db.prepare(`SELECT e.id,e.title,e.status,e.end_date AS day FROM lg_core_plan_entries e
      JOIN lg_team_task_links r ON r.workspace_id=e.workspace_id AND r.task_id=e.id
      WHERE r.kind=? AND r.record_id=? AND ${scope.sql} AND ${visible.sql}
      ORDER BY e.status='done',e.end_date DESC,e.id LIMIT 101`)
      .bind(ref.kind,ref.record,...scope.args,...visible.values).all<Task>()
    if(!await db.prepare('SELECT 1 WHERE '+visible.sql).bind(...visible.values).first())throw unavailable()
    return {tasks:linked.results.slice(0,100),more:linked.results.length>100}
  }
  const {task}=parse(z.object({task:key}).strict(),search)
  const read=()=>db.prepare(`SELECT e.revision,e.status,r.kind,r.record_id AS record FROM lg_core_plan_entries e
    LEFT JOIN lg_team_task_links r ON r.workspace_id=e.workspace_id AND r.task_id=e.id
    WHERE e.id=? AND ${scope.sql}`).bind(task,...scope.args).first<{revision:number;status:string;kind:TaskReference['kind']|'workflow'|null;record:string|null}>()
  const row=await read()
  if(!row)throw unavailable()
  const flow=row.kind==='workflow'
  const link=row.kind&&row.kind!=='workflow'&&row.record?await recordAccess(db,t.actor,{kind:row.kind,record:row.record}):null
  const steps=await db.prepare(`SELECT s.id,s.label,s.done,s.revision FROM lg_team_task_steps s
    JOIN lg_core_plan_entries e ON e.id=s.task_id AND e.workspace_id=s.workspace_id
    WHERE s.task_id=? AND s.removed=0 AND ${scope.sql} ORDER BY s.created_at,s.id LIMIT 100`)
    .bind(task,...scope.args).all<Step>()
  const reference=link&&row.kind&&row.kind!=='workflow'&&await db.prepare('SELECT 1 WHERE '+link.sql).bind(...link.values).first()
    ?{kind:row.kind,href:link.href}:null
  if((await read())?.revision!==row.revision)throw conflict()
  return {steps:steps.results,taskRevision:row.revision,reference,...(flow?{workflow:{closed:row.status==='done',fixed:slots}}:{})}
}
