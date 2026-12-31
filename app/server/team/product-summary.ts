import {leadScope} from '../leadgen.ts'
import {buyerCampaignScope,resolveBuyerCabinet} from '../buyer-cabinets.ts'
import {manualContactSql} from '../manual-contact.ts'
import {conflict,forbidden,type Team} from './access.ts'
import {advertisingChannels} from './navigation.ts'
import {periods} from './leads.ts'
import type {Area} from '../../lib/frontier.ts'

export type ReportArea=Exclude<Area,'work'>
export function allowedReport(t:Team,a:Area){
  if(a==='work')return true
  if(a==='sales')return t.full||t.actor.appRole==='manager'&&t.actor.role==='operator'||
    t.actor.appRole==='sales_head'&&t.actor.role==='sales_head'
  if(a==='traffic')return t.buyer
  return false
}

const periodsSql=`span AS (
  SELECT json_extract(value,'$.day') day,json_extract(value,'$.from') start,
    json_extract(value,'$.to') finish FROM json_each(?)
)`
type SalesDay={day:string;total:number;fresh:number;na:number;callback:number;due:number;confirmed:number;rejected:number;contacting:number}
type TrafficDay={day:string;visits:number;submitted:number;confirmed:number}
const base=(now:Date)=>({asOf:now.toISOString(),timeZone:'Europe/Kyiv' as const,comparison:'same-elapsed-time' as const})
const average=(days:number[])=>Math.round(days.reduce((s,v)=>s+v,0)*10/Math.max(1,days.length))/10

// Every date covers the same elapsed part of the day in the team's reporting
// zone. No lead identifier, name, price or free text enters the response.
export async function salesSummary(t:Team,now=new Date()){
  if(!allowedReport(t,'sales'))throw forbidden()
  const scope=leadScope(t.actor)
  const {results:days}=await t.db.prepare(`WITH ${periodsSql},visible AS (
    SELECT span.day,l.id,l.confirmation_status status,l.confirmation_status='callback'
      AND l.callback_at<=? AND ${manualContactSql('l')} AS due
    FROM span LEFT JOIN lg_leads l ON l.workspace_id=? AND l.created_at BETWEEN span.start AND span.finish
      AND l.is_test=0 AND l.quality_status='valid' AND l.duplicate_of IS NULL AND (${scope.sql}))
    SELECT day,count(id) AS total,
      count(id) FILTER(WHERE status IN ('new','pending','not_started')) fresh,
      count(id) FILTER(WHERE status='contacting') contacting,
      count(id) FILTER(WHERE status='no_answer') na,
      count(id) FILTER(WHERE status='callback') callback,
      count(id) FILTER(WHERE status='confirmed') confirmed,
      count(id) FILTER(WHERE status='rejected') rejected,
      count(id) FILTER(WHERE due) due FROM visible GROUP BY day ORDER BY day DESC`)
    .bind(JSON.stringify(periods(now)),now.toISOString(),t.workspace,...scope.args).all<SalesDay>()
  const [today,previous]=days
  return {...base(now),area:'sales' as const,today,previous,delta:today.total-previous.total,
    priorSevenMean:average(days.slice(1).map(d=>d.total)),days}
}

// Match campaign visibility in the buyer's dashboard exactly. Each channel
// already has a live source fence. A union removes overlapping grants.
async function trafficFilter(t:Team){
  if(!allowedReport(t,'traffic'))throw forbidden()
  if(t.full)return {sql:'SELECT id FROM lg_garage_campaigns WHERE workspace_id=?',values:[t.workspace]}
  const assigned=await advertisingChannels(t)
  const cabinets=await Promise.all([...assigned,''].map(async channel=>{
    const url=new URL('https://workspace.invalid/')
    if(channel)url.searchParams.set('channel',channel)
    return buyerCampaignScope(await resolveBuyerCabinet(new Request(url),t.db,t.actor))
  }))
  const sql=cabinets.map(c=>'SELECT c.id FROM lg_garage_campaigns c WHERE '+c.sql).join(' UNION ')
  const values=cabinets.flatMap(c=>c.values)
  const snapshot=async()=>JSON.stringify((await t.db.prepare('SELECT id FROM ('+sql+') ORDER BY id').bind(...values).all()).results)
  const initial=await snapshot()
  t.endChecks.add(async()=>{if(initial!==await snapshot())throw conflict()})
  return {sql,values}
}

export async function trafficSummary(t:Team,now=new Date()){
  const scope=await trafficFilter(t)
  const {results:days}=await t.db.prepare(`WITH ${periodsSql}, campaigns AS (${scope.sql}),
    views AS (SELECT span.day,count(*) visits FROM span JOIN lg_garage_campaign_visits v
      ON v.workspace_id=? AND v.visited_at BETWEEN span.start AND span.finish
      AND v.campaign_id IN (SELECT id FROM campaigns) GROUP BY span.day),
    accepted AS (SELECT span.day,count(*) submitted FROM span JOIN lg_garage_campaign_leads s
      ON s.workspace_id=? AND s.submitted_at BETWEEN span.start AND span.finish
      AND s.campaign_id IN (SELECT id FROM campaigns) JOIN lg_leads l ON l.workspace_id=s.workspace_id
      AND l.id=s.lead_id AND l.is_test=0 GROUP BY span.day),
    qualified AS (SELECT span.day,count(*) confirmed FROM span JOIN lg_garage_campaign_leads s
      ON s.workspace_id=? AND s.confirmed_at BETWEEN span.start AND span.finish
      AND s.campaign_id IN (SELECT id FROM campaigns) JOIN lg_leads l ON l.workspace_id=s.workspace_id
      AND l.id=s.lead_id AND l.is_test=0 GROUP BY span.day)
    SELECT span.day,COALESCE(views.visits,0) visits,COALESCE(accepted.submitted,0) submitted,
      COALESCE(qualified.confirmed,0) confirmed FROM span LEFT JOIN views USING(day)
      LEFT JOIN accepted USING(day) LEFT JOIN qualified USING(day) ORDER BY span.day DESC`)
    .bind(JSON.stringify(periods(now)),...scope.values,t.workspace,t.workspace,t.workspace).all<TrafficDay>()
  const [today,previous]=days
  return {...base(now),area:'traffic' as const,today,previous,delta:today.submitted-previous.submitted,
    priorSevenMean:average(days.slice(1).map(d=>d.submitted)),days}
}
export const reportFor=(t:Team,area:ReportArea,at=new Date())=>area==='sales'?salesSummary(t,at):trafficSummary(t,at)
export type Report=Awaited<ReturnType<typeof reportFor>>
