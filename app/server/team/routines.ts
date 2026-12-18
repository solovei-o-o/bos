import {z} from 'zod'
import {planningCatalog} from '../core-planning.ts'
import {audit,conflict,input,line,parse,sha,unavailable,type Team} from './access.ts'

// Learn from work the person already finished. Never train an external model
// or mine CRM notes, transcripts, finance cases or somebody else's checklist.
const ignored=new Set('для про або від the and with from for для над без как или под'.split(' '))
function words(title:string){
  return new Set((title.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)??[])
    .filter(s=>s.length>=2&&!ignored.has(s)&&/\p{L}/u.test(s)))
}
function similarity(a:Set<string>,title:string){
  const b=words(title)
  const overlap=[...a].filter(x=>b.has(x)).length
  // A single generic verb ("check", "prepare") is not a useful match.
  return overlap>=2||overlap===1&&a.size===1&&b.size===1?2*overlap/(a.size+b.size):0
}
type Entry={id:string;title:string;revision:number;node:string}
type Step={label:string;id:string;revision:number}
const open=`status IN ('active','planned') AND NOT EXISTS(SELECT 1 FROM lg_team_task_steps s
  WHERE s.workspace_id=e.workspace_id AND s.task_id=e.id AND s.removed=0)`
const taskRequest=z.object({task:line(160)}).strict()
const selection=taskRequest.extend({proof:z.string().regex(/^[a-f0-9]{64}$/),steps:z.array(z.number().int().min(0).max(9)).min(1).max(10)}).strict()
export async function routines(req:Request,t:Team){
  const {actor,db,workspace,key,fence}=t
  const apply=req.method==='GET'?null:await input(req,selection)
  const {task}=apply??parse(taskRequest,Object.fromEntries(new URL(req.url).searchParams))
  const {nodes}=await planningCatalog(db,actor)
  const own=`e.workspace_id=? AND e.kind='task' AND e.assignee_id=? AND e.node_id IN (SELECT value FROM json_each(?))
    AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id)
    AND NOT EXISTS(SELECT 1 FROM lg_team_task_links r WHERE r.workspace_id=e.workspace_id AND r.task_id=e.id)`
  const args=[workspace,key,JSON.stringify(nodes.map(n=>n.id))]
  function empty(){
    if(apply)throw conflict()
    return {proposal:null}
  }
  const entry=await db.prepare(`SELECT id,title,revision,node_id node FROM lg_core_plan_entries e
    WHERE ${own} AND e.id=? AND ${open}`).bind(...args,task).first<Entry>()
  if(!entry)return empty()
  const candidates=await db.prepare(`SELECT e.id,e.title,e.revision,e.node_id node FROM lg_core_plan_entries e
    WHERE ${own} AND e.node_id=? AND e.status='done' AND EXISTS (
      SELECT 1 FROM lg_team_task_steps s WHERE s.workspace_id=e.workspace_id AND s.task_id=e.id AND s.member_id=? AND s.removed=0 AND s.done=1)
    ORDER BY e.end_date DESC,e.updated_at DESC,e.id LIMIT 60`).bind(...args,entry.node,key).all<Entry>()
  const tokens=words(entry.title)
  const match=candidates.results.map(source=>({source,score:similarity(tokens,source.title)}))
    .filter(c=>c.score>=.45).sort((a,b)=>b.score-a.score)[0]
  if(!match)return empty()
  const {source}=match
  const guard=`${fence.sql}
    AND EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE ${own} AND e.id=? AND e.revision=? AND e.node_id=? AND ${open})
    AND EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE ${own} AND e.id=? AND e.revision=? AND e.node_id=? AND e.status='done')`
  const values=[...fence.values,...args,task,entry.revision,entry.node,...args,source.id,source.revision,source.node]
  const steps=`s.workspace_id=? AND s.task_id=? AND s.member_id=? AND s.done=1 AND s.removed=0`
  const ids=[workspace,source.id,key]
  const {results:items}=await db.prepare(`SELECT s.id,s.revision,s.label FROM lg_team_task_steps s
    WHERE ${steps} AND ${guard} ORDER BY s.created_at,s.id LIMIT 10`).bind(...ids,...values).all<Step>()
  if(!items.length)return empty()
  const proof=sha(JSON.stringify([workspace,key,actor.userId,entry,source,items]))
  const proposal={title:source.title,proof,steps:items.map(s=>s.label)}
  if(!apply)return {proposal}
  if(apply.proof!==proof)throw conflict()
  const picked=items.flatMap((item,index)=>apply.steps.includes(index)?
    [{source:item.id,revision:item.revision,step:crypto.randomUUID(),time:new Date(Date.now()-items.length+index).toISOString()}]:[])
  if(picked.length!==apply.steps.length)throw unavailable()
  // The proposal contains no executable instructions or client-provided
  // labels. Copy exactly the selected source rows as new, unfinished steps
  // in one atomic insert or do nothing if either task changed in the meantime.
  const write=db.prepare(`WITH selected AS (
    SELECT s.label,json_extract(j.value,'$.step') id,json_extract(j.value,'$.time') at
    FROM json_each(?) j JOIN lg_team_task_steps s
      ON s.id=json_extract(j.value,'$.source') AND s.revision=json_extract(j.value,'$.revision')
    WHERE ${steps}
  )
  INSERT INTO lg_team_task_steps(workspace_id,task_id,id,member_id,label,created_at,updated_at)
    SELECT ?,?,id,?,label,at,at FROM selected WHERE (SELECT count(*) FROM selected)=? AND ${guard}`)
    .bind(JSON.stringify(picked),...ids,workspace,task,key,picked.length,...values)
  const [result]=await db.batch([write,audit(t,'task.routine',task,{count:picked.length},picked.length)])
  if(result.meta.changes!==picked.length)throw conflict()
  return {proposal:null}
}
export type Routine=Awaited<ReturnType<typeof routines>>
