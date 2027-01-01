import {projectTeam} from '../../lib/team-roles.ts'
import {z} from 'zod'
import type {Score} from '../../lib/workday.ts'
import {earned as xpSQL,joinGrade,scoreColumns} from './scores.ts'
import {readPrivate} from './private-records.ts'
import {talentCards,type Notebook} from '../../lib/journey.ts'
import {companionFor,hulls,levelFor,ranked,spectra,type Companion} from '../../lib/astra.ts'
import {dayOffset,kyivDay} from '../../lib/team.ts'
import {personalPlanningScope,planningCatalog,visibleEntries} from '../core-planning.ts'
import {conflict,forbidden,input,invalid,line,now,roleDepartment,sha,unavailable,type Team} from './access.ts'

// A reused seat never inherits another person's customization.
// Keep account identifiers, the fingerprint and work details off public boards.
function stamp(workspace:string,key:string,actor:string){return sha(JSON.stringify([workspace,key,actor]))}
export function who(t:Team){return stamp(t.workspace,t.key,t.actor.userId)}
type Settings=Companion & {focus:string|null;started:number|null;minutes:number;revision:number}
type Suggestion=Score&{id:string;title:string;day:string;status:string;step:string|null;stepId:string|null;stepRevision:number|null;taskRevision:number;steps:number;done:number;experience:number}
const revision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const customize=z.discriminatedUnion('action',[
  z.object({action:z.literal('style'),revision,name:z.string().trim().min(1).max(18).regex(/^[\p{L}\p{N}][\p{M}\p{L}\p{N} -]*$/u),
    skin:z.enum(hulls),color:z.enum(spectra)}).strict(),
  z.object({action:z.literal('focus'),revision,task:line(160).nullable(),minutes:z.union([z.literal(15),z.literal(25),z.literal(45)])}).strict(),
])
const row='workspace_id=? AND member_id=? AND identity=?'
function style({name,skin,color}:Companion):Companion{return {name,skin,color}}

// One definition of task ownership and earned points for the planner and Dot.
export function personalTasks(t:Team,nodeIds:string[]){
  const {workspace,actor}=t
  const personal=personalPlanningScope(actor)
  const tasks=`e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?)) AND (${personal.sql})`
  const args=[workspace,JSON.stringify(nodeIds),...personal.args]
  return {tasks,args}
}
export function personalProgress(t:Team,nodeIds:string[]){
  const {tasks,args}=personalTasks(t,nodeIds)
  const count=t.db.prepare(`SELECT COUNT(*) total,COUNT(CASE WHEN (${xpSQL})>0 THEN 1 END) done,COALESCE(sum(${xpSQL}),0) xp
       FROM lg_core_plan_entries e ${joinGrade} WHERE ${tasks}`).bind(...args)
  return {tasks,args,count}
}

// No focus timer or suggestions in the personal award case.
export function styleQuery(t:Team){
  return t.db.prepare('SELECT name,skin,color,revision FROM lg_astra_companions WHERE '+row)
    .bind(t.workspace,t.key,who(t))
}
export function personalStyle(t:Team,stored:unknown){
  const value=stored as (Companion&{revision:number})|undefined
  return {pilot:style(value??companionFor(who(t))),revision:value?.revision??0}
}

// The lightweight Dot window uses the same style and earned badge as the
// workspace. Send no name, task, timer, history or stored notebook contents.
export async function appearance(t:Team){
  const id=who(t),params=[t.workspace,t.key,id]
  const [pilot,badges]=await t.db.batch([
    t.db.prepare('SELECT skin,color FROM lg_astra_companions WHERE '+row).bind(...params),
    t.db.prepare("SELECT json_extract(state_json,'$.badge') AS badge FROM lg_astra_journeys WHERE "+row).bind(...params)
  ])
  const {skin,color}=pilot.results[0] as Companion??companionFor(id)
  return {skin,color,badge:(badges.results[0] as {badge:number|null}|undefined)?.badge??null}
}
export async function companion(req:Request,t:Team){
  const {workspace,key,db,fence,actor}=t,identity=who(t)
  const {nodes}=await planningCatalog(db,actor)
  const {tasks,args,count:query}=personalProgress(t,nodes.map(n=>n.id))
  const pk=[workspace,key,identity]
  const stored=await db.prepare('SELECT name,skin,color,focus,started,minutes,revision FROM lg_astra_companions WHERE '+row)
    .bind(...pk).first<Settings>()
  let settings:Settings=stored??{...companionFor(identity),focus:null,started:null,minutes:25,revision:0}
  if(req.method!=='GET'){
    const data=await input(req,customize)
    if(data.revision!==settings.revision)throw conflict()
    const start=data.action==='focus'&&data.task
    const next=data.action==='style'?{...settings,...style(data)}:{...settings,focus:data.task,minutes:data.minutes,started:start?Date.now():null}
    const result=await db.prepare(`INSERT INTO lg_astra_companions(workspace_id,member_id,identity,name,skin,color,focus,started,minutes,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND COALESCE((SELECT revision FROM lg_astra_companions WHERE ${row}),0)=?
      ${start?`AND EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE ${tasks} AND e.id=? AND e.status IN ('active','planned'))`:''}
      ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET
        name=excluded.name,skin=excluded.skin,color=excluded.color,focus=excluded.focus,started=excluded.started,
        minutes=excluded.minutes,revision=revision+1,updated_at=excluded.updated_at`)
      .bind(...pk,next.name,next.skin,next.color,next.focus,next.started,next.minutes,now(),...fence.values,...pk,data.revision,
        ...(start?[...args,start]:[])).run()
    if(!result.meta.changes){
      if(start&&!await db.prepare(`SELECT 1 FROM lg_core_plan_entries e WHERE ${tasks} AND e.id=? AND e.status IN ('active','planned')`)
        .bind(...args,start).first())throw unavailable()
      throw conflict()
    }
    settings={...next,revision:data.revision+1}
  }
  const today=kyivDay(),serverTime=Date.now()
  const until=(settings.started??0)+settings.minutes*60000
  const current=until>serverTime?settings.focus:null
  // The planner is the ledger. Refreshes, toggling a task twice, ticking a
  // subtask and playing the arcade cannot manufacture extra work credits.
  const [count,list,earned]=await db.batch([
    query,
    db.prepare(`WITH own AS (
        SELECT e.id,e.node_id,e.status,e.title,e.start_date,e.end_date,e.revision,${scoreColumns} FROM lg_core_plan_entries e ${joinGrade} WHERE ${tasks}
      ), history AS (SELECT node_id,count(*) AS experience FROM own WHERE status='done' GROUP BY node_id),
      picks AS (SELECT e.id,e.title,e.end_date day,e.status,e.revision taskRevision,e.tier,e.urgent,e.outside,e.locked,e.points,COALESCE(h.experience,0) experience
        FROM own e LEFT JOIN history h USING(node_id) WHERE e.status IN ('active','planned')
        ORDER BY (e.id IS ?) DESC,(e.start_date<=? OR e.status='active') DESC,e.urgent DESC,(e.end_date<?) DESC,(e.end_date=?) DESC,
          (e.status='active') DESC,e.end_date,e.id LIMIT 3)
      SELECT p.*,first_step.id stepId,first_step.revision stepRevision,first_step.label step,
        (SELECT count(*) FROM lg_team_task_steps s WHERE s.workspace_id=? AND s.task_id=p.id AND s.removed=0) steps,
        (SELECT count(*) FROM lg_team_task_steps s WHERE s.workspace_id=? AND s.task_id=p.id AND s.removed=0 AND s.done=1) done
      FROM picks p LEFT JOIN lg_team_task_steps first_step ON first_step.workspace_id=? AND first_step.task_id=p.id
        AND first_step.id=(SELECT s.id FROM lg_team_task_steps s WHERE s.workspace_id=? AND s.task_id=p.id AND s.removed=0 AND s.done=0
          ORDER BY s.created_at,s.id LIMIT 1)`).bind(...args,current,today,today,today,workspace,workspace,workspace,workspace),
    db.prepare(`SELECT json_extract(state_json,'$.badge') badge,${current?'revision,state_json':'0 AS revision'} FROM lg_astra_journeys WHERE ${row}`).bind(...pk),
  ])
  const badge=(earned.results[0] as {badge:number|null}|undefined)?.badge??null
  const {total,done,xp}=count.results[0] as {total:number;done:number;xp:number}
  const next=list.results as Suggestion[]
  const record=earned.results[0] as {revision:number;state_json?:string}|undefined
  const enabled=record?.state_json?readPrivate<Notebook>(t,'journey',record.revision,record.state_json).talents:[]
  // The focus branch uses personal task completions exclusively. Reuse the
  // same rules when a task is reopened or a prerequisite is switched off.
  const shield=!!current&&Array.isArray(enabled)&&talentCards('uk',{done,onTime:0,withSteps:0,early:0,today:0,ticks:0},enabled)
    .some(c=>c.id==='shield'&&c.active)
  const focus=current&&next[0]?.id===current?{task:current,until,...(shield?{shield:true}:{})}:null
  return {pilot:style(settings),badge,revision:settings.revision,minutes:settings.minutes,progress:{total,done,...levelFor(xp)},focus,serverTime,today,next}
}
export type CompanionState=Awaited<ReturnType<typeof companion>>

const rosterSQL=`SELECT m.id member,m.user_id user,m.name label,m.app_role role,m.project_ids_json projects,p.department
       FROM lg_members m LEFT JOIN lg_team_profiles p ON m.workspace_id=p.workspace_id AND p.member_id=m.id
       WHERE m.workspace_id=? AND m.status='active' AND m.user_id IS NOT NULL AND m.app_role NOT IN ('shift_lead','supervisor')
       UNION ALL SELECT '@owner',subject,'Founder','owner','[]',NULL FROM lg_owner_chatgpt_identity WHERE workspace_id=?`
const boardKey=(identity:string)=>sha('astra.board/'+identity).slice(0,24)
type Sprint={id:string;title:string;from:string;to:string}
type Person={member:string;user:string;label:string;role:string;projects:string;department:string|null}
type ContestEntry={member:string;done:number;total:number;points:number}
type StyleRow=Companion&{identity:string}
export async function league(req:Request,t:Team){
  if(req.method!=='GET')throw forbidden()
  const {db,workspace,actor,key}=t
  const day=kyivDay()
  const selected=new URL(req.url).searchParams.get('sprint')
  if(selected&&selected.length>160)throw invalid()
  const catalog=await planningCatalog(db,actor)
  const ids=JSON.stringify(catalog.nodes.map(n=>n.id))
  const visible=visibleEntries(actor)
  const allowed=`e.workspace_id=? AND e.node_id IN (SELECT value FROM json_each(?)) AND e.kind='sprint' AND (${visible.sql})`
  const args=[workspace,ids,...visible.args]
  const {results:sprints}=await db.prepare(`SELECT id,title,start_date AS "from",end_date AS "to" FROM lg_core_plan_entries e
    WHERE ${allowed} ORDER BY (start_date<=? AND end_date>=?) DESC,(id=?) DESC,(end_date<?) DESC,
      abs(julianday(end_date)-julianday(?)),id LIMIT 100`)
    .bind(...args,day,day,selected,day,day).all<Sprint>()
  const sunday=dayOffset(day,-new Date(day+'T00:00:00Z').getUTCDay())
  const week={id:'week',title:'Цей тиждень',from:sunday,to:dayOffset(sunday,6)}
  const previous={id:'previous',title:'Минулий тиждень',from:dayOffset(sunday,-7),to:dayOffset(sunday,-1)}
  const periods=[...sprints,week,previous]
  const period=selected?periods.find(p=>p.id===selected):sprints.find(p=>p.from<=day&&p.to>=day)??week
  if(!period)throw unavailable()
  const weekly=period===week||period===previous
  // Only a permitted shared sprint can cross departments. The calendar
  // comparison always stays inside the department (owner sees the company).
  // Count independently assigned work, excluding private finance workflows.
  const where=weekly?'e.end_date BETWEEN ? AND ?':`e.sprint_id=? AND EXISTS(
    SELECT 1 FROM lg_core_plan_entries s WHERE s.workspace_id=e.workspace_id AND s.kind='sprint' AND s.id=e.sprint_id
      AND s.node_id=e.node_id AND s.id IN(SELECT e.id FROM lg_core_plan_entries e WHERE ${allowed}))`
  const [roster,stats,styles,earned]=await db.batch([
    db.prepare(rosterSQL+' ORDER BY label,member').bind(workspace,workspace),
    db.prepare(`WITH creators AS (
       SELECT entity_id,actor_id FROM lg_core_plan_changes WHERE workspace_id=? AND kind='create_entry'
    )
    SELECT e.assignee_id member,count(*) total,count(CASE WHEN e.status='done' THEN 1 END) done,sum(${xpSQL}) points
      FROM lg_core_plan_entries e ${joinGrade}
      LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.id=e.assignee_id
      LEFT JOIN creators c ON c.entity_id=e.id
      WHERE e.workspace_id=? AND e.node_id IN (SELECT value FROM json_each(?)) AND e.kind='task' AND ${where}
      AND (c.actor_id IS NULL OR (e.assignee_id<>'@owner' AND c.actor_id<>m.user_id)
        OR (e.assignee_id='@owner' AND NOT EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity pin WHERE pin.workspace_id=e.workspace_id AND pin.subject=c.actor_id)))
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases b WHERE b.workspace_id=e.workspace_id AND b.id=e.id AND b.kind IN ('budget_draft','budget_review'))
      GROUP BY e.assignee_id`).bind(workspace,workspace,ids,...(weekly?[period.from,period.to]:[period.id,...args])),
    db.prepare('SELECT identity,name,skin,color FROM lg_astra_companions WHERE workspace_id=?').bind(workspace),
    db.prepare(`SELECT identity,json_extract(state_json,'$.badge') badge,json_extract(state_json,'$.talents') talents FROM lg_astra_journeys
      WHERE workspace_id=? AND json_type(state_json,'$.badge')='integer'`).bind(workspace),
  ])
  const badges=new Map((earned.results as {identity:string;badge:number}[]).map(b=>[b.identity,b.badge]))
  const work=new Map((stats.results as ContestEntry[]).map(r=>[r.member,r]))
  const looks=new Map((styles.results as StyleRow[]).map(r=>[r.identity,style(r)]))
  const account=who(t)
  const people=(roster.results as Person[]).map(r=>{
    const identity=stamp(workspace,r.member,r.user)
    const pilot=looks.get(identity)??companionFor(identity)
    const label=r.label.includes('@')?pilot.name:r.label
    return {seat:r.member,department:projectTeam({appRole:r.role,projectIds:JSON.parse(r.projects)})??r.department??roleDepartment(r.role),identity,
      public:{key:boardKey(identity),badge:badges.get(identity)??null,mine:r.member===key&&identity===account,pilot,label}}
  })
  const standings=ranked(people.flatMap(p=>{
    const result=work.get(p.seat)
    if(!result||weekly&&!t.full&&p.department!==t.department)return []
    const {total,done}=result
    return [{...p.public,total,done,points:result.points,ratio:Math.round(done/total*100)}]
  }),(a,b)=>b.points-a.points).map(p=>({...p,rank:p.points?p.rank:null}))
  // A concurrent reassignment must not leave even the sprint title visible.
  if(sprints.length){
    const count=await db.prepare(`SELECT count(*) n FROM lg_core_plan_entries e WHERE ${allowed}
      AND e.id IN (SELECT value FROM json_each(?))`).bind(...args,JSON.stringify(sprints.map(r=>r.id))).first<number>('n')
    if(count!==sprints.length)throw unavailable()
  }
  return {periods,period,weekly,standings}
}
export type League=Awaited<ReturnType<typeof league>>
