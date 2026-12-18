import {z} from 'zod'
import {priorities,blankCard,realDay,type Field,type Card,type CardPatch,type Value} from '../lib/work-views.ts'
import {RequestDenied} from './identity.ts'
import type {ResolvedSiteActor as Actor} from './accounts.ts'

const key=z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u)
const tag=key.max(40)
const unique=(items:string[])=>new Set(items.map(v=>v.toLowerCase())).size===items.length
const customValue=z.union([z.string().trim().max(512).regex(/^[^\p{Cc}]*$/u),z.number().finite().min(-1e12).max(1e12),z.boolean(),z.null()])
export const cardPatch=z.object({
  priority:z.enum(priorities).optional(),minutes:z.number().int().min(0).max(525600).optional(),
  tags:z.array(tag).max(24).refine(unique).optional(),parent:key.nullable().optional(),blockers:z.array(key).max(24).refine(unique).optional(),
  fields:z.record(z.uuid(),customValue).refine(x=>Object.keys(x).length<=48).optional(),
}).strict()
const invalid=()=>new RequestDenied(422,'card_invalid','Перевірте зв’язки, час і додаткові поля завдання.')
export type RawCard={priority:Card['priority'];minutes:number;tags:string;parent:string|null;blockers:string;fields:string}
export type RawField=Omit<Field,'choices'|'archived'>&{choices:string;archived:number}
export const cardColumns='wc.priority,wc.minutes,wc.tags,wc.parent,wc.blockers,wc.fields'
export const cardJoin='LEFT JOIN lg_work_cards wc ON wc.task_id=e.id AND wc.workspace_id=e.workspace_id'
export function asCard(raw:RawCard|null):Card{
  if(!raw?.priority)return blankCard()
  return {priority:raw.priority,minutes:raw.minutes,tags:JSON.parse(raw.tags),parent:raw.parent,
    blockers:JSON.parse(raw.blockers),fields:JSON.parse(raw.fields)}
}
export async function fields(db:D1Database,workspace:string,includeArchived=false){
  const result=await db.prepare('SELECT id,name,kind,unit,choices,revision,archived FROM lg_work_fields WHERE workspace_id=?'+
    (includeArchived?'':' AND archived=0')+' ORDER BY name,id').bind(workspace).all<RawField>()
  return result.results.map(({choices,archived,...f}):Field=>({...f,choices:JSON.parse(choices),archived:!!archived}))
}
export function safeValue(def:Field,v:Value){
  if(def.kind==='number'||def.kind==='money')return typeof v==='number'&&
    (def.kind!=='money'||Math.abs(Math.round(v*100)-v*100)<0.00001)
  if(def.kind==='check')return typeof v==='boolean'
  if(typeof v!=='string')return false
  if(def.kind==='choice')return def.choices.includes(v)
  if(def.kind==='date')return realDay(v)
  if(def.kind==='url'){
    const url=URL.parse(v)
    return !!url&&['https:','http:'].includes(url.protocol)&&!url.username&&!url.password
  }
  return def.kind==='text'
}
const graph=`WITH RECURSIVE edges(child,pre) AS (
    SELECT task_id,parent FROM lg_work_cards WHERE workspace_id=? AND parent IS NOT NULL
    UNION ALL SELECT wc.task_id,k.value FROM lg_work_cards wc,json_each(wc.blockers) k WHERE wc.workspace_id=?
  ), nodes(id) AS (SELECT value FROM json_each(?) UNION SELECT pre FROM edges JOIN nodes ON child=nodes.id)
  SELECT 1 FROM nodes WHERE id=?`
// Both the task and the card share one revision. The recursive check is part
// of the write, not just its preview, so two devices cannot introduce a cycle.
export async function cardMutation(db:D1Database,a:Actor,id:string,stamp:string,at:string,create:boolean,
  patch:CardPatch|undefined,status:string,visible:{sql:string;args:(string|number|null)[]},nodeIds:string[]){
  const w=a.workspaceId
  const writes:D1PreparedStatement[]=[]
  const clauses:string[]=[],params:(string|number|null)[]=[]
  const and=(sql:string,...args:(string|number|null)[])=>{clauses.push('('+sql+')');params.push(...args)}
  const change=Object.keys(patch??{})
  if(patch&&change.length){
    const old=create?null:await db.prepare('SELECT priority,minutes,tags,parent,blockers,fields FROM lg_work_cards WHERE workspace_id=? AND task_id=?')
      .bind(w,id).first<RawCard>()
    const prior=asCard(old),info={...prior,...patch,fields:{...prior.fields}}
    const links=[...info.blockers,...(info.parent?[info.parent]:[])]
    if(links.includes(id)||new Set(links).size!==links.length)throw invalid()
    if((patch.parent!==undefined||patch.blockers!==undefined)&&links.length){
      // Re-check visibility for every submitted edge, including a nested task.
      const ids=JSON.stringify(links)
      and(`(SELECT count(*) FROM lg_core_plan_entries e WHERE e.workspace_id=? AND e.kind='task'
         AND e.id IN (SELECT value FROM json_each(?)) AND e.node_id IN (SELECT value FROM json_each(?))
         AND (${visible.sql}) AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id
           AND c.id=e.id AND c.kind IN ('onboarding','budget_draft','budget_review')))=?`,
        w,ids,JSON.stringify(nodeIds),...visible.args,links.length)
      and('NOT EXISTS('+graph+')',w,w,ids,id)
    }
    if(patch.fields&&Object.keys(patch.fields).length){
      const defs=await fields(db,w)
      const versions=[]
      for(const [name,v] of Object.entries(patch.fields)){
        const def=defs.find(f=>f.id===name)
        if(!def)throw invalid()
        versions.push([name,def.revision])
        if(v===null||v==='')delete info.fields[name]
        else if(!safeValue(def,v))throw invalid()
        else info.fields[name]=v
      }
      and(`(SELECT count(*) FROM json_each(?) f JOIN lg_work_fields d ON d.workspace_id=?
        AND d.id=json_extract(f.value,'$[0]') AND d.revision=json_extract(f.value,'$[1]') AND d.archived=0)=?`,
        JSON.stringify(versions),w,versions.length)
    }
    if(status==='done'&&info.blockers.length)and(`NOT EXISTS(SELECT 1 FROM json_each(?) k LEFT JOIN lg_core_plan_entries p
        ON p.workspace_id=? AND p.id=k.value AND p.kind='task' WHERE p.status IS NOT 'done')`,JSON.stringify(info.blockers),w)
    const custom=JSON.stringify(info.fields)
    if(custom.length>18000)throw invalid()
    writes.push(db.prepare(`INSERT INTO lg_work_cards(workspace_id,task_id,priority,minutes,tags,parent,blockers,fields,updated_at)
      SELECT workspace_id,id,?,?,?,?,?,?,? FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?
      ON CONFLICT(workspace_id,task_id) DO UPDATE SET priority=excluded.priority,minutes=excluded.minutes,tags=excluded.tags,
      parent=excluded.parent,blockers=excluded.blockers,fields=excluded.fields,updated_at=excluded.updated_at`)
      .bind(info.priority,info.minutes,JSON.stringify(info.tags),info.parent,JSON.stringify(info.blockers),custom,at,w,id,stamp))
  }else if(status==='done'){
    and(`NOT EXISTS(SELECT 1 FROM lg_work_cards c JOIN json_each(c.blockers) b LEFT JOIN lg_core_plan_entries pre
       ON pre.workspace_id=c.workspace_id AND pre.id=b.value WHERE c.workspace_id=? AND c.task_id=? AND pre.status IS NOT 'done')`,w,id)
  }
  const action=create?'created':'edited'
  // Keep a compact activity trail. Never put private body text or custom
  // values into the log or disclose them to a different assignee.
  writes.push(db.prepare(`INSERT INTO lg_work_history(workspace_id,id,author,revision,updated_at,task_id,action,changed)
    SELECT workspace_id,?,?,revision,?,id,?,? FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?`)
    .bind(stamp,a.userId,at,action,JSON.stringify({keys:change,status}),w,id,stamp))
  return {writes,sql:clauses.length?' AND '+clauses.join(' AND '):'',params}
}
