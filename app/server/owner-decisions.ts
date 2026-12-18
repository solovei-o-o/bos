import { z } from 'zod';
import { membershipFence, createMember, updateMember, handleAccountRequest, type AccountEnvironment, type ResolvedSiteActor } from './accounts.ts';
import { posting, handleCoreFinanceRequest } from './core-finance.ts';
import { calendarPosting } from './payment-calendar.ts';
import { handlePublishing } from './core-publishing.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

type Actor=ResolvedSiteActor;
export type DecisionEnvironment=AccountEnvironment & { LEADGEN_OWNER_DECISIONS_KEY?:string; LEADGEN_PUBLIC_INTAKE_URL?:string };
const uuid=z.guid(), revision=z.number().int().positive();
const spec={
  invite:createMember, change_access:updateMember.extend({memberId:uuid}).strict(), book:z.union([posting,calendarPosting]),
  publish_page:z.object({id:uuid,revision}).strict(), withdraw_page:z.object({id:uuid,revision}).strict(),
};
export const decisionKinds=['invite','change_access','book','publish_page','withdraw_page'] as const;
type Kind=typeof decisionKinds[number];
const requestSpec=z.object({id:uuid,kind:z.enum(decisionKinds),values:z.record(z.string(), z.unknown())}).strict();
type Row={id:string;kind:Kind;state:string;digest:string;sealed:string|null;expires_at:string;updated_at:string};
type Fields=Record<string,unknown>;
const refusal=(status:number,code:string,text:string)=>new RequestDenied(status,code,text);
const unavailable=()=>refusal(404,'decision_missing','This decision is unavailable.');
export function requireOwner(a:Actor){if(a.appRole!=='owner'||a.role!=='admin')throw refusal(403,'decision_owner','Only the current workspace owner can do this.');}
const encoder=new TextEncoder();
function encode(bytes:Uint8Array){return btoa(Array.from(bytes,n=>String.fromCharCode(n)).join(''));}
function decode(s:string){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function sorted(v:unknown):unknown{
  if(Array.isArray(v))return v.map(sorted);
  return v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,value])=>[k,sorted(value)])):v;
}
async function keyMaterial(env:DecisionEnvironment){
  const s=env.LEADGEN_OWNER_DECISIONS_KEY;
  if(!s||!/^[0-9a-f]{64}$/i.test(s))throw refusal(503,'decision_key','Owner decision storage is not configured.');
  return crypto.subtle.importKey('raw',Uint8Array.from(s.match(/../g)!,p=>parseInt(p,16)),'HKDF',false,['deriveKey']);
}
async function cryptoKey(env:DecisionEnvironment,usage:'seal'|'receipt'='seal'){
  const params={name:'HKDF',hash:'SHA-256',salt:encoder.encode('crm-owner-decisions/v1'),info:encoder.encode(usage)};
  const key=await keyMaterial(env);
  return usage==='seal'?crypto.subtle.deriveKey(params,key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']):crypto.subtle.deriveKey(params,key,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
}
function context(a:Actor,id:string,kind:Kind,expires:string){return encoder.encode(JSON.stringify([a.workspaceId,a.userId,id,kind,expires]));}
function state(r:Pick<Row,'state'|'updated_at'|'expires_at'>){
  if(r.state==='processing'&&Date.now()-Date.parse(r.updated_at)>120_000)return 'unconfirmed';
  return r.state==='pending'&&Date.parse(r.expires_at)<=Date.now()?'expired':r.state;}
function receipt(r:Row,env:DecisionEnvironment){
  const reviewPath='/core?tab=chat&decision='+r.id,origin=env.LEADGEN_CUSTOM_ORIGIN||env.LEADGEN_SITE_ORIGIN;
  const reviewUrl=origin?new URL(reviewPath,origin).href:undefined;
  return {id:r.id,kind:r.kind,state:state(r),expiresAt:r.expires_at,updatedAt:r.updated_at,reviewPath,reviewUrl};}
async function get(db:D1Database,a:Actor,id:string){
  const row=await db.prepare('SELECT id,kind,state,digest,sealed,expires_at,updated_at FROM lg_core_owner_decisions WHERE workspace_id=? AND owner_id=? AND id=?').bind(a.workspaceId,a.userId,id).first<Row>();
  if(!row)throw unavailable();return row;
}
async function openValues(r:Row,a:Actor,env:DecisionEnvironment):Promise<Fields>{
  const key=await cryptoKey(env);
  try{
    const [iv,data]=r.sealed!.split('.');
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:context(a,r.id,r.kind,r.expires_at)},key,decode(data));
    return spec[r.kind].parse(JSON.parse(new TextDecoder().decode(bytes))) as Fields;
  }catch{throw refusal(409,'decision_changed','The proposal cannot be opened. Prepare a fresh proposal.');}
}
async function operationEvidence(db:D1Database,a:Actor,kind:Kind,v:Fields):Promise<Fields>{
  if(kind==='publish_page'||kind==='withdraw_page'){
    const row=await db.prepare('SELECT slug,revision,draft,live FROM lg_core_pages WHERE workspace_id=? AND id=?').bind(a.workspaceId,v.id).first<{slug:string;revision:number;draft:string;live:string|null}>();
    if(!row||row.revision!==v.revision)throw refusal(409,'decision_changed','The page has changed. Read its current revision.');
    const page=JSON.parse((kind==='withdraw_page'?row.live:null)||row.draft);
    return {slug:row.slug,title:page.title,body:page.body};
  }
  if(kind==='change_access'){
    const row=await db.prepare('SELECT email,app_role AS previousRole,revision FROM lg_members WHERE workspace_id=? AND id=?').bind(a.workspaceId,v.memberId).first<{email:string;previousRole:string;revision:number}>();
    if(!row||row.revision!==v.revision)throw refusal(409,'decision_changed','The member has changed. Read their current revision.');
    return {email:row.email,previousRole:row.previousRole};
  }
  if(kind==='book' && (v.action==='record'||v.action==='void')){
    const payment=await db.prepare(`SELECT p.revision version,p.title paymentTitle,p.node_id nodeId,p.state,p.amount_minor amountMinor,p.currency,
      e.reference originalReference,e.booked_on originalBookingDate FROM lg_core_payment_versions p
      LEFT JOIN lg_core_finance_entries e ON e.workspace_id=p.workspace_id AND e.id=p.entry_id
      WHERE p.workspace_id=? AND p.plan_id=? ORDER BY p.revision DESC LIMIT 1`).bind(a.workspaceId,v.id).first<Fields>();
    if(!payment||payment.version!==v.version||payment.state!==(v.action==='record'?'planned':'recorded'))throw refusal(409,'decision_changed','Check the latest payment revision.');
    return payment;
  }
  if(kind==='book'&&v.kind==='settlement'){
    const row=await db.prepare("SELECT amount_minor AS amountMinor,currency,project_id AS projectId,source_id AS sourceId,reference AS accrualReference FROM lg_core_finance_entries WHERE workspace_id=? AND id=? AND kind='accrual'").bind(a.workspaceId,v.accrualId).first<Fields>();
    if(!row)throw unavailable();return row;
  }
  return {};
}
async function evidence(db:D1Database,a:Actor,kind:Kind,v:Fields):Promise<Fields>{
  const info=await operationEvidence(db,a,kind,v);
  const all={...v,...info};
  if(Array.isArray(all.projectIds)&&all.projectIds.length){
    const names=await db.prepare('SELECT name FROM lg_projects WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?)) ORDER BY name').bind(a.workspaceId,JSON.stringify(all.projectIds)).all<{name:string}>();
    if(names.results.length!==all.projectIds.length)throw unavailable();
    info.projectNames=names.results.map(p=>p.name);
  }
  if(kind==='book'){
    for(const [field,table,col,out] of [['projectId','lg_projects','name','projectName'],['sourceId','lg_sources','name','sourceName'],['nodeId','lg_core_nodes','title','nodeName']]){
      if(typeof all[field]!=='string')continue;
      const adChannel=field==='nodeId'&&(all.kind==='ad_credit'||all.kind==='ad_debit');
      const where=adChannel?" AND parent_id='media'":'';
      const row=await db.prepare('SELECT '+col+' AS label FROM '+table+' WHERE workspace_id=? AND id=?'+where).bind(a.workspaceId,all[field]).first<{label:string}>();
      if(!row)throw unavailable();info[out]=row.label;
    }
  }
  return info;
}
export async function prepareDecision(env:DecisionEnvironment,a:Actor,raw:unknown){
  requireOwner(a);const db=env.DB!;await a.validate(db);
  const p=requestSpec.parse(raw),value=spec[p.kind].parse(p.values) as Fields;
  const payload=JSON.stringify(sorted(value));
  const digest=encode(new Uint8Array(await crypto.subtle.sign('HMAC',await cryptoKey(env,'receipt'),encoder.encode(JSON.stringify([a.workspaceId,a.userId,p.id,p.kind,payload])))));
  const at=new Date().toISOString(),expires=new Date(Date.now()+15*60_000).toISOString();
  const prior=await db.prepare('SELECT id,kind,state,digest,sealed,expires_at,updated_at FROM lg_core_owner_decisions WHERE workspace_id=? AND owner_id=? AND id=?').bind(a.workspaceId,a.userId,p.id).first<Row>();
  if(!prior){
    await evidence(db,a,p.kind,value);
    const iv=crypto.getRandomValues(new Uint8Array(12));const key=await cryptoKey(env);
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context(a,p.id,p.kind,expires)},key,encoder.encode(payload));
    await a.validate(db);
    await db.batch([
      db.prepare("UPDATE lg_core_owner_decisions SET sealed=NULL,state='expired' WHERE workspace_id=? AND owner_id=? AND state='pending' AND expires_at<=?").bind(a.workspaceId,a.userId,at),
      db.prepare("INSERT INTO lg_core_owner_decisions(workspace_id,owner_id,id,kind,state,digest,sealed,expires_at,updated_at) VALUES(?,?,?,?,'pending',?,?,?,?) ON CONFLICT DO NOTHING").bind(a.workspaceId,a.userId,p.id,p.kind,digest,encode(iv)+'.'+encode(new Uint8Array(data)),expires,at),
    ]);
  }
  const row=prior||await get(db,a,p.id);
  if(row.kind!==p.kind||row.digest!==digest)throw refusal(409,'decision_receipt_changed','The request ID belongs to a different proposal.');
  await a.validate(db);return receipt(row,env);
}
export async function decisionStatus(env:DecisionEnvironment,a:Actor,raw:unknown){
  requireOwner(a);const {id}=z.object({id:uuid}).strict().parse(raw);await a.validate(env.DB!);
  const row=await get(env.DB!,a,id);await a.validate(env.DB!);return receipt(row,env);
}
async function executeDecision(db:D1Database,a:Actor,env:DecisionEnvironment,row:Row,values:Fields){
  const make=(path:string,method:string,body:Fields)=>new Request('https://crm.internal/api/'+path,{method,body:JSON.stringify(body),headers:{'Content-Type':'application/json'}});
  let result:Response|null;
  if(row.kind==='invite')result=await handleAccountRequest(make('leadgen/access/members','POST',values),env,a);
  else if(row.kind==='change_access'){
    const {memberId,...body}=values;
    result=await handleAccountRequest(make('leadgen/access/members/'+memberId,'PUT',body),env,a);
  }else if(row.kind==='book')result=await handleCoreFinanceRequest(make(values.action==='record'||values.action==='void'?'core/finance/calendar':'core/finance','POST',values),db,a);
  else result=await handlePublishing(make('core/publishing','POST',{...values,action:row.kind==='publish_page'?'publish':'unpublish'}),db,a,env.LEADGEN_PUBLIC_INTAKE_URL);
  if(!result?.ok)throw refusal(result?.status??503,'decision_apply','The module could not confirm this operation.');
}
async function ownerDecisionResponse(req:Request,env:DecisionEnvironment,a:Actor){
  const u=new URL(req.url);if(u.pathname!=='/api/core/owner-decision')return null;
  requireOwner(a);const db=env.DB!;await a.validate(db);
  if(req.method==='GET'){
    const {id}=z.object({id:uuid}).strict().parse(Object.fromEntries(u.searchParams));
    const r=await get(db,a,id),res=receipt(r,env);
    if(res.state!=='pending')return Response.json(res,{headers:privateHeaders});
    const items=await openValues(r,a,env);const extra=await evidence(db,a,r.kind,items);
    await a.validate(db);return Response.json({...res,values:{...items,...extra}},{headers:privateHeaders});
  }
  if(req.method!=='POST')throw refusal(405,'decision_method','Use GET or POST.');
  const p=z.object({id:uuid,choice:z.enum(['approve','decline'])}).strict().parse(await req.json());
  const r=await get(db,a,p.id);
  if(state(r)!=='pending')return Response.json(receipt(r,env),{headers:privateHeaders});
  let values:Fields={};
  if(p.choice==='approve'){values=await openValues(r,a,env);await evidence(db,a,r.kind,values);}
  const now=new Date().toISOString();
  await a.validate(db);
  const fence=membershipFence(a);
  const claimed=await db.prepare("UPDATE lg_core_owner_decisions SET state=?,sealed=NULL,updated_at=? WHERE workspace_id=? AND owner_id=? AND id=? AND state='pending' AND expires_at>? AND "+fence.sql).bind(p.choice==='approve'?'processing':'declined',now,a.workspaceId,a.userId,p.id,now,...fence.values).run();
  if(claimed.meta.changes&&p.choice==='approve'){
    let end='applied';
    try{await executeDecision(db,a,env,r,values);}
    catch(e){end=(e instanceof RequestDenied&&e.status<500)||e instanceof z.ZodError?'failed':'unconfirmed';}
    await db.prepare("UPDATE lg_core_owner_decisions SET state=?,updated_at=? WHERE workspace_id=? AND owner_id=? AND id=? AND state='processing'").bind(end,new Date().toISOString(),a.workspaceId,a.userId,p.id).run();
  }
  await a.validate(db);return Response.json(receipt(await get(db,a,p.id),env),{headers:privateHeaders});
}


export async function handleOwnerDecision(req:Request,env:DecisionEnvironment,a:Actor){
  try{return await ownerDecisionResponse(req,env,a);}
  catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)throw refusal(422,'decision_input','Check the proposal ID and choice.');throw e;}
}

// The index exposes no proposal values. Review still uses the signed-in
// owner's decryption key, fresh evidence and the existing decision handler.
export async function ownerQueue(db:D1Database,a:Actor){
  requireOwner(a)
  const rows=await db.prepare(`SELECT id,kind,state,expires_at,updated_at
    FROM lg_core_owner_decisions WHERE workspace_id=? AND owner_id=?
    ORDER BY (state='pending' AND expires_at>?) DESC,updated_at DESC,id LIMIT 30`)
    .bind(a.workspaceId,a.userId,new Date().toISOString()).all<Pick<Row,'id'|'kind'|'state'|'expires_at'|'updated_at'>>()
  await a.validate(db)
  return rows.results.map(r=>({id:r.id,kind:r.kind,state:state(r),updated:r.updated_at,expires:r.expires_at}))
}
