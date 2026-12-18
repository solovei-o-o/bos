import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { readFinanceReport } from './core-finance.ts';
import { financeCurrencies } from '../components/corporate/finance-types.ts';
import { targetFields, type BudgetDesk, type BudgetStatus, type BudgetVersion, type BudgetValues } from '../components/corporate/budget-types.ts';

type Actor=ResolvedSiteActor;
type Bind=string|number|null;
const identifier=z.string().trim().min(1).max(160).regex(/^[^\u0000-\u001f\u007f]+$/);
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
  const ms=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
});
const minor=z.number().int().min(0).max(100_000_000_000).nullable();
const text=(n:number)=>z.string().trim().max(n).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/);
const values=z.object({
  title:identifier, nodeId:identifier.nullable(),projectId:identifier.nullable(),sourceId:identifier.nullable(),
  startDate:day.nullable(),endDate:day.nullable(),currency:z.enum(financeCurrencies).nullable(),
  revenue:minor,media:minor,expense:minor,accrued:minor,assumptions:text(3000),
}).strict().refine(v=>(!v.sourceId||!!v.projectId)&&(!v.projectId||!v.nodeId)&&
  (!v.startDate||!v.endDate||v.startDate<=v.endDate)&&
  (v.currency!==null||targetFields.every(k=>v[k]===null)));
const ref={requestId:identifier,id:identifier,version:z.number().int().min(1)};
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),requestId:identifier,values}).strict(),
  z.object({action:z.literal('save'),...ref,values}).strict(),
  z.object({action:z.literal('submit'),...ref}).strict(),
  z.object({action:z.literal('approve'),...ref}).strict(),
  z.object({action:z.literal('return'),...ref,note:text(1000).pipe(z.string().min(1))}).strict(),
  z.object({action:z.literal('revise'),...ref}).strict(),
]);
const paging=z.coerce.number().int().min(1).max(100000);
const options=z.object({id:identifier.optional(),version:paging.optional(),page:paging.default(1),historyPage:paging.default(1)}).strict()
  .refine(v=>!v.version||!!v.id);
export const operatingPlanId='company-operating-plan';
const initialTitle='Company operating budget and financial plan';
const cols='id,workspace_id,plan_id,version,title,status,action,node_id,project_id,source_id,start_date,end_date,currency,revenue,media,expense,accrued,assumptions,decision_note,actor_id,actor_role,request_id,request_hash,created_at';
const projected=`v.plan_id AS planId,v.version,v.title,v.status,v.action,v.node_id AS nodeId,v.project_id AS projectId,v.source_id AS sourceId,
  v.start_date AS startDate,v.end_date AS endDate,v.currency,v.revenue,v.media,v.expense,v.accrued,v.assumptions,v.decision_note AS decisionNote,
  v.actor_role AS actorRole,COALESCE((SELECT m.name FROM lg_members m WHERE m.workspace_id=v.workspace_id AND m.user_id=v.actor_id),v.actor_role) AS actorLabel,v.created_at AS createdAt`;
const stmt=(db:D1Database,sql:string,...params:Bind[])=>db.prepare(sql).bind(...params);
const fail=(status:number,code:string):never=>{throw new RequestDenied(status,code,code);};
const writable=(a:Actor)=>a.appRole==='finance'||a.appRole==='owner';
const checkRead=(a:Actor)=>{if(!writable(a)&&a.appRole!=='admin')fail(403,'budget_forbidden');};
function requireComplete(v:BudgetValues){
  if(!v.currency||!v.startDate||!v.endDate||!v.assumptions.trim()||targetFields.some(k=>v[k]===null))
    fail(422,'budget_incomplete');
}
function statusFor(action:z.infer<typeof command>['action'],current?:BudgetStatus):BudgetStatus {
  if(action==='create'&&!current)return 'draft';
  if(action==='save'&&current==='draft')return 'draft';
  if(action==='submit'&&current==='draft')return 'submitted';
  if(action==='approve'&&current==='submitted')return 'approved';
  if(action==='return'&&current==='submitted'||action==='revise'&&current==='approved')return 'draft';
  return fail(409,'budget_state');
}
/** Bootstrap only the blank worksheet authorized as part of the initial objective. */
export function initialBudgetStatement(db:D1Database,workspaceId:string,actorId:string,at:string) {
  return stmt(db,`INSERT OR IGNORE INTO lg_core_budget_versions(${cols})
    VALUES(?,?,?,1,?,'draft','create',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'','',?,'release',?,'bootstrap',?)`,
    workspaceId+':initial-company-operating-plan',workspaceId,operatingPlanId,initialTitle,actorId,'initial-company-operating-plan',at);
}
export async function readBudgetProgress(db:D1Database,workspaceId:string){
  const latest=await stmt(db,`SELECT version,status,
    (SELECT max(version) FROM lg_core_budget_versions WHERE workspace_id=? AND plan_id=? AND status='approved') AS approvedVersion
    FROM lg_core_budget_versions WHERE workspace_id=? AND plan_id=? ORDER BY version DESC LIMIT 1`,
    workspaceId,operatingPlanId,workspaceId,operatingPlanId).first<{version:number;status:BudgetStatus;approvedVersion:number|null}>();
  return {planId:operatingPlanId,stage:latest?.status??'unstarted',approvedVersion:latest?.approvedVersion??null,version:latest?.version??null};
}
const lookupVersion=(db:D1Database,w:string,id:string,version?:number)=>stmt(db,`SELECT ${projected} FROM lg_core_budget_versions v
  WHERE v.workspace_id=? AND v.plan_id=? ${version?'AND v.version=?':''} ORDER BY v.version DESC LIMIT 1`,w,id,...(version?[version]:[])).first<BudgetVersion>();
const digest=async(v:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))))
  .map(byte=>byte.toString(16).padStart(2,'0')).join('');

export async function mutateBudget(db:D1Database,a:Actor,input:unknown){
  if(!writable(a))fail(403,'budget_forbidden');
  const c=command.parse(input);
  if((c.action==='approve'||c.action==='return')&&a.appRole!=='owner')fail(403,'budget_approval_forbidden');
  await a.validate(db);
  const w=a.workspaceId,hash=await digest(c);
  const fence=membershipFence(a);
  async function receipt(){
    const saved=await stmt(db,`SELECT plan_id AS id,version,request_hash AS hash,status FROM lg_core_budget_versions
      WHERE workspace_id=? AND actor_id=? AND request_id=? AND ${fence.sql}`,w,a.userId,c.requestId,...fence.values)
      .first<{id:string;version:number;hash:string;status:BudgetStatus}>();
    if(saved&&saved.hash!==hash)fail(409,'budget_request_conflict');
    return saved?{id:saved.id,version:saved.version,status:saved.status}:null;
  }
  const previous=await receipt();
  if(previous){await a.validate(db);return {...previous,replayed:true};}
  const id=c.action==='create'?crypto.randomUUID():c.id;
  const version=c.action==='create'?0:c.version;
  const current=c.action==='create'?null:await lookupVersion(db,w,id,version);
  if(c.action!=='create'&&!current)fail(404,'budget_unavailable');
  const status=statusFor(c.action,current?.status);
  const v='values' in c?c.values:current!;
  if(id===operatingPlanId&&(v.projectId||v.sourceId||v.nodeId&&v.nodeId!=='core'))fail(422,'budget_scope');
  if(c.action==='submit'||c.action==='approve')requireComplete(v);
  const stamp=new Date().toISOString();
  const bound=[crypto.randomUUID(),w,id,version+1,v.title,status,c.action,v.nodeId,v.projectId,v.sourceId,
    v.startDate,v.endDate,v.currency,v.revenue,v.media,v.expense,v.accrued,v.assumptions,'note' in c?c.note:'',
    a.userId,a.appRole,c.requestId,hash,stamp];
  const result=await stmt(db,`INSERT OR IGNORE INTO lg_core_budget_versions(${cols})
    SELECT ${bound.map(()=>'?').join(',')} WHERE ${fence.sql}
    AND (SELECT COALESCE(max(version),0) FROM lg_core_budget_versions WHERE workspace_id=? AND plan_id=?)=?
    AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_projects WHERE workspace_id=? AND id=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_sources WHERE workspace_id=? AND project_id=? AND id=?))`,
    ...bound,...fence.values,w,id,version,v.nodeId,w,v.nodeId,v.projectId,w,v.projectId,v.sourceId,w,v.projectId,v.sourceId).run();
  await a.validate(db);
  const saved=await receipt();
  if(!saved)return fail(409,'budget_conflict');
  return {...saved,replayed:result.meta.changes===0};
}

async function comparison(db:D1Database,a:Actor,v:BudgetVersion):Promise<BudgetDesk['actual']>{
  const now=new Date().toISOString().slice(0,10);
  if (!v.startDate||!v.endDate||!v.currency||v.startDate>now)return null;
  const through=v.endDate<now?v.endDate:now;
  const params=new URLSearchParams({from:v.startDate,to:through});
  if(v.nodeId)params.set('nodeId',v.nodeId);
  if(v.projectId)params.set('projectId',v.projectId);
  if(v.sourceId)params.set('sourceId',v.sourceId);
  const report=await readFinanceReport(db,a,params);
  const sum=report.totals.find(t=>t.currency===v.currency);
  const projectSpend=v.sourceId?await stmt(db,`SELECT 1 AS present FROM lg_spend WHERE workspace_id=? AND project_id=?
    AND source_id IS NULL AND currency=? AND date(occurred_at) BETWEEN ? AND ? LIMIT 1`,a.workspaceId,v.projectId,v.currency,v.startDate,through).first():null;
  // Project-level spend cannot be divided among sources. Preserve that missing allocation.
  const unallocatedMedia=!!projectSpend;
  const hasActivity=!!sum&&targetFields.some(k=>sum[k]!==0);
  return {through,unallocatedMedia,resultMinor:hasActivity&&!unallocatedMedia?sum!.result:null,values:{revenue:sum?.revenue||null,media:unallocatedMedia?null:sum?.media||null,
    expense:sum?.expense||null,accrued:sum?.accrued||null}};
}

export async function readBudgetDesk(db:D1Database,a:Actor,input:unknown={}):Promise<BudgetDesk>{
  checkRead(a);await a.validate(db);
  const p=options.parse(input);
  const w=a.workspaceId,fence=membershipFence(a),size=20;
  const result=await db.batch([
    stmt(db,`SELECT v.plan_id AS planId,v.title,v.version,v.status,v.currency,v.start_date AS startDate,v.end_date AS endDate
      FROM lg_core_budget_versions v WHERE v.workspace_id=? AND NOT EXISTS(SELECT 1 FROM lg_core_budget_versions newer
        WHERE newer.workspace_id=v.workspace_id AND newer.plan_id=v.plan_id AND newer.version>v.version)
      ORDER BY (v.plan_id=?) DESC,v.created_at DESC,v.plan_id LIMIT ? OFFSET ?`,w,operatingPlanId,size+1,(p.page-1)*size),
    stmt(db,'SELECT id,title FROM lg_core_nodes WHERE workspace_id=? ORDER BY title,id',w),
    stmt(db,'SELECT id,name FROM lg_projects WHERE workspace_id=? ORDER BY name,id',w),
    stmt(db,'SELECT id,name,project_id AS projectId FROM lg_sources WHERE workspace_id=? ORDER BY name,id',w),
    stmt(db,'SELECT 1 AS allowed WHERE '+fence.sql,...fence.values),
  ]);
  if(!result[4].results.length)fail(403,'budget_forbidden');
  const plans=(result[0].results as BudgetDesk['plans']).slice(0,size);
  const id=p.id??plans[0]?.planId;
  const [selected,info,history]=id?await Promise.all([
    lookupVersion(db,w,id,p.version),
    stmt(db,`SELECT max(version) AS latestVersion,max(CASE WHEN status='approved' THEN version END) AS approvedVersion
      FROM lg_core_budget_versions WHERE workspace_id=? AND plan_id=?`,w,id).first<{latestVersion:number|null;approvedVersion:number|null}>(),
    stmt(db,`SELECT v.action,v.status,v.version,v.actor_role AS actorRole,
      COALESCE((SELECT m.name FROM lg_members m WHERE m.workspace_id=v.workspace_id AND m.user_id=v.actor_id),v.actor_role) AS actorLabel,
      v.created_at AS createdAt,v.decision_note AS decisionNote FROM lg_core_budget_versions v WHERE v.workspace_id=? AND v.plan_id=?
      ORDER BY v.version DESC LIMIT ? OFFSET ?`,w,id,size+1,(p.historyPage-1)*size).all<BudgetDesk['history'][number]>(),
  ]):[null,null,null];
  if(id&&!selected)fail(404,'budget_unavailable');
  const actual=selected?await comparison(db,a,selected):null;
  await a.validate(db);
  return {plans,page:p.page,hasNext:result[0].results.length>size,selected,latestVersion:info?.latestVersion??null,
    approvedVersion:info?.approvedVersion??null,history:history?.results.slice(0,size)??[],historyPage:p.historyPage,
    moreHistory:(history?.results.length??0)>size,actual,nodes:result[1].results as BudgetDesk['nodes'],projects:result[2].results as BudgetDesk['projects'],
    sources:result[3].results as BudgetDesk['sources'],canDraft:writable(a),canApprove:a.appRole==='owner'};
}
export async function handleCoreBudgetRequest(request:Request,db:D1Database,a:Actor){
  const url=new URL(request.url);
  if(url.pathname!=='/api/core/budget')return null;
  checkRead(a);
  try{
    if(request.method==='GET')return Response.json(await readBudgetDesk(db,a,Object.fromEntries(url.searchParams)));
    if(request.method==='POST'){
      const res=await mutateBudget(db,a,await request.json());
      return Response.json(res,{status:res.replayed?200:201});
    }
    return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
  }catch(err){
    if(err instanceof z.ZodError||err instanceof SyntaxError)fail(422,'budget_invalid');
    throw err;
  }
}
