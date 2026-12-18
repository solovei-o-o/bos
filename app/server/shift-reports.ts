import {z} from 'zod'
import {reportCalls,shiftCarrier,type ShiftCarrier} from './shift-call-ledger.ts'
import {telnyxPhonePath} from '../lib/telnyx.ts'
import {withShiftRecordingLinks} from './voicemom-recordings.ts'
import {clientDayBounds,clientWall,clientZone} from '../lib/callback-time.ts'
import {membershipFence,type ResolvedSiteActor} from './accounts.ts'
import {offsetDateTime} from './date-time.ts'
import {privateHeaders,RequestDenied} from './identity.ts'
import {currentShiftState,statement,unavailable,type ShiftRow} from './shift-store.ts'

const id=z.string().min(1).max(512)
const base=z.object({projectId:id.optional(),userId:id.optional(),from:offsetDateTime.optional(),to:offsetDateTime.optional()}).strict()
const paged=base.extend({page:z.coerce.number().int().min(1).max(100000).default(1)})
const history=paged.extend({
  attendance:z.enum(['inside','outside']).optional(),
  direction:z.enum(['inbound','outbound']).optional(),
  inboundResult:z.enum(['missed','answered','busyOverflow','lineOffline','unrouted']).optional(),
  disposition:z.enum(['booked','callback','not_qualified','no_answer','hang_up','wrong_number','pending']).optional(),
}).refine(row=>!row.inboundResult||(
  row.direction==='inbound' && (row.inboundResult==='answered'||!row.disposition) &&
  (row.inboundResult!=='unrouted'||!row.attendance)
))
const nameExpr="coalesce(m.name,'—')"
const emptyMetrics=()=>({offered:0,answered:0,rona:0,busyOverflow:0,booked:0,outboundCalls:0,outboundAnswered:0,outboundBooked:0,
  outsideOutbound:0,outsideInbound:0,outsideBooked:0,unrouted:0,unavailable:0,pendingCdr:0,voicemail:0,transfers:0,missed:0,
  telnyxLegs:0,voiceMomLegs:0,otherLegs:0,crmConfirmed:0,outsideConfirmed:0})
const metricFields=Object.keys(emptyMetrics()) as (keyof ReturnType<typeof emptyMetrics>)[]
// All confirmed legs count even without a clock-in. The outside-shift counts
// are a subset, never extra hours or calls. No-agent events remain separate.
const counted="s.confirmed=1 AND s.state<>'unrouted'"
const inbound="s.direction='inbound'",outbound="s.direction='outbound'"
// Reuse the same predicates for totals and for the call log, before pagination.
// Only an offered leg can be missed. Busy, unreachable and unrouted are distinct.
const inboundResults={
  missed:counted+" AND "+inbound+" AND s.state IN ('rona','missed','declined')",
  answered:counted+" AND "+inbound+" AND s.answered_at IS NOT NULL",
  busyOverflow:counted+" AND "+inbound+" AND s.state IN ('busy','overflow')",
  lineOffline:counted+" AND "+inbound+" AND s.state IN ('unavailable','failed')",
  unrouted:inbound+" AND s.state='unrouted'",
}
const count=(expr:string)=>'count(*) FILTER (WHERE '+expr+')'
const included=(expr:string)=>count(counted+' AND '+expr)
const metricsSql=`
  max(CASE WHEN ${inbound} THEN s.offered_at END) AS lastEventAt,
  ${included(inbound)} AS offered,
  ${count(inboundResults.answered)} AS answered,
  ${included(inbound+" AND s.state='rona'")} AS rona,
  ${count(inboundResults.busyOverflow)} AS busyOverflow,
  ${included(inbound+" AND s.answered_at IS NOT NULL AND s.disposition='booked'")} AS booked,
  ${included(outbound)} AS outboundCalls,
  ${included(outbound+' AND s.verified_answered=1')} AS outboundAnswered,
  ${included(outbound+" AND s.verified_answered=1 AND s.disposition='booked'")} AS outboundBooked,
  ${count(outbound+' AND s.shift_id IS NULL AND s.confirmed=1')} AS outsideOutbound,
  ${count(inbound+" AND s.shift_id IS NULL AND s.state<>'unrouted'")} AS outsideInbound,
  ${included("s.shift_id IS NULL AND s.disposition='booked' AND ((s.direction='outbound' AND s.verified_answered=1) OR (s.direction='inbound' AND s.answered_at IS NOT NULL))")} AS outsideBooked,
  ${count(inboundResults.unrouted)} AS unrouted,
  ${count(inboundResults.lineOffline)} AS unavailable,
  ${count(inboundResults.missed)} AS missed,
  ${count('s.confirmed=0')} AS pendingCdr,
  ${included(outbound+' AND s.voicemail=1')} AS voicemail,
  ${included("s.forwarded='sent'")} AS transfers,
  ${included("s.provider='telnyx'")} AS telnyxLegs,
  ${included("s.provider='voicemom'")} AS voiceMomLegs,
  ${included("s.provider='pbx'")} AS otherLegs`
const ratio=(a:number,b:number)=>b?a/b:null
function csvCell(value:unknown){
 let s=String(value??'')
 if(/^\s*[=+@-]|^[\t\r\n]/.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}

export async function shiftReport(db:D1Database,a:ResolvedSiteActor,path:string,params:URLSearchParams,now=new Date(),recordingsKey?:string,config?:ShiftCarrier|null){
 const parsed=(path==='calls'?history:path==='attendance'?paged:base).safeParse(Object.fromEntries(params))
 if(!parsed.success)throw new RequestDenied(422,'shift_filter','Check the report filters.')
 const q=parsed.data,defaults=clientDayBounds(now),nowIso=now.toISOString()
 const from=q.from?new Date(q.from).toISOString():defaults.dayStart,to=q.to?new Date(q.to).toISOString():defaults.dayEnd
 if(from>=to||Date.parse(clientWall(to)+'Z')-Date.parse(clientWall(from)+'Z')>366*86400000)throw new RequestDenied(422,'shift_period','Select a date range of up to one year.')
 const allDesks=a.appRole==='owner'||a.appRole==='admin'
 const f=membershipFence(a),projectSql=`SELECT p.id,p.name FROM lg_projects p WHERE p.workspace_id=?${allDesks?'':' AND p.id IN (SELECT value FROM json_each(?))'} AND ${f.sql}`
 const projectArgs=[a.workspaceId,...(allDesks?[]:[JSON.stringify(a.projectIds)]),...f.values]
 const visible=`WITH visible AS (${projectSql}${q.projectId?' AND p.id=?':''})`,args=[...projectArgs,...(q.projectId?[q.projectId]:[])]
 const user=q.userId?' AND s.user_id=?':'',userArgs=q.userId?[q.userId]:[]
 const board=path==='wallboard',start=board?defaults.dayStart:from,end=board?defaults.dayEnd:to
 const source=reportCalls(a.workspaceId,start,end,q.userId,config)
 const ledger=visible+source.sql,bindings=[...args,...source.values]
 const [catalog,roster]=await db.batch<Record<string,unknown>>([
  statement(db,projectSql+' ORDER BY p.name,p.id',projectArgs),
  statement(db,visible+` SELECT DISTINCT m.user_id AS userId,m.name FROM lg_members m JOIN lg_operator_grants g ON g.workspace_id=m.workspace_id AND g.user_id=m.user_id
   JOIN visible v ON v.id=g.project_id WHERE m.workspace_id=? AND m.app_role='manager' AND m.status='active' AND g.active=1 ORDER BY m.name,userId`,[...args,a.workspaceId]),
 ])
 const projects=catalog.results,agents=roster.results
 if(q.projectId&&!projects.some(p=>p.id===q.projectId))throw unavailable()
 const common={projects,agents,from,to,timeZone:clientZone,serverTime:nowIso,callScope:'all',telnyxConfigured:!!shiftCarrier(a.workspaceId,config)}
 const coverage=(rows:Record<string,unknown>[])=>{
  const lastEventAt=rows.reduce<string|null>((date,r)=>typeof r.lastEventAt==='string'&&(!date||r.lastEventAt>date)?r.lastEventAt:date,null)
  return {state:lastEventAt?'observed':'unverified',lastEventAt}
 }
 if(path==='attendance'){
  const {page}=paged.parse(Object.fromEntries(params)),size=50
  const records=await statement(db,visible+` SELECT s.id,s.user_id AS userId,${nameExpr} AS name,s.project_id AS projectId,
    s.started_at AS startedAt,s.ended_at AS endedAt,
    CASE WHEN s.ended_at IS NULL AND s.state='wrap_up' THEN 'available' ELSE s.state END AS state,
    s.state_since AS stateSince,s.revision,d.planned_start AS plannedStart,d.planned_end AS plannedEnd,
    d.due_at AS dueAt,d.observed_end AS observedEnd,d.reviewed_at AS reviewedAt,
    coalesce(d.auto_closed,0) AS autoClosed,coalesce(d.pending,0) AS pending,
    (d.plan_revision IS NOT NULL AND d.planned_end IS NULL) AS unscheduled,
    (SELECT count(*) FROM lg_shift_edits e WHERE e.workspace_id=s.workspace_id AND e.shift_id=s.id) AS changes
    FROM lg_agent_shifts s JOIN visible v ON v.id=s.project_id
    LEFT JOIN lg_shift_deadlines d ON d.workspace_id=s.workspace_id AND d.shift_id=s.id
    LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.user_id=s.user_id
    WHERE s.workspace_id=? AND s.started_at<? AND (s.ended_at IS NULL OR s.ended_at>?)${user}
    ORDER BY s.started_at DESC,s.id DESC LIMIT ? OFFSET ?`,
    [...args,a.workspaceId,to,from,...userArgs,size+1,(page-1)*size]).all()
  return Response.json({...common,rows:records.results.slice(0,size),page,hasMore:records.results.length>size},{headers:privateHeaders})
 }
 if(path==='calls'){
  const h=history.parse(Object.fromEntries(params)),size=50
  const filter=(h.attendance==='outside'?" AND s.shift_id IS NULL AND "+counted:h.attendance==='inside'?" AND s.shift_id IS NOT NULL AND "+counted:'')+
    (h.inboundResult?' AND '+inboundResults[h.inboundResult]:'')+
    (h.direction?' AND s.direction=?':'')+(h.disposition==='pending'?" AND s.disposition IS NULL AND s.ended_at IS NOT NULL AND (s.answered_at IS NOT NULL OR (s.direction='outbound' AND s.state IN ('ended','failed')))":h.disposition?' AND s.disposition=?':'')
  const [rows,observed]=await db.batch<Record<string,unknown>>([
   statement(db,ledger+` SELECT s.call_id AS id,s.shift_id AS shiftId,s.project_id AS projectId,s.user_id AS userId,${nameExpr} AS name,
    s.direction,s.state,s.verified_answered AS verifiedAnswered,s.offered_at AS offeredAt,s.answered_at AS answeredAt,s.ended_at AS endedAt,s.disposition,
    s.provider,s.line,s.media_id AS mediaId,s.forwarded,s.confirmed,s.voicemail,
    CASE WHEN s.answered_at IS NOT NULL THEN round(max(0,(julianday(s.answered_at)-julianday(s.offered_at))*86400),3) END AS ringSeconds
    FROM calls s LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.user_id=s.user_id
    WHERE 1=1${filter}
    ORDER BY s.offered_at DESC,s.call_id,s.user_id LIMIT ? OFFSET ?`,
    [...bindings,...(h.direction?[h.direction]:[]),...(h.disposition&&h.disposition!=='pending'?[h.disposition]:[]),size+1,(h.page-1)*size]),
   statement(db,ledger+` SELECT max(offered_at) AS lastEventAt FROM calls WHERE direction='inbound'`,bindings)
  ])
  const records:Record<string,unknown>[]=rows.results.slice(0,size).map(row=>({...row,verifiedAnswered:row.verifiedAnswered==null?null:!!row.verifiedAnswered}))
  const linked:Record<string,unknown>[]=await withShiftRecordingLinks(db,a,records.filter(r=>r.provider!=='telnyx'),recordingsKey)
  const urls=new Map(linked.map(r=>[JSON.stringify([r.id,r.userId]),r.audioUrl]))
  const output=records.map(({mediaId,...row})=>({...row,audioUrl:row.provider==='telnyx'?
    (mediaId?telnyxPhonePath+'/recordings/'+mediaId:null):urls.get(JSON.stringify([row.id,row.userId]))??null}))
  return Response.json({...common,inboundCoverage:coverage(observed.results),rows:output,page:h.page,hasMore:rows.results.length>size},{headers:privateHeaders})
 }
 const calls=statement(db,ledger+` SELECT s.user_id AS userId,${board?'s.project_id':'NULL'} AS projectId,${nameExpr} AS name,${metricsSql}
   FROM calls s LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.user_id=s.user_id
   GROUP BY s.user_id${board?',s.project_id':''}`,bindings)
 if(board){
  const [shifts,counts]=await db.batch<Record<string,unknown>>([
   statement(db,visible+` SELECT s.*,${nameExpr} AS name FROM lg_agent_shifts s JOIN visible v ON v.id=s.project_id
     LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.user_id=s.user_id WHERE s.workspace_id=? AND s.ended_at IS NULL AND m.app_role IS NOT 'desk_supervisor'${user} ORDER BY name,s.user_id`,[...args,a.workspaceId,...userArgs]),calls])
  const byAgent=new Map(counts.results.map(r=>[JSON.stringify([r.projectId,r.userId]),r]))
  const live=shifts.results.map(raw=>{
   const s=raw as unknown as ShiftRow,elapsed=now.getTime()-Date.parse(s.state_since),alerts:string[]=[]
   if(s.state==='break'&&elapsed>15*60000)alerts.push('long_break')
   if(s.state==='away'&&s.auto_away)alerts.push('auto_away')
   return {...emptyMetrics(),...byAgent.get(JSON.stringify([s.project_id,s.user_id])),userId:s.user_id,name:raw.name,projectId:s.project_id,
    shiftId:s.id,state:currentShiftState(s.state),stateSince:s.state_since,startedAt:s.started_at,alerts}
  })
  return Response.json({...common,inboundCoverage:coverage(counts.results),agents:live,roster:agents},{headers:privateHeaders})
 }
 const intervals=statement(db,visible+`, clocks AS (
   SELECT s.id,s.user_id AS userId,${nameExpr} AS name,max(s.started_at,?) AS startAt,
     min(coalesce(s.ended_at,min(?,coalesce(d.planned_end,?))),?) AS finishAt
   FROM lg_agent_shifts s JOIN visible v ON v.id=s.project_id
   LEFT JOIN lg_shift_deadlines d ON d.workspace_id=s.workspace_id AND d.shift_id=s.id
   LEFT JOIN lg_members m ON m.workspace_id=s.workspace_id AND m.user_id=s.user_id
   WHERE s.workspace_id=? AND s.started_at<? AND (s.ended_at IS NULL OR s.ended_at>?)${user}
  ), spans AS (
   SELECT c.id,c.startAt,c.finishAt,e.state,e.at AS beginAt,
     lead(e.at,1,c.finishAt) OVER (PARTITION BY c.id ORDER BY e.at,e.rowid) AS endAt
   FROM clocks c JOIN lg_agent_shift_events e ON e.shift_id=c.id AND e.state IS NOT NULL
  ), pauses AS (
   SELECT id,state,sum(max(0,unixepoch(min(endAt,finishAt))-unixepoch(max(beginAt,startAt)))) AS seconds
   FROM spans WHERE state IN ('break','lunch') GROUP BY id,state
  )
  SELECT c.userId,c.name,sum(max(0,unixepoch(c.finishAt)-unixepoch(c.startAt))) AS clockedSeconds,
    sum(coalesce(b.seconds,0)) AS breakSeconds,sum(coalesce(l.seconds,0)) AS lunchSeconds
  FROM clocks c LEFT JOIN pauses b ON b.id=c.id AND b.state='break'
    LEFT JOIN pauses l ON l.id=c.id AND l.state='lunch' GROUP BY c.userId`,
  [...args,from,nowIso,nowIso,to,a.workspaceId,to,from,...userArgs])
 // A CRM confirmation is independent of a call disposition. Attribute only the
 // first confirmation to its author, never infer direction from a nearby call.
 const appointments=statement(db,visible+`, firsts AS (
    SELECT e.actor_id AS userId,m.name,EXISTS(
      SELECT 1 FROM lg_agent_shifts sh WHERE sh.workspace_id=e.workspace_id AND sh.project_id=l.project_id
        AND sh.user_id=e.actor_id AND sh.started_at<=e.occurred_at AND (sh.ended_at IS NULL OR sh.ended_at>e.occurred_at)
    ) AS inShift
    FROM lg_events e JOIN lg_leads l ON l.workspace_id=e.workspace_id AND l.id=e.lead_id AND l.is_test=0
    JOIN visible v ON v.id=l.project_id
    JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.user_id=e.actor_id AND m.app_role='manager'
    WHERE e.workspace_id=? AND e.type='lead.qualify' AND e.occurred_at>=? AND e.occurred_at<?${q.userId?' AND e.actor_id=?':''}
     AND CASE WHEN json_valid(e.data_json) THEN json_extract(e.data_json,'$.status') END='confirmed'
     AND e.id=(SELECT prev.id FROM lg_events prev WHERE prev.workspace_id=e.workspace_id AND prev.lead_id=e.lead_id
        AND prev.type='lead.qualify' AND CASE WHEN json_valid(prev.data_json) THEN json_extract(prev.data_json,'$.status') END='confirmed'
        ORDER BY prev.occurred_at,prev.rowid LIMIT 1)
   ) SELECT userId,name,count(*) AS crmConfirmed,sum(1-inShift) AS outsideConfirmed FROM firsts GROUP BY userId,name`,
    [...args,a.workspaceId,from,to,...userArgs])
 const [times,counts,confirmed]=await db.batch<Record<string,unknown>>([intervals,calls,appointments])
 const inboundCoverage=coverage(counts.results)
 type Totals=ReturnType<typeof emptyMetrics>&{userId:string;name:string;clockedSeconds:number;breakSeconds:number;lunchSeconds:number}
 const rows=new Map<string,Totals>()
 for(const r of [...times.results,...counts.results,...confirmed.results]){
  const userId=String(r.userId),row=rows.get(userId)??{...emptyMetrics(),userId,name:String(r.name),clockedSeconds:0,breakSeconds:0,lunchSeconds:0}
  for(const key of [...metricFields,'clockedSeconds','breakSeconds','lunchSeconds'] as const)if(r[key]!=null)row[key]=Number(r[key])
  rows.set(userId,row)
 }
 const report=Array.from(rows.values(),r=>({...r,workedSeconds:r.clockedSeconds-r.breakSeconds-r.lunchSeconds,answerRate:ratio(r.answered,r.offered),bookingRate:ratio(r.booked,r.answered),outboundBookingRate:ratio(r.outboundBooked,r.outboundAnswered)}))
  .sort((l,r)=>l.name.localeCompare(r.name)||l.userId.localeCompare(r.userId))
 if(path==='export.csv'){
  const headers=['Agent','Agent ID','Period start (UTC)','Period end (UTC, exclusive)','Clocked hours','Worked hours (excluding breaks and lunch)',
    'Break hours','Lunch hours','Inbound offered','Inbound answered','RONA','Busy / overflow','Inbound booked','Inbound answer rate (%)',
    'Inbound booking rate (%)','Outbound calls','Outbound answered','Outbound booked','Outbound booking rate (%)','Inbound provider events in period',
    'Call scope','Outside shift outbound','Outside shift inbound','Other inbound outcomes','Unrouted inbound','Unavailable or failed inbound','Missed incl. RONA','Unverified dials','Marked voicemail','Transfer attempts','Telnyx legs','VoiceMOM legs','Other legs','First confirmations in CRM (all)','First confirmations in CRM (outside shift)','Booked on call outside shift','Outbound answer rate (%)']
  const hours=(seconds:number)=>Number((seconds/3600).toFixed(4))
  const percentage=(value:number|null)=>value===null?null:Number((100*value).toFixed(2))
  const lines=report.map(r=>[r.name,r.userId,from,to,hours(r.clockedSeconds),hours(r.workedSeconds),hours(r.breakSeconds),hours(r.lunchSeconds),
    r.offered,r.answered,r.rona,r.busyOverflow,r.booked,percentage(r.answerRate),percentage(r.bookingRate),r.outboundCalls,r.outboundAnswered,r.outboundBooked,percentage(r.outboundBookingRate),inboundCoverage.lastEventAt?'Observed':'Unverified',
    common.callScope,r.outsideOutbound,r.outsideInbound,Math.max(0,r.offered-r.answered-r.missed),r.unrouted,r.unavailable,r.missed,r.pendingCdr,r.voicemail,r.transfers,r.telnyxLegs,r.voiceMomLegs,r.otherLegs,r.crmConfirmed,r.outsideConfirmed,r.outsideBooked,percentage(ratio(r.outboundAnswered,r.outboundCalls))])
  const csv=[headers,...lines].map(line=>line.map(csvCell).join(',')).join('\r\n')+'\r\n'
  return new Response(csv,{headers:{...privateHeaders,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="shift-report.csv"'}})
 }
 let activity: {day:string;outbound:number;answered:number}[] | undefined
 if(allDesks && path==='report'){
  const hours=await statement(db,ledger+` SELECT strftime('%Y-%m-%dT%H:00:00Z',s.offered_at) AS hour,
      count(*) AS outbound,count(CASE WHEN s.verified_answered=1 THEN 1 END) AS answered
    FROM calls s
    WHERE ${counted} AND s.direction='outbound'
    GROUP BY hour ORDER BY hour`,bindings).all<{hour:string;outbound:number;answered:number}>()
  const days=new Map<string,{day:string;outbound:number;answered:number}>()
  for(const hour of hours.results){
   const day=clientWall(hour.hour).slice(0,10), point=days.get(day)??{day,outbound:0,answered:0}
   point.outbound+=hour.outbound
   point.answered+=hour.answered
   days.set(day,point)
  }
  activity=[...days.values()]
 }
 return Response.json({...common,inboundCoverage,rows:report,activity},{headers:privateHeaders})
}
