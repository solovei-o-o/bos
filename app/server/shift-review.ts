import { z } from 'zod'
import { reviewWindow } from '../lib/shift-period.ts'
import { clientZone } from '../lib/callback-time.ts'
import { reviewDecisions,reviewPageSize,type LineActivity,type ReviewLine,type ReviewScope,type ReviewSummary,
  type ReviewSignal,type ReviewTotals,type NamedItem } from '../lib/shift-review.ts'
import { membershipFence,type ResolvedSiteActor as Actor } from './accounts.ts'
import { civilCalendar } from '../lib/civil-calendar.ts'
import { facebookFormName } from './meta-lead-forms.ts'
import { privateHeaders,RequestDenied } from './identity.ts'
import { keepSignalDays } from './phone-attempt-signals.ts'
import { recordingVisibility } from './recording-visibility.ts'
import * as sql from './shift-review-sql.ts'
import { reviewInbound,reviewLeadRoute,shiftLineInventory } from './telnyx.ts'
import { e164,id,readConfig,type Config,type TelnyxEnvironment } from './telnyx-gateway.ts'

const calendar=civilCalendar(clientZone)
const denied=()=>new RequestDenied(403,'shift_review_forbidden','Administrator access required.')
const invalid=()=>new RequestDenied(422,'shift_review_input','Choose a valid date, desk, agent and filter.')
const ok=(data:unknown)=>Response.json(data,{headers:privateHeaders})
const name=z.string().min(1).max(160)
const day=z.iso.date()
const period=z.string().regex(/^(?:recent|[0-9]|[1-4][0-9])$/).optional()
const selection=z.object({day:day.optional(),period,projectId:name.optional(),agentId:name.optional()}).strict()
const modify=z.object({action:z.literal('review'),callId:id,decision:z.enum(reviewDecisions),revision:z.number().int().min(0).max(1_000_000),requestId:z.uuid()}).strict()
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('list'),day,period,asOf:z.iso.datetime({precision:3}).optional(),projectId:name.optional(),agentId:name.optional(),
    view:z.enum(['missed','leads','notes','incidents','sources','intake','landing','forms']),filter:z.enum(['all','open','returned','otherLine','unreturned','reviewed','without','with','incomplete']),
    page:z.number().int().min(1).max(100000),search:z.string().trim().max(120).optional(),
    sourceId:name.optional(),campaign:z.string().max(200).optional(),formId:z.string().max(128).optional(),
    landing:z.object({id:name,variant:z.string().min(1).max(80).nullable()}).strict().optional()}).strict(),
  z.object({action:z.literal('recording_access'),leadId:name,buyerId:name.optional()}).strict(),
  z.object({action:z.literal('incoming_preview'),number:e164,projectId:name,leadId:name.optional()}).strict(),
  z.object({action:z.literal('route'),leadId:name,projectId:name,agentId:name}).strict(),
  z.object({action:z.literal('history'),callId:id}).strict(),
  modify,
])
type Selection=z.infer<typeof selection>

function scopeParams(query:Selection & {asOf?:string},w:string,config:Config|null,now:Date) {
  const today=calendar.date(now.getTime()),day=query.day??today
  if(day>today||day<'2000-01-01')throw invalid()
  const range=reviewWindow(day,query.period,now,query.asOf)
  if(!range)throw invalid()
  const {from,until,end}=range
  const args=[w,config?.providerId??null,JSON.stringify(config?.hiddenCallIds??[]),from,until,
    now.toISOString(),query.projectId??null,query.agentId??null]
  return {today,day,from,until,end,args}
}

type Inventory=Awaited<ReturnType<typeof shiftLineInventory>>
function combineLines(scope:ReviewScope,activities:LineActivity[],inventory:Inventory,current:boolean) {
  const byNumber=new Map(inventory.map(n=>[n.number,n]))
  const rows=[...activities]
  for(const {assignment,number} of inventory){
    if(!assignment||scope.projectId&&scope.projectId!==assignment.projectId||scope.agentId&&scope.agentId!==assignment.userId)continue
    if(rows.some(r=>r.provider==='telnyx'&&r.number===number&&r.userId===assignment.userId&&r.projectId===assignment.projectId))continue
    rows.push({...assignment,number,provider:'telnyx',outbound:0,inbound:0,missed:0,pending:0,answered:0,
      human:0,voicemail:0,seconds:0,recordings:0,lastAt:null})
  }
  return rows.map((row):ReviewLine=>{
    const info=row.provider==='telnyx'?byNumber.get(row.number):undefined
    const assigned=!!info?.assignment&&row.userId===info.assignment.userId&&row.projectId===info.assignment.projectId
    return {...row,assigned,usage:info?.used??null,
      quota:info?.limit??null,
      inboundOnly:!!info?.inboundOnly,pausedUntil:info?.pausedUntil??null,
      hourlyUsed:current?info?.hourlyUsed??null:null,hourlyLimit:current?info?.hourlyLimit??null:null}
  })
}

async function summary(db:D1Database,actor:Actor,config:Config|null,query:Selection,now:Date) {
  const w=actor.workspaceId
  const {today,day,from,until,end,args}=scopeParams(query,w,config,now)
  const current=day===today
  const stmt=(query:string)=>db.prepare(query).bind(...args)
  const [data,inventory]=await Promise.all([
    db.batch([
      db.prepare('SELECT id,name FROM lg_projects WHERE workspace_id=? ORDER BY name,id').bind(w),
      db.prepare(`SELECT m.user_id id,m.name, EXISTS(SELECT 1 FROM lg_operator_grants g
        WHERE g.workspace_id=m.workspace_id AND g.user_id=m.user_id AND g.project_id=? AND g.active=1) AS assigned
        FROM lg_members m WHERE m.workspace_id=? AND m.user_id IS NOT NULL
        AND m.app_role IN ('manager','desk_supervisor') ORDER BY m.name,m.user_id`).bind(query.projectId??null,w),
      stmt(sql.activities),stmt(sql.diagnosticSignals),stmt(sql.leadCounts),stmt(sql.missedCounts),
      stmt(sql.incidents+' SELECT count(*) incidents FROM events'),stmt(sql.notes+' SELECT count(*) notes FROM events'),
    ]),
    config?shiftLineInventory(db,config,current?now:new Date(Date.parse(end)-1),current):[],
  ])
  const [desks,agents,activities,signals,...totals]=data
  const scope={...query,day}
  // Keep the full label directory for transfers and historical rows. Limit
  // only the picker to this desk, including staff who since moved away.
  const directory=agents.results as (NamedItem&{assigned:number})[]
  const activityRows=activities.results as LineActivity[]
  const signalRows=signals.results as ReviewSignal[]
  const select=new Set(directory.filter(a=>a.assigned).map(a=>a.id))
  for(const entry of [...activityRows,...signalRows])select.add(entry.userId)
  const body:ReviewSummary={
    ...scope,today,from,until,generatedAt:now.toISOString(),telnyx:!!config,
    signalsSince:new Date(now.getTime()-keepSignalDays*86_400_000).toISOString(),
    desks:desks.results as NamedItem[],agents:directory.map(({id,name})=>({id,name})),
    selectableAgentIds:query.projectId?[...select]:undefined,
    lines:combineLines(scope,activityRows,inventory,current),
    signals:signalRows,
    totals:Object.assign({},...totals.map(r=>r.results[0])) as ReviewTotals,
  }
  await actor.validate(db)
  return ok(body)
}

const reviewScope=`c.workspace_id=? AND c.provider_id=? AND c.id=? AND ${sql.missedCondition}
  AND c.id NOT IN (SELECT value FROM json_each(?))`

async function history(db:D1Database,actor:Actor,config:Config,callId:string){
  const result=await db.prepare(`SELECT v.revision,v.decision,v.at,coalesce(m.name,'Admin') reviewer
    FROM lg_telnyx_calls c JOIN lg_missed_call_reviews v ON c.workspace_id=v.workspace_id AND c.id=v.call_id
    LEFT JOIN lg_members m ON m.workspace_id=v.workspace_id AND m.user_id=v.reviewer
    WHERE ${reviewScope} ORDER BY v.revision DESC LIMIT 30`)
    .bind(actor.workspaceId,config.providerId,callId,JSON.stringify(config.hiddenCallIds)).all()
  await actor.validate(db)
  return ok({entries:result.results})
}

async function review(db:D1Database,actor:Actor,config:Config,body:z.infer<typeof modify>,now:Date){
  const w=actor.workspaceId,{revision,callId,decision,requestId}=body,fence=membershipFence(actor)
  const scope=[w,config.providerId,callId,JSON.stringify(config.hiddenCallIds)]
  // Append with compare-and-set. A replay returns its original receipt even if
  // another administrator has since reopened the case. No change to seen/outcome.
  const [,receipt]=await db.batch([
    db.prepare(`INSERT INTO lg_missed_call_reviews(workspace_id,call_id,revision,reviewer,at,decision,request_id)
      SELECT c.workspace_id,c.id,?,?,?,?,? FROM lg_telnyx_calls c
      WHERE ${reviewScope} AND ${fence.sql} AND ?=coalesce((
        SELECT max(r.revision) FROM lg_missed_call_reviews r
        WHERE r.workspace_id=c.workspace_id AND r.call_id=c.id),0)
      ON CONFLICT DO NOTHING`)
      .bind(revision+1,actor.userId,now.toISOString(),decision,requestId,...scope,...fence.values,revision),
    db.prepare(`SELECT v.revision,v.decision,v.at FROM lg_telnyx_calls c
      JOIN lg_missed_call_reviews v ON v.workspace_id=c.workspace_id AND v.call_id=c.id
      WHERE ${reviewScope} AND v.reviewer=? AND v.request_id=? AND v.decision=? AND v.revision=?`)
      .bind(...scope,actor.userId,requestId,decision,revision+1),
  ])
  await actor.validate(db)
  if(!receipt.results[0])throw new RequestDenied(409,'review_changed','This call has changed or is no longer available. Refresh the list.')
  return ok(receipt.results[0])
}

export async function handleShiftReview(request:Request,db:D1Database|undefined,actor:Actor,env:TelnyxEnvironment) {
  if(!db)throw new RequestDenied(503,'site_database_unavailable','Database unavailable.')
  if(actor.role!=='admin'||!['admin','owner'].includes(actor.appRole))throw denied()
  await actor.validate(db)
  const raw=readConfig(env),config=raw?.workspaceId===actor.workspaceId?raw:null
  const now=new Date(),url=new URL(request.url)
  if(request.method==='GET'){
    const parsed=selection.safeParse(Object.fromEntries(url.searchParams))
    if(!parsed.success||url.searchParams.size!==Object.keys(parsed.data).length)throw invalid()
    return summary(db,actor,config,parsed.data,now)
  }
  if(request.method!=='POST')throw new RequestDenied(405,'shift_review_method','Use GET or POST.')
  const parsed=action.safeParse(await request.json().catch(()=>null))
  if(url.search||!parsed.success)throw invalid()
  const body=parsed.data
  if(body.action==='list'){
    const allowed=body.view==='missed'?['all','open','returned','otherLine','unreturned','reviewed']:
      body.view==='leads'?['all','without','with','incomplete']:['all']
    if(!allowed.includes(body.filter)||body.view!=='leads'&&(body.sourceId||body.campaign!==undefined||body.formId!==undefined||body.landing)
      ||body.landing&&(!body.sourceId||body.campaign!==undefined||body.formId!==undefined)
      ||body.agentId&&(body.view==='intake'||body.view==='landing'||body.view==='forms'))throw invalid()
    if(!config&&(['missed','incidents','notes'].includes(body.view)||['with','without'].includes(body.filter)))
      throw new RequestDenied(409,'shift_review_offline','Telnyx configuration is unavailable.')
    if(body.period==='recent'&&!body.asOf)throw invalid()
    const {args}=scopeParams(body,actor.workspaceId,config,now)
    const {selection,extra}=sql.pageQuery(body)
    const result=await db.prepare(selection).bind(...args,...extra,reviewPageSize,(body.page-1)*reviewPageSize).all()
    const rows=result.results.map(entry=>{
      const item={...entry}
      delete item.rowTotal
      if(typeof item.formId==='string')item.formName=facebookFormName(item.formId)
      if(typeof item.returned==='string')item.returned=JSON.parse(item.returned)
      return item
    })
    await actor.validate(db)
    return ok({view:body.view,rows,total:result.results[0]?.rowTotal??0,page:body.page,generatedAt:now.toISOString()})
  }
  if(body.action==='recording_access')return ok(await recordingVisibility(db,actor,body.leadId,body.buyerId))
  if(!config)throw new RequestDenied(409,'shift_review_offline','Telnyx configuration is unavailable.')
  if(body.action==='incoming_preview'){
    const route=await reviewInbound(db,config,body.projectId,body.number,body.leadId,now)
    await actor.validate(db)
    return ok(route)
  }
  if(body.action==='review')return review(db,actor,config,body,now)
  if(body.action==='history')return history(db,actor,config,body.callId)
  const status=await reviewLeadRoute(db,config,body.projectId,body.agentId,body.leadId,now)
  await actor.validate(db)
  return ok({...status,at:now.toISOString()})
}
