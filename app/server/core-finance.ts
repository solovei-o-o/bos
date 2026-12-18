import { z } from 'zod';
import { handlePaymentCalendar, validBooking } from './payment-calendar.ts';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { financeCurrencies, type FinanceMoney, type FinanceReport, type ProfitSummary } from '../components/corporate/finance-types.ts';

const today = () => new Date().toISOString().slice(0,10);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value;
});
const id = z.string().trim().min(1).max(160).regex(/^[^\u0000-\u001f\u007f]+$/);
const common = {
  requestId: id, bookedOn: date.refine(day => day <= today()),
  reference: z.string().transform(value=>value.normalize('NFKC').trim()).pipe(z.string().min(1).max(140).regex(/^[^\u0000-\u001f\u007f]+$/)),
};
export const balanceChange = z.object({
  ...common, kind:z.enum(['ad_credit','ad_debit']), nodeId:id,
  buyer:common.reference.pipe(z.string().max(80)), currency:z.enum(financeCurrencies),
  amountMinor:z.number().int().min(1).max(100_000_000_000),
}).strict();
export const posting = z.discriminatedUnion('kind', [
  balanceChange,
  z.object({...common, kind:z.literal('settlement'), accrualId:id}).strict(),
  z.object({...common, kind:z.enum(['revenue','media_spend','expense','accrual']), nodeId: id.nullable().default(null), projectId: id.nullable().default(null),
    sourceId: id.nullable().default(null), amountMinor:z.number().int().min(1).max(100_000_000_000), currency:z.enum(financeCurrencies)}).strict(),
]);
const rangeFields = {
  from:date.default(() => new Date(Date.now()-29*86_400_000).toISOString().slice(0,10)),
  to:date.default(today), nodeId:id.optional(), projectId:id.optional(), sourceId:id.optional(),
};
const validPeriod = (v:{from:string;to:string})=>v.from<=v.to && v.to<=today();
const profitQuery=z.object(rangeFields).strict().refine(validPeriod);
const query=z.object({...rangeFields,
  page:z.coerce.number().int().min(1).max(1_000_000).default(1), openPage:z.coerce.number().int().min(1).max(1_000_000).default(1),
}).strict().refine(validPeriod);
type ProfitFilters=z.infer<typeof profitQuery>;

type Actor = ResolvedSiteActor;
type Param = string | number | null;
const stmt = (db: D1Database, sql: string, params: Param[]) => db.prepare(sql).bind(...params);
function denied(status: number, code: string, message: string): never { throw new RequestDenied(status,code,message); }
function financeAccess(actor:Actor) {
  if (!['owner','admin','finance'].includes(actor.appRole)) denied(403,'finance_forbidden','Нет доступа к финансовому учёту.');
}
const recordFields = 'id,workspace_id,node_id,project_id,source_id,kind,amount_minor,currency,booked_on,reference,reference_key,accrual_id,request_id,payload,created_by,created_at';
const nodeFor = (alias:string, fallback="'core'") => `COALESCE((SELECT np.node_id FROM lg_core_node_projects np WHERE np.workspace_id=${alias}.workspace_id AND np.project_id=${alias}.project_id),${fallback},'core')`;
const entryNode = nodeFor('e','e.node_id');
const ledgerFields = `e.id,${entryNode} AS nodeId,e.project_id AS projectId,e.source_id AS sourceId,e.kind,e.amount_minor AS amountMinor,
  e.currency,e.booked_on AS bookedOn,e.reference,
  CASE WHEN ${validBooking} THEN 0 ELSE 1 END AS voided,
  (SELECT settled.booked_on FROM lg_core_finance_entries settled WHERE settled.workspace_id=e.workspace_id AND settled.accrual_id=e.id) AS settledOn`;

async function bookAdBalance(db:D1Database,actor:Actor,input:z.infer<typeof balanceChange>){
  const fence=membershipFence(actor), amount=input.kind==='ad_credit'?input.amountMinor:-input.amountMinor;
  const payload=JSON.stringify(input);
  await actor.validate(db);
  const [insert,lookup]=await db.batch<{id:string;payload:string}>([
    stmt(db,`INSERT INTO lg_ad_balance_changes
      (id,workspace_id,node_id,buyer,buyer_key,currency,delta_minor,booked_on,reference,reference_key,request_id,payload,created_by,created_at)
      SELECT ?,n.workspace_id,n.id,?,?,?,?,?,?,?,?,?,?,? FROM lg_core_nodes n
      WHERE n.workspace_id=? AND n.id=? AND n.parent_id='media' AND ${fence.sql} ON CONFLICT DO NOTHING`,
      [crypto.randomUUID(),input.buyer,input.buyer.toLowerCase(),input.currency,amount,input.bookedOn,input.reference,
        input.reference.toLowerCase(),input.requestId,payload,actor.userId,new Date().toISOString(),actor.workspaceId,input.nodeId,...fence.values]),
    stmt(db,`SELECT id,payload FROM lg_ad_balance_changes WHERE workspace_id=? AND request_id=? AND ${fence.sql}`,
      [actor.workspaceId,input.requestId,...fence.values]),
  ]);
  const row=lookup.results[0];
  if(!row){await actor.validate(db);denied(409,'finance_post_unavailable','Check the advertising channel and reference.');}
  if(row.payload!==payload)denied(409,'finance_request_conflict','This request ID has already been used.');
  return {id:row.id,replayed:insert.meta.changes===0};
}

async function book(db:D1Database,actor:Actor,input:Exclude<z.infer<typeof posting>,z.infer<typeof balanceChange>>) {
  const fence = membershipFence(actor);
  const id = crypto.randomUUID();
  const payload = JSON.stringify(input);
  const at = new Date().toISOString();
  const fields = [input.bookedOn,input.reference,input.reference.toLocaleLowerCase('en-US')];
  const audit = [input.requestId,payload,actor.userId,at];
  let insert: D1PreparedStatement;
  if (input.kind==='settlement') {
    insert=stmt(db,`INSERT INTO lg_core_finance_entries(${recordFields})
      SELECT ?,a.workspace_id,a.node_id,a.project_id,a.source_id,'settlement',a.amount_minor,a.currency,?,?,?,a.id,?,?,?,?
      FROM lg_core_finance_entries a WHERE a.workspace_id=? AND a.id=? AND a.kind='accrual' AND a.booked_on<=?
      AND ${fence.sql} ON CONFLICT DO NOTHING`,[id,...fields,...audit,actor.workspaceId,input.accrualId,input.bookedOn,...fence.values]);
  } else {
    if ((input.nodeId && input.projectId) || (input.sourceId && !input.projectId) || (['accrual','media_spend'].includes(input.kind) && !input.sourceId))
      denied(422,'finance_source_required','Выберите проект и источник.');
    insert=stmt(db,`INSERT INTO lg_core_finance_entries(${recordFields})
      SELECT ?,?,?,?,?,?,?,?,?,?,?,NULL,?,?,?,? WHERE
      (? IS NULL OR EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id=?)) AND
      (? IS NULL OR EXISTS(SELECT 1 FROM lg_projects WHERE workspace_id=? AND id=?)) AND
      (? IS NULL OR EXISTS(SELECT 1 FROM lg_sources WHERE workspace_id=? AND project_id=? AND id=?))
      AND ${fence.sql} ON CONFLICT DO NOTHING`,
      [id,actor.workspaceId,input.nodeId,input.projectId,input.sourceId,input.kind,input.amountMinor,input.currency,...fields,...audit,
        input.nodeId,actor.workspaceId,input.nodeId,input.projectId,actor.workspaceId,input.projectId,input.sourceId,actor.workspaceId,input.projectId,input.sourceId,...fence.values]);
  }
  const statements = [insert];
  // Use the existing spend ledger for media reporting, including CRM dashboards. A retry cannot post it twice.
  if (input.kind==='media_spend') {
    statements.push(stmt(db,`INSERT INTO lg_spend(id,workspace_id,project_id,source_id,request_id,payload_hash,amount_minor,currency,occurred_at,note,created_at)
      SELECT e.id,e.workspace_id,e.project_id,e.source_id,'core-finance:'||e.id,e.id,e.amount_minor,e.currency,e.booked_on||'T00:00:00.000Z',
      e.reference,e.created_at FROM lg_core_finance_entries e WHERE e.workspace_id=? AND e.id=?`,[actor.workspaceId,id]));
  }
  await actor.validate(db);
  const result = await db.batch(statements);
  const existing = await stmt(db,`SELECT e.id,e.payload FROM lg_core_finance_entries e
    WHERE e.workspace_id=? AND e.request_id=? AND ${fence.sql}`,[actor.workspaceId,input.requestId,...fence.values]).first<{id:string;payload:string}>();
  if (!existing) {
    await actor.validate(db);
    denied(409,'finance_post_unavailable','Проверьте привязку, дату и номер документа. Возможно, запись или выплата уже проведена.');
  }
  if (existing.payload!==payload) denied(409,'finance_request_conflict','Этот ID запроса использован для другой записи.');
  return {id:existing.id,replayed:result[0].meta.changes===0};
}

// Spend is allocated once per project and UTC day. A project-level total overrides its sources.
// In the absence of a source's reported ad spend the individual, non-test lead costs cover that source.
export const financeSpendCte = `
  WITH facts AS (
    SELECT workspace_id,project_id,source_id,date(occurred_at) day,currency,sum(amount_minor) amount FROM lg_spend
    WHERE workspace_id=? AND date(occurred_at) BETWEEN ? AND ? GROUP BY project_id,source_id,day,currency
  ), covered AS (
    SELECT f.* FROM facts f WHERE source_id IS NULL OR NOT EXISTS
      (SELECT 1 FROM facts total WHERE total.project_id=f.project_id AND total.day=f.day AND total.source_id IS NULL)
  ), amounts AS (
    SELECT workspace_id,project_id,source_id,currency,amount FROM covered
    UNION ALL
    SELECT l.workspace_id,l.project_id,l.source_id,l.currency,sum(l.cost_minor)
    FROM lg_leads l WHERE l.workspace_id=? AND l.is_test=0 AND l.cost_minor IS NOT NULL AND date(l.created_at) BETWEEN ? AND ?
      AND NOT EXISTS(SELECT 1 FROM facts f WHERE f.project_id=l.project_id AND f.day=date(l.created_at)
      AND (f.source_id IS NULL OR f.source_id=l.source_id))
    GROUP BY l.project_id,l.source_id,l.currency
  )`;
const spending = financeSpendCte + ` SELECT ${nodeFor('amounts')} AS nodeId,project_id AS projectId,source_id AS sourceId,currency,sum(amount) AS media FROM amounts
  WHERE (? IS NULL OR project_id=?) AND (? IS NULL OR source_id=?)`;

type MoneyField = 'media'|'revenue'|'expense'|'accrued'|'paid'|'due';
const moneyFields: MoneyField[] = ['media','revenue','expense','accrued','paid','due'];
function sumGroups(groups: Partial<FinanceMoney>[], byCurrencyOnly:boolean) {
  const merged = new Map<string,FinanceMoney>();
  for (const group of groups) {
    const projectId=byCurrencyOnly?null:group.projectId??null,nodeId=byCurrencyOnly?null:group.nodeId??'core',sourceId=byCurrencyOnly?null:group.sourceId??null,currency=group.currency!;
    const key=JSON.stringify([nodeId,projectId,sourceId,currency]);
    const row=merged.get(key)??{nodeId,projectId,sourceId,currency,revenue:0,media:0,expense:0,accrued:0,paid:0,due:0,result:0};
    for(const field of moneyFields) row[field]+=group[field]??0;
    row.result=row.revenue-row.media-row.expense-row.accrued;
    for (const value of [...moneyFields.map(field=>row[field]),row.result]) if (!Number.isSafeInteger(value)) {
      denied(422,'finance_total_out_of_range','Сумма превышает предел точного расчёта. Сузьте период.');
    }
    merged.set(key,row);
  }
  return [...merged.values()].sort((a,b)=>a.currency.localeCompare(b.currency)||String(a.sourceId).localeCompare(String(b.sourceId)));
}

function financeScope(actor:Actor,f:ProfitFilters){
  const scope=[f.projectId??null,f.projectId??null,f.sourceId??null,f.sourceId??null];
  const nodeFilter = (expr:string) => f.nodeId ? ` AND ${expr} IN (
    WITH RECURSIVE tree(id) AS (SELECT id FROM lg_core_nodes WHERE workspace_id=? AND id=?
    UNION SELECT n.id FROM lg_core_nodes n JOIN tree t ON n.parent_id=t.id WHERE n.workspace_id=?) SELECT id FROM tree)` : '';
  const nodeArgs=f.nodeId?[actor.workspaceId,f.nodeId,actor.workspaceId]:[];
  const where='(? IS NULL OR e.project_id=?) AND (? IS NULL OR e.source_id=?)'+nodeFilter(entryNode);
  const workspace=actor.workspaceId;
  const range=[workspace,f.from,f.to];
  return {scope,nodeFilter,nodeArgs,where,workspace,range};
}

// The cockpit and the filtered ledger use the same spend hierarchy and booking rules.
function profitQueries(db:D1Database,f:ProfitFilters,context:ReturnType<typeof financeScope>){
  const {scope,nodeFilter,nodeArgs,where,range}=context;
  const media=stmt(db,spending+nodeFilter(nodeFor('amounts'))+' GROUP BY project_id,source_id,currency',[...range,...range,...scope,...nodeArgs]);
  const booked=stmt(db,`SELECT ${entryNode} AS nodeId,e.project_id AS projectId,e.source_id AS sourceId,e.currency,
      sum(CASE WHEN kind='revenue' THEN amount_minor ELSE 0 END) AS revenue,
      sum(CASE WHEN kind='expense' THEN amount_minor ELSE 0 END) AS expense,
      sum(CASE WHEN kind='accrual' THEN amount_minor ELSE 0 END) AS accrued,
      sum(CASE WHEN kind='settlement' THEN amount_minor ELSE 0 END) AS paid,
      count(CASE WHEN kind IN ('revenue','expense','accrual') THEN 1 END) AS resultBookings
      FROM lg_core_finance_entries e WHERE e.workspace_id=? AND e.booked_on BETWEEN ? AND ? AND ${where} AND ${validBooking}
      GROUP BY nodeId,e.project_id,e.source_id,e.currency`,[...range,...scope,...nodeArgs]);
  const coverage=stmt(db,`WITH known AS (
    SELECT DISTINCT project_id,source_id,date(occurred_at) day FROM lg_spend
    WHERE workspace_id=? AND date(occurred_at) BETWEEN ? AND ?
  ) SELECT count(*) AS missing FROM lg_leads l
    LEFT JOIN known total ON total.project_id=l.project_id AND total.source_id IS NULL AND total.day=date(l.created_at)
    LEFT JOIN known src ON src.project_id=l.project_id AND src.source_id=l.source_id AND src.day=date(l.created_at)
    WHERE l.workspace_id=? AND l.is_test=0 AND date(l.created_at) BETWEEN ? AND ?
    AND (? IS NULL OR l.project_id=?) AND (? IS NULL OR l.source_id=?)${nodeFilter(nodeFor('l'))}
    AND ((total.project_id IS NULL AND src.project_id IS NULL AND l.cost_minor IS NULL)
      OR (? IS NOT NULL AND total.project_id IS NOT NULL))`,[...range,...range,...scope,...nodeArgs,f.sourceId??null]);
  return {media,booked,coverage};
}

function profitSummary(f:ProfitFilters,media:Record<string,unknown>[],booked:Record<string,unknown>[],missing:number):ProfitSummary {
  // Prior obligations and their settlement are balance movements. A settlement-only period has no profit observation.
  const relevant=[...media,...booked.filter(row=>Number(row.resultBookings)>0)];
  const rows=sumGroups(relevant as Partial<FinanceMoney>[],true).map(row=>{
    const margin=row.revenue>0?Math.round(row.result/row.revenue*10000):null;
    return {currency:row.currency,netMinor:row.result,revenueMinor:row.revenue,mediaMinor:row.media,expenseMinor:row.expense,
      accruedMinor:row.accrued,marginBps:Number.isSafeInteger(margin)?margin:null};
  });
  const params=new URLSearchParams({tab:'finance',from:f.from,to:f.to});
  for(const field of ['nodeId','projectId','sourceId'] as const)if(f[field])params.set(field,f[field]);
  return {from:f.from,to:f.to,uncoveredLeads:missing,rows,evidenceHref:'/core?'+params.toString()+'#booked-profit'};
}

export async function readProfitSummary(db:D1Database,actor:Actor,params=new URLSearchParams()):Promise<ProfitSummary>{
  financeAccess(actor);
  await actor.validate(db);
  const f=profitQuery.parse(Object.fromEntries(params));
  const {media,booked,coverage}=profitQueries(db,f,financeScope(actor,f));
  const fence=membershipFence(actor);
  const results=await db.batch<Record<string,unknown>>([media,booked,coverage,stmt(db,`SELECT 1 allowed WHERE ${fence.sql}`,fence.values)]);
  if(!results[3].results.length)denied(403,'finance_forbidden','Нет доступа к финансовому учёту.');
  return profitSummary(f,results[0].results,results[1].results,Number(results[2].results[0].missing));
}

export async function readFinanceReport(db:D1Database,actor:Actor,params:URLSearchParams = new URLSearchParams()):Promise<FinanceReport> {
  financeAccess(actor);
  await actor.validate(db);
  const f=query.parse(Object.fromEntries(params));
  const context=financeScope(actor,f);
  const {scope,nodeFilter,nodeArgs,where,workspace,range}=context;
  const {media,booked,coverage}=profitQueries(db,f,context);
  const limit=25;
  const fence=membershipFence(actor);
  const corporate = !f.nodeId && !f.projectId && !f.sourceId;
  const response=await db.batch<Record<string,unknown>>([
    stmt(db,`SELECT p.id,p.name,coalesce(np.node_id,'core') AS nodeId FROM lg_projects p LEFT JOIN lg_core_node_projects np ON np.workspace_id=p.workspace_id AND np.project_id=p.id WHERE p.workspace_id=? ORDER BY p.name,p.id`,[workspace]),
    stmt(db,'SELECT id,name,project_id AS projectId FROM lg_sources WHERE workspace_id=? ORDER BY name,id',[workspace]),
    stmt(db,`SELECT l.project_id AS projectId,l.source_id AS sourceId,count(*) AS leads,
      sum(l.quality_status='valid') AS valid,sum(l.confirmation_status='confirmed') AS confirmed,
      min(l.cost_minor IS NOT NULL OR EXISTS(SELECT 1 FROM lg_spend ss WHERE ss.workspace_id=l.workspace_id
        AND ss.project_id=l.project_id AND ss.source_id=l.source_id AND date(ss.occurred_at)=date(l.created_at)))
      AND NOT EXISTS(SELECT 1 FROM lg_spend ps WHERE ps.workspace_id=l.workspace_id AND ps.project_id=l.project_id
        AND ps.source_id IS NULL AND date(ps.occurred_at) BETWEEN ? AND ?) AS costComplete,
      sum(EXISTS(SELECT 1 FROM lg_deliveries d WHERE d.workspace_id=l.workspace_id AND d.lead_id=l.id AND d.outcome='sale')) AS sales
      FROM lg_leads l WHERE l.workspace_id=? AND l.is_test=0 AND date(l.created_at) BETWEEN ? AND ?
      AND (? IS NULL OR l.project_id=?) AND (? IS NULL OR l.source_id=?)${nodeFilter(nodeFor('l'))} GROUP BY l.project_id,l.source_id`,[f.from,f.to,...range,...scope,...nodeArgs]),
    media,booked,
    stmt(db,`SELECT ${entryNode} AS nodeId,e.project_id AS projectId,e.source_id AS sourceId,e.currency,sum(e.amount_minor) AS due
      FROM lg_core_finance_entries e WHERE e.workspace_id=? AND e.kind='accrual' AND e.booked_on<=? AND ${where} AND NOT EXISTS(
      SELECT 1 FROM lg_core_finance_entries s WHERE s.workspace_id=e.workspace_id AND s.accrual_id=e.id AND s.booked_on<=?)
      GROUP BY nodeId,e.project_id,e.source_id,e.currency`,[workspace,f.to,...scope,...nodeArgs,f.to]),
    stmt(db,`SELECT ${ledgerFields} FROM lg_core_finance_entries e WHERE e.workspace_id=? AND e.booked_on BETWEEN ? AND ? AND ${where}
      ORDER BY e.booked_on DESC,e.created_at DESC,e.id DESC LIMIT ? OFFSET ?`,[...range,...scope,...nodeArgs,limit+1,(f.page-1)*limit]),
    stmt(db,`SELECT ${ledgerFields} FROM lg_core_finance_entries e WHERE e.workspace_id=? AND e.kind='accrual' AND e.booked_on<=? AND ${where}
      AND NOT EXISTS(SELECT 1 FROM lg_core_finance_entries s WHERE s.workspace_id=e.workspace_id AND s.accrual_id=e.id AND s.booked_on<=?)
      ORDER BY e.booked_on,e.created_at,e.id LIMIT ? OFFSET ?`,[workspace,f.to,...scope,...nodeArgs,f.to,limit+1,(f.openPage-1)*limit]),
    stmt(db,`SELECT 1 AS allowed WHERE ${fence.sql}`,fence.values),
    stmt(db,'SELECT id,title,parent_id AS parentId FROM lg_core_nodes WHERE workspace_id=? ORDER BY title,id',[workspace]),
    coverage,
    stmt(db,`SELECT e.node_id AS nodeId,min(e.buyer) AS buyer,e.currency,sum(e.delta_minor) AS balanceMinor,
        max(e.booked_on) AS lastChange FROM lg_ad_balance_changes e WHERE e.workspace_id=? AND e.booked_on<=?
        AND ? IS NULL AND ? IS NULL ${nodeFilter('e.node_id')}
        GROUP BY e.node_id,e.buyer_key,e.currency ORDER BY e.node_id,e.buyer_key,e.currency`,
      [workspace,f.to,f.projectId??null,f.sourceId??null,...nodeArgs]),
    ...(corporate ? [stmt(db, `WITH confirmed AS (
      SELECT currency, sum(delta_minor) OVER (PARTITION BY currency) AS balanceMinor,
             booked_on AS lastDay, delta_minor AS lastDeltaMinor, receipt,
             row_number() OVER (PARTITION BY currency ORDER BY booked_on DESC, rowid DESC) AS position
      FROM lg_corporate_cash_movements WHERE workspace_id=? AND booked_on<=?
    ) SELECT currency, balanceMinor, lastDay, lastDeltaMinor, receipt
      FROM confirmed WHERE position=1 ORDER BY currency`, [workspace, f.to])] : []),
  ]);
  if(!response[8].results?.length) denied(403,'finance_forbidden','Нет доступа к финансовому учёту.');
  const rows=response.map(r=>r.results??[]);
  const money=sumGroups([...rows[3],...rows[4],...rows[5]] as Partial<FinanceMoney>[],false);
  if(rows[11].some(row=>!Number.isSafeInteger(row.balanceMinor)))denied(422,'finance_total_out_of_range','Balance exceeds supported precision.');
  const corporateCash = rows[12] as FinanceReport['corporateCash'];
  if (corporateCash?.some(row => !Number.isSafeInteger(row.balanceMinor))) {
    denied(422, 'finance_total_out_of_range', 'Unsupported corporate balance precision.');
  }
  return {...(corporate ? {corporateCash} : {}),adBalances:rows[11] as FinanceReport['adBalances'],profit:profitSummary(f,rows[3],rows[4],Number(rows[10][0].missing)),from:f.from,to:f.to,nodes:rows[9] as FinanceReport['nodes'],projects:rows[0] as FinanceReport['projects'],sources:rows[1] as FinanceReport['sources'],
    funnel:rows[2] as FinanceReport['funnel'],money,totals:sumGroups(money,true),ledger:rows[6].slice(0,limit) as FinanceReport['ledger'],
    page:f.page,hasNext:rows[6].length>limit,open:rows[7].slice(0,limit) as FinanceReport['open'],openPage:f.openPage,hasNextOpen:rows[7].length>limit};
}

async function readAdPlanCoverage(db:D1Database, workspace:string, config:string, asOf:string) {
  // The private reconciliation identifies the plan cohort and signed ledger evidence.
  // Amounts, periods and current plan revisions always come from the accounting tables.
  const ids=z.array(id).min(1).max(200).refine(values=>new Set(values).size===values.length);
  const {plans,movements}=z.object({plans:ids,movements:ids}).parse(JSON.parse(config));
  const row=await stmt(db,`WITH revisions AS (
    SELECT p.*,row_number() OVER(PARTITION BY plan_id ORDER BY revision DESC) AS position
    FROM lg_core_payment_versions p WHERE workspace_id=? AND plan_id IN (SELECT value FROM json_each(?))
  ), plans AS (
    SELECT currency,min(due_from) AS "from",max(due_to) AS "to",sum(amount_minor) AS planned
    FROM revisions WHERE position=1 AND state='planned' AND category='media'
    GROUP BY currency HAVING count(*)=?
  ), funding AS (
    SELECT currency,sum(delta_minor) AS funded FROM lg_ad_balance_changes
    WHERE workspace_id=? AND booked_on<=? AND id IN (SELECT value FROM json_each(?))
    GROUP BY currency HAVING count(*)=?
  ) SELECT plans.*,funded FROM plans JOIN funding USING(currency)`,
    [workspace,JSON.stringify(plans),plans.length,workspace,asOf,JSON.stringify(movements),movements.length])
    .first<{currency:string;from:string;to:string;planned:number;funded:number}>();
  if(!row || !Number.isSafeInteger(row.planned) || !Number.isSafeInteger(row.funded) || row.funded<0)return null;
  const {funded,...plan}=row,covered=Math.min(funded,plan.planned);
  return {...plan,covered,remaining:plan.planned-covered};
}

export async function handleCoreFinanceRequest(request:Request,db:D1Database,actor:Actor, reconciliation?:string, ownerReport?:string):Promise<Response|null>{
  const url=new URL(request.url);
  if(url.pathname==='/api/core/finance/calendar')return handlePaymentCalendar(request,db,actor);
  if(url.pathname==='/api/core/finance/ad-history'){
    financeAccess(actor);
    if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
    const filters=z.object({page:z.coerce.number().int().min(1).max(1000000).default(1),
      currency:z.enum(financeCurrencies).optional(),kind:z.enum(['credit','debit']).optional(),search:z.string().trim().max(160).default('')}).strict().safeParse(Object.fromEntries(url.searchParams));
    if(!filters.success)denied(422,'finance_invalid','Invalid history filter.');
    await actor.validate(db);
    const {page,currency,kind,search}=filters.data;
    const history=await stmt(db,`WITH history AS (
      SELECT e.id,e.booked_on day,e.created_at posted,e.node_id channel,coalesce(n.title,e.node_id) channelTitle,e.buyer,e.currency,e.reference,e.delta_minor delta,
      sum(e.delta_minor) OVER (PARTITION BY e.node_id,e.buyer_key,e.currency ORDER BY e.booked_on,e.created_at,e.id ROWS UNBOUNDED PRECEDING) running,
      sum(e.delta_minor) OVER (PARTITION BY e.node_id,e.buyer_key,e.currency) current
      FROM lg_ad_balance_changes e LEFT JOIN lg_core_nodes n ON n.workspace_id=e.workspace_id AND n.id=e.node_id
      WHERE e.workspace_id=? AND e.booked_on<=?)
      SELECT * FROM history WHERE (? IS NULL OR currency=?) AND (? IS NULL OR CASE WHEN delta>0 THEN 'credit' ELSE 'debit' END=?)
      AND instr(lower(buyer||' '||channelTitle||' '||reference||' '||day),lower(?))>0
      ORDER BY day DESC,posted DESC,id DESC LIMIT 26 OFFSET ?`,[actor.workspaceId,today(),currency??null,currency??null,kind??null,kind??null,search,(page-1)*25]).all();
    if(history.results.some(row=>![row.delta,row.running,row.current].every(Number.isSafeInteger)))denied(422,'finance_total_out_of_range','Unsupported balance precision.');
    const decisions=actor.appRole==='owner'?await stmt(db,`SELECT id, updated_at updated,CASE
      WHEN state='pending' AND expires_at<=? THEN 'expired'
      WHEN state='processing' AND julianday(updated_at)<julianday('now')-120.0/86400 THEN 'unconfirmed'
      ELSE state END state FROM lg_core_owner_decisions WHERE workspace_id=? AND owner_id=? AND kind='book'
      ORDER BY updated_at DESC,id DESC LIMIT 26 OFFSET ?`,[new Date().toISOString(),actor.workspaceId,actor.userId,(page-1)*25]).all():null;
    await actor.validate(db);
    return Response.json({rows:history.results.slice(0,25),more:history.results.length>25||!!decisions&&decisions.results.length>25,
      decisions:decisions?.results.slice(0,25)??null},{headers:{'Cache-Control':'private, no-store'}});
  }
  const profit=url.pathname==='/api/core/finance/profit';
  if(url.pathname!=='/api/core/finance'&&!profit)return null;
  financeAccess(actor);
  try {
    if(profit){
      if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
      return Response.json(await readProfitSummary(db,actor,url.searchParams));
    }
    if(request.method==='GET'){
      const report=await readFinanceReport(db,actor,url.searchParams);
      const corporate=!['nodeId','sourceId','projectId'].some(key=>url.searchParams.has(key));
      if(corporate && ownerReport){
        const minor=z.number().int().nonnegative().max(Math.floor(Number.MAX_SAFE_INTEGER/2));
        const snapshot=z.object({workspace:id,day:date,currency:z.enum(financeCurrencies),received:minor,advance:minor,fee:minor,
          providerBalance:z.number().int().safe()}).parse(JSON.parse(ownerReport));
        const {workspace,...facts}=snapshot;
        if(workspace===actor.workspaceId && facts.day>=report.from && facts.day<=report.to){
          const sent=facts.advance+facts.fee;
          report.ownerCashReport={...facts,sent,net:facts.received-sent};
          await actor.validate(db);
        }
      }
      if(reconciliation && corporate){
        report.adPlanCoverage=await readAdPlanCoverage(db,actor.workspaceId,reconciliation,report.to);
        await actor.validate(db);
      }
      return Response.json(report,{headers:{'Cache-Control':'private, no-store'}});
    }
    if(request.method==='POST'){
      const input=posting.parse(await request.json());
      const result='buyer' in input?await bookAdBalance(db,actor,input):await book(db,actor,input);
      return Response.json(result,{status:result.replayed?200:201});
    }
  } catch(error){
    if(error instanceof z.ZodError||error instanceof SyntaxError) denied(422,'finance_invalid','Проверьте даты, сумму и реквизиты записи.');
    throw error;
  }
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
