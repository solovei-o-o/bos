import {bookingWrites,bookedTime} from './sale-booking.ts';
import {leadDeskInfo,numberNewCustomer} from './desk-outcomes.ts';
import {handleSold} from './sales-close.ts';
import {deskSearch} from './desk-search.ts';
import {attributeCampaignLead,confirmCampaignLead,markCampaignCoverage} from './campaign-performance.ts';
import {confirmGarageBrowser, garageBrowserIntake, type GarageBrowserGrant, confirmGarageConversions, garageConversionIntake, withdrawGarageConversions, type GarageIntakeCampaign} from './garage-conversion-intake.ts';
import {garageQualificationIsComplete, garageQualificationKey, isGarageProject, savedGarageRequest, type GarageEmergencyRequest} from '../lib/garage-visit.ts';
import {garageCampaignJoins} from './garage-campaigns.ts';
import { offsetDateTime } from './date-time.ts';
import { buildReport } from './lead-report.ts';
import {manualContactAllowed,manualContactSql} from './manual-contact.ts';
import {facebookReviewForms} from './meta-lead-forms.ts';
import {facebookQuestionnaire,type FacebookQuestionnaire} from './facebook-questionnaire.ts';
import {containsLeadContact} from './shared-lead-comments.ts';
import {commentAudiences} from '../lib/lead-comments.ts';
import {phoneAvailability,type SipEnvironment} from './lead-phone.ts';
import {buyerAssignment,salesResult,salesRouting} from './sales-workflow.ts';
import { z } from 'zod';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { membershipFence } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import {aduAppointmentKey, aduAppointmentStart, aduPartnerDesk} from '../lib/adu-partner.ts';
import {previewAduPartner, sendAduPartner} from './adu-partner-handoff.ts';
import {leadTelnyxHistory} from './garage-call-history.ts';
import {garagePhoneDesk} from './garage-phone-routing.ts';

type AuthorizedForm={id:string;sourceId:string;projectId:string;questionnaire:boolean};
export type SourceIntakeGrant = { sourceId: string; keyHash: string; revision: number;
 managed?:{form:AuthorizedForm;guard:{sql:string;values:Param[]}} } | {sourceId:string; pageId:string; edition:number; requiresConfirmation:boolean; questionnaire?:FacebookQuestionnaire; staffGrant?:{sql:string;values:Param[]}; issueDescription?:string; garageVisit?:GarageEmergencyRequest; campaign?:GarageIntakeCampaign; browser?:GarageBrowserGrant; attribution?:Partial<Record<"utm_source"|"utm_medium"|"utm_campaign"|"utm_content"|"utm_term"|"subid",string>>};
export type LeadgenActor={workspaceId:string;userId:string;role:'admin'|'tech'|'operator'|'team'|'client'|'sales_head'|'worker'|'affiliate_manager'|'affiliate'|'finance'|'supervisor'|'integration';appRole?:string;membershipId?:string;membershipRevision?:number;membershipRole?:import('./accounts.ts').ResolvedSiteActor['membershipRole'];scopeId?:string;label?:string;sourceIntake?:SourceIntakeGrant;validate?:(db:D1Database)=>Promise<void>|void};
export type LeadgenEnv=SipEnvironment & {DB:D1Database};
type Row=Record<string,unknown>;
type Param=string|number|null;
export class ApiError extends Error{status:number;code:string;constructor(status:number,code:string,message:string){super(message);this.status=status;this.code=code}}
function fail(status:number,code:string,message:string):never{throw new ApiError(status,code,message)}
const id=z.string().trim().min(1).max(160),short=(n:number)=>z.string().trim().min(1).max(n).refine(s=>[...s].every(c=>c.charCodeAt(0)>=32&&c.charCodeAt(0)!==127)),revision=z.number().int().positive().optional();
const field=z.object({key:z.string().regex(/^[a-z][a-zA-Z0-9_]{0,47}$/).refine(s=>!['__proto__','prototype','constructor',garageQualificationKey,aduAppointmentKey].includes(s)),label:short(120),type:z.enum(['text','number','boolean','select']),required:z.boolean().default(false),options:z.array(short(200)).max(100).optional()}).strict().refine(f=>f.type!=='select'||Boolean(f.options?.length));
const projectInput=z.object({name:short(120),niche:short(80).default('general'),active:z.boolean().default(true),qualificationFields:z.array(field).max(60).default([]),duplicateWindowDays:z.number().int().min(1).max(3650).default(30),revision}).strict().refine(p=>new Set(p.qualificationFields.map(f=>f.key)).size===p.qualificationFields.length);
const teamInput=z.object({name:short(120),active:z.boolean().default(true),revision}).strict();
const zipCodes=z.array(z.string().regex(/^\d{5}$/)).max(10000).default([]);
const sourceInput=z.object({name:short(120),projectId:id,teamId:id,mode:z.enum(['confirmation','direct']).default('confirmation'),zipCodes,active:z.boolean().default(true),formEnabled:z.boolean().default(false),revision}).strict().refine(s=>!s.formEnabled,'Public forms are unavailable in this release.');
const hours=z.object({days:z.array(z.number().int().min(0).max(6)).min(1).max(7),start:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),end:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)}).strict().refine(h=>h.start<h.end);
const clientInput=z.object({name:short(120),projectId:id,zipCodes,dailyCap:z.number().int().min(0).max(100000).default(0),hourlyCap:z.number().int().min(0).max(10000).default(0),timezone:short(80).default('America/Los_Angeles').refine(t=>{try{new Intl.DateTimeFormat('en',{timeZone:t});return true}catch{return false}}),workingHours:hours.default({days:[0,1,2,3,4,5,6],start:'00:00',end:'23:59'}),priority:z.number().int().min(0).max(10000).default(100),active:z.boolean().default(true),revision}).strict();
const intake=z.object({sourceId:id,externalId:id,firstName:short(100),lastName:z.string().trim().max(100).default(''),phone:z.string().trim().max(40),email:z.string().trim().toLowerCase().email().max(254).optional(),zip:z.string().trim().max(16),address:z.string().trim().max(500).default(''),campaign:z.string().trim().max(255).default(''),creative:z.string().trim().max(255).default(''),subid:z.string().trim().max(255).default(''),isTest:z.boolean().default(false),cost:z.number().finite().min(0).max(1000000).optional(),currency:z.string().regex(/^[A-Z]{3}$/).default('USD'),consent:z.object({allowed:z.boolean(),capturedAt:offsetDateTime,textVersion:short(100)}).strict().optional(),measurementConsent:z.literal(false).optional()}).strict();
const inboundLead=intake.pick({externalId:true,firstName:true,lastName:true,phone:true,email:true,address:true,consent:true}).extend({
 projectId:id,zip:z.string().trim().regex(/^(?:\d{5})?$/).default(''),note:z.string().trim().max(2000).default(''),
}).strict();
const qualificationAnswers = z.record(z.string(), z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()]));
const answerRevision = { revision: z.number().int().positive(), projectRevision: z.number().int().positive() };
const garageVisitInput = z.object({ name:short(205), address:short(520), date:short(10), window:short(5) })
  .strict().refine(garageQualificationIsComplete);
const answerPatch = z.union([
  z.object({ answers: qualificationAnswers.refine(answers => Object.keys(answers).length > 0), ...answerRevision }).strict(),
  z.object({ garageVisit: garageVisitInput, draftOnly:z.literal(true).optional(), ...answerRevision }).strict(),
]);
const qualification = z.object({
  status: z.enum(['confirmed','rejected','callback','contacting','no_answer']),
  reason: z.string().trim().min(1).max(250)
    .refine(value=>!/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f]/.test(value))
    .transform(value=>value.replace(/\r\n?/g,'\n')).optional(),
  callbackAt: offsetDateTime.optional(),
});
const qualifyInput = z.union([
  qualification.extend({answers: qualificationAnswers.default({}), revision}).strict(),
  qualification.extend({preserveAnswers: z.literal(true), revision: z.number().int().positive()}).strict(),
  qualification.extend({status:z.literal('confirmed'),answers:qualificationAnswers.default({}),
    garageVisit:garageVisitInput,...answerRevision}).strict(),
]).refine(v => v.status !== 'rejected' || !!v.reason).refine(v => v.status !== 'callback' || !!v.callbackAt);
const callInput=z.object({requestId:id,outcome:z.enum(['attempted','connected','no_answer','busy','failed']),durationSeconds:z.number().int().min(0).max(86400).default(0),note:z.string().trim().max(2000).default(''),occurredAt:offsetDateTime.optional()}).strict();
const feedbackInput=z.object({eventId:id.optional(),requestId:id.optional(),status:z.enum(['contacted','appointment_scheduled','appointment_held','sale','rejected']),reason:short(250).optional(),occurredAt:offsetDateTime.optional(),amount:z.number().finite().min(0).max(1000000000).optional(),currency:z.string().regex(/^[A-Z]{3}$/).optional()}).strict().refine(v=>Boolean(v.eventId||v.requestId)).refine(v=>v.status!=='rejected'||!!v.reason).refine(v=>v.amount===undefined||!!v.currency);
const timestamp=()=>new Date().toISOString(),uuid=()=>crypto.randomUUID();
const json=<T=unknown>(value:unknown,fallback:T):T=>{try{return JSON.parse(String(value)) as T}catch{return fallback}};
const stable=(v:unknown):string=>JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
async function hash(v:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(v))))).map(n=>n.toString(16).padStart(2,'0')).join('')}
const stmt=(db:D1Database,sql:string,args:Param[]=[])=>db.prepare(sql).bind(...args);
async function rows(db:D1Database,sql:string,args:Param[]=[]){const result=await stmt(db,sql,args).all<Row>();return result.results??[]}
async function one(db:D1Database,sql:string,args:Param[]=[]){return await stmt(db,sql,args).first<Row>()}
async function validate(actor:LeadgenActor,db:D1Database){if(!actor||!actor.workspaceId||!actor.userId||!['admin','tech','operator','team','client','sales_head','worker','affiliate_manager','affiliate','integration'].includes(actor.role))fail(401,'authentication_required','Sign in to this workspace.');if(actor.role==='integration'&&!actor.sourceIntake)fail(401,'buyer_key_invalid','Invalid or inactive intake key.');await actor.validate?.(db);if(['team','client'].includes(actor.role)){const table=actor.role==='team'?'lg_teams':'lg_clients';if(!actor.scopeId||!await one(db,`SELECT id FROM ${table} WHERE workspace_id=? AND id=? AND active=1`,[actor.workspaceId,actor.scopeId]))fail(403,'scope_unavailable','This access is no longer active.')}}
function admin(a:LeadgenActor){if(a.role!=='admin')fail(403,'leadgen_admin_required','Administrator access is required.')}
function staff(a:LeadgenActor){if(!['admin','operator','sales_head'].includes(a.role))fail(403,'leadgen_forbidden','Only confirmation staff can do this.')}
const deskManager=(a:LeadgenActor)=>a.role==='operator'&&a.appRole==='manager';
export function leadScope(a:LeadgenActor,alias='l',access:'desk'|'assigned'='desk'):{sql:string;args:Param[]}{
 if(a.role==='tech')return{sql:'0',args:[]};
 if(a.role==='team')return{sql:`${alias}.team_id=?`,args:[a.scopeId??'']};
 if(a.role==='client')return{sql:`EXISTS(SELECT 1 FROM lg_deliveries own WHERE own.workspace_id=${alias}.workspace_id AND own.lead_id=${alias}.id AND own.client_id=?)`,args:[a.scopeId??'']};
 if(a.role==='operator'){
  const fence=membershipFence(a),assigned=access==='assigned'||!deskManager(a);
  return{sql:`EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=${alias}.workspace_id AND g.project_id=${alias}.project_id AND g.user_id=? AND g.active=1)
    ${assigned?`AND (${alias}.operator_id IS NULL OR ${alias}.operator_id=?)`:''} AND ${fence.sql}`,
    args:[a.userId,...(assigned?[a.userId]:[]),...fence.values]};
 }
 if(a.role==='sales_head'){
  const fence=membershipFence(a);
  return{sql:`${fence.sql} AND EXISTS(SELECT 1 FROM lg_members granted,json_each(granted.project_ids_json) project_grant WHERE granted.workspace_id=${alias}.workspace_id AND granted.id=? AND project_grant.value=${alias}.project_id)`,args:[...fence.values,a.membershipId??'']};
 }
 const fence=membershipFence(a);return{sql:fence.sql,args:fence.values};
}
async function leadRow(db:D1Database,a:LeadgenActor,leadId:string,operation?:'assigned'|'desk'){
 if(operation)staff(a);
 const scope=leadScope(a),lead=await one(db,`SELECT l.* FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ${scope.sql}`,[a.workspaceId,leadId,...scope.args]);
 if(!lead)fail(404,'leadgen_not_found','The inquiry is unavailable.');
 if(operation==='assigned'&&a.role==='operator'&&lead.operator_id!==null&&lead.operator_id!==a.userId)
  fail(403,'leadgen_other_operator','This inquiry has another operator.');
 return lead;
}
async function entity(db:D1Database,a:LeadgenActor,table:string,entityId:string){const value=await one(db,`SELECT * FROM ${table} WHERE workspace_id=? AND id=?`,[a.workspaceId,entityId]);if(!value)fail(404,'leadgen_not_found','The selected configuration is unavailable.');return value!}
export function configDto(kind:string,r:Row):Row{const common={id:r.id,name:r.name,active:!!r.active,revision:r.revision};if(kind==='projects')return{...common,niche:r.niche,qualificationFields:json(r.qualification_json,[]),duplicateWindowDays:r.duplicate_window_days};if(kind==='sources')return{...common,projectId:r.project_id,teamId:r.team_id,mode:r.mode,zipCodes:json(r.zip_codes_json,[]),formEnabled:false};if(kind==='clients')return{...common,projectId:r.project_id,zipCodes:json(r.zip_codes_json,[]),dailyCap:r.daily_cap,hourlyCap:r.hourly_cap,timezone:r.timezone,workingHours:json(r.working_hours_json,{}),priority:r.priority};return common}
export function deliveryDto(a:LeadgenActor,d:Row):Row{if(a.role==='team')return{id:d.id,leadId:d.lead_id,state:d.state,outcome:d.outcome,createdAt:d.created_at,updatedAt:d.updated_at};return{id:d.id,leadId:d.lead_id,clientId:d.client_id,clientName:d.client_name,state:d.state,outcome:d.outcome,reason:d.reason,createdAt:d.created_at,updatedAt:d.updated_at}}
export function managerDeskStaff(a:LeadgenActor){
 return a.role==='admin'&&(a.appRole==='owner'||a.appRole==='admin')||deskManager(a);
}
export function leadDto(a:LeadgenActor,l:Row):Row{const common:Row={...(l.facebook_form_id?{facebookInbound:true}:{}),...(managerDeskStaff(a)?{questionnaireCount:Number(l.questionnaire_count)||0}:{}),id:l.id,projectId:l.project_id,externalId:l.external_id,qualityStatus:l.quality_status,qualityReason:l.quality_reason,...(l.duplicate_of?{isDuplicate:true}:{}),confirmationStatus:l.confirmation_status,isTest:!!l.is_test,createdAt:l.created_at,revision:l.revision,callbackAt:l.callback_at,firstCallAt:l.first_call_at};if(a.role==='team')return{...common,sourceId:l.source_id,teamId:l.team_id,campaign:l.campaign,creative:l.creative,subid:l.subid};const consent=json<{allowed?:boolean;withdrawnAt?:string}|null>(l.consent_json,null);const visibleAnswers=json<Record<string,unknown>|null>(l.answers_json,{})??{};if(!managerDeskStaff(a))delete visibleAnswers[garageQualificationKey];const contact={...common,contactId:l.contact_id,propertyId:l.property_id,firstName:l.first_name,lastName:l.last_name,phone:l.phone,email:l.email,zip:l.zip,address:l.address,answers:visibleAnswers,consent,consentWithdrawn:!l.consent_allowed&&Boolean(consent?.allowed===false||consent?.withdrawnAt)};if(a.role==='client')return contact;return{...contact,sourceId:l.source_id,teamId:l.team_id,campaign:l.campaign,creative:l.creative,subid:l.subid,operatorId:l.operator_id}}

export function statusLeadDto(l:Row, includeExternalId=false):Row {
 return {id:l.id,projectId:l.project_id,sourceId:l.source_id,teamId:l.team_id,qualityStatus:l.quality_status,
  ...(l.duplicate_of?{isDuplicate:true}:{}),qualityReason:l.quality_status==='duplicate'?'duplicate':['invalid_phone','invalid_zip','out_of_zone'].includes(String(l.quality_reason))?l.quality_reason:null,
  confirmationStatus:l.confirmation_status,isTest:!!l.is_test,createdAt:l.created_at,revision:l.revision,
  ...(includeExternalId?{externalId:l.external_id}:{})};
}

export function operationsLeadDto(l:Row):Row {
 const consent=json<{allowed:boolean;withdrawnAt?:string}|null>(l.consent_json,null);
 return {...statusLeadDto(l,true),firstName:l.first_name,lastName:l.last_name,phone:l.phone,email:l.email,zip:l.zip,
  address:l.address,operatorId:l.operator_id,answers:json(l.answers_json,{}),callbackAt:l.callback_at,consent:consent?{allowed:consent.allowed}:null,...(l.facebook_form_id?{facebookInbound:true}:{}),consentWithdrawn:!l.consent_allowed&&Boolean(consent?.allowed===false||consent?.withdrawnAt)};
}
export const callOperatorNameSql=(alias:string)=>`(SELECT employee.name FROM lg_members employee
 WHERE employee.workspace_id=${alias}.workspace_id AND employee.user_id=${alias}.operator_id LIMIT 1)`;
export function callDto(a:LeadgenActor,row:Row):Row{
 const operatorName=row.operator_name||(row.operator_id===a.userId?a.label:null);
 return {id:row.id,leadId:row.lead_id,outcome:row.outcome,note:row.note,durationSeconds:row.duration_seconds,
  occurredAt:row.occurred_at,createdAt:row.created_at,...(row.operator_id?{operatorId:row.operator_id}:{}),...(operatorName?{operatorName}:{})};
}
async function leadComments(db:D1Database,a:LeadgenActor,leadId:string){
 return (await rows(db,'SELECT * FROM lg_lead_comments WHERE workspace_id=? AND lead_id=? ORDER BY created_at,id',[a.workspaceId,leadId])).map(v=>({id:v.id,body:v.body,audience:v.audience,authorId:v.author_id,authorName:v.author_name,createdAt:v.created_at}));
}
// Website/chat intake is the sole writer of this reserved comment with an integration author.
export function submittedFormCommentFrom(alias:'l'|'desk'){
 return `FROM lg_lead_comments fc WHERE fc.workspace_id=${alias}.workspace_id AND fc.lead_id=${alias}.id
   AND fc.request_id='website-issue' AND fc.audience='internal' AND fc.author_name='Garage website submission'
   AND (fc.author_id GLOB 'form:?*' OR fc.author_id GLOB 'garage-chat:?*')`;
}
async function leadSourceForm(db:D1Database,a:LeadgenActor,leadId:string){
 if(!managerDeskStaff(a))fail(403,'leadgen_forbidden','Откройте кабинет, назначенный вашей роли.');
 const scope=leadScope(a);
 const row=await one(db,`SELECT q.form_id,q.questionnaire_json,(SELECT fc.body ${submittedFormCommentFrom('l')}) AS form_comment
   FROM lg_leads l LEFT JOIN lg_lead_questionnaires q ON q.workspace_id=l.workspace_id AND q.lead_id=l.id
   WHERE l.workspace_id=? AND l.id=? AND ${scope.sql}`,[a.workspaceId,leadId,...scope.args]);
 if(!row)fail(404,'leadgen_not_found','The inquiry is unavailable.');
 const questionnaire=row.form_id?json<FacebookQuestionnaire>(row.questionnaire_json,[]):null;
 const comment=typeof row.form_comment==='string'?row.form_comment:null;
 const repeated=comment&&questionnaire?.some(item=>item.answers.some(answer=>answer.trim()===comment.trim()));
 return {questionnaire,formComment:repeated?null:comment,formId:row.form_id};
}
async function detail(db:D1Database,a:LeadgenActor,leadId:string){const l=await leadRow(db,a,leadId),result=leadDto(a,l),d=await rows(db,'SELECT d.*,c.name AS client_name FROM lg_deliveries d JOIN lg_clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.lead_id=?'+(a.role==='client'?' AND d.client_id=?':''),[a.workspaceId,leadId,...(a.role==='client'?[a.scopeId??'']:[])]);result.deliveries=d.map(v=>deliveryDto(a,v));
 if(managerDeskStaff(a)){
  Object.assign(result,await leadDeskInfo(db,a.workspaceId,leadId));
  const form=await leadSourceForm(db,a,leadId);
  if(l.project_id===garagePhoneDesk || l.project_id===aduPartnerDesk) result.telnyxCalls=await leadTelnyxHistory(db,a.workspaceId,l.project_id,leadId);
  result.questionnaire=form.questionnaire??[];
  if(form.formId && !String(form.formId).startsWith('cms:'))result.facebookFormId=form.formId;
 }
 if(l.duplicate_of&&['admin','operator'].includes(a.role)){
  const scope=leadScope(a,'original');
  const original=await one(db,'SELECT original.id FROM lg_leads original WHERE original.workspace_id=? AND original.project_id=? AND original.id=? AND '+scope.sql,[a.workspaceId,String(l.project_id),String(l.duplicate_of),...scope.args]);
  if(original)result.duplicateOf=original.id;
 }
 if(['admin','operator'].includes(a.role)){result.tags=(await rows(db,'SELECT tag FROM lg_lead_tags WHERE workspace_id=? AND lead_id=? ORDER BY tag',[a.workspaceId,leadId])).map(v=>v.tag);result.comments=await leadComments(db,a,leadId);result.calls=(await rows(db,`SELECT c.*,${callOperatorNameSql('c')} AS operator_name FROM lg_calls c WHERE c.workspace_id=? AND c.lead_id=? ORDER BY c.occurred_at DESC,c.id`,[a.workspaceId,leadId])).map(v=>callDto(a,v));result.events=(await rows(db,'SELECT * FROM lg_events WHERE workspace_id=? AND lead_id=? ORDER BY occurred_at,id',[a.workspaceId,leadId])).map(v=>({id:v.id,leadId:v.lead_id,type:v.type,occurredAt:v.occurred_at,data:json(v.data_json,{})}));}return result}

async function saveConfig(db:D1Database,a:LeadgenActor,kind:string,body:unknown,entityId?:string){if(a.role!=='tech'||!['projects','teams','sources'].includes(kind))admin(a);const at=timestamp(),key=entityId??uuid();let values:Record<string,Param>,input:unknown;const old=entityId?await entity(db,a,`lg_${kind}`,entityId):null;
 if(kind==='projects'){const p=projectInput.parse(body);input=p;values={name:p.name,niche:p.niche,active:+p.active,qualification_json:JSON.stringify(p.qualificationFields),duplicate_window_days:p.duplicateWindowDays}}
 else if(kind==='teams'){const p=teamInput.parse(body);input=p;values={name:p.name,active:+p.active}}
 else if(kind==='sources'){const p=sourceInput.parse(body);input=p;await entity(db,a,'lg_projects',p.projectId);await entity(db,a,'lg_teams',p.teamId);if(old&&(old.project_id!==p.projectId||old.team_id!==p.teamId))fail(409,'leadgen_source_scope_immutable','Create another source for a different project or team.');values={name:p.name,project_id:p.projectId,team_id:p.teamId,mode:p.mode,zip_codes_json:JSON.stringify(p.zipCodes),active:+p.active}}
 else{const p=clientInput.parse(body);input=p;await entity(db,a,'lg_projects',p.projectId);if(old&&old.project_id!==p.projectId)fail(409,'leadgen_project_immutable','Create another client configuration for a different project.');values={name:p.name,project_id:p.projectId,zip_codes_json:JSON.stringify(p.zipCodes),daily_cap:p.dailyCap,hourly_cap:p.hourlyCap,timezone:p.timezone,working_hours_json:JSON.stringify(p.workingHours),priority:p.priority,active:+p.active}}
 await validate(a,db);const keys=Object.keys(values),fence=membershipFence(a);
 if(old){const expected=(input as {revision?:number}).revision;if(expected===undefined||expected!==old.revision)fail(409,'leadgen_revision_conflict','Reload the current configuration.');const result=await stmt(db,`UPDATE lg_${kind} SET ${keys.map(k=>k+'=?').join(',')},revision=revision+1,updated_at=? WHERE workspace_id=? AND id=? AND revision=? AND ${fence.sql}`,[...Object.values(values),at,a.workspaceId,key,expected,...fence.values]).run();if(!result.meta.changes)fail(409,'leadgen_revision_conflict','Reload the current configuration.')}
 else{const written=await stmt(db,`INSERT INTO lg_${kind}(id,workspace_id,${keys.join(',')},revision,created_at,updated_at) SELECT ${Array(keys.length+5).fill('?').join(',')} WHERE ${fence.sql}`,[key,a.workspaceId,...Object.values(values),1,at,at,...fence.values]).run();if(!written.meta.changes){await validate(a,db);fail(403,'leadgen_forbidden','Доступ изменился.');}}
 return configDto(kind,await entity(db,a,`lg_${kind}`,key));
}

export const affiliateIntake = intake.omit({cost:true,currency:true,isTest:true,measurementConsent:true}).extend({
 consent:z.object({allowed:z.literal(true),capturedAt:offsetDateTime,textVersion:short(100)}).strict(),
}).strict();


function affiliateIntakeFence(a:LeadgenActor, sourceId:string) {
 const member=membershipFence(a);
 const projectGrant='AND EXISTS(SELECT 1 FROM json_each(affiliate.project_ids_json) grant_row WHERE grant_row.value=link.project_id)';
 return {
  sql:`${member.sql} AND EXISTS(SELECT 1 FROM lg_ops_partners link
   JOIN lg_members affiliate ON affiliate.workspace_id=link.workspace_id AND affiliate.id=link.affiliate_member_id
   JOIN lg_sources affiliate_source ON affiliate_source.workspace_id=link.workspace_id AND affiliate_source.id=link.source_id
     AND affiliate_source.project_id=link.project_id AND affiliate_source.team_id=link.team_id
   JOIN lg_projects affiliate_project ON affiliate_project.workspace_id=link.workspace_id AND affiliate_project.id=link.project_id
   JOIN lg_teams affiliate_team ON affiliate_team.workspace_id=link.workspace_id AND affiliate_team.id=link.team_id
   WHERE link.workspace_id=? AND link.source_id=? AND link.affiliate_member_id=? AND affiliate_source.active=1
   AND affiliate_project.active=1 AND affiliate_team.active=1 ${projectGrant})`,
  values:[...member.values,a.workspaceId,sourceId,a.membershipId??''] as Param[],
 };
}

export async function receiveAffiliateLead(db:D1Database,a:LeadgenActor,body:unknown) {
 if(a.role!=='affiliate'||!a.membershipId)fail(403,'ops_forbidden','Приём заявки доступен подключённому партнёру.');
 const input=affiliateIntake.parse(body);
 if(Date.parse(input.consent.capturedAt)>Date.now()+300000)fail(422,'ops_invalid_consent','Проверьте дату согласия клиента.');
 return receiveManual(db,a,input,true);
}

const buyerIntake = affiliateIntake.omit({sourceId:true}).extend({
 externalId:short(160),submissionId:short(160).optional(),phone:z.string().trim().min(1).max(40),zip:z.string().trim().min(1).max(16),test:z.boolean().default(false),
}).strict();

const formSubmission=(allowed?:AuthorizedForm)=>{
const facebookReviewFormId = z.string().transform((id,ctx)=>{
 const form=allowed ? (allowed.id===id?allowed:null) : facebookReviewForms.find(form=>form.id===id);
 if(form)return form;
 ctx.addIssue({code:'custom',message:'Unknown Facebook form.'});
 return z.NEVER;
});
const facebookReviewIntake=buyerIntake.omit({consent:true}).extend({
 reviewOnly:z.literal(true),facebookFormId:facebookReviewFormId,questionnaire:facebookQuestionnaire.optional(),test:z.literal(false).default(false),
 externalId:z.string().regex(/^fb-\d{1,80}$/),submissionId:short(160),zip:z.string().trim().max(16).default(''),
}).strict().refine(value=>value.submissionId==='fb-live-'+value.externalId.slice(3))
  .refine(value=>value.facebookFormId.questionnaire===(value.questionnaire!==undefined));
return z.union([
 buyerIntake.transform(lead=>({lead,reviewForm:null,questionnaire:undefined})),
 facebookReviewIntake.transform(({facebookFormId,reviewOnly,questionnaire,...lead})=>{
  // Strip the review-only envelope before parsing the strict lead body.
  void reviewOnly;
  return {lead,reviewForm:facebookFormId,questionnaire};
 }),
]);
};
const sourceSubmission=formSubmission();

function integrationIntakeFence(actor: LeadgenActor, sourceId: string) {
 const route=sourceIntakeFence(actor,sourceId);
 const grant=actor.sourceIntake;
 const staff=grant && 'pageId' in grant ? grant.staffGrant : grant?.managed?.guard;
 return staff ? {sql:`(${route.sql}) AND (${staff.sql})`,values:[...route.values,...staff.values]} : route;
}

function sourceIntakeFence(actor: LeadgenActor, sourceId: string) {
 const grant = actor.sourceIntake;
 if (!grant || grant.sourceId !== sourceId) fail(401,'buyer_key_invalid','Invalid or inactive intake key.');
 if ('pageId' in grant && grant.campaign) return {
  sql:'EXISTS(SELECT 1 '+garageCampaignJoins+' WHERE c.id=? AND c.workspace_id=? AND q.id=? AND c.hostname=? AND c.source_id=? AND q.published_revision=?)',
  values:[grant.campaign.id,actor.workspaceId,grant.pageId,grant.campaign.hostname,sourceId,grant.edition] as Param[],
 };
 if ('pageId' in grant) return {
  sql:`EXISTS(SELECT 1 FROM lg_core_pages page
   JOIN lg_sources source ON source.workspace_id=page.workspace_id AND source.id=json_extract(page.live,'$.sourceId') AND source.project_id=page.project_id AND source.active=1
   JOIN lg_projects project ON project.workspace_id=source.workspace_id AND project.id=source.project_id AND project.active=1
   JOIN lg_teams team ON team.workspace_id=source.workspace_id AND team.id=source.team_id AND team.active=1
   WHERE page.workspace_id=? AND page.id=? AND page.published_revision=? AND source.id=?)`,
  values:[actor.workspaceId,grant.pageId,grant.edition,sourceId] as Param[],
 };
 return {
  sql:`EXISTS(SELECT 1 FROM lg_intake_keys ingress_key
   JOIN lg_sources ingress_source ON ingress_source.workspace_id=ingress_key.workspace_id AND ingress_source.id=ingress_key.source_id
   JOIN lg_projects ingress_project ON ingress_project.workspace_id=ingress_source.workspace_id AND ingress_project.id=ingress_source.project_id
   JOIN lg_teams ingress_team ON ingress_team.workspace_id=ingress_source.workspace_id AND ingress_team.id=ingress_source.team_id
   WHERE ingress_key.workspace_id=? AND ingress_key.source_id=? AND ingress_key.key_hash=? AND ingress_key.revision=?
   AND ingress_key.active=1 AND ingress_source.active=1 AND ingress_project.active=1 AND ingress_team.active=1)`,
  values:[actor.workspaceId,sourceId,grant.keyHash,grant.revision] as Param[],
 };
}

export async function receiveBuyerLead(db: D1Database, actor: LeadgenActor, body: unknown) {
 if (actor.role !== 'integration' || !actor.sourceIntake) fail(401,'buyer_key_invalid','Invalid or inactive intake key.');
 const managed='keyHash' in actor.sourceIntake ? actor.sourceIntake.managed : undefined;
 const {lead,reviewForm,questionnaire}=(managed?formSubmission(managed.form):sourceSubmission).parse(body);
 if(managed&&!reviewForm)fail(422,'buyer_input_invalid','Invalid form submission.');
 const {test:isTest,submissionId,...input}=lead;
 const buyer = 'keyHash' in actor.sourceIntake;
 if(reviewForm&&(!buyer||actor.sourceIntake.sourceId!==reviewForm.sourceId))fail(422,'buyer_input_invalid','Form not enabled for this source.');
 if(submissionId&&!buyer)fail(422,'buyer_input_invalid','Unexpected submission ID.');
 if ('consent' in input && Date.parse(input.consent.capturedAt) > Date.now() + 300000) fail(422,'buyer_invalid_consent','Consent cannot be in the future.');
 const result = await receiveManual(db,actor,{...input,sourceId:actor.sourceIntake.sourceId,isTest},false,buyer?{submissionId,reviewForm,questionnaire}:undefined);
 const {id,projectId,sourceId,qualityStatus,qualityReason,confirmationStatus,createdAt} = result.lead;
 return {lead:{id,projectId,sourceId,qualityStatus,qualityReason,confirmationStatus,isTest:result.lead.isTest,createdAt},replayed:result.replayed};
}

function inboundDeskFence(a:LeadgenActor,projectId:string){
 const membership=membershipFence(a);
 return {sql:`${membership.sql} AND EXISTS(SELECT 1 FROM lg_operator_grants g JOIN lg_projects p
  ON p.workspace_id=g.workspace_id AND p.id=g.project_id
  WHERE g.workspace_id=? AND g.project_id=? AND g.user_id=? AND g.active=1 AND p.active=1)`,
 values:[...membership.values,a.workspaceId,projectId,a.userId]};
}

async function receiveInboundLead(db:D1Database,a:LeadgenActor,body:unknown){
 if(!deskManager(a))fail(403,'leadgen_forbidden','Sales desk access is required.');
 const {projectId,note,consent,...input}=inboundLead.parse(body);
 const phone=parsePhoneNumberFromString(input.phone,'US');
 if(phone?.country!=='US'||!phone.isValid())fail(422,'leadgen_inbound_phone','Enter a valid US phone number.');
 const fence=inboundDeskFence(a,projectId);
 if(!await one(db,`SELECT 1 WHERE ${fence.sql}`,fence.values))fail(403,'leadgen_forbidden','This project is outside your access.');
 const teamId='inbound-phone-'+await hash(a.workspaceId);
 const sourceId='inbound-phone-'+await hash([a.workspaceId,projectId]);
 const at=timestamp();
 await db.batch([
  stmt(db,`INSERT INTO lg_teams(id,workspace_id,name,active,created_at,updated_at)
   SELECT ?,?,'Inbound calls',1,?,? WHERE ${fence.sql} ON CONFLICT(id) DO NOTHING`,[teamId,a.workspaceId,at,at,...fence.values]),
  stmt(db,`INSERT INTO lg_sources(id,workspace_id,project_id,team_id,name,mode,zip_codes_json,active,created_at,updated_at)
   SELECT ?,?,?,?,'Inbound phone','confirmation','[]',1,?,? WHERE ${fence.sql} ON CONFLICT(id) DO NOTHING`,
   [sourceId,a.workspaceId,projectId,teamId,at,at,...fence.values]),
 ]);
 return receiveManual(db,a,{...input,phone:phone.number,sourceId,consent:consent?.allowed?consent:undefined},false,undefined,{projectId,note});
}

async function receiveManual(db:D1Database,a:LeadgenActor,body:unknown,affiliate=false,buyer?:{submissionId?:string;reviewForm:AuthorizedForm|null;questionnaire?:FacebookQuestionnaire},inbound?:{projectId:string;note:string}){const integration=a.role==='integration';if(!affiliate&&!integration)staff(a);const p=intake.parse(body),intakeFence=integration?integrationIntakeFence(a,p.sourceId):affiliate?affiliateIntakeFence(a,p.sourceId):inbound?inboundDeskFence(a,inbound.projectId):membershipFence(a);
 if(affiliate&&!await one(db,`SELECT 1 WHERE ${intakeFence.sql}`,intakeFence.values))fail(404,'ops_source_unavailable','Этот источник недоступен вашей роли.');
 if(integration&&!await one(db,`SELECT 1 WHERE ${intakeFence.sql}`,intakeFence.values))fail(401,'buyer_key_invalid','Invalid or inactive intake key.');
 const dto=(lead:Row)=>affiliate||integration?statusLeadDto(lead,affiliate):leadDto(a,lead);
 const source=await entity(db,a,'lg_sources',p.sourceId),project=await entity(db,a,'lg_projects',String(source.project_id)),team=await entity(db,a,'lg_teams',String(source.team_id));if(!source.active||!project.active||!team.active)fail(409,'source_inactive','Activate the project, team and source first.');if(a.role==='operator'&&!await one(db,'SELECT 1 FROM lg_operator_grants WHERE workspace_id=? AND project_id=? AND user_id=? AND active=1',[a.workspaceId,String(project.id),a.userId]))fail(403,'leadgen_forbidden','This project is outside your access.');
 const reviewForm=buyer?.reviewForm?.id;
 const publishedForm=a.sourceIntake&&'pageId' in a.sourceIntake?a.sourceIntake:undefined;
 const reviewOnly=Boolean(reviewForm),questionnaire=buyer?.questionnaire ?? publishedForm?.questionnaire;
 const questionnaireFormId=reviewForm ?? (publishedForm?.questionnaire ? 'cms:'+publishedForm.pageId : null);
 const questionnaireCount=questionnaire?.some(item=>item.answers.length>0)?questionnaire.length:0;
 if(buyer?.reviewForm&&source.project_id!==buyer.reviewForm.projectId)fail(422,'buyer_input_invalid','Form not enabled for this project.');
 const attribution=publishedForm?.attribution;
 const garageVisit=publishedForm?.garageVisit;
 const initialAnswers=garageVisit?{[garageQualificationKey]:{name:p.firstName,address:garageVisit.address,date:garageVisit.date,window:garageVisit.window,request:garageVisit}}:{};
 const issueDescription=inbound?.note ?? (garageVisit?[garageVisit.issues.join(', '),garageVisit.notes].filter(Boolean).join('\n'):publishedForm?.issueDescription);
 const bypassConfirmation=source.mode==='direct'&&!inbound&&!reviewOnly&&!publishedForm?.requiresConfirmation;
 const parsed=parsePhoneNumberFromString(p.phone,'US'),validPhone=parsed?.country==='US'&&parsed.isValid(),phone=parsed?.number??p.phone,email=p.email??null,norm=p.address.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' '),payloadHash=await hash({...p,phone,...(inbound?{operatorId:a.userId}:{}),...(issueDescription?{issueDescription}:{}),...(garageVisit?{garageVisit}:{}),...(attribution?{attribution}:{}),...(reviewOnly?{facebookFormId:reviewForm}: {}),...(questionnaire?{questionnaire}:{})}),at=timestamp(),leadId=uuid(),contactId='contact-'+await hash([a.workspaceId,phone]),propertyId=norm?'property-'+await hash([a.workspaceId,p.zip,norm]):uuid();
 const sourceEventArgs=[a.workspaceId,p.sourceId,p.externalId];
 const sameEvent='workspace_id=? AND source_id=? AND external_id=?';
 const conflict=():never=>fail(409,'leadgen_intake_conflict','This submission ID was already used with different data.');
 let submissionKey='';
 let identityFence:{sql:string;values:Param[]}={sql:'1=1',values:[]};
 if(buyer){
  if(buyer.submissionId){
   submissionKey='key:'+buyer.submissionId;
  }else{
   // Existing databases used the external event ID itself as a receipt. Leave those receipts readable.
   if(p.isTest){
    const previous=await one(db,`SELECT id FROM lg_leads WHERE ${sameEvent} AND ${intakeFence.sql} LIMIT 1`,[...sourceEventArgs,...intakeFence.values]);
    // Legacy Zapier Retest sends exactly the same test envelope. Store one visible replica per payload.
    // A subsequent identical retest returns this replica. Explicit send IDs do not need this exception.
    submissionKey=(previous?'test-repeat:':'test-original:')+payloadHash;
   }else{
    const historical=await one(db,`SELECT * FROM lg_leads WHERE ${sameEvent} AND submission_key='' AND ${intakeFence.sql}`,[...sourceEventArgs,...intakeFence.values]);
    if(historical?.payload_hash===payloadHash)return {lead:dto(historical),replayed:true};
    submissionKey='live:'+payloadHash;
   }
   identityFence={
    sql:`(NOT EXISTS(SELECT 1 FROM lg_leads WHERE ${sameEvent} AND is_test=?)
         OR EXISTS(SELECT 1 FROM lg_leads WHERE ${sameEvent} AND is_test=? AND (phone=? OR (? IS NOT NULL AND email=?))))`,
    values:[...sourceEventArgs,+p.isTest,...sourceEventArgs,+p.isTest,phone,email,email],
   };
  }
 }
 const receiptArgs=buyer?[...sourceEventArgs,submissionKey]:sourceEventArgs;
 const receiptWhere=buyer?sameEvent+' AND submission_key=?':sameEvent;
 const readReceipt=()=>one(db,`SELECT * FROM lg_leads WHERE ${receiptWhere} AND ${intakeFence.sql} ORDER BY (submission_key='') DESC,created_at,id LIMIT 1`,[...receiptArgs,...intakeFence.values]);
 const existing=await readReceipt();
 if(existing){if(existing.payload_hash!==payloadHash)conflict();return {lead:dto(existing),replayed:true};}
 const zipList=json<string[]>(source.zip_codes_json,[]),reason=!validPhone?'invalid_phone':((!reviewOnly&&!inbound)||p.zip!=='')&&!/^\d{5}$/.test(p.zip)?'invalid_zip':p.zip!==''&&!(source.project_id===aduPartnerDesk&&(buyer||publishedForm))&&zipList.length>0&&!zipList.includes(p.zip)?'out_of_zone':null,cutoff=new Date(Date.now()-Number(project.duplicate_window_days)*86400000).toISOString();
 const addressQualifier=integration?'':" AND (d.normalized_address='' OR ?='' OR (d.normalized_address=? AND d.zip=?))";
 const matchProvenance=buyer?'d.is_test<=?':'d.is_test=?';
 const contactMatch=`(SELECT d.id FROM lg_leads d WHERE d.workspace_id=? AND d.project_id=? AND ${matchProvenance} AND (d.quality_status='valid'${reviewOnly?" OR d.quality_reason='review_required'":''}) AND d.created_at>=? AND (d.phone=? OR (? IS NOT NULL AND d.email=?))${addressQualifier} ORDER BY d.is_test DESC,d.created_at,d.id LIMIT 1)`;
 const contactMatchArgs:Param[]=[a.workspaceId,String(project.id),+p.isTest,cutoff,phone,email,email,...(integration?[]:[norm,norm,p.zip])];
 let originalSql=p.isTest&&!buyer?'NULL':contactMatch;
 let originalArgs:Param[]=p.isTest&&!buyer?[]:contactMatchArgs;
 if(buyer){
  const priorEvent=`(SELECT coalesce(duplicate_of,id) FROM lg_leads WHERE ${sameEvent} AND is_test<=? ORDER BY is_test DESC,created_at,id LIMIT 1)`;
  originalSql=`coalesce(${priorEvent},${contactMatch})`;
  originalArgs=[...sourceEventArgs,+p.isTest,...contactMatchArgs];
 }
 await validate(a,db);
 const contactFence = integration ? {
  sql:`${intakeFence.sql} AND EXISTS(SELECT 1 FROM lg_sources current_source
   JOIN lg_projects current_project ON current_project.workspace_id=current_source.workspace_id AND current_project.id=current_source.project_id
   JOIN lg_teams current_team ON current_team.workspace_id=current_source.workspace_id AND current_team.id=current_source.team_id
   WHERE current_source.workspace_id=? AND current_source.id=? AND current_source.revision=?
   AND current_project.revision=? AND current_team.revision=?)
   AND ${identityFence.sql} AND NOT EXISTS(SELECT 1 FROM lg_leads WHERE ${receiptWhere})`,
  values:[...intakeFence.values,a.workspaceId,p.sourceId,Number(source.revision),Number(project.revision),Number(team.revision),
   ...identityFence.values,...receiptArgs] as Param[],
 } : intakeFence;
 const batch=await db.batch([
 stmt(db,'INSERT INTO lg_contacts(id,workspace_id,first_name,last_name,phone,email,created_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE '+contactFence.sql+' ON CONFLICT(id) DO NOTHING',[contactId,a.workspaceId,p.firstName,p.lastName,phone,email,at,at,...contactFence.values]),
 stmt(db,'INSERT INTO lg_properties(id,workspace_id,zip,address,normalized_address,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE '+contactFence.sql+' ON CONFLICT(id) DO NOTHING',[propertyId,a.workspaceId,p.zip,p.address,norm,at,at,...contactFence.values]),
 stmt(db,`INSERT INTO lg_leads(id,workspace_id,project_id,team_id,source_id,contact_id,property_id,external_id,submission_key,payload_hash,first_name,last_name,phone,email,zip,address,normalized_address,campaign,creative,subid,quality_status,quality_reason,duplicate_of,confirmation_status,operator_id,answers_json,questionnaire_count,facebook_form_id,is_test,cost_minor,currency,consent_allowed,consent_json,revision,created_at,updated_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,
 CASE WHEN ? IS NOT NULL THEN 'rejected' WHEN orig.id IS NOT NULL THEN 'duplicate' ELSE 'valid' END,
 CASE WHEN ? IS NOT NULL THEN ? WHEN orig.id IS NOT NULL THEN 'duplicate' END,orig.id,?,?,?,?,?,?,?,?,?,?,1,?,?
 FROM lg_sources s JOIN lg_projects p ON p.id=s.project_id AND p.workspace_id=s.workspace_id JOIN lg_teams t ON t.id=s.team_id AND t.workspace_id=s.workspace_id
 CROSS JOIN (SELECT ${originalSql} AS id) orig WHERE s.workspace_id=? AND s.id=? AND s.active=1 AND p.active=1 AND t.active=1 AND s.revision=? AND p.revision=? AND t.revision=? AND ${intakeFence.sql} AND ${identityFence.sql}
 ON CONFLICT(workspace_id,source_id,external_id,submission_key) DO NOTHING`,
 [leadId,a.workspaceId,String(project.id),String(team.id),p.sourceId,contactId,propertyId,p.externalId,submissionKey,payloadHash,p.firstName,p.lastName,phone,email,p.zip,p.address,norm,p.campaign,p.creative,p.subid,reason,reason,reason,bypassConfirmation?'bypassed':'new',inbound?a.userId:null,JSON.stringify(initialAnswers),questionnaireCount,reviewForm??null,+p.isTest,p.cost===undefined?null:Math.round(p.cost*100),p.currency,+(p.consent?.allowed===true),JSON.stringify(p.consent?.allowed&&publishedForm?.campaign?.measurement?.metaPurchaseConsent===true
   ? {...p.consent,metaPurchase:'usd-v1'} :p.consent??null),at,at,...originalArgs,a.workspaceId,p.sourceId,Number(source.revision),Number(project.revision),Number(team.revision),...intakeFence.values,...identityFence.values]),
 stmt(db,`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at) SELECT ?,?,id,'lead.received',?,?,? FROM lg_leads WHERE workspace_id=? AND id=?`,[uuid(),a.workspaceId,JSON.stringify(inbound?{channel:'inbound_phone'}:reviewOnly?{reviewOnly:true,facebookFormId:reviewForm}:attribution?{attribution}:{}),a.userId,at,a.workspaceId,leadId]),
 ...(publishedForm?.requiresConfirmation && publishedForm.browser
    ? [garageBrowserIntake(db,a.workspaceId,leadId,publishedForm.browser,publishedForm.campaign?.id??null,at)] : []),
 ...(publishedForm?.campaign && !p.isTest ? [markCampaignCoverage(db,a.workspaceId,at),attributeCampaignLead(db,a.workspaceId,leadId,publishedForm.campaign.id,publishedForm.campaign.landingVariant)] : []),
 ...(publishedForm?.requiresConfirmation && publishedForm.campaign?.measurement ? garageConversionIntake(db,a.workspaceId,leadId,publishedForm.campaign,validPhone?phone:undefined) : []),
 ...(issueDescription?[stmt(db,`INSERT INTO lg_lead_comments(id,workspace_id,lead_id,request_id,payload_hash,body,author_id,author_name,created_at,audience)
    SELECT ?,workspace_id,id,?,?,?,?,?,?,'internal'
    FROM lg_leads WHERE workspace_id=? AND id=?`,
    [uuid(),inbound?'inbound-phone':'website-issue',payloadHash,issueDescription,a.userId,inbound?(a.label||'Manager'):'Garage website submission',at,a.workspaceId,leadId])]:[]),
 ...(questionnaire&&questionnaireFormId?[stmt(db,`INSERT INTO lg_lead_questionnaires(lead_id,workspace_id,form_id,questionnaire_json)
    SELECT id,workspace_id,?,? FROM lg_leads WHERE workspace_id=? AND id=?`,
    [questionnaireFormId,JSON.stringify(questionnaire),a.workspaceId,leadId])]:[]),
 ...(buyer?buyerAssignment(db,a.workspaceId,leadId,at):[]),
 numberNewCustomer(db,a.workspaceId,leadId)]);
 const result=await readReceipt();
 if(!result){
  if(integration&&!await one(db,`SELECT 1 WHERE ${intakeFence.sql}`,intakeFence.values))fail(401,'buyer_key_invalid','Invalid or inactive intake key.');
  if(buyer&&!await one(db,`SELECT 1 WHERE ${identityFence.sql}`,identityFence.values))conflict();
  fail(409,'source_changed','Source configuration changed; retry after refreshing.');
 }
 if(result!.payload_hash!==payloadHash)conflict();
 let routingPending=false;if(result!.project_id!==aduPartnerDesk&&result!.confirmation_status==='bypassed'&&batch[2].meta.changes&&result!.quality_status==='valid'&&!result!.is_test&&result!.consent_allowed){if(affiliate||integration)routingPending=true;else try{await route(db,a,String(result!.id))}catch(e){if(e instanceof ApiError&&e.code==='leadgen_no_eligible_client')routingPending=true;else throw e}}return{lead:dto(result!),replayed:!batch[2].meta.changes,routingPending};
}

function localParts(value:number,timeZone:string){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',weekday:'short'}).formatToParts(value).map(p=>[p.type,p.value]));return{year:+p.year,month:+p.month,day:+p.day,hour:+p.hour,minute:+p.minute,second:+p.second,weekday:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday)}}
function midnight(local:number,timeZone:string){let guess=local;for(let n=0;n<4;n++){const p=localParts(guess,timeZone),represented=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);guess+=local-represented}return guess}
export function routingWindow(timeZone:string,working:{days:number[];start:string;end:string},now=Date.now()){const p=localParts(now,timeZone),minute=p.hour*60+p.minute,clock=(v:string)=>+v.slice(0,2)*60+ +v.slice(3),local=Date.UTC(p.year,p.month-1,p.day);return{open:working.days.includes(p.weekday)&&minute>=clock(working.start)&&minute<clock(working.end),from:new Date(midnight(local,timeZone)).toISOString(),to:new Date(midnight(local+86400000,timeZone)).toISOString(),hour:new Date(now-3600000).toISOString()}}

async function route(db:D1Database,a:LeadgenActor,leadId:string){const l=await leadRow(db,a,leadId,'desk');if(l.project_id===aduPartnerDesk)fail(409,'adu_partner_use_qualification','Отправьте заявку партнёру из квалификации ADU.');if(!manualContactAllowed(l)||l.is_test||!['confirmed','bypassed'].includes(String(l.confirmation_status)))fail(409,'leadgen_not_ready','Лид не готов: проверьте качество, согласие и квалификацию.');const previous=await one(db,"SELECT d.*,c.name AS client_name FROM lg_deliveries d JOIN lg_clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.lead_id=? AND d.state IN ('queued','accepted','unknown')",[a.workspaceId,leadId]);if(previous)return deliveryDto(a,previous);
 const candidates=await rows(db,'SELECT * FROM lg_clients WHERE workspace_id=? AND project_id=? AND active=1 ORDER BY priority,id LIMIT 1001',[a.workspaceId,String(l.project_id)]);if(candidates.length>1000)fail(413,'routing_configuration_limit','Слишком много клиентов в одном проекте.');
 for(const c of candidates){if(!json<string[]>(c.zip_codes_json,[]).includes(String(l.zip)))continue;const at=timestamp(),window=routingWindow(String(c.timezone),json(c.working_hours_json,{days:[],start:'00:00',end:'00:00'}));if(!window.open)continue;const deliveryId=uuid();await validate(a,db);const scope=leadScope(a,'l','desk');
  let inserted=false;try{const result=await stmt(db,`INSERT INTO lg_deliveries(id,workspace_id,lead_id,client_id,project_id,state,created_at,updated_at)
   SELECT ?,l.workspace_id,l.id,c.id,l.project_id,'queued',?,? FROM lg_leads l
   JOIN lg_clients c ON c.workspace_id=l.workspace_id AND c.project_id=l.project_id AND c.id=?
   JOIN lg_sources s ON s.id=l.source_id AND s.workspace_id=l.workspace_id JOIN lg_projects p ON p.id=l.project_id AND p.workspace_id=l.workspace_id JOIN lg_teams t ON t.id=l.team_id AND t.workspace_id=l.workspace_id
   WHERE l.workspace_id=? AND l.id=? AND l.revision=? AND ${manualContactSql('l')} AND l.is_test=0 AND l.confirmation_status IN ('confirmed','bypassed') AND c.active=1 AND s.active=1 AND p.active=1 AND t.active=1 AND c.revision=? AND ${scope.sql}
   AND EXISTS(SELECT 1 FROM json_each(c.zip_codes_json) WHERE value=l.zip)
   AND NOT EXISTS(SELECT 1 FROM lg_deliveries e WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id AND (e.state IN ('queued','accepted','unknown') OR (e.client_id=c.id AND (e.state!='cancelled' OR e.accepted_at IS NOT NULL))))
   AND (c.daily_cap=0 OR (SELECT count(*) FROM lg_deliveries d WHERE d.workspace_id=c.workspace_id AND d.client_id=c.id AND d.state IN ('queued','accepted','unknown') AND d.created_at>=? AND d.created_at<?)<c.daily_cap)
   AND (c.hourly_cap=0 OR (SELECT count(*) FROM lg_deliveries d WHERE d.workspace_id=c.workspace_id AND d.client_id=c.id AND d.state IN ('queued','accepted','unknown') AND d.created_at>=?)<c.hourly_cap)`,
  [deliveryId,at,at,String(c.id),a.workspaceId,leadId,Number(l.revision),Number(c.revision),...scope.args,window.from,window.to,window.hour]).run();inserted=!!result.meta.changes}catch(error){if(!String(error).includes('UNIQUE constraint'))throw error}
  if(inserted)return deliveryDto(a,(await one(db,'SELECT d.*,c.name AS client_name FROM lg_deliveries d JOIN lg_clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.id=?',[a.workspaceId,deliveryId]))!);
  const concurrent=await one(db,"SELECT * FROM lg_deliveries WHERE workspace_id=? AND lead_id=? AND state IN ('queued','accepted','unknown')",[a.workspaceId,leadId]);if(concurrent)return deliveryDto(a,concurrent);
 }
 fail(409,'leadgen_no_eligible_client','Сейчас нет клиента с подходящей зоной, временем работы и свободным лимитом.');
}

async function mutateLead(db:D1Database,a:LeadgenActor,leadId:string,action:string,body:unknown,opsRequestId?:string){
 const access=['qualify','answers','start'].includes(action)?'desk':'assigned';
 const l=await leadRow(db,a,leadId,access),at=timestamp(),token=uuid(),scope=leadScope(a,'l',access);
 let values:Record<string,Param>,eventData:Row={};let autoRoute=false;let changeGuard='1=1';let changeArgs:Param[]=[];
 let requestInfo: {requestId:string;fingerprint:string;kind:string}|undefined;
 const priorReceipt=()=> requestInfo ? one(db,'SELECT payload_hash FROM lg_requests WHERE workspace_id=? AND lead_id=? AND kind=? AND request_id=?',
  [a.workspaceId,leadId,requestInfo.kind,requestInfo.requestId]) : null;
 const replay=async()=> {
  const prior=await priorReceipt();
  if(!prior) return null;
  if(prior.payload_hash!==requestInfo!.fingerprint)fail(409,'leadgen_annotation_conflict','Этот ID уже использован для другого запроса.');
  return opsRequestId ? {lead:operationsLeadDto(await leadRow(db,a,leadId)),replayed:true} : detail(db,a,leadId);
 };
 if(opsRequestId){
  requestInfo={requestId:opsRequestId,kind:'ops-'+action,fingerprint:await hash({body,author:a.userId})};
  const prior=await replay();if(prior)return prior;
  if(l.quality_status!=='valid')fail(409,'leadgen_quality_blocked','Лид не прошёл входящую проверку.');
 }
 if(action==='start'){
  const input=z.object({revision:z.number().int().positive()}).strict().parse(body);
  if(a.role!=='operator')fail(403,'leadgen_assignment_forbidden','Действие доступно менеджеру.');
  if(l.revision!==input.revision)fail(409,'leadgen_revision_conflict','Карточка изменилась. Обновите данные.');
  if(l.is_test||!manualContactAllowed(l)||
     l.first_call_at||!['pending','new','not_started'].includes(String(l.confirmation_status)))
    fail(409,'leadgen_not_ready','Заявка уже обработана или недоступна.');
  values={operator_id:l.operator_id?String(l.operator_id):a.userId,confirmation_status:'contacting'};
  eventData={status:'contacting'};
 }
 else if(action==='qualify'||action==='answers'){
  if(await one(db,'SELECT 1 FROM lg_sold_orders WHERE workspace_id=? AND lead_id=?',[a.workspaceId,leadId]))
    fail(409,'lead_already_sold','This completed job is already marked Sold.');
  const input=action==='answers'?answerPatch.parse(body):qualifyInput.parse(body);
  const answersOnly=!('status' in input);
  const statusOnly='preserveAnswers' in input;
  const visit='garageVisit' in input ? input : null;
  if((answersOnly||visit)&&!managerDeskStaff(a))fail(403,'leadgen_forbidden','Sales desk access is required.');
  if(statusOnly&&!deskManager(a))fail(403,'leadgen_forbidden','Only a desk manager can apply this status action.');
  if(input.revision!==undefined&&input.revision!==l.revision)fail(409,'leadgen_revision_conflict','Карточка изменилась. Обновите данные.');
  if(l.quality_status!=='valid'||l.facebook_form_id&&!manualContactAllowed(l)
    ||(answersOnly||statusOnly||visit)&&(l.is_test||l.quality_reason==='review_required'||!manualContactAllowed(l)))
    fail(409,'leadgen_quality_blocked','Лид не прошёл входящую проверку.');

  if(answersOnly||statusOnly||visit)changeGuard=`l.is_test=0 AND l.quality_reason IS NOT 'review_required' AND ${manualContactSql('l')}`;
  const previous=json<Record<string,unknown>|null>(l.answers_json,{})??{};
  const garageProject=visit ? await entity(db,a,'lg_projects',String(l.project_id)) : null;
  if(visit&&garageProject){
   if(!isGarageProject(String(garageProject.name)))fail(422,'garage_qualification_project','This form is available on Service A leads.');
   if(visit.projectRevision!==garageProject.revision)fail(409,'leadgen_unknown_answer','Анкета проекта изменилась. Обновите карточку и повторите.');
   changeGuard+=' AND EXISTS(SELECT 1 FROM lg_projects qp WHERE qp.workspace_id=l.workspace_id AND qp.id=l.project_id AND qp.revision=?)';
   changeArgs=[Number(garageProject.revision)];
  }
  const request=visit ? savedGarageRequest(previous) : undefined;
  const garageAnswers=visit ? {...visit.garageVisit,...(request?{request}:{})} : undefined;
  if(answersOnly&&'garageVisit' in input){
   const answers={...previous,[garageQualificationKey]:garageAnswers};
   values={answers_json:JSON.stringify(answers)};
   eventData={fields:[garageQualificationKey]};
  }else{
   const confirmed=answersOnly?l.confirmation_status==='confirmed':input.status==='confirmed';
   const adu=l.project_id===aduPartnerDesk;
   const answers=statusOnly?previous:answersOnly?{...previous,...input.answers}:{
    ...input.answers,
    ...(Object.hasOwn(previous,garageQualificationKey)?{[garageQualificationKey]:previous[garageQualificationKey]}:{}),
    ...(adu&&Object.hasOwn(previous,aduAppointmentKey)&&!Object.hasOwn(input.answers,aduAppointmentKey)
      ?{[aduAppointmentKey]:previous[aduAppointmentKey]}:{}),
   };
   if(garageAnswers)answers[garageQualificationKey]=garageAnswers;
   if(!statusOnly||confirmed){
    const project=garageProject??await entity(db,a,'lg_projects',String(l.project_id));
    if(answersOnly&&input.projectRevision!==project.revision)fail(409,'leadgen_unknown_answer','Анкета проекта изменилась. Обновите карточку и повторите.');
    const fields=json<z.infer<typeof field>[]>(project.qualification_json,[]);
    if(!statusOnly && Object.keys(input.answers).some(key=>
      key===aduAppointmentKey ? !adu : key===garageQualificationKey||!fields.some(f=>f.key===key)))
     fail(422,'leadgen_unknown_answer','Анкета проекта изменилась. Обновите карточку.');
    if(adu){
     const appointment=answers[aduAppointmentKey];
     if((confirmed||(appointment!=null&&appointment!==''))&&!aduAppointmentStart(appointment))
      fail(422,'adu_appointment_required','Укажите корректную дату и время встречи по Лос-Анджелесу.');
    }
    for(const f of fields){
     if(answersOnly&&!confirmed&&!Object.hasOwn(input.answers,f.key))continue;
     const value=Object.hasOwn(answers,f.key)?answers[f.key]:undefined;
     if(value===undefined||value===null||value===''){
      if(confirmed&&f.required)fail(422,'leadgen_required_answer','Заполните обязательные вопросы Confirmation.');
      continue;
     }
     if(f.type==='number'&&typeof value!=='number'||f.type==='boolean'&&typeof value!=='boolean'
       ||['text','select'].includes(f.type)&&typeof value!=='string'||f.type==='select'&&!f.options?.includes(String(value)))
       fail(422,'leadgen_answer_type','Проверьте формат ответов.');
    }
    if(answersOnly||statusOnly){
     changeGuard+=' AND EXISTS(SELECT 1 FROM lg_projects qp WHERE qp.workspace_id=l.workspace_id AND qp.id=l.project_id AND qp.revision=?)';
     changeArgs=[Number(project.revision)];
    }
   }
   if(answersOnly){
    values={answers_json:JSON.stringify(answers)};
    eventData={fields:Object.keys(input.answers)};
   }else{
    values={
     confirmation_status:input.status,
     ...(!statusOnly?{answers_json:JSON.stringify(answers)}:{}),
     callback_at:input.status==='callback'?input.callbackAt!:null,
     operator_id:l.operator_id?String(l.operator_id):opsRequestId&&a.role!=='operator'?null:a.userId,
    };
    eventData={status:input.status,...(input.reason?{reason:input.reason}:{}),...(visit?{fields:[garageQualificationKey]}:{})};
    autoRoute=confirmed;
   }
  }
 }
 else if(action==='assign'){const p=z.object({operatorId:z.string().min(1).max(512).refine(value=>!/[\u0000-\u0020\u007f]/.test(value)).nullable().optional(),revision}).strict().parse(body);if(p.revision!==undefined&&p.revision!==l.revision)fail(409,'leadgen_revision_conflict','Карточка изменилась. Обновите данные.');if(a.role==='operator'&&p.operatorId!==a.userId)fail(403,'leadgen_assignment_forbidden','Можно взять в работу только свободный лид.');if(p.operatorId&&p.operatorId!==a.userId){if(a.role!=='sales_head')admin(a);const target=await one(db,`SELECT m.* FROM lg_members m JOIN lg_operator_grants g ON g.workspace_id=m.workspace_id AND g.user_id=m.user_id WHERE m.workspace_id=? AND m.user_id=? AND m.status='active' AND m.app_role IN ('manager','desk_supervisor') AND g.project_id=? AND g.active=1`,[a.workspaceId,p.operatorId,String(l.project_id)]);if(!target)fail(409,'leadgen_operator_unavailable','У менеджера нет действующего доступа к проекту.');changeGuard=`EXISTS(SELECT 1 FROM lg_members target_member JOIN lg_operator_grants target_grant ON target_grant.workspace_id=target_member.workspace_id AND target_grant.user_id=target_member.user_id WHERE target_member.workspace_id=? AND target_member.id=? AND target_member.user_id=? AND target_member.app_role IN ('manager','desk_supervisor') AND target_member.status='active' AND target_member.revision=? AND target_grant.project_id=? AND target_grant.active=1)`;changeArgs=[a.workspaceId,String(target.id),p.operatorId,Number(target.revision),String(l.project_id)];}values={operator_id:p.operatorId??null};eventData={assigned:!!p.operatorId};}
 else{const p=z.object({requestId:id,reason:short(250)}).strict().parse(body);requestInfo={requestId:p.requestId,kind:'consent-withdraw',fingerprint:await hash({...p,author:a.userId})};const prior=await replay();if(prior)return prior;values={consent_allowed:0,consent_json:JSON.stringify({...json<Row>(l.consent_json,{}),allowed:false,withdrawnAt:at,reason:p.reason})};eventData={reason:p.reason};}
 if(l.project_id===aduPartnerDesk && values.answers_json!==undefined && values.answers_json!==l.answers_json) {
  changeGuard+=` AND NOT EXISTS(SELECT 1 FROM lg_field_jobs sent WHERE sent.workspace_id=l.workspace_id AND sent.lead_id=l.id
    AND json_extract(sent.order_json,'$.aduPartner') IS NOT NULL)`;
 }
 if(action==='start'||action==='qualify'||action==='answers')changeGuard+=` AND NOT EXISTS(SELECT 1 FROM lg_sold_orders so WHERE so.workspace_id=l.workspace_id AND so.lead_id=l.id)`;
 const priorAppointment=bookedTime(String(l.project_id),String(l.answers_json??'{}'));
 const appointment=bookedTime(String(l.project_id),String(values.answers_json??l.answers_json??'{}'));
 if(appointment&&!priorAppointment&&values.answers_json!==undefined&&a.role==='operator'&&a.appRole==='manager')
   eventData.appointmentEntered=true;
 const booked=(action==='qualify'||action==='answers')&&
   (values.confirmation_status??l.confirmation_status)==='confirmed'&&
   (l.confirmation_status!=='confirmed'||!priorAppointment)&&appointment;
 const columns=Object.keys(values);await validate(a,db);
 const requestGuard=requestInfo?' AND NOT EXISTS(SELECT 1 FROM lg_requests receipt WHERE receipt.workspace_id=l.workspace_id AND receipt.lead_id=l.id AND receipt.kind=? AND receipt.request_id=?)':'';
 const result=await db.batch([
  stmt(db,`UPDATE lg_leads AS l SET ${columns.map(k=>k+'=?').join(',')},revision=revision+1,last_mutation_id=?,updated_at=? WHERE workspace_id=? AND id=? AND revision=? AND ${scope.sql} AND ${changeGuard}${requestGuard}`,[...Object.values(values),token,at,a.workspaceId,leadId,Number(l.revision),...scope.args,...changeArgs,...(requestInfo?[requestInfo.kind,requestInfo.requestId]:[])]),
  ...(requestInfo?[stmt(db,`INSERT INTO lg_requests(id,workspace_id,lead_id,request_id,kind,payload_hash,created_at) SELECT ?,?,l.id,?,?,?,? FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND l.last_mutation_id=?`,[uuid(),a.workspaceId,requestInfo.requestId,requestInfo.kind,requestInfo.fingerprint,at,a.workspaceId,leadId,token])]:[]),
  stmt(db,`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at) SELECT ?,?,id,?,?,?,? FROM lg_leads WHERE workspace_id=? AND id=? AND last_mutation_id=?`,[uuid(),a.workspaceId,action==='start'?'lead.qualify':'lead.'+action,JSON.stringify(eventData),a.userId,at,a.workspaceId,leadId,token]),
  ...(booked?bookingWrites(db,a,leadId,at,{kind:'qualification',mutation:token}):[]),
  ...(action==='qualify' && deskManager(a) && values.confirmation_status==='confirmed'
    ? [confirmCampaignLead(db,a.workspaceId,leadId,token,at),confirmGarageConversions(db,a.workspaceId,leadId,token,at),confirmGarageBrowser(db,a.workspaceId,leadId,token,at)] : []),
  ...(action==='qualify' && values.confirmation_status==='confirmed' && !(a.role==='operator' && a.appRole==='manager')
    ? [confirmGarageConversions(db,a.workspaceId,leadId,token,at,true)] : []),
  ...(values.consent_allowed===0 ? [withdrawGarageConversions(db,a.workspaceId,leadId,token)] : []),
  ...(action==='start'&&!l.operator_id?[stmt(db,`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at)
   SELECT ?,workspace_id,id,'lead.assign',?,?,? FROM lg_leads WHERE workspace_id=? AND id=? AND last_mutation_id=?`,
   [uuid(),JSON.stringify({assigned:true}),a.userId,at,a.workspaceId,leadId,token])]:[]),
  ...(action!=='answers'?[stmt(db,`UPDATE lg_deliveries SET state='cancelled',updated_at=? WHERE workspace_id=? AND lead_id=? AND state='queued' AND EXISTS(SELECT 1 FROM lg_leads l WHERE l.id=lead_id AND l.workspace_id=? AND l.last_mutation_id=? AND (NOT ${manualContactSql('l')} OR l.confirmation_status IN ('rejected','callback','no_answer')))`,[at,a.workspaceId,leadId,a.workspaceId,token])]:[])]);
 if(!result[0].meta.changes){const prior=await replay();if(prior)return prior;fail(409,'leadgen_revision_conflict','Карточка изменилась или квалификация уже передана партнёру.')}let pending=false;if(autoRoute&&l.project_id!==aduPartnerDesk){try{await route(db,a,leadId)}catch(e){if(e instanceof ApiError&&['leadgen_no_eligible_client','leadgen_not_ready'].includes(e.code))pending=true;else throw e}}return opsRequestId?{lead:operationsLeadDto(await leadRow(db,a,leadId)),replayed:false,routingPending:pending}:{...await detail(db,a,leadId),routingPending:pending};
}

export async function applyOperationalLeadChange(db:D1Database,actor:LeadgenActor,leadId:string,action:'assign'|'qualify',body:unknown,requestId:string){
 if(!['admin','sales_head','operator'].includes(actor.role))fail(403,'ops_forbidden','Действие доступно команде продаж.');
 await validate(actor,db);
 return mutateLead(db,actor,leadId,action,body,requestId);
}

async function logCall(db:D1Database,a:LeadgenActor,leadId:string,body:unknown){const lead=await leadRow(db,a,leadId,'desk');if(lead.quality_reason==='review_required'||lead.facebook_form_id&&!manualContactAllowed(lead))fail(409,'leadgen_contact_blocked','This lead is unavailable for contact.');const p=callInput.parse(body),payloadHash=await hash(p),at=timestamp(),occurred=p.occurredAt??at,callId=uuid();if(Date.parse(occurred)>Date.now()+300000||Date.parse(occurred)<Date.parse(String(lead.created_at)))fail(422,'call_time_invalid','Время звонка должно быть после поступления заявки и не в будущем.');const scope=leadScope(a);await validate(a,db);await db.batch([
 stmt(db,`INSERT INTO lg_calls(id,workspace_id,lead_id,operator_id,request_id,payload_hash,outcome,duration_seconds,note,occurred_at,created_at) SELECT ?,?,l.id,?,?,?,?,?,?,?,? FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ${scope.sql} AND l.quality_reason IS NOT 'review_required' AND (l.facebook_form_id IS NULL OR ${manualContactSql('l')}) ON CONFLICT(workspace_id,lead_id,request_id) DO NOTHING`,[callId,a.workspaceId,a.userId,p.requestId,payloadHash,p.outcome,p.durationSeconds,p.note,occurred,at,a.workspaceId,leadId,...scope.args]),
 stmt(db,'UPDATE lg_leads SET first_call_at=CASE WHEN first_call_at IS NULL OR first_call_at>? THEN ? ELSE first_call_at END WHERE workspace_id=? AND id=? AND EXISTS(SELECT 1 FROM lg_calls WHERE workspace_id=? AND id=?)',[occurred,occurred,a.workspaceId,leadId,a.workspaceId,callId])]);
 const call=await one(db,'SELECT payload_hash,operator_id FROM lg_calls WHERE workspace_id=? AND lead_id=? AND request_id=?',[a.workspaceId,leadId,p.requestId]);if(!call)fail(409,'leadgen_revision_conflict','Доступ или карточка изменились.');if(call.payload_hash!==payloadHash||call.operator_id!==a.userId)fail(409,'leadgen_annotation_conflict','ID запроса уже использован для другого звонка.');return detail(db,a,leadId);
}

async function annotate(db:D1Database,a:LeadgenActor,leadId:string,kind:string,body:unknown,minimal=false){
 const shared=deskManager(a),access=shared?'desk':'assigned',l=await leadRow(db,a,leadId,access);
 if(a.role==='operator'&&(!shared||kind==='tags')&&!l.operator_id)fail(403,'leadgen_annotations_forbidden','Нужен ответственный оператор.');
 const at=timestamp(),mutationId=uuid(),scope=leadScope(a,'l',access);await validate(a,db);
 if(kind==='comments'){
  const p=z.object({requestId:id,body:z.string().transform(v=>v.replace(/\r\n?/g,'\n').trim()).pipe(z.string().min(1).max(4000).refine(s=>[...s].every(c=>c==='\n'||c==='\t'||c.charCodeAt(0)>=32&&c.charCodeAt(0)!==127))),audience:z.enum(commentAudiences).optional()}).strict().parse(body);
  const audience=p.audience??'internal';
  if((audience==='buyer'||audience==='shared')&&containsLeadContact(p.body,l))
    fail(422,'leadgen_comment_contact','Для баинга уберите контакты, адрес и полное имя клиента или выберите «Офис и исполнитель».');
  // Retain the original digest for internal notes, including retries from older clients.
  const payloadHash=await hash({requestId:p.requestId,body:p.body,author:a.userId,...(audience==='internal'?{}:{audience})});
  const assigned=a.role==='operator'&&!shared?' AND l.operator_id=?':'';
  await stmt(db,`INSERT INTO lg_lead_comments(id,workspace_id,lead_id,request_id,payload_hash,body,author_id,author_name,created_at,audience)
    SELECT ?,?,l.id,?,?,?,?,?,?,? FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ${scope.sql}${assigned}
    ON CONFLICT(workspace_id,lead_id,request_id) DO NOTHING`,[mutationId,a.workspaceId,p.requestId,payloadHash,p.body,a.userId,a.label??'Сотрудник',at,audience,a.workspaceId,leadId,...scope.args,...(assigned?[a.userId]:[])]).run();
  const old=await one(db,'SELECT payload_hash FROM lg_lead_comments WHERE workspace_id=? AND lead_id=? AND request_id=?',[a.workspaceId,leadId,p.requestId]);
  if(old?.payload_hash!==payloadHash)fail(409,'leadgen_annotation_conflict','Этот ID комментария уже использован.');
 }
 else{const p=z.object({requestId:id,tag:z.string().transform(v=>v.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()).pipe(z.string().min(1).max(40).regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u)),action:z.enum(['add','remove'])}).strict().parse(body),payloadHash=await hash({...p,author:a.userId});const result=await db.batch([
 stmt(db,`INSERT INTO lg_requests(id,workspace_id,lead_id,request_id,kind,payload_hash,created_at) SELECT ?,?,l.id,?,'tag',?,? FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ${scope.sql}${a.role==='operator'?' AND l.operator_id IS NOT NULL':''} AND (?='remove' OR EXISTS(SELECT 1 FROM lg_lead_tags WHERE workspace_id=? AND lead_id=? AND tag=?) OR (SELECT count(*) FROM lg_lead_tags WHERE workspace_id=? AND lead_id=?)<20) ON CONFLICT(workspace_id,lead_id,kind,request_id) DO NOTHING`,[mutationId,a.workspaceId,p.requestId,payloadHash,at,a.workspaceId,leadId,...scope.args,p.action,a.workspaceId,leadId,p.tag,a.workspaceId,leadId]),
 p.action==='add'?stmt(db,`INSERT INTO lg_lead_tags(workspace_id,lead_id,tag,created_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM lg_requests WHERE workspace_id=? AND id=?) ON CONFLICT(workspace_id,lead_id,tag) DO NOTHING`,[a.workspaceId,leadId,p.tag,at,a.workspaceId,mutationId]):stmt(db,'DELETE FROM lg_lead_tags WHERE workspace_id=? AND lead_id=? AND tag=? AND EXISTS(SELECT 1 FROM lg_requests WHERE workspace_id=? AND id=?)',[a.workspaceId,leadId,p.tag,a.workspaceId,mutationId])]);const old=await one(db,"SELECT payload_hash FROM lg_requests WHERE workspace_id=? AND lead_id=? AND kind='tag' AND request_id=?",[a.workspaceId,leadId,p.requestId]);if(!old)fail(409,'leadgen_tag_limit','У лида уже 20 тегов.');if(old!.payload_hash!==payloadHash)fail(409,'leadgen_annotation_conflict','Этот ID изменения уже использован.');void result;}
 return minimal ? {saved:true} : detail(db,a,leadId);
}

// A portal grant adds current link, consent, progression and version checks to the same insert.
export async function receiveFeedback(db:D1Database,a:LeadgenActor,deliveryId:string,body:unknown,
  grant?:{sql:string;values:Param[];version:number}){
  if(!['admin','operator','client'].includes(a.role))fail(403,'leadgen_forbidden','Обратный статус недоступен для вашей роли.');
  const p=feedbackInput.parse(body),at=timestamp(),occurred=p.occurredAt??at;
  const eventId=p.eventId??p.requestId!,feedbackId=uuid();
  const payloadHash=await hash({...p,eventId,occurredAt:p.occurredAt??null,...(grant?{handoffVersion:grant.version}:{})});
  const delivery=await entity(db,a,'lg_deliveries',deliveryId);
  if(a.role==='client'&&delivery.client_id!==a.scopeId)fail(404,'leadgen_not_found','Передача недоступна.');
  let guard=membershipFence(a);
  if(a.role==='operator'){
    const lead=await leadRow(db,a,String(delivery.lead_id),'desk');
    if(!lead.operator_id||!deskManager(a)&&lead.operator_id!==a.userId)fail(404,'leadgen_not_found','Передача недоступна.');
    const scope=leadScope(a,'feedback_lead','desk');
    guard={sql:`EXISTS(SELECT 1 FROM lg_leads feedback_lead WHERE feedback_lead.workspace_id=d.workspace_id
      AND feedback_lead.id=d.lead_id AND feedback_lead.operator_id IS NOT NULL AND ${scope.sql})`,values:scope.args};
  }
  const receipt=()=>one(db,'SELECT payload_hash,delivery_id FROM lg_feedback WHERE workspace_id=? AND client_id=? AND event_id=?',
    [a.workspaceId,String(delivery.client_id),eventId]);
  const existing=await receipt();
  if(existing){
    if(existing.payload_hash!==payloadHash||existing.delivery_id!==deliveryId)fail(409,'leadgen_feedback_conflict','ID статуса уже использован.');
    return deliveryDto(a,await entity(db,a,'lg_deliveries',deliveryId));
  }
  if(!['queued','accepted'].includes(String(delivery.state)))fail(409,'leadgen_delivery_not_accepted','Для этой передачи нельзя добавить статус.');
  if(Date.parse(occurred)<Date.parse(String(delivery.created_at))||Date.parse(occurred)>Date.now()+300000
    ||delivery.outcome_at&&Date.parse(occurred)<Date.parse(String(delivery.outcome_at)))fail(409,'leadgen_feedback_conflict','Новый статус должен иметь актуальное время.');
  await validate(a,db);
  await db.batch([
    stmt(db,`INSERT INTO lg_feedback(id,workspace_id,delivery_id,client_id,event_id,payload_hash,status,reason,amount_minor,currency,occurred_at,created_at)
      SELECT ?,?,d.id,d.client_id,?,?,?,?,?,?,?,? FROM lg_deliveries d
      WHERE d.workspace_id=? AND d.id=? AND d.state IN ('queued','accepted') AND (d.outcome_at IS NULL OR d.outcome_at<=?)
      AND (? IN ('admin','operator') OR d.client_id=?) AND ${guard.sql}${grant?' AND ('+grant.sql+')':''}
      ON CONFLICT(workspace_id,client_id,event_id) DO NOTHING`,
      [feedbackId,a.workspaceId,eventId,payloadHash,p.status,p.reason??null,p.amount===undefined?null:Math.round(p.amount*100),p.currency??null,
       occurred,at,a.workspaceId,deliveryId,occurred,a.role,a.scopeId??'',...guard.values,...(grant?.values??[])]),
    stmt(db,`UPDATE lg_deliveries SET state='accepted',accepted_at=COALESCE(accepted_at,?),outcome=?,outcome_at=?,reason=?,updated_at=?
      WHERE workspace_id=? AND id=? AND EXISTS(SELECT 1 FROM lg_feedback WHERE workspace_id=? AND id=?)`,
      [at,p.status,occurred,p.reason??null,at,a.workspaceId,deliveryId,a.workspaceId,feedbackId]),
  ]);
  const saved=await receipt();
  if(!saved||saved.payload_hash!==payloadHash||saved.delivery_id!==deliveryId)fail(409,'leadgen_feedback_conflict','Статус изменился параллельно. Обновите данные.');
  return deliveryDto(a,await entity(db,a,'lg_deliveries',deliveryId));
}

const filterSchema=z.object({projectId:id.optional(),sourceId:id.optional(),teamId:id.optional(),search:z.string().trim().max(150).optional(),from:offsetDateTime.optional(),to:offsetDateTime.optional(),includeTests:z.enum(['true','false']).optional()}).strict().refine(v=>!v.from||!v.to||v.from<=v.to);
type Filters=z.infer<typeof filterSchema>;
function leadFilter(a:LeadgenActor,f:Filters){const scope=leadScope(a),clauses=['l.workspace_id=?',scope.sql],args:Param[]=[a.workspaceId,...scope.args];for(const [key,column] of [['projectId','project_id'],['sourceId','source_id'],['teamId','team_id']] as const)if(f[key]){clauses.push(`l.${column}=?`);args.push(f[key]!)}if(f.from){clauses.push('l.created_at>=?');args.push(f.from)}if(f.to){clauses.push('l.created_at<=?');args.push(f.to)}if(f.includeTests==='false')clauses.push('l.is_test=0');if(f.search){
  const match=deskSearch(['l.first_name','l.last_name','l.phone','l.email','l.external_id','l.campaign'],f.search);
  clauses.push(match.sql);args.push(...match.values);
 }return{sql:clauses.join(' AND '),args}}

async function saveSpend(db:D1Database,a:LeadgenActor,body:unknown){admin(a);const p=z.object({requestId:id,projectId:id,sourceId:id.optional(),amount:z.number().finite().min(0).max(1000000000),currency:z.string().regex(/^[A-Z]{3}$/),occurredAt:offsetDateTime,note:z.string().trim().max(500).default('')}).strict().parse(body);await entity(db,a,'lg_projects',p.projectId);if(p.sourceId){const source=await entity(db,a,'lg_sources',p.sourceId);if(source.project_id!==p.projectId)fail(422,'leadgen_spend_scope','Источник расходов должен принадлежать выбранному проекту.')}if(Date.parse(p.occurredAt)>Date.now()+300000)fail(422,'leadgen_spend_time','Нельзя добавить расходы с будущей датой.');const fingerprint=await hash(p),key=uuid(),at=timestamp();await validate(a,db);const fence=membershipFence(a);await stmt(db,`INSERT INTO lg_spend(id,workspace_id,project_id,source_id,request_id,payload_hash,amount_minor,currency,occurred_at,note,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} ON CONFLICT(workspace_id,request_id) DO NOTHING`,[key,a.workspaceId,p.projectId,p.sourceId??null,p.requestId,fingerprint,Math.round(p.amount*100),p.currency,p.occurredAt,p.note,at,...fence.values]).run();const saved=await one(db,'SELECT * FROM lg_spend WHERE workspace_id=? AND request_id=?',[a.workspaceId,p.requestId]);if(saved?.payload_hash!==fingerprint)fail(409,'leadgen_spend_conflict','Этот ID расходов уже использован для другой суммы.');return{id:saved!.id,projectId:saved!.project_id,sourceId:saved!.source_id,amount:Number(saved!.amount_minor)/100,currency:saved!.currency,occurredAt:saved!.occurred_at};}

async function technicalSnapshot(db:D1Database,a:LeadgenActor,f:Filters){
 if(f.search)fail(422,'leadgen_technical_search_forbidden','Поиск контактов недоступен в техническом режиме.');
 const clauses=['l.workspace_id=?'],args:Param[]=[a.workspaceId];
 for(const [key,column] of [['projectId','project_id'],['sourceId','source_id'],['teamId','team_id']] as const)if(f[key]){clauses.push(`l.${column}=?`);args.push(f[key]!)}
 if(f.includeTests==='false')clauses.push('l.is_test=0');
 if(f.from){clauses.push('l.created_at>=?');args.push(f.from)}if(f.to){clauses.push('l.created_at<=?');args.push(f.to)}
 const counts=`count(*) AS received,sum(CASE WHEN l.is_test=0 THEN 1 ELSE 0 END) AS leads,sum(CASE WHEN l.is_test=1 THEN 1 ELSE 0 END) AS tests,sum(CASE WHEN l.is_test=0 AND l.quality_status='valid' THEN 1 ELSE 0 END) AS valid,sum(CASE WHEN l.is_test=0 AND l.quality_status='duplicate' THEN 1 ELSE 0 END) AS duplicates,sum(CASE WHEN l.is_test=0 AND l.quality_status NOT IN ('valid','duplicate') AND l.quality_reason IS NOT 'review_required' THEN 1 ELSE 0 END) AS junk`;
 const projectFilter=f.projectId?' AND id=?':'',projectArgs:Param[]=[a.workspaceId,...(f.projectId?[f.projectId]:[])];
 const teamFilter=f.teamId?' AND id=?':'',teamArgs:Param[]=[a.workspaceId,...(f.teamId?[f.teamId]:[])];
 const sourceConditions=['workspace_id=?'],sourceArgs:Param[]=[a.workspaceId];for(const [key,column] of [['projectId','project_id'],['sourceId','id'],['teamId','team_id']] as const)if(f[key]){sourceConditions.push(`${column}=?`);sourceArgs.push(f[key]!)}
 const results=await db.batch([
  stmt(db,'SELECT * FROM lg_projects WHERE workspace_id=?'+projectFilter+' ORDER BY created_at,id LIMIT 1001',projectArgs),
  stmt(db,'SELECT * FROM lg_teams WHERE workspace_id=?'+teamFilter+' ORDER BY created_at,id LIMIT 1001',teamArgs),
  stmt(db,`SELECT * FROM lg_sources WHERE ${sourceConditions.join(' AND ')} ORDER BY created_at,id LIMIT 1001`,sourceArgs),
  stmt(db,`SELECT ${counts} FROM lg_leads l WHERE ${clauses.join(' AND ')}`,args),
  ...['project_id','team_id','source_id'].map(column=>stmt(db,`SELECT l.${column} AS id,${counts} FROM lg_leads l WHERE ${clauses.join(' AND ')} GROUP BY l.${column} LIMIT 1001`,args)),
  stmt(db,`SELECT CASE WHEN l.quality_reason IN ('invalid_phone','invalid_zip','out_of_zone','duplicate') THEN l.quality_reason ELSE 'other' END AS reason,count(*) AS count FROM lg_leads l WHERE ${clauses.join(' AND ')} AND l.is_test=0 AND l.quality_reason IS NOT NULL AND l.quality_reason<>'review_required' GROUP BY reason`,args),
 ]);
 const collections=results.map(result=>(result.results??[]) as Row[]);if(collections.some(value=>value.length>1000))fail(413,'leadgen_snapshot_limit','Выберите отдельный проект или более короткий период.');
 const [projects,teams,sources,totals,byProject,byTeam,bySource,reasons]=collections;
 const metric=(row:Row)=>({received:Number(row.received)||0,leads:Number(row.leads)||0,tests:Number(row.tests)||0,valid:Number(row.valid)||0,duplicates:Number(row.duplicates)||0,junk:Number(row.junk)||0});
 const group=(facts:Row[],config:Row[])=>facts.map(row=>({id:row.id,name:config.find(value=>value.id===row.id)?.name??'Без названия',...metric(row)}));
 return{projects:projects.map(row=>configDto('projects',row)),teams:teams.map(row=>configDto('teams',row)),sources:sources.map(row=>configDto('sources',row)),clients:[],leads:[],deliveries:[],calls:[],events:[],operators:[],operatorGrants:[],report:{totals:metric(totals[0]??{}),byProject:group(byProject,projects),byTeam:group(byTeam,teams),bySource:group(bySource,sources),byClient:[],rejectionReasons:reasons.map(row=>({reason:row.reason,count:Number(row.count)}))}};
}

async function snapshot(db:D1Database,a:LeadgenActor,f:Filters){
 if(a.role==='tech')return technicalSnapshot(db,a,f);
 const filter=leadFilter(a,f),leadSql=`SELECT l.id FROM lg_leads l WHERE ${filter.sql}`,staffRole=['admin','operator'].includes(a.role),projectArgs:Param[]=[a.workspaceId];let projectScope='';
 if(a.role==='team'){projectScope=' AND EXISTS(SELECT 1 FROM lg_sources s WHERE s.workspace_id=p.workspace_id AND s.project_id=p.id AND s.team_id=?)';projectArgs.push(a.scopeId??'')}
 if(a.role==='client'){projectScope=' AND EXISTS(SELECT 1 FROM lg_clients c WHERE c.workspace_id=p.workspace_id AND c.project_id=p.id AND c.id=?)';projectArgs.push(a.scopeId??'')}
 if(a.role==='operator'){projectScope=' AND EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=p.workspace_id AND g.project_id=p.id AND g.user_id=? AND g.active=1)';projectArgs.push(a.userId)}
 if(f.projectId){projectScope+=' AND p.id=?';projectArgs.push(f.projectId)}
 const projectSql=`SELECT p.* FROM lg_projects p WHERE p.workspace_id=?${projectScope}`;
 const sourceArgs:Param[]=[a.workspaceId,...projectArgs];let sourceScope='';if(a.role==='team'){sourceScope=' AND s.team_id=?';sourceArgs.push(a.scopeId??'')}if(a.role==='client')sourceScope=' AND 0';if(f.sourceId){sourceScope+=' AND s.id=?';sourceArgs.push(f.sourceId)}
 const sourceSql=`SELECT s.* FROM lg_sources s WHERE s.workspace_id=? AND s.project_id IN (SELECT p.id FROM lg_projects p WHERE p.workspace_id=?${projectScope})${sourceScope}`;
 const teamSql=a.role==='admin'?'SELECT * FROM lg_teams WHERE workspace_id=?':`SELECT * FROM lg_teams WHERE workspace_id=? AND id IN (SELECT s.team_id FROM lg_sources s WHERE s.workspace_id=? AND s.project_id IN (SELECT p.id FROM lg_projects p WHERE p.workspace_id=?${projectScope})${sourceScope})`;
 const teamArgs=a.role==='admin'?[a.workspaceId]:[a.workspaceId,...sourceArgs];
 const clientArgs:Param[]=[a.workspaceId,...projectArgs];let clientScope='';if(a.role==='team')clientScope=' AND 0';if(a.role==='client'){clientScope=' AND c.id=?';clientArgs.push(a.scopeId??'')}
 const expenseClauses=['e.workspace_id=?'],expenseArgs:Param[]=[a.workspaceId];if(['client','operator'].includes(a.role))expenseClauses.push('0');else{expenseClauses.push(`e.project_id IN (SELECT p.id FROM lg_projects p WHERE p.workspace_id=?${projectScope})`);expenseArgs.push(...projectArgs);if(a.role==='team'){expenseClauses.push('EXISTS(SELECT 1 FROM lg_sources s WHERE s.workspace_id=e.workspace_id AND s.id=e.source_id AND s.team_id=?)');expenseArgs.push(a.scopeId??'')}}if(f.sourceId){expenseClauses.push('e.source_id=?');expenseArgs.push(f.sourceId)}if(f.teamId){expenseClauses.push('EXISTS(SELECT 1 FROM lg_sources s WHERE s.workspace_id=e.workspace_id AND s.id=e.source_id AND s.team_id=?)');expenseArgs.push(f.teamId)}if(f.from){expenseClauses.push('e.occurred_at>=?');expenseArgs.push(f.from)}if(f.to){expenseClauses.push('e.occurred_at<=?');expenseArgs.push(f.to)}
 const result=await db.batch([
  stmt(db,projectSql+' ORDER BY p.created_at,p.id LIMIT 10001',projectArgs),stmt(db,teamSql+' ORDER BY created_at,id LIMIT 10001',teamArgs),stmt(db,sourceSql+' ORDER BY s.created_at,s.id LIMIT 10001',sourceArgs),stmt(db,`SELECT c.* FROM lg_clients c WHERE c.workspace_id=? AND c.project_id IN (SELECT p.id FROM lg_projects p WHERE p.workspace_id=?${projectScope})${clientScope} ORDER BY c.created_at,c.id LIMIT 10001`,clientArgs),
  stmt(db,`SELECT l.* FROM lg_leads l WHERE ${filter.sql} ORDER BY l.created_at,l.id LIMIT 10001`,filter.args),
  stmt(db,`SELECT d.*,c.name AS client_name FROM lg_deliveries d JOIN lg_clients c ON c.workspace_id=d.workspace_id AND c.id=d.client_id WHERE d.workspace_id=? AND d.lead_id IN (${leadSql})${a.role==='client'?' AND d.client_id=?':''} ORDER BY d.created_at,d.id LIMIT 10001`,[a.workspaceId,...filter.args,...(a.role==='client'?[a.scopeId??'']:[])]),
  stmt(db,`SELECT c.*,${callOperatorNameSql('c')} AS operator_name FROM lg_calls c WHERE c.workspace_id=? AND c.lead_id IN (${leadSql})${staffRole?'':' AND 0'} ORDER BY c.occurred_at DESC,c.id LIMIT 10001`,[a.workspaceId,...filter.args]),
  stmt(db,`SELECT e.* FROM lg_events e WHERE e.workspace_id=? AND e.lead_id IN (${leadSql})${staffRole?'':' AND 0'} ORDER BY e.occurred_at DESC,e.id LIMIT 10001`,[a.workspaceId,...filter.args]),
  stmt(db,`SELECT f.* FROM lg_feedback f JOIN lg_deliveries d ON d.workspace_id=f.workspace_id AND d.id=f.delivery_id WHERE f.workspace_id=? AND d.lead_id IN (${leadSql})${a.role==='client'?' AND d.client_id=?':''} ORDER BY f.occurred_at,f.id LIMIT 10001`,[a.workspaceId,...filter.args,...(a.role==='client'?[a.scopeId??'']:[])]),
  stmt(db,`SELECT e.* FROM lg_spend e WHERE ${expenseClauses.join(' AND ')} ORDER BY e.occurred_at,e.id LIMIT 10001`,expenseArgs),
  stmt(db,`SELECT user_id AS id,name,project_ids_json FROM lg_members WHERE workspace_id=? AND status='active' AND app_role='manager' AND user_id IS NOT NULL${a.role==='admin'?'':' AND 0'} ORDER BY name,id LIMIT 501`,[a.workspaceId])
 ]);
 const collections=result.map(v=>(v.results??[]) as Row[]);if(collections.some(v=>v.length>10000))fail(413,'leadgen_snapshot_limit','В выбранном периоде слишком много данных. Укажите проект и более короткий период.');const [projects,teams,sources,clients,leads,deliveries,calls,events,feedback,expenses,members]=collections;const configs={projects,teams,sources,clients};
 return{projects:projects.map(v=>configDto('projects',v)),teams:teams.map(v=>configDto('teams',v)),sources:sources.map(v=>configDto('sources',v)),clients:clients.map(v=>configDto('clients',v)),leads:leads.map(v=>leadDto(a,v)),deliveries:deliveries.map(v=>deliveryDto(a,v)),calls:calls.map(v=>callDto(a,v)),events:events.map(v=>({id:v.id,leadId:v.lead_id,type:v.type,occurredAt:v.occurred_at,data:json(v.data_json,{})})),operators:staffRole?[{id:a.userId,name:a.label??'Сотрудник',projectIds:[]},...members.map(member=>({id:member.id,name:member.name,projectIds:json<string[]>(member.project_ids_json,[])}))]:[],operatorGrants:[],report:buildReport(a,leads,deliveries,feedback,expenses,configs,events)};
}

async function handleLeadgenInternal(request:Request,env:LeadgenEnv,actor:LeadgenActor):Promise<Response>{
 try{
  await validate(actor,env.DB);const url=new URL(request.url),path=url.pathname.replace(/^\/api\/(?:admin\/)?leadgen\/?/,'').split('/').filter(Boolean).map(decodeURIComponent),method=request.method.toUpperCase(),read=method==='GET';
  if(!['admin','tech','operator','team','client'].includes(actor.role))fail(403,'leadgen_forbidden','Откройте кабинет, назначенный вашей роли.');
  if(!/^\/api\/(?:admin\/)?leadgen(?:\/|$)/.test(url.pathname))fail(404,'leadgen_route_unavailable','Эта страница CRM недоступна.');
  if(path[0]==='sales-routing' && path.length<=2)return await salesRouting(request,env.DB,actor,path[1]);
  if(path.length===3&&path[0]==='leads'&&path[2]==='sold')return await handleSold(request,env.DB,actor,id.parse(path[1]));
  if(path.length===3&&path[0]==='leads'&&path[2]==='sales-result')return await salesResult(request,env.DB,actor,id.parse(path[1]),'crm');
  if(read&&path.length===1&&path[0]==='snapshot'){const filters=filterSchema.parse(Object.fromEntries(url.searchParams));return Response.json(await snapshot(env.DB,actor,filters))}
  if(read&&path.length===1&&path[0]==='report'){const filters=filterSchema.parse(Object.fromEntries(url.searchParams));return Response.json((await snapshot(env.DB,actor,filters)).report)}
  if(read&&path.length===1&&path[0]==='integrations'){admin(actor);return Response.json({destinations:[],jobs:[],mailboxes:[],telephony:await phoneAvailability(env.DB,actor,env.LEADGEN_SIP_ROUTES),externalDeliveryEnabled:false})}
  if(path.length===3&&path[0]==='leads'&&path[2]==='questionnaire'){
   if(!read)fail(405,'leadgen_method','Use GET.');
   const {questionnaire,formComment}=await leadSourceForm(env.DB,actor,id.parse(path[1]));
   return Response.json({questionnaire,formComment});
  }
  if(read&&path.length===3&&path[0]==='leads'&&path[2]==='comments'){
   if(!managerDeskStaff(actor))fail(403,'leadgen_forbidden','Откройте кабинет, назначенный вашей роли.');
   const leadId=id.parse(path[1]);await leadRow(env.DB,actor,leadId);
   return Response.json({comments:await leadComments(env.DB,actor,leadId)});
  }
  if(path.length===3&&path[0]==='leads'&&['partner-routing','send-to-partner'].includes(path[2])){
   if(!managerDeskStaff(actor))fail(403,'adu_partner_forbidden','Доступно менеджеру деска ADU.');
   const lead=await leadRow(env.DB,actor,id.parse(path[1]),'desk');
   if(lead.project_id!==aduPartnerDesk)fail(404,'adu_partner_desk','Передача по ZIP доступна для ADU.');
   const project=await entity(env.DB,actor,'lg_projects',aduPartnerDesk);
   if(path[2]==='partner-routing'&&read){
    const {zip}=z.object({zip:z.string().max(32).optional()}).strict().parse(Object.fromEntries(url.searchParams));
    return Response.json(await previewAduPartner(env.DB,lead,project,zip??null),{headers:{'Cache-Control':'no-store'}});
   }
   if(path[2]==='send-to-partner'&&method==='POST'&&!url.search){
    const input=z.object({revision:z.number().int().positive(),zip:z.string().regex(/^\d{5}$/),partnerId:z.guid()}).strict().parse(await request.json());
    await validate(actor,env.DB);
    return Response.json(await sendAduPartner(env.DB,actor,lead,project,leadScope(actor),input),{headers:{'Cache-Control':'no-store'}});
   }
   fail(405,'leadgen_method','Use GET for preview or POST to send.');
  }
  if(read&&path.length===2&&path[0]==='leads')return Response.json(await detail(env.DB,actor,id.parse(path[1])));
  if(['POST','PUT'].includes(method)&&['projects','teams','sources','clients'].includes(path[0])&&path.length===(method==='POST'?1:2))return Response.json(await saveConfig(env.DB,actor,path[0],await request.json(),method==='PUT'?id.parse(path[1]):undefined),{status:method==='POST'?201:200});
  if(method==='POST'&&path.length===1&&path[0]==='spend')return Response.json(await saveSpend(env.DB,actor,await request.json()),{status:201});
  if(method==='POST'&&path.join('/')==='leads/inbound')return Response.json(await receiveInboundLead(env.DB,actor,await request.json()),{status:201});
  if(method==='POST'&&path.join('/')==='leads/manual')return Response.json(await receiveManual(env.DB,actor,await request.json()),{status:201});
  if(method==='POST'&&path.length===3&&path[0]==='leads'){
   const leadId=id.parse(path[1]),action=path[2],body=await request.json();
   if(['qualify','answers','assign','start'].includes(action))return Response.json(await mutateLead(env.DB,actor,leadId,action,body));
   if(['consent-withdraw','withdraw-consent'].includes(action))return Response.json(await mutateLead(env.DB,actor,leadId,'consent-withdraw',body));
   if(action==='calls')return Response.json(await logCall(env.DB,actor,leadId,body));
   if(['tags','comments'].includes(action))return Response.json(await annotate(env.DB,actor,leadId,action,body,action==='comments'&&request.headers.get('Prefer')==='return=minimal'));
   if(action==='route'){z.object({}).strict().parse(body);return Response.json(await route(env.DB,actor,leadId))}
  }
  if(method==='POST'&&path.length===3&&path[0]==='deliveries'&&path[2]==='feedback')return Response.json(await receiveFeedback(env.DB,actor,id.parse(path[1]),await request.json()));
  if(['destinations','jobs','operator-grants','intake','forms','portal'].includes(path[0]))fail(503,'leadgen_feature_unavailable','Внешние подключения и дополнительные доступы в этой версии не настроены.');
  fail(404,'leadgen_route_unavailable','Действие CRM недоступно.');
 }catch(error){if(error instanceof RequestDenied)return Response.json({code:error.code,message:error.message},{status:error.status});if(error instanceof ApiError)return Response.json({code:error.code,message:error.message},{status:error.status});if(error instanceof z.ZodError||error instanceof SyntaxError||error instanceof URIError)return Response.json({code:'leadgen_input_invalid',message:'Проверьте обязательные поля и формат данных.'},{status:422});console.error('Leadgen database operation failed');return Response.json({code:'leadgen_operation_failed',message:'Не удалось сохранить изменения. Обновите страницу и повторите.'},{status:500})}
}

export async function handleLeadgenRequest(request:Request,env:LeadgenEnv,actor:LeadgenActor):Promise<Response>{
 if(actor.role==='finance'||actor.role==='supervisor'||actor.appRole==='supervisor')return Response.json({code:'site_role_route_forbidden'},{status:403});
 try{const response=await handleLeadgenInternal(request,env,actor);if(actor.membershipId)await validate(actor,env.DB);return response}
 catch(error){if(error instanceof RequestDenied)return Response.json({code:error.code,message:error.message},{status:error.status});throw error}
}
