import {z} from 'zod'
import {correspondence} from '../core-comms.ts'
import {planningCatalog,visibleEntries} from '../core-planning.ts'
import {cardJoin} from '../work-cards.ts'
import {forbidden,input,invalid,type Team} from './access.ts'
import type {SpatialCard,Partner,Floor,Beacon,WorkStep} from '../../lib/spatial.ts'

// A signal is explicitly chosen in the room. No browsing inference, durable
// activity history, chat contents or private assistant state. It expires even
// if the tab is killed. Weak keys prevent cross-installation collisions.
const lights=new WeakMap<D1Database,Map<string,{until:number;signal:Beacon}>>()
const signal=z.object({beacon:z.enum(['focus','free','talk','off'])}).strict()
type Peer=Pick<Partner,'id'|'label'|'role'|'revision'|'unread'>&{identity:string}
type Row=Omit<SpatialCard,'waiting'|'trail'>&{member:string;links:string;trail:string|null}

// Same 30-revision window as the task journal. A plain edit must not move
// the start of a phase, and a missing record must not invent a transition.
function progress(raw:string,card:Pick<SpatialCard,'revision'|'updated'|'status'>){
  const rows:[number,string,WorkStep['phase']][]=JSON.parse(raw)
  const steps:WorkStep[]=[]
  const latest=Date.parse(card.updated)
  let prev=0
  for(const [rev,date,phase] of rows.sort((a,b)=>a[0]-b[0])){
    const at=Date.parse(date)
    if(!Number.isSafeInteger(rev)||rev<=prev||rev>card.revision||!Number.isFinite(at)||at<1||
       at>latest||at<(steps.at(-1)?.at??0)||!['planned','active','blocked','done'].includes(phase))continue
    prev=rev
    if(steps.at(-1)?.phase!==phase)steps.push({at,phase})
  }
  if(steps.length&&steps.at(-1)?.phase!==card.status)steps.push({at:latest,phase:card.status})
  return steps.slice(-30)
}

export async function spatial(req:Request,t:Team):Promise<Floor>{
  if(new URL(req.url).search)throw invalid()
  if(req.method!=='GET'&&req.method!=='POST')throw forbidden()
  const change=req.method==='POST'?await input(req,signal):null
  const {db,actor,key,workspace}=t
  const {nodes}=await planningCatalog(db,actor)
  const scope=visibleEntries(actor)
  const allowed=nodes.map(n=>n.id)
  // Re-evaluate both grants. "May write to a person" is not sufficient to
  // see any of their tasks. Only the reader's own unread counts are exposed.
  const people=correspondence(db,actor,`
    , pending AS (SELECT peer_id,count(*) n FROM visible
        WHERE incoming=1 AND kind='chat' AND read_at IS NULL AND removed_at IS NULL GROUP BY peer_id)
    SELECT p.id,p.label,p.role,p.rev revision,coalesce(p.native,p.storage_id) identity,coalesce(pending.n,0) unread
    FROM peers p LEFT JOIN pending ON pending.peer_id=p.id WHERE ${t.fence.sql}
    ORDER BY unread DESC,p.label,p.id`,...t.fence.values)
  const tasks=db.prepare(`
    WITH ranked AS (
      SELECT e.id,e.assignee_id member,e.end_date day,e.title,e.revision,e.status,e.updated_at updated,
      coalesce(wc.blockers,'[]') links,row_number() OVER (PARTITION BY e.assignee_id ORDER BY
        CASE e.status WHEN 'blocked' THEN 0 WHEN 'active' THEN 1 WHEN 'planned' THEN 2 ELSE 3 END,
        CASE WHEN e.status<>'done' THEN e.end_date END,e.updated_at DESC,e.id) AS rank
      FROM lg_core_plan_entries e ${cardJoin}
      WHERE e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?)) AND
      (${scope.sql}) AND ${t.fence.sql} AND NOT EXISTS (SELECT 1 FROM lg_symbiotic_cases c
      WHERE c.workspace_id=e.workspace_id AND c.id=e.id AND c.kind IN ('onboarding','budget_draft','budget_review')))
    SELECT id,member,day,title,revision,status,updated,links,
      CASE WHEN member=? AND rank<=60 AND revision>1 THEN
        (SELECT json_group_array(json_array(rev,stamp,phase)) FROM (
          SELECT h.revision rev,h.updated_at stamp,
            CASE WHEN json_valid(h.changed) THEN json_extract(h.changed,'$.status') END phase
          FROM lg_work_history h WHERE h.workspace_id=? AND h.task_id=ranked.id
          ORDER BY h.updated_at DESC,h.revision DESC LIMIT 30))
      END trail FROM ranked
    WHERE rank<=CASE WHEN member=? THEN 61 ELSE 1 END ORDER BY rank,member`)
    .bind(workspace,JSON.stringify(allowed),...scope.args,...t.fence.values,key,workspace,key)
  const [directory,assigned]=await db.batch([people,tasks])
  await t.validate()
  const members=directory.results as Peer[],rows=assigned.results as Row[]
  const visible=new Set([key,...members.map(m=>m.id)])
  const owners=new Map(rows.filter(r=>visible.has(r.member)&&r.status!=='done').map(r=>[r.id,r.member]))
  const project=({member,links,trail,...card}:Row):SpatialCard=>{
    const waiting=new Set<string>()
    for(const related of JSON.parse(links)){
      const who=owners.get(related)
      if(who&&who!==member)waiting.add(who)
    }
    const steps=member===key&&trail?progress(trail,card):undefined
    return {...card,waiting:[...waiting],...(steps?.length?{trail:steps}:{})}
  }
  const name=(id:string,rev:number,identity:string)=>JSON.stringify([workspace,id,rev,identity])
  const mineKey=name(key,actor.membershipRevision??0,t.owner?actor.ownerMailboxKey!:actor.userId!)
  const board=lights.get(db)??new Map<string,{until:number;signal:Beacon}>()
  const now=Date.now()
  for(const [who,value] of board)if(value.until<=now)board.delete(who)
  if(change){
    if(change.beacon==='off')board.delete(mineKey)
    else board.set(mineKey,{signal:change.beacon,until:now+45_000})
    lights.set(db,board)
  }
  const work=new Map(rows.filter(r=>r.member!==key&&visible.has(r.member)).map(r=>[r.member,project(r)]))
  const mine=rows.filter(r=>r.member===key)
  return {peers:members.map(({identity,...peer})=>({...peer,
    beacon:board.get(name(peer.id,peer.revision,identity))?.signal,card:work.get(peer.id)})),
    mine:mine.slice(0,60).map(project),more:mine.length>60,shared:board.get(mineKey)?.signal}
}
