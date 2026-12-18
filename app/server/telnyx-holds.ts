import { z } from 'zod'
import { holdReasons,type HoldEvent,type HoldReason } from '../lib/telnyx-holds.ts'
import { membershipFence,type ResolvedSiteActor } from './accounts.ts'
import { privateHeaders,RequestDenied } from './identity.ts'
import { e164,extension } from './telnyx-gateway.ts'
import { lineHoldEnd } from './telnyx-usage.ts'

type Assigned={userId:string;projectId:string;number:string;extension:string}
type Row=HoldEvent&{number:string}
type Receipt=Row&{extension:string;manager_id:string}
const command=z.object({
  number:e164,extension,agentId:z.string().min(1).max(256),projectId:z.string().min(1).max(256),
  revision:z.number().int().nonnegative().safe(),requestId:z.uuid(),confirmed:z.literal(true),
}).strict()
const action=z.union([command.extend({days:z.literal(0),reason:z.literal('resume')}),
  command.extend({days:z.literal([1,3,7,14]),reason:z.enum(holdReasons)})])
const outdated=()=>new RequestDenied(409,'telnyx_hold_conflict','Line assignment or hold changed. Refresh the number list.')
const labels:Record<HoldReason,string>={spam:'Spam Likely',sound:'Audio quality',service:'Maintenance'}
const done=(revision:number,replayed:boolean)=>Response.json({revision,replayed},{headers:privateHeaders})

export const activeHold=(info:{until:string|null;reason:string}|undefined,now:Date)=>{
  if(!info?.until||info.until<=now.toISOString())return undefined
  return {until:info.until,reason:labels[info.reason as HoldReason]??'Maintenance'}
}

export async function holdHistory(db:D1Database,workspace:string){
  const rows=await db.prepare(`SELECT number,revision,at,author,days,until_at AS until,reason FROM (
    SELECT number,revision,at,author,days,until_at,reason,row_number() OVER(PARTITION BY number ORDER BY revision DESC) AS seq
    FROM lg_telnyx_line_holds WHERE workspace_id=?) WHERE seq<=10 ORDER BY number,revision DESC`).bind(workspace).all<Row>()
  const groups=new Map<string,HoldEvent[]>()
  for(const {number,...entry} of rows.results){
    if(!groups.has(number))groups.set(number,[])
    groups.get(number)!.push(entry)
  }
  return groups
}

// Only the assigned line can be changed. The caller supplies an already-scoped
// assignment predicate, used again inside the INSERT to reject a stale dialog.
export async function changeHold(data:unknown,db:D1Database,actor:ResolvedSiteActor,providerId:string,
  eligible:Assigned[],assignedFrom:string,now:Date) {
  if(actor.role!=='admin'||!['owner','admin'].includes(actor.appRole))throw new RequestDenied(403,'telnyx_forbidden','Administrator access required.')
  const parsed=action.safeParse(data)
  if(!parsed.success)throw new RequestDenied(422,'telnyx_hold_input','Choose a valid number, reason and duration.')
  const {number,extension:ext,agentId,projectId,revision,days,reason,requestId}=parsed.data
  if(!eligible.some(l=>l.extension===ext&&l.number===number&&l.userId===agentId&&l.projectId===projectId))throw outdated()
  const w=actor.workspaceId,at=now.toISOString(),until=days?new Date(now.getTime()+days*86400000).toISOString():null
  const fence=membershipFence(actor)
  const changed=await db.prepare(`INSERT INTO lg_telnyx_line_holds
    (workspace_id,number,revision,extension,manager_id,changed_by,author,at,days,until_at,reason,request_id)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?
    WHERE ${fence.sql} AND EXISTS(SELECT 1 ${assignedFrom} AND l.extension=? AND l.user_id=? AND p.id=?)
      AND coalesce((SELECT max(revision) FROM lg_telnyx_line_holds WHERE workspace_id=? AND number=?),0)=?
      AND coalesce(${lineHoldEnd},'')${days?'<=':'>'}?
    ON CONFLICT DO NOTHING`).bind(w,number,revision+1,ext,agentId,actor.userId,actor.appRole==='owner'?'Owner':actor.label,
      at,days,until,reason,requestId,...fence.values,w,providerId,ext,agentId,projectId,w,number,revision,w,number,at).run()
  await actor.validate(db)
  if(changed.meta.changes)return done(revision+1,false)
  const same=await db.prepare(`SELECT number,extension,manager_id,revision,days,reason FROM lg_telnyx_line_holds
    WHERE workspace_id=? AND changed_by=? AND request_id=?`).bind(w,actor.userId,requestId).first<Receipt>()
  if(same&&same.number===number&&same.revision===revision+1&&same.days===days&&same.reason===reason&&same.extension===ext&&same.manager_id===agentId)
    return done(same.revision,true)
  throw outdated()
}
