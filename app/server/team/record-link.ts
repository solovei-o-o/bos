import {fullWorkspace} from '../../lib/team-roles.ts'
import {z} from 'zod'
import {isCrmExecutive,type ResolvedSiteActor} from '../accounts.ts'
import {RequestDenied} from '../identity.ts'
import {leadScope} from '../leadgen.ts'
import {assignedJobScope,leadReadScope} from '../operations.ts'
import {buyerCampaignScope,resolveBuyerCabinet} from '../buyer-cabinets.ts'
import {isBuyerChannel} from '../buyer-channels.ts'

export const taskReference=z.object({
  kind:z.enum(['lead','campaign','job']),
  record:z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u),
}).strict()
export type TaskReference=z.infer<typeof taskReference>
type Access={sql:string;values:(string|number|null)[];href:string}

// The task never grants access to the underlying record. Reuse each screen's
// SQL scope, including per-operator, worker, affiliate and channel permissions.
export async function recordAccess(db:D1Database,a:ResolvedSiteActor,ref:TaskReference):Promise<Access|null>{
  const {kind,record}=ref,role=a.appRole
  const executive=isCrmExecutive(a)
  const params=[a.workspaceId,record]
  const id=encodeURIComponent(record)
  if(kind==='lead'){
    if(!executive&&!['manager','sales_head','affiliate','affiliate_manager'].includes(role))return null
    const path=executive?'/admin':role==='manager'?'/manager':'/operations'
    const own=path==='/operations'?leadReadScope(a):null
    const desk=leadScope(a)
    return {href:path+'?tab=leads&lead='+id,
      sql:`EXISTS(SELECT 1 FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND (${own?.sql??desk.sql}))`,
      values:[...params,...(own?.values??desk.args)]}
  }
  if(kind==='job'){
    if(!executive&&!['worker','sales_head'].includes(role))return null
    const guard=assignedJobScope(a,'j')
    return {href:'/operations?tab=jobs&job='+id,
      sql:`EXISTS(SELECT 1 FROM lg_field_jobs j WHERE j.workspace_id=? AND j.id=? AND (${guard.sql}))`,
      values:[...params,...guard.values]}
  }
  if(!fullWorkspace(a)&&!['affiliate','buying_head'].includes(role))return null
  const context=await db.prepare(`SELECT s.channel_id AS channel,c.buyer_member_id AS buyer FROM lg_garage_campaigns c
    LEFT JOIN lg_buyer_channel_sources s ON s.workspace_id=c.workspace_id AND s.source_id=c.source_id
    WHERE c.workspace_id=? AND c.id=?`).bind(...params).first<{channel:string|null;buyer:string}>()
  if(!context||context.channel&&!isBuyerChannel(context.channel))return null
  const query=new URLSearchParams({view:'insights',campaign:record})
  if(context.channel)query.set('channel',context.channel)
  else if(fullWorkspace(a))query.set('buyerId',context.buyer)
  else query.set('personal','1')
  try{
    const scope=buyerCampaignScope(await resolveBuyerCabinet(new Request('https://workspace.invalid/buyer?'+query),db,a))
    return {href:'/buyer?'+query,sql:`EXISTS(SELECT 1 FROM lg_garage_campaigns c WHERE c.id=? AND ${scope.sql})`,
      values:[record,...scope.values]}
  }catch(err){
    if(err instanceof RequestDenied&&[403,404].includes(err.status))return null
    throw err
  }
}
