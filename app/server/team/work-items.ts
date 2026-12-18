import {z} from 'zod'
import {asCard,cardColumns,cardJoin,fields,type RawCard} from '../work-cards.ts'
import {planningCatalog,visibleEntries} from '../core-planning.ts'
import {joinGrade,scoreColumns} from './scores.ts'
import {audit,conflict,forbidden,input,invalid,line,now,parse,sha,unavailable,type Team} from './access.ts'
import {days,realDay,type Card,type Collection,type Task} from '../../lib/work-views.ts'

const day=z.string().refine(realDay),key=line(160)
const options=z.object({from:day,to:day,after:key.optional(),task:key.optional(),search:z.string().trim().max(100).optional()}).strict()
type Related=Task['related'][number]
type Result=Omit<Task,keyof Card|'related'|'waiting'|'restricted'>&RawCard
type Log={id:string;author:string;revision:number;started:number;seconds:number|null;note:string}
const timeCommand=z.discriminatedUnion('action',[
  z.object({action:z.literal('start'),task:key,id:z.uuid()}).strict(),
  z.object({action:z.literal('stop'),id:z.uuid(),note:z.string().trim().max(240).default('')}).strict(),
  z.object({action:z.literal('log'),task:key,id:z.uuid(),day,minutes:z.number().int().min(1).max(1440),note:z.string().trim().max(240)}).strict(),
  z.object({action:z.literal('void'),id:z.uuid(),revision:z.number().int().positive()}).strict(),
])
const identity=(t:Team)=>sha(JSON.stringify([t.key,t.actor.userId]))
async function scope(t:Team){
  const {nodes}=await planningCatalog(t.db,t.actor)
  const view=visibleEntries(t.actor)
  return {sql:`e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?)) AND (${view.sql}) AND ${t.fence.sql}`,
    args:[t.workspace,JSON.stringify(nodes.map(n=>n.id)),...view.args,...t.fence.values]}
}
function source(task:string){
  return `NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=${task}
    AND c.kind IN ('onboarding','budget_draft','budget_review'))`
}
// Match the planner's visibility and exclude setup and budget placeholders.
// This intentionally exports counts, never task titles, people or notes.
export async function myCounts(t:Team,today:string){
  const {sql,args}=await scope(t)
  return t.db.prepare(`SELECT count(*) FILTER(WHERE e.status!='done') open,
      count(*) FILTER(WHERE e.status!='done' AND e.end_date=?) due,
      count(*) FILTER(WHERE e.status!='done' AND e.end_date<?) late,
      count(*) FILTER(WHERE e.status='blocked') blocked,
      count(*) FILTER(WHERE e.status='done' AND e.end_date=?) doneDueToday
    FROM lg_core_plan_entries e WHERE ${sql} AND e.assignee_id=? AND ${source('e.id')}`)
    .bind(today,today,today,...args,t.key).first<{open:number;due:number;late:number;blocked:number;doneDueToday:number}>()
}
export async function workItems(req:Request,t:Team):Promise<Collection>{
  if(req.method!=='GET')throw forbidden()
  const {from,to,after,task,search}=parse(options,Object.fromEntries(new URL(req.url).searchParams))
  if(from>to||days(from,to)>366)throw invalid()
  const {sql,args}=await scope(t),{db,workspace}=t
  // Stable keyset paging. No search, ordering, status or grouping based on a
  // single UI page. A specific task may be opened outside the selected period.
  const where=sql+(task?' AND e.id=?':search?` AND ${source('e.id')} AND instr(lower(e.title),lower(?))>0`:
      ' AND e.start_date<=? AND e.end_date>=?')
  const binds=[...args,...task?[task]:search?[search]:[to,from]]
  const size=search?20:120
  const [rows,total,defs]=await Promise.all([
    db.prepare(`SELECT e.id,e.node_id nodeId,e.kind,e.title,e.body,e.progress,g.stage goalStage,e.status,e.revision,e.start_date startDate,e.end_date endDate,
      e.assignee_id assigneeId,CASE WHEN e.assignee_id='@owner' THEN '@owner' ELSE coalesce(m.name,'') END assignee,
      e.sprint_id sprintId,coalesce(s.title,'') sprint,g.id goalId,g.title goalTitle,
      NOT ${source('e.id')} AS launchFollowup,e.created_at created,e.updated_at updated,
      (SELECT count(*) FROM lg_team_task_steps r WHERE r.task_id=e.id AND r.workspace_id=e.workspace_id AND r.removed=0) steps,
      (SELECT count(*) FROM lg_team_task_steps r WHERE r.task_id=e.id AND r.workspace_id=e.workspace_id AND r.removed=0 AND r.done=1) doneSteps,
      coalesce((SELECT sum(l.seconds)/60.0 FROM lg_work_time l WHERE l.task_id=e.id AND l.workspace_id=e.workspace_id AND l.voided=0),0) tracked,
      ${cardColumns},${scoreColumns}
      FROM lg_core_plan_entries e ${cardJoin} ${joinGrade}
      LEFT JOIN lg_core_plan_entries s ON s.id=e.sprint_id AND s.workspace_id=e.workspace_id AND s.kind='sprint'
      LEFT JOIN lg_core_goals g ON g.id=e.goal_id AND g.workspace_id=e.workspace_id AND g.stage IN ('active','completed')
      LEFT JOIN lg_members m ON m.id=e.assignee_id AND m.workspace_id=e.workspace_id
      WHERE ${where} AND e.id>? ORDER BY e.id LIMIT ?`).bind(...binds,after??'',size+1).all<Result>(),
    db.prepare('SELECT count(*) n FROM lg_core_plan_entries e WHERE '+where).bind(...binds).first<number>('n'),
    fields(db,workspace)
  ])
  const selected=rows.results.slice(0,size).map(r=>({...r,...asCard(r)}))
  const ids=new Set(selected.flatMap(r=>r.parent?[...r.blockers,r.parent]:r.blockers))
  const rel=ids.size?await db.prepare(`SELECT e.id,e.title,e.status,e.end_date day FROM lg_core_plan_entries e
    WHERE ${sql} AND ${source('e.id')} AND e.id IN (SELECT value FROM json_each(?))`).bind(...args,JSON.stringify([...ids])).all<Related>():null
  const allowed=new Map(rel?.results.map(r=>[r.id,r]))
  const display=new Set(defs.map(f=>f.id))
  const items=selected.map(task=>{
    const all=task.parent?[task.parent,...task.blockers]:task.blockers
    const related=all.flatMap(id=>allowed.has(id)?[allowed.get(id)!]:[])
    return {...task,fields:Object.fromEntries(Object.entries(task.fields).filter(([field])=>display.has(field))),
      restricted:related.length!==all.length,related,parent:task.parent&&allowed.has(task.parent)?task.parent:null,
      waiting:task.blockers.some(id=>allowed.get(id)?.status!=='done'),blockers:task.blockers.filter(id=>allowed.has(id))}
  })
  return {items,next:rows.results.length>size?items.at(-1)!.id:null,total:total??0}
}

async function recordTime(req:Request,t:Team){
  const p=await input(req,timeCommand)
  const {db,workspace:w,fence}=t,seat=identity(t),user=t.actor.userId,at=now(),ms=Date.now()
  let stmt:D1PreparedStatement
  if(p.action==='stop'){
    // Reassignment must not leave the original member stuck with a timer.
    stmt=db.prepare(`UPDATE lg_work_time SET seat=NULL,seconds=max(1,min(86400,(?-started)/1000)),note=?,updated_at=?,revision=revision+1
      WHERE workspace_id=? AND id=? AND seat=? AND author=? AND voided=0 AND seconds IS NULL AND ${fence.sql}`)
      .bind(ms,p.note,at,w,p.id,seat,user,...fence.values)
  }else if(p.action==='void'){
    stmt=db.prepare(`UPDATE lg_work_time SET voided=1,revision=revision+1,updated_at=? WHERE workspace_id=? AND id=? AND revision=?
      AND author=? AND voided=0 AND seconds IS NOT NULL AND ${fence.sql}`).bind(at,w,p.id,p.revision,user,...fence.values)
  }else{
    const active=p.action==='start',start=active?ms:Date.parse(p.day+'T12:00Z')
    if(!active&&p.day>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date()))throw invalid()
    const {sql,args}=await scope(t)
    stmt=db.prepare(`INSERT INTO lg_work_time(workspace_id,id,author,revision,updated_at,task_id,seat,started,seconds,note)
       SELECT e.workspace_id,?,?,1,?,e.id,?,?,?,? FROM lg_core_plan_entries e WHERE e.id=? AND ${sql} AND ${source('e.id')}
       ON CONFLICT DO NOTHING`).bind(p.id,user,at,active?seat:null,start,active?null:p.minutes*60,active?'':p.note,p.task,...args)
  }
  const [r]=await db.batch([stmt,audit(t,'work.time.'+p.action,p.id)])
  if(!r.meta.changes){await t.validate();throw conflict()}
  return {ok:true}
}
export async function timeSummary(req:Request,t:Team){
  const {db,workspace:w}=t,task=new URL(req.url).searchParams.get('task'),{sql,args}=await scope(t)
  const seat=identity(t)
  const running=await db.prepare(`SELECT l.id,l.started,e.title,e.id task FROM lg_work_time l LEFT JOIN lg_core_plan_entries e
    ON e.workspace_id=l.workspace_id AND e.id=l.task_id AND ${sql} WHERE l.workspace_id=? AND l.seat=?`)
    .bind(...args,w,seat).first<{id:string;started:number;title:string|null;task:string|null}>()
  if(!task)return {running,logs:[],changes:[]}
  const current=await db.prepare('SELECT 1 FROM lg_core_plan_entries e WHERE e.id=? AND '+sql).bind(task,...args).first()
  if(!current)throw unavailable()
  const [logs,changes]=await Promise.all([
    db.prepare(`SELECT id,author,started,seconds,note,revision FROM lg_work_time WHERE workspace_id=? AND task_id=? AND voided=0
        AND (author=? OR ?=1) ORDER BY started DESC LIMIT 60`).bind(w,task,t.actor.userId,Number(t.full)).all<Log>(),
    db.prepare(`SELECT h.id,h.action,h.updated_at atTime,h.revision,h.changed,
       CASE WHEN h.author=? THEN '@me' ELSE coalesce(m.name,'') END actor
       FROM lg_work_history h LEFT JOIN lg_members m ON m.workspace_id=h.workspace_id AND m.user_id=h.author
       WHERE h.workspace_id=? AND h.task_id=? ORDER BY h.revision DESC LIMIT 30`).bind(t.actor.userId,w,task)
      .all<{id:string;action:string;atTime:string;revision:number;actor:string;changed:string}>()
  ])
  return {running,logs:logs.results.map(({author,...r})=>({...r,own:author===t.actor.userId})),
    changes:changes.results.map(({changed,...r})=>({...r,status:(JSON.parse(changed) as {status:string}).status}))}
}
export const workTime=(req:Request,t:Team)=>req.method==='GET'?timeSummary(req,t):recordTime(req,t)
