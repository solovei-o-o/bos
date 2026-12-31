import {prepareFor} from './bindings.ts'
import {isoDate as day} from '../lib/utc-day.ts';
import {calendarDate as date} from './calendar-date.ts';
import { validBooking } from './payment-calendar.ts';
import {z} from 'zod';
import {type ResolvedSiteActor,membershipFence} from './accounts.ts';
import {financeSpendCte} from './core-finance.ts';
import {RequestDenied} from './identity.ts';

const id=z.string().trim().min(1).max(160).regex(/^[^\u0000-\u001F\u007F]+$/);
const filters=z.object({from:date.default(()=>day(Date.now()-29*86400000)),to:date.default(()=>day(Date.now())),
  projectId:id.optional(),sourceId:id.optional(),page:z.coerce.number().int().positive().max(1000000).default(1)})
  .strict().refine(f=>f.from<=f.to&&f.to<=day(Date.now()));

export type GrowthFunnel={leads:number;valid:number;qualified:number;appointments:number;sales:number;cms:number;missingCost:number};
type SourceRow=GrowthFunnel&{projectId:string;sourceId:string};
type MoneyRow={currency:string;media:number|null;revenue:number;expenses:number;accruals:number;paid:number;result:number|null};
type BudgetRow={id:string;version:number;title:string;currency:string;revenue:number;media:number;expense:number;accrued:number};
const emptyStages=():GrowthFunnel=>({leads:0,valid:0,qualified:0,appointments:0,sales:0,cms:0,missingCost:0});
const stages=['leads','valid','qualified','appointments','sales','cms','missingCost'] as const;
const key=(column:string,id:string|undefined)=>id?' AND '+column+'=?':'';
export function requireGrowthRead(a:ResolvedSiteActor){
  if(!['owner','admin','finance'].includes(a.appRole))throw new RequestDenied(403,'growth_forbidden','Financial reporting access required.');
}
function exact(value:number){
  if(!Number.isSafeInteger(value))throw new RequestDenied(422,'growth_amount_range','Select a shorter reporting period.');
  return value;
}

export async function readGrowth(db:D1Database,a:ResolvedSiteActor,input:unknown={}){
  requireGrowthRead(a);
  return growth(db,a,input);
}

// Only the managed Worker supplies this seat after checking its signed roster.
// Return the monetary projection, never the source catalog or plan documents.
export async function assistantGrowth(db:D1Database,a:ResolvedSiteActor,seat:string|undefined,from:string,to:string){
  if(!seat||seat!==a.membershipId||a.appRole!=='worker'||a.membershipRole!=='project_manager'||a.mobileGrant)
    throw new RequestDenied(403,'growth_forbidden','Financial reporting access required.');
  return (await growth(db,a,{from,to})).money;
}
async function growth(db:D1Database,a:ResolvedSiteActor,input:unknown){
  await a.validate(db);
  const f=filters.parse(input),w=a.workspaceId;
  const lower=f.from+'T00:00:00.000Z',upper=day(Date.parse(f.to+'T00:00:00Z')+86400000)+'T00:00:00.000Z';
  const where=(alias:string)=>key(alias+'.project_id',f.projectId)+key(alias+'.source_id',f.sourceId);
  const scope=[...(f.projectId?[f.projectId]:[]),...(f.sourceId?[f.sourceId]:[])];
  const prepare=prepareFor(db);
  const member=membershipFence(a);
  // Feedback is an event stream; a lead can have repeated events and several historical deliveries.
  const cohort=prepare(`WITH spend_days AS MATERIALIZED (
      SELECT s.project_id,s.source_id,date(s.occurred_at) day FROM lg_spend s WHERE s.workspace_id=? AND date(s.occurred_at) BETWEEN ? AND ?
      GROUP BY s.project_id,s.source_id,day
    ), cohort AS MATERIALIZED (
      SELECT l.id,l.workspace_id,l.project_id,l.source_id,l.quality_status,l.confirmation_status,l.created_at,l.updated_at,l.cost_minor,l.creative
      FROM lg_leads l WHERE l.workspace_id=? AND l.is_test=0 AND l.created_at>=? AND l.created_at<? ${where('l')}
    ), outcomes AS (
      SELECT l.id,max(f.status IN ('appointment_scheduled','appointment_held')) appointment,max(f.status='sale') sale
      FROM cohort l JOIN lg_deliveries d ON d.workspace_id=l.workspace_id AND d.lead_id=l.id
      JOIN lg_feedback f ON f.workspace_id=d.workspace_id AND f.delivery_id=d.id
      WHERE julianday(f.occurred_at)<julianday(?) GROUP BY l.id
    ) SELECT l.project_id projectId,l.source_id sourceId,count(*) leads,sum(l.quality_status='valid') valid,
      sum((l.confirmation_status='confirmed' AND l.updated_at<?) OR EXISTS(
        SELECT 1 FROM lg_events e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id
        AND e.type='lead.qualify' AND e.occurred_at<? AND json_extract(e.data_json,'$.status')='confirmed')) qualified,
      sum(coalesce(o.appointment,0)) appointments,sum(coalesce(o.sale,0)) sales,
      sum(substr(l.creative,1,4)='cms:' AND EXISTS(SELECT 1 FROM lg_core_pages p JOIN lg_events e
        ON e.workspace_id=p.workspace_id AND e.lead_id=l.id AND e.type='lead.received' AND e.actor_id='form:'||p.id
        WHERE p.workspace_id=l.workspace_id AND p.project_id=l.project_id AND p.id=substr(l.creative,5))) cms,
      sum(l.cost_minor IS NULL AND NOT EXISTS(SELECT 1 FROM spend_days s WHERE s.project_id=l.project_id AND s.day=date(l.created_at) AND (s.source_id=l.source_id OR s.source_id IS NULL))) missingCost
      FROM cohort l LEFT JOIN outcomes o ON o.id=l.id GROUP BY l.project_id,l.source_id`,
    w,f.from,f.to,w,lower,upper,...scope,upper,upper,upper);
  const ledger=prepare(`SELECT e.currency,
      SUM(CASE WHEN kind='revenue' THEN amount_minor ELSE 0 END) revenue,
      SUM(CASE WHEN kind='expense' THEN amount_minor ELSE 0 END) expenses,
      SUM(CASE WHEN kind='accrual' THEN amount_minor ELSE 0 END) accruals,
      SUM(CASE WHEN kind='settlement' THEN amount_minor ELSE 0 END) paid
      FROM lg_core_finance_entries e WHERE e.workspace_id=? AND e.booked_on BETWEEN ? AND ? AND ${validBooking}${where('e')} GROUP BY e.currency`,w,f.from,f.to,...scope);
  // CRM spend overrides individual lead costs by coverage day. Core media postings already feed lg_spend.
  const media=prepare(financeSpendCte+` SELECT a.project_id projectId,a.source_id sourceId,a.currency,sum(a.amount) media FROM amounts a WHERE 1=1${where('a')} GROUP BY a.project_id,a.source_id,a.currency`,
    w,f.from,f.to,w,f.from,f.to,...scope);
  const unallocated=prepare(`SELECT 1 present FROM lg_spend p JOIN lg_sources s ON s.workspace_id=p.workspace_id AND s.project_id=p.project_id
    WHERE p.workspace_id=? AND s.id=? AND p.source_id IS NULL AND date(p.occurred_at) BETWEEN ? AND ? LIMIT 1`,w,f.sourceId??null,f.from,f.to);
  const budget=prepare(`SELECT v.plan_id id,v.version,v.title,v.currency,v.revenue,v.media,v.expense,v.accrued
    FROM lg_core_budget_versions v WHERE v.workspace_id=? AND v.status='approved' AND v.project_id IS coalesce(?,(SELECT s.project_id FROM lg_sources s WHERE s.workspace_id=v.workspace_id AND s.id=?)) AND v.source_id IS ? AND
      (v.node_id IS NULL OR (v.plan_id='company-operating-plan' AND v.node_id='core')) AND v.start_date=? AND v.end_date=?
      AND NOT EXISTS(SELECT 1 FROM lg_core_budget_versions n WHERE n.workspace_id=v.workspace_id AND n.plan_id=v.plan_id AND n.status='approved' AND n.version>v.version)
    ORDER BY v.created_at DESC,v.plan_id LIMIT 11`,w,f.projectId??null,f.sourceId??null,f.sourceId??null,f.from,f.to);
  const [projects,sources,groups,ledgerResult,mediaResult,pooled,plans,access]=await db.batch([
    prepare('SELECT id,name FROM lg_projects WHERE workspace_id=? ORDER BY name,id',w),
    prepare('SELECT id,name,project_id AS projectId FROM lg_sources WHERE workspace_id=?'+key('project_id',f.projectId)+' ORDER BY name,id',w,...(f.projectId?[f.projectId]:[])),
    cohort,ledger,media,unallocated,budget,prepare('SELECT 1 WHERE '+member.sql,...member.values),
  ]);
  await a.validate(db);
  if(!access.results.length)throw new RequestDenied(403,'growth_forbidden','Financial reporting access required.');
  const catalog=projects.results as {id:string;name:string}[],sourceCatalog=sources.results as {id:string;name:string;projectId:string}[];
  if((f.projectId&&!catalog.some(p=>p.id===f.projectId))||(f.sourceId&&!sourceCatalog.some(s=>s.id===f.sourceId)))
    throw new RequestDenied(404,'growth_scope_missing','Project or source unavailable.');
  const rows=groups.results as SourceRow[];
  const totals=emptyStages();
  for(const r of rows)for(const k of stages)totals[k]+=Number(r[k]);
  const hasUnallocated=pooled.results.length>0;
  const money=new Map<string,MoneyRow>();
  function currency(code:string){
    let row=money.get(code);
    if(!row){row={currency:code,media:null,revenue:0,expenses:0,accruals:0,paid:0,result:null};money.set(code,row);}
    return row;
  }
  for(const row of ledgerResult.results as Omit<MoneyRow,'media'|'result'>[]){
    const target=currency(row.currency);
    for(const k of ['revenue','expenses','accruals','paid'] as const)target[k]=exact(row[k]);
  }
  const bySource=new Map(rows.map(r=>[r.sourceId,r]));
  const sourceSpend=new Map<string,{currency:string;amount:number}[]>();
  const pooledProjects=new Set<string>();
  for(const r of mediaResult.results as {projectId:string;sourceId:string|null;currency:string;media:number}[]){
    const total=currency(r.currency);total.media=exact((total.media??0)+exact(r.media));
    if(!r.sourceId){pooledProjects.add(r.projectId);continue;}
    if(!bySource.has(r.sourceId))bySource.set(r.sourceId,{projectId:r.projectId,sourceId:r.sourceId,...emptyStages()});
    const amounts=sourceSpend.get(r.sourceId)??[];
    amounts.push({currency:r.currency,amount:r.media});sourceSpend.set(r.sourceId,amounts);
  }
  const complete=!hasUnallocated&&totals.missingCost===0;
  for(const row of money.values()){
    if(complete)row.result=exact(row.revenue-(row.media??0)-row.expenses-row.accruals);
  }
  const currencies=[...money.values()].sort((a,b)=>a.currency.localeCompare(b.currency));
  const mediaRows=currencies.filter(r=>r.media!==null);
  const unitCosts=complete&&mediaRows.length===1&&totals.leads>0?{currency:mediaRows[0].currency,
    perLead:Math.round(mediaRows[0].media!/totals.leads),perAppointment:totals.appointments?Math.round(mediaRows[0].media!/totals.appointments):null}:null;
  const ordered=[...bySource.values()].sort((a,b)=>b.leads-a.leads||a.sourceId.localeCompare(b.sourceId));
  const perPage=20,start=(f.page-1)*perPage;
  return {from:f.from,to:f.to,projects:catalog,sources:sourceCatalog,totals,money:currencies,unitCosts,
    hasUnallocated,hasPooledProjects:hasUnallocated||pooledProjects.size>0,hasMixedSpend:mediaRows.length>1,
    bySource:ordered.slice(start,start+perPage).map(r=>{
      const amounts=(sourceSpend.get(r.sourceId)??[]).sort((a,b)=>a.currency.localeCompare(b.currency));
      const pooled=hasUnallocated||pooledProjects.has(r.projectId);
      const cost=!pooled&&!r.missingCost&&amounts.length===1&&r.leads>0?{currency:amounts[0].currency,perLead:Math.round(amounts[0].amount/r.leads)}:null;
      return {...r,spend:amounts,pooled,unitCost:cost};
    }),page:f.page,more:ordered.length>start+perPage,
    plans:plans.results.slice(0,10) as BudgetRow[],morePlans:plans.results.length>10};
}
