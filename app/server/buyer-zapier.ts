import type { ResolvedSiteActor } from './accounts.ts';
import { membershipFence } from './accounts.ts';
import { buyerReportScope, buyerSources, resolveBuyerCabinet, type BuyerCabinet } from './buyer-cabinets.ts';
import { facebookFormName, facebookReviewForms } from './meta-lead-forms.ts';
import { privateHeaders } from './identity.ts';
import { changeInput, conflict, failZap, linkAccess, reviewInput, selectedCabinet, sourceKeyActive, unavailable } from './zapier-access.ts';
import { makeZapCode } from './zapier-template.ts';
import { expectedFormId, preset } from './buyer-zap-code.ts';
import { zapPath, type ZapCheck, type ZapReview, type ZapSource } from '../lib/buyer-zapier.ts';

type Source = {id:string;projectId:string;project:string;name:string;formId:string|null;sourceId:string;subid:string|null};
type Link = Omit<ZapCheck,'settings'|'receipt'|'active'> & {settings:string;projectId:string;intakeId:string;
  receivedAt:string|null;receiptId:string|null;fields:string|null;active:number};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:privateHeaders});
const denied=()=>failZap(403,'zap_forbidden','This feature is only available in your own buyer workspace.');
const inputError=()=>failZap(422,'zap_input','Check the Zap ID, form, source and field names.');
const read=(r:Request)=>r.json().catch(()=>null);
const privateColumns=`z.id,z.title,z.revision,z.config,z.zap_id AS zapId,z.form_id AS formId,z.source_id AS sourceId,
  z.project_id AS projectId,z.intake_id AS intakeId,z.subid AS buyer,p.name AS project,s.name AS source,
  z.settings_json AS settings,z.approval,z.receipt_id AS receiptId,z.received_at AS receivedAt,
  z.fields_json AS fields,z.last_live_at AS lastLiveAt,${sourceKeyActive} AS active`;
const joinLinks=`FROM lg_buyer_zap_checks z
 JOIN lg_projects p ON p.workspace_id=z.workspace_id AND p.id=z.project_id
 JOIN lg_sources s ON s.workspace_id=z.workspace_id AND s.id=z.intake_id AND s.project_id=p.id`;

export function zapEndpoint(env:{LEADGEN_CUSTOM_ORIGIN?:string;LEADGEN_SITE_ORIGIN?:string}){
  // Never send an editor's private Input Data to an origin from request headers.
  for(const name of [env.LEADGEN_CUSTOM_ORIGIN,env.LEADGEN_SITE_ORIGIN]){
    if(!name)continue;
    try{
      const url=new URL(name);
      if(url.protocol==='https:' && url.origin===name)return url.origin+zapPath;
    }catch{ /* A misconfigured domain must not become a copyable endpoint. */ }
  }
  return null;
}
async function choices(db:D1Database,buyer:BuyerCabinet){
  const report=buyerReportScope(buyer);
  const {results}=await db.prepare(`${report.sql}
    SELECT DISTINCT a.id,a.projectId,a.project,a.name,r.sourceId,r.formId,r.subid
    FROM authorized a JOIN report_sources r ON r.workspaceId=a.workspaceId AND r.reportSourceId=a.id AND r.projectId=a.projectId
    WHERE a.active=1 ORDER BY a.project,a.name,r.formId`).bind(...report.values).all<Source>();
  // A read-only report grant never implies permission to register a different buyer's Zaps.
  const dan=buyer.workspaceId==='leadgen-sites-v1'&&buyer.channel==='meta'&&buyer.membershipId==='00000000-0000-4000-8000-68215698d875';
  return results.filter(r=>!r.formId||(dan&&r.subid==='the channel lead'));
}
function targets(grants:Source[]){
  const result=new Map<string,ZapSource>();
  for(const row of grants) {
    if(!result.has(row.id))result.set(row.id,{id:row.id,project:row.project,name:row.name,forms:[]});
    const form=row.formId&&facebookReviewForms.find(f=>f.id===row.formId && f.projectId===row.projectId && f.sourceId===row.sourceId);
    if(form&&row.subid==='the channel lead'){
      const source=result.get(row.id)!;
      if(!source.forms.some(f=>f.id===form.id))source.forms.push(preset(form.id,facebookFormName(form.id)!));
    }
  }
  for(const source of result.values())source.forms.sort((a,b)=>(b.zapId??'').localeCompare(a.zapId??''));
  return [...result.values()];
}

async function audit(db:D1Database,actor:ResolvedSiteActor,write:D1PreparedStatement,id:string,action:string,info:object){
  await actor.validate(db);
  const [result]=await db.batch([write,db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
    SELECT ?,?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),actor.workspaceId,actor.userId,
      'buyer_zap.'+action,id,JSON.stringify(info),new Date().toISOString())]);
  if(!result.meta.changes)conflict();
  await actor.validate(db);
}
function decoded(row:Link):ZapCheck{
  return {id:row.id,sourceId:row.sourceId,formId:row.formId,project:row.project,source:row.source,
    buyer:row.buyer,active:!!row.active,revision:row.revision,config:row.config,approval:row.approval,
    title:row.title,zapId:row.zapId,settings:JSON.parse(row.settings),lastLiveAt:row.lastLiveAt,
    receipt:row.receiptId&&row.receivedAt&&row.fields
      ?{id:row.receiptId,receivedAt:row.receivedAt,fields:JSON.parse(row.fields)}:null};
}
export async function buyerZaps(request:Request,db:D1Database,actor:ResolvedSiteActor,endpoint:string|null) {
  const params=new URL(request.url).searchParams;
  if(!['affiliate','buying_head'].includes(actor.appRole)||!actor.membershipId||actor.mobileGrant||
    params.has('buyerId')||Array.from(params.keys()).some(k=>k!=='channel'&&k!=='code'))return denied();
  const buyer=await resolveBuyerCabinet(request,db,actor);
  if(buyer.channel&&buyer.channel!=='meta')return denied();
  const key=[buyer.workspaceId,buyer.membershipId,selectedCabinet(buyer.channel)];
  const scope=`z.workspace_id=? AND z.member_id=? AND z.cabinet=? AND ${buyer.fence.sql} AND ${linkAccess}`;
  const args=[...key,...buyer.fence.values];
  if(request.method==='GET'){
    if(params.has('code')){
      if(params.getAll('code').length!==1)return inputError();
      const row=await db.prepare(`SELECT ${privateColumns} ${joinLinks} WHERE z.id=? AND ${scope}`)
        .bind(params.get('code'),...args).first<Link>();
      if(!row)return unavailable();
      if(!endpoint)return failZap(503,'zap_endpoint','The CRM intake address is not configured.');
      await actor.validate(db);
      return json({version:row.config,code:makeZapCode(endpoint,{...row,settings:JSON.parse(row.settings)})});
    }
    const grants=await choices(db,buyer);
    const {results}=await db.prepare(`SELECT ${privateColumns} ${joinLinks} WHERE ${scope} ORDER BY z.updated_at DESC,z.id`)
      .bind(...args).all<Link>();
    await actor.validate(db);
    return json({sources:targets(grants),checks:results.map(decoded),endpoint});
  }
  if(request.method!=='POST')return json({code:'zap_method'},405);
  const parsed=changeInput.safeParse(await read(request));
  if(!parsed.success||params.has('code'))return inputError();
  const change=parsed.data;
  if(change.action==='connect'){
    const {title,sourceId,formId,zapId,settings}=change.draft;
    const grants=await choices(db,buyer);
    const expected=expectedFormId(zapId);
    if(expected&&expected!==formId)return failZap(422,'zap_mismatch','This Zap is linked to a different form. Pick the matching Zap or enter your new Zap ID.');
    const direct=grants.find(g=>g.id===sourceId&&!g.formId&&g.id===g.sourceId);
    if(!direct)return denied();
    const known=facebookReviewForms.find(f=>f.id===formId);
    const mapping=known&&grants.find(g=>g.id===sourceId&&g.formId===formId&&g.sourceId===known.sourceId&&
      g.projectId===known.projectId&&g.subid==='the channel lead');
    if(known&&!mapping)return failZap(422,'zap_source','This form is not assigned to that source.');
    const source=buyerSources(buyer);
    const id=crypto.randomUUID(),intakeId=mapping?.sourceId??sourceId;
    const subid=mapping?.subid??(grants.some(g=>g.id===sourceId&&g.subid==='the channel lead')?'the channel lead':buyer.membershipId);
    const write=db.prepare(`INSERT INTO lg_buyer_zap_checks(id,workspace_id,member_id,cabinet,source_id,project_id,
      intake_id,subid,zap_id,form_id,title,settings_json,updated_at,approval)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM (${source.sql}) WHERE id=? AND projectId=? AND active=1)
      AND (SELECT count(*) FROM lg_buyer_zap_checks WHERE workspace_id=? AND member_id=? AND cabinet=?)<50
      ON CONFLICT DO NOTHING`).bind(id,...key,sourceId,direct.projectId,intakeId,subid,zapId,formId,title,
        JSON.stringify(settings),new Date().toISOString(),mapping?'registered':'pending',...source.values,sourceId,direct.projectId,...key);
    await audit(db,actor,write,id,'connect',{formId,sourceId,zapId});
    return json({id},201);
  }
  const where=`z.id=? AND z.revision=? AND ${scope}`;
  const values=[change.id,change.revision,...args];
  const set='UPDATE lg_buyer_zap_checks AS z SET ';
  const write=change.action==='clear'
    ?db.prepare(set+`receipt_id=NULL,received_at=NULL,fields_json=NULL,revision=revision+1 WHERE ${where} AND z.receipt_id=?`).bind(...values,change.receiptId)
    :change.action==='edit'
    ?db.prepare(set+`title=?,settings_json=?,updated_at=?,config=config+1,revision=revision+1,
      receipt_id=NULL,received_at=NULL,fields_json=NULL WHERE ${where}`).bind(change.title,JSON.stringify(change.settings),new Date().toISOString(),...values)
    :db.prepare(`DELETE FROM lg_buyer_zap_checks AS z WHERE ${where}`).bind(...values);
  await audit(db,actor,write,change.id,change.action,{previous:change.revision});
  return json({id:change.id});
}

// Approval affects a single new form. It never gives a buyer a new source or changes a registered route.
export async function reviewZaps(request:Request,db:D1Database,actor:ResolvedSiteActor){
  if(actor.role!=='admin'||!['owner','admin'].includes(actor.appRole)||actor.mobileGrant)return denied();
  await actor.validate(db);
  const fence=membershipFence(actor);
  const scope=`z.workspace_id=? AND z.intake_id=z.source_id AND z.approval<>'registered' AND ${fence.sql} AND ${linkAccess}`;
  const args=[actor.workspaceId,...fence.values];
  if(request.method==='GET'){
    const {results}=await db.prepare(`SELECT z.id,z.title,z.revision,z.approval,z.form_id AS formId,z.zap_id AS zapId,
      z.settings_json AS settings,z.received_at AS receivedAt,z.reviewed_at AS reviewedAt,p.name AS project,
      s.name AS source,m.name AS member,${sourceKeyActive} AS active ${joinLinks}
      JOIN lg_members m ON m.workspace_id=z.workspace_id AND m.id=z.member_id
      WHERE ${scope} ORDER BY z.approval='pending' DESC,z.updated_at DESC`).bind(...args).all<Omit<ZapReview,'settings'|'active'>&{settings:string;active:number}>();
    await actor.validate(db);
    return json({items:results.map(r=>({...r,active:!!r.active,settings:JSON.parse(r.settings)}))});
  }
  if(request.method!=='POST')return json({code:'zap_method'},405);
  const parsed=reviewInput.safeParse(await read(request));
  if(!parsed.success)return inputError();
  const {id,revision,action}=parsed.data;
  const approve=action==='approve';
  const guard=approve?`z.approval IN ('pending','paused') AND ${sourceKeyActive}
    AND NOT EXISTS(SELECT 1 FROM lg_buyer_zap_checks d WHERE d.workspace_id=z.workspace_id
      AND d.form_id=z.form_id AND d.approval IN ('registered','approved') AND d.id<>z.id)
    AND z.form_id NOT IN (SELECT value FROM json_each(?))`:"z.approval='approved'";
  const write=db.prepare(`UPDATE lg_buyer_zap_checks AS z SET approval=?,reviewer=?,reviewed_at=?,
    revision=revision+1 WHERE z.id=? AND z.revision=? AND ${scope} AND ${guard}`)
    .bind(approve?'approved':'paused',actor.userId,new Date().toISOString(),id,revision,...args,
      ...(approve?[JSON.stringify(facebookReviewForms.map(f=>f.id))]:[]));
  await audit(db,actor,write,id,action,{previous:revision});
  return json({id});
}
