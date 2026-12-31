import {z} from 'zod'
import {languages} from '../../lib/journey.ts'
import {productFlows,type WorkFlow,type WorkRun,type WorkRuns} from '../../lib/product-flows.ts'
import {uniqueApps} from '../../lib/product-suite.ts'
import {destinations} from '../../lib/team-navigation.ts'
import {calendarDate} from '../calendar-date.ts'
import {mutateCorePlanning} from '../core-planning.ts'
import {receiptDigest} from '../fingerprint.ts'
import {slots} from '../flow-record.ts'
import {deskRights} from './catalog.ts'
import {conflict,forbidden,input,invalid,unavailable,type Team,type TeamEnv} from './access.ts'
import {taskScope} from './task-scope.ts'

const receipt={flow:z.string().regex(/^[a-z]{2,32}$/),requestId:z.uuid(),language:z.enum(languages)}
const instruction=z.discriminatedUnion('action',[
  z.object({...receipt,action:z.literal('start'),day:calendarDate}).strict(),
  z.object({...receipt,action:z.literal('detach'),task:z.uuid(),revision:z.number().int().positive()}).strict(),
  z.object({...receipt,action:z.literal('finish'),task:z.uuid(),revision:z.number().int().positive()}).strict(),
])

async function currentRuns(t:Team,templates:WorkFlow[]):Promise<WorkRuns>{
  if(!templates.length)return {runs:[],more:false}
  const scope=await taskScope(t)
  const byId=new Map(templates.map(f=>[f.id,f]))
  // Read all visible steps in the same snapshot as the parent task. A custom
  // checklist item is editable but can never inject a page ID into the UI.
  const result=await t.db.prepare(`WITH mine AS (
    SELECT e.id,e.title,e.end_date day,e.status,e.revision,r.record_id flow
    FROM lg_core_plan_entries e JOIN lg_team_task_links r ON r.workspace_id=e.workspace_id AND r.task_id=e.id
    WHERE ${scope.sql} AND e.assignee_id=? AND e.status<>'done' AND r.kind='workflow'
      AND r.record_id IN (SELECT value FROM json_each(?))
    ORDER BY e.end_date,e.id LIMIT 41)
    SELECT mine.*,s.id stepId,s.label,s.done,s.revision stepRevision FROM mine
      LEFT JOIN lg_team_task_steps s ON s.workspace_id=? AND s.task_id=mine.id AND s.removed=0
      ORDER BY mine.day,mine.id,s.created_at,s.id`)
    .bind(...scope.args,t.key,JSON.stringify([...byId.keys()]),t.workspace)
    .all<Omit<WorkRun,'steps'>&{stepId:string|null;label:string;done:number;stepRevision:number}>()
  const items=new Map<string,WorkRun>()
  for(const {stepId,label,done,stepRevision,...record} of result.results){
    const run=items.get(record.id)??{...record,steps:[] as WorkRun['steps']}
    if(stepId){
      const step=byId.get(run.flow)?.steps[slots.indexOf(stepId)]
      run.steps.push({id:stepId,label,done,revision:stepRevision,...step?{app:step.app}:{}})
    }
    items.set(record.id,run)
  }
  return {runs:[...items.values()].slice(0,40),more:items.size>40}
}

// Convert back to a normal planner task without marking it done. A replay
// reads the original receipt even after the workflow link has been removed.
async function detach(t:Team,op:Extract<z.infer<typeof instruction>,{action:'detach'}>){
  const {db,workspace,actor}=t,hash=await receiptDigest(op)
  const lookup=()=>db.prepare(`SELECT entity_id AS id,payload_hash AS hash FROM lg_core_plan_changes
    WHERE workspace_id=? AND actor_id=? AND request_id=?`).bind(workspace,actor.userId,op.requestId)
    .first<{id:string;hash:string}>()
  const scope=await taskScope(t),stamp=crypto.randomUUID(),at=new Date().toISOString()
  const changed=await db.batch([
    db.prepare(`UPDATE lg_core_plan_entries AS e SET revision=revision+1,mutation_id=?,updated_at=?
      WHERE e.id=? AND e.revision=? AND e.status<>'done' AND e.assignee_id=? AND ${scope.sql}
        AND EXISTS(SELECT 1 FROM lg_team_task_links r WHERE r.workspace_id=e.workspace_id
          AND r.task_id=e.id AND r.kind='workflow' AND r.record_id=?)
        AND NOT EXISTS(SELECT 1 FROM lg_core_plan_changes WHERE workspace_id=? AND actor_id=? AND request_id=?)`)
      .bind(stamp,at,op.task,op.revision,t.key,...scope.args,op.flow,workspace,actor.userId,op.requestId),
    db.prepare(`DELETE FROM lg_team_task_links WHERE workspace_id=? AND task_id=? AND kind='workflow'
      AND record_id=? AND EXISTS(SELECT 1 FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?)`)
      .bind(workspace,op.task,op.flow,workspace,op.task,stamp),
    db.prepare(`INSERT INTO lg_core_plan_changes
      (id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at)
      SELECT ?,workspace_id,?,?,?,node_id,id,'update_task',title,? FROM lg_core_plan_entries
      WHERE workspace_id=? AND id=? AND mutation_id=?`).bind(stamp,actor.userId,op.requestId,hash,at,workspace,op.task,stamp),
  ])
  const prior=await lookup()
  if(!prior||prior.hash!==hash)throw conflict()
  return {id:prior.id,replayed:!changed[0].meta.changes}
}

// The client chooses a template, never the pages, text, actor or target of a step.
// Opening an app, ticking a step and confirming completion are independent actions.
export async function workflows(req:Request,t:Team,env:TeamEnv){
  if(t.actor.mobileGrant||!['GET','POST'].includes(req.method))throw forbidden()
  if(new URL(req.url).search)throw invalid()
  const op=req.method==='POST'?await input(req,instruction):null
  if(op?.action==='detach')return detach(t,op)
  const scope=await deskRights(t,env)
  const pages=uniqueApps(destinations(t.actor,{...scope,review:!!scope.reviewScope}))
  const options=productFlows(op?.language??'en',pages.map(page=>page.id))
  if(!op)return pages.some(p=>p.id==='plan')?currentRuns(t,options):{runs:[],more:false}
  const template=options.find(f=>f.id===op.flow)
  if(!template||template.steps.length>slots.length)throw unavailable()
  const write={member:t.key,template,fence:t.fence}
  if(op.action==='start'){
    return mutateCorePlanning(t.db,t.actor,{action:'create_entry',requestId:op.requestId,
      nodeId:'core',kind:'task',title:template.name,startDate:op.day,endDate:op.day},undefined,write)
  }
  const access=await taskScope(t)
  const task=await t.db.prepare(`SELECT e.progress FROM lg_core_plan_entries e
    JOIN lg_team_task_links r ON r.workspace_id=e.workspace_id AND r.task_id=e.id
    WHERE ${access.sql} AND e.assignee_id=? AND e.id=? AND r.kind='workflow' AND r.record_id=?`)
    .bind(...access.args,t.key,op.task,template.id).first<{progress:string}>()
  if(!task)throw unavailable()
  return mutateCorePlanning(t.db,t.actor,{action:'update_task',requestId:op.requestId,id:op.task,
    revision:op.revision,status:'done',progress:task.progress},undefined,write)
}
