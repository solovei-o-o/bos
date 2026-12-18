import {z} from 'zod'
import {normalCeiling} from '../lib/telnyx-holds.ts'
import type {LineBudget,LineProgress,LimitEvent} from '../lib/telnyx-holds.ts'
import {membershipFence,type ResolvedSiteActor} from './accounts.ts'
import {privateHeaders,RequestDenied} from './identity.ts'
import {e164,extension} from './telnyx-gateway.ts'
import {canUseHeldLine} from './telnyx-usage.ts'
import {recentFaultSql} from './telnyx-recent-faults.ts'

const command=z.object({
  action:z.literal('limit'),number:e164,extension,agentId:z.string().min(1).max(256),projectId:z.string().min(1).max(256),
  revision:z.number().int().safe().nonnegative(),requestId:z.uuid(),confirmed:z.literal(true),
  limit:z.number().int().min(20).max(normalCeiling).multipleOf(10),
}).strict()
type Assignment={userId:string;projectId:string;extension:string;number:string}
type Usage={used:number;hourlyUsed:number;report:LineProgress;ceiling:number;limit:number;reviewAt?:string}
type Log=LimitEvent & {number:string}
const conflict=()=>new RequestDenied(409,'telnyx_limit_changed','The number or limit has changed. Refresh the list.')
const reply=(revision:number,replayed:boolean)=>Response.json({revision,replayed},{headers:privateHeaders})

// A ceiling can slow a number down. It cannot grant unused warm-up steps.
export async function lineBudgets(db:D1Database,w:string,assigned:Assignment[],usage:Map<string,Usage>,hourlyLimit:number,recent?:{from:string;to:string}) {
  const result=new Map<string,LineBudget>()
  const numbers=assigned.filter(l=>usage.has(l.number)).map(l=>l.number)
  if(!numbers.length)return result
  const history=db.prepare(`SELECT number,revision,at,author,previous_limit previous,daily_limit AS "limit" FROM (
    SELECT *,row_number() OVER(PARTITION BY number ORDER BY revision DESC) seq
    FROM lg_telnyx_line_limits WHERE workspace_id=? AND number IN (SELECT value FROM json_each(?))
  ) WHERE seq<=10 ORDER BY number,revision DESC`).bind(w,JSON.stringify(numbers))
  const queries=[history]
  if(recent)queries.push(db.prepare(recentFaultSql).bind(JSON.stringify(numbers),w,recent.from,recent.to,recent.to))
  const [events,faults]=await db.batch<Log|{number:string;failed:number;total:number}>(queries)
  const logs=new Map<string,LimitEvent[]>()
  for(const row of events.results){
    if(!('revision' in row))continue
    const {number,...event}=row
    if(!logs.has(number))logs.set(number,[])
    logs.get(number)!.push(event)
  }
  const alerts=new Map<string,LineBudget['recentFault']>()
  for(const row of faults?.results??[]){
    if('failed' in row)alerts.set(row.number,{failed:row.failed,total:row.total})
  }
  for(const number of numbers){
    const log=logs.get(number)??[]
    const {used,hourlyUsed,limit,report,ceiling,reviewAt}=usage.get(number)!
    result.set(number,{...report,revision:log[0]?.revision??0,limit,ceiling,used,hourlyUsed,hourlyLimit,reviewAt,log,recentFault:alerts.get(number)})
  }
  return result
}

export async function changeLineBudget(data:unknown,db:D1Database,actor:ResolvedSiteActor,providerId:string,
    assigned:Assignment[],assignedFrom:string,budgets:Map<string,LineBudget>,now:Date) {
  if(actor.role!=='admin'||!['owner','admin'].includes(actor.appRole))
    throw new RequestDenied(403,'telnyx_forbidden','Administrator access required.')
  const input=command.safeParse(data)
  if(!input.success)throw new RequestDenied(422,'telnyx_limit_input','Choose a valid daily limit and confirm the change.')
  const {number,extension:ext,agentId,projectId,revision,requestId,limit}=input.data
  const budget=budgets.get(number),w=actor.workspaceId,at=now.toISOString()
  if(!budget||!assigned.some(l=>l.extension===ext&&l.number===number&&l.userId===agentId&&l.projectId===projectId))throw conflict()
  const repeated=async()=>{
    const same=await db.prepare(`SELECT 1 FROM lg_telnyx_line_limits WHERE workspace_id=? AND changed_by=? AND request_id=?
      AND number=? AND extension=? AND manager_id=? AND project_id=? AND revision=? AND daily_limit=?`)
      .bind(w,actor.userId,requestId,number,ext,agentId,projectId,revision+1,limit).first()
    if(same)return reply(revision+1,true)
    throw conflict()
  }
  if(revision!==budget.revision)return repeated()
  if(limit===budget.ceiling)throw conflict()
  const fence=membershipFence(actor)
  const changed=await db.prepare(`INSERT INTO lg_telnyx_line_limits
    (workspace_id,number,revision,extension,manager_id,project_id,changed_by,author,at,previous_limit,daily_limit,request_id)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?
    WHERE ${fence.sql} AND EXISTS(SELECT 1 ${assignedFrom} AND l.extension=? AND l.user_id=? AND p.id=?)
    AND coalesce((SELECT max(revision) FROM lg_telnyx_line_limits WHERE workspace_id=? AND number=?),0)=?
    AND (? OR ${canUseHeldLine}) ON CONFLICT DO NOTHING`)
    .bind(w,number,revision+1,ext,agentId,projectId,actor.userId,actor.appRole==='owner'?'Owner':actor.label,
      at,budget.ceiling,limit,requestId,...fence.values,w,providerId,ext,agentId,projectId,w,number,revision,
      Number(limit<budget.ceiling),w,number,at).run()
  await actor.validate(db)
  return changed.meta.changes?reply(revision+1,false):repeated()
}
