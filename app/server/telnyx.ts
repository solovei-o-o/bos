import {paused,requireOpen,outboundOpen} from './voice-release.ts'
import { attemptLanguage,budgetMessage,reviewMessage } from './telnyx-limit-message.ts';
import type { PoolEntry } from '../lib/telnyx-holds.ts';
import { activeHold,changeHold,holdHistory } from './telnyx-holds.ts';
import { canUseHeldLine,deskLimitSql,usageQuery } from './telnyx-usage.ts';
import { lineProgress,type ProgressRead } from './telnyx-progress.ts';
import { changeLineBudget,lineBudgets } from './telnyx-line-limits.ts';
import { timingSafeEqual } from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';
import { aduPartnerDesk } from '../lib/adu-partner.ts';
import { clientZone } from '../lib/callback-time';
import { historyLineHeader, usesDeskRotation, telnyxPhonePath, telnyxPoolPath, telnyxProviderId, telnyxProviderPath, telnyxSocketPath, type TelnyxCall, type TelnyxOutboundPause } from '../lib/telnyx';
import { crmWorkspaceId, hasDeskSupervision, membershipFence, type ResolvedSiteActor } from './accounts';
import { browserIceServers, readBrowserGateway } from './browser-gateway';
import {dailyAttempts,deskAttempts,garagePrimaryAttempts,ordinaryReview,retryBudget,type PendingAttempt,type RetryEvidence} from './contact-limits.ts';
import { civilCalendar } from '../lib/civil-calendar.ts';
import { boundMutationBody, privateHeaders, RequestDenied } from './identity';
import { manualContactSql,noContactWithdrawal } from './manual-contact';
import { callFields } from './garage-call-history';
import { lineReviewGatewaySnapshot,saveLineReviewGatewaySnapshot } from './lineReview-call-audit';
import { garageCrew, garagePlan, withinGarageHours, transferAfter } from '../lib/garage-hours.ts';
import type { InboundPreview } from '../lib/inbound-preview.ts';
import { garageAgents,garagePhoneDesk,garageLandingDid,garageInboundOrder,garageRetiredOutboundDid,selectDeskLine,type GarageAgent } from './garage-phone-routing';

import { supplementalLines, extension, id, e164, sign, readConfig, streamRecording, type Config, type TelnyxEnvironment } from './telnyx-gateway';
export type { TelnyxEnvironment } from './telnyx-gateway';
type Actor = ResolvedSiteActor;
const unavailable = () => new RequestDenied(409,'telnyx_unavailable','Telnyx is unavailable for this line.');
const forbidden = () => new RequestDenied(403,'telnyx_forbidden','This phone line or call is outside your access.');
const inputError = (message:string) => new RequestDenied(422,'telnyx_input',message);
const json = (body:unknown) => Response.json(body,{headers:privateHeaders});
const bytesEqual = (a:string,b:string) => a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const laCalendar = civilCalendar(clientZone);
const hourlyLimit=12;
// ADU keeps the attempt ledger for attribution, rotation and other desks'
// recipient checks. Only the server-resolved assignment can select this policy.
const rotationOnly=(projectId?:string)=>projectId===aduPartnerDesk;
const rollingHourStart=(now:Date)=>new Date(now.getTime()-3600000).toISOString();
const missed = "c.direction='inbound' AND c.outcome IN ('missed','declined','busy','unavailable','failed')";
type StoredCall = TelnyxCall & {userId:string};
type AssignedLine = {extension:string;number:string;projectId:string;project:string;userId:string};
const outboundPauses = new Map<string, TelnyxOutboundPause & {from:string}>([
  ['+12025550176', {from:'2026-12-11T12:20:00.000Z',until:'2026-12-25T12:20:00.000Z',reason:'Spam Likely'}],
]);
const reserveNumbers = [
  ...supplementalLines.map(line=>line.number),
];
const configuredExtras = (config:Config|null) => config?.providerId===telnyxProviderId
  ? supplementalLines.filter(line=>config.lines.some(x=>x.extension===line.extension&&x.number===line.number)) : [];

function outboundPause(number:string, now:Date):TelnyxOutboundPause|undefined {
  const pause=outboundPauses.get(number);
  if(pause&&Date.parse(pause.from)<=now.getTime()&&now.getTime()<Date.parse(pause.until))return {until:pause.until,reason:pause.reason};
}

function requireOutboundLine(number:string,now:Date,heldUntil?:string|null){
  if(heldUntil&&heldUntil>now.toISOString())throw new RequestDenied(409,'telnyx_outbound_paused','Outbound calls on this line are paused.');
  if(outboundPause(number,now))throw new RequestDenied(409,'telnyx_outbound_paused','Outbound calls on this number are paused (Spam Likely).');
}

function quotaWindow(now:Date) {
  const today=laCalendar.date(now.getTime());
  return {since:laCalendar.boundary(today),resetAt:laCalendar.boundary(today,1)};
}

const assignedFrom = `FROM lg_phone_lines l
  JOIN lg_phone_providers v ON v.workspace_id=l.workspace_id AND v.id=l.provider_id AND v.kind='sip' AND v.enabled=1
  JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id AND p.active=1
  JOIN lg_operator_grants g ON g.workspace_id=l.workspace_id AND g.project_id=l.project_id AND g.user_id=l.user_id AND g.active=1
  JOIN lg_members m ON m.workspace_id=l.workspace_id AND m.user_id=l.user_id AND m.app_role='manager' AND m.status='active'
  WHERE l.workspace_id=? AND v.id=? AND l.enabled=1`;

async function assignedLines(db:D1Database,config:Config,actor?:Actor) {
  const fence=actor?membershipFence(actor):{sql:'1=1',values:[]};
  const rows = await db.prepare(`SELECT l.extension,p.id AS projectId,p.name AS project,l.user_id AS userId ${assignedFrom} AND (? IS NULL OR l.user_id=?) AND ${fence.sql} ORDER BY p.name,l.extension`)
    .bind(config.workspaceId,config.providerId,actor?.userId??null,actor?.userId??null,...fence.values)
    .all<Omit<AssignedLine,'number'>>();
  const numbers = new Map(config.lines.map(line=>[line.extension,line.number]));
  return rows.results.flatMap(row=>{
    const number=numbers.get(row.extension);
    return number?[{...row,number}]:[];
  });
}

function mayUseLine(actor:Actor) {
  return actor.appRole==='manager' && actor.membershipRole!=='desk_supervisor' && Boolean(actor.membershipId);
}

async function myLine(db:D1Database,config:Config,actor:Actor,ext:string) {
  if(!mayUseLine(actor))throw forbidden();
  const line=(await assignedLines(db,config,actor)).find(item=>item.extension===ext);
  if(!line)throw forbidden();
  return line;
}

export async function assignedTelnyxSocket(db:D1Database,actor:Actor,env:TelnyxEnvironment,projectId:string,ext:string) {
  await actor.validate(db);
  const config=readConfig(env);
  if(!config || actor.workspaceId!==config.workspaceId)throw unavailable();
  const line=await myLine(db,config,actor,ext);
  if(line.projectId!==projectId)throw forbidden();
  await actor.validate(db);
  return {wss:config.wss,authorization:sign(config.key,'telnyx.socket')};
}

function incomingScope(actor:Actor) {
  if(['owner','admin'].includes(actor.appRole))return {sql:'1=1',values:[]};
  if(hasDeskSupervision(actor))return {sql:'c.project_id IN (SELECT value FROM json_each(?))',values:[JSON.stringify(actor.projectIds)]};
  if(mayUseLine(actor))return {
    sql:`c.user_id=? AND EXISTS(SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=c.workspace_id
      AND g.user_id=c.user_id AND g.project_id=c.project_id AND g.active=1)`,values:[actor.userId],
  };
  throw forbidden();
}

function visibleCallScope(actor:Actor,config:Config) {
  const scope=incomingScope(actor);
  if(!config.hiddenCallIds.length)return scope;
  return {sql:scope.sql+' AND c.id NOT IN (SELECT value FROM json_each(?))',
    values:[...scope.values,JSON.stringify(config.hiddenCallIds)]};
}

function usNumber(value:string) {
  if(!/^[\d+(). -]{7,35}$/.test(value.trim()))return null;
  const phone=parsePhoneNumberFromString(value,'US');
  return phone?.country==='US'&&phone.isValid()&&!phone.ext ? phone.number : null;
}

async function callRoute(config:Config,line:AssignedLine,env:TelnyxEnvironment,request:Request,attemptId?:string,returning=false) {
  const gateway=readBrowserGateway(env.LEADGEN_WEBRTC_GATEWAY,config.workspaceId);
  const path=telnyxSocketPath+'?'+new URLSearchParams({projectId:line.projectId,extension:line.extension});
  const wss=new URL(path,request.url);wss.protocol='wss:';
  const expires=Math.floor(Date.now()/1000)+75;
  const ticket=attemptId?[line.extension,expires,attemptId].join('.'):null;
  const iceServers=await browserIceServers(gateway?.turn,'telnyx-'+line.extension);
  return {
    domain:config.domain,wss:wss.href,browserSocketPath:path,registration:'telnyx' as const,sipUri:'sip:telnyxweb-'+line.extension+'@'+config.domain,
    browserLogin:{extension:line.extension,password:sign(config.key,'telnyx.login.'+line.extension)},
    extensions:[line.extension],iceServers,
    ...(ticket?{browserTarget:'sip:a'+ticket+'.'+sign(config.key,(returning?'telnyx.return.':'telnyx.call.')+ticket).slice(0,20)+'@'+config.domain}:{}),
  };
}

const userCommands=z.discriminatedUnion('action',[
  z.object({action:z.literal('connect'),extension}).strict(),
  z.object({action:z.literal('dial'),extension,number:z.string().max(35).optional(),
    leadId:z.string().min(1).max(160).optional(),attemptId:id}).strict(),
  z.object({action:z.literal('preview'),missedId:id.optional(),projectId:z.string().min(1).max(160).optional(),
    number:z.string().max(35).optional(),leadId:z.string().min(1).max(160).optional()}).strict(),
  z.object({action:z.literal('dial-primary'),missedId:id.optional(),projectId:z.string().min(1).max(160).optional(),
    number:z.string().max(35).optional(),leadId:z.string().min(1).max(160).optional(),attemptId:id}).strict(),
  z.object({action:z.literal('seen'),id}).strict(),
  z.object({action:z.literal('voicemail'),id}).strict(),
  z.object({action:z.literal('conversation'),id}).strict(),
]);
const canContact = `l.is_test=0 AND l.confirmation_status<>'rejected' AND ${manualContactSql('l')}`;
const notOptedOut=noContactWithdrawal();
async function resolveDestination(db:D1Database,workspace:string,line:Pick<AssignedLine,"projectId">,leadId?:string,number?:string) {
  if(Boolean(number)===Boolean(leadId))throw inputError('Choose one lead or one phone number.');
  const selected=leadId?await db.prepare(`SELECT l.id,l.phone,l.zip FROM lg_leads l WHERE l.workspace_id=? AND l.project_id=?
    AND l.id=? AND l.operator_id IS NOT NULL AND ${canContact}`).bind(workspace,line.projectId,leadId).first<{id:string;phone:string;zip:string}>():null;
  if(leadId&&!selected)throw forbidden();
  const dial=usNumber(selected?.phone??number??'');
  if(!dial)throw inputError('Enter a valid US phone number.');
  const candidates=selected?[selected]:(await db.prepare(`SELECT l.id,l.zip FROM lg_leads l WHERE l.workspace_id=?
    AND l.project_id=? AND l.phone=? AND ${canContact} ORDER BY l.created_at DESC,l.id DESC LIMIT 2`)
    .bind(workspace,line.projectId,dial).all<{id:string;zip:string}>()).results;
  const allowed=await db.prepare(`SELECT ${notOptedOut} AS allowed`).bind(workspace,dial).first<number>('allowed');
  if(!allowed)throw new RequestDenied(409,'telnyx_contact_blocked','This number is on the do-not-call list.');
  const lead=candidates.length===1?candidates[0]:null;
  // Use the service area's default time zone when a manual call has no uniquely identified ZIP.
  if(!lead||!/^\d{5}$/.test(lead.zip))return {number:dial,leadId:lead?.id??null,zone:clientZone,projectId:line.projectId};
  const zones=(await db.prepare(`SELECT DISTINCT c.timezone FROM lg_clients c,json_each(c.zip_codes_json) z
    WHERE c.workspace_id=? AND c.project_id=? AND c.active=1 AND z.value=? LIMIT 2`)
    .bind(workspace,line.projectId,lead.zip).all<{timezone:string}>()).results;
  // Service A and ADU serve California. Outside its ZIP range use the desk's configured client timezone.
  const zone=zones.length===1?zones[0].timezone:zones.length===0&&/^9(?:[0-5]\d|6[01])\d{2}$/.test(lead.zip)?clientZone:null;
  if(!zone)throw new RequestDenied(409,'telnyx_contact_timezone','Verify the service timezone before calling.');
  return {number:dial,leadId:lead.id,zone,projectId:line.projectId};
}

type Destination=Awaited<ReturnType<typeof resolveDestination>>;

export function noSavedLine(workspace:string,number:string,project:string){
  return {sql:`NOT EXISTS(SELECT 1 FROM lg_telnyx_consumed d JOIN lg_telnyx_calls c
    ON c.workspace_id=d.workspace_id AND c.id=d.call_id
    WHERE d.workspace_id=? AND d.destination=? AND c.project_id=? AND c.direction='outbound'
      AND c.human_confirmed=1)`,values:[workspace,number,project]};
}

// Extra Garage calls require six actual Telnyx attempts, and never override a confirmed line.
export async function garageReserve(db:D1Database,w:string,user:string,destination:Destination|string,now:Date,
    language:ReturnType<typeof attemptLanguage>='en',pending?:PendingAttempt){
  const target=typeof destination==='string'?await resolveDestination(db,w,{projectId:garagePhoneDesk},destination):destination;
  const free=noSavedLine(w,target.number,garagePhoneDesk);
  const budget=retryBudget(w,target,now,pending);
  const lineSql=`EXISTS(SELECT 1 FROM lg_phone_groups g JOIN lg_phone_providers p
    ON p.workspace_id=g.workspace_id AND p.id=g.provider_id AND p.enabled=1 AND p.kind='voicemom' AND p.domain='192.0.2.83'
    JOIN lg_phone_lines l ON l.workspace_id=g.workspace_id AND l.provider_id=g.provider_id AND l.project_id=g.project_id
    WHERE g.workspace_id=? AND g.project_id=? AND l.user_id=? AND l.enabled=1)`;
  const lineArgs=[w,garagePhoneDesk,user];
  const sql=`(SELECT reason='fortnight' AND telnyx14>=${garagePrimaryAttempts} AND attempts14<${deskAttempts}
    AND attemptsToday<${dailyAttempts} AND mom14<${deskAttempts-garagePrimaryAttempts}
    FROM (${budget.sql})) AND ${notOptedOut} AND ${lineSql} AND ${outboundOpen} AND ${free.sql}`;
  const values=[...budget.values,w,target.number,...lineArgs,...free.values];
  const check=await db.prepare(`SELECT (${sql}) allowed,${lineSql} assigned`).bind(...values,...lineArgs).first<{allowed:number;assigned:number}>();
  if(!check?.assigned||!check.allowed){
    const when=reviewMessage(await ordinaryReview(db,w,target,now),language);
    const problem=check?.assigned?
      language==='ru'?'Достигнут общий лимит попыток Telnyx и VoiceMOM.':
      language==='he'?'המכסה המשותפת של Telnyx ו־VoiceMOM מוצתה.':'Customer limit reached across Telnyx and VoiceMOM.':
      language==='ru'?'Для Service A нет назначенной линии VoiceMOM.':
      language==='he'?'לא הוקצה לך קו VoiceMOM בפרויקט Service A.':'No active VoiceMOM line is assigned to you on Service A.';
    throw new RequestDenied(409,check?.assigned?'telnyx_limit':'telnyx_backup_unassigned',(problem+' '+when).trim());
  }
  return {sql,values};
}

// A fallback can remain open in a stale browser after another agent calls.
// Repeat the customer and pin checks in the actual VoiceMOM attempt INSERT.
export async function voiceMomAllowance(db:D1Database,w:string,user:string,projectId:string,leadId:string,now:Date,attemptId?:string){
  const pending=attemptId?{operator:user,lead:leadId,request:'phone:'+user+':'+attemptId}:undefined;
  const target=await resolveDestination(db,w,{projectId},leadId);
  const budget=retryBudget(w,target,now,pending);
  const row=await db.prepare(budget.sql).bind(...budget.values).first<RetryEvidence>();
  if(!row)throw unavailable();
  const {sql:unpinned,values:args}=noSavedLine(w,target.number,projectId);
  if(!await db.prepare('SELECT '+unpinned+' AS allowed').bind(...args).first<number>('allowed'))
    throw new RequestDenied(409,'telnyx_pinned_line','This contact can only be called from the saved Telnyx line.');
  if(projectId===garagePhoneDesk&&row.reason==='fortnight'&&row.telnyx14>=garagePrimaryAttempts){
    return garageReserve(db,w,user,target,now,'en',pending);
  }
  if(rotationOnly(projectId))return {sql:`${notOptedOut} AND ${unpinned} AND ${outboundOpen}`,values:[w,target.number,...args]};
  if(row.reason)throw limitError();
  return {sql:`(SELECT reason IS NULL FROM (${budget.sql})) AND ${unpinned} AND ${outboundOpen}`,values:[...budget.values,...args]};
}

function contactAllowance(workspace:string,target:Destination,now:Date) {
  const budget=retryBudget(workspace,target,now);
  // A held alternative can make rotation unavailable even on an unmetered
  // desk. Recheck the stop list on fallback, without applying Garage quotas.
  if(rotationOnly(target.projectId))return {
    sql:notOptedOut,values:[workspace,target.number],contactDay:budget.contactDay,
  };
  return {sql:`(SELECT reason IS NULL FROM (${budget.sql})) AND ${notOptedOut}`,
    values:[...budget.values,workspace,target.number],contactDay:budget.contactDay};
}

function callAllowance(workspace:string,line:AssignedLine,target:Destination,now:Date,limit:number,renewed=false) {
  const contact=contactAllowance(workspace,target,now);
  if(rotationOnly(line.projectId))return {
    sql:`${canUseHeldLine} AND ${notOptedOut}`,
    values:[workspace,line.number,now.toISOString(),workspace,target.number],
    contactDay:contact.contactDay,
  };
  const {since,resetAt}=quotaWindow(now);
  if(renewed)return {
    sql:`(SELECT count(*) FROM lg_telnyx_consumed WHERE workspace_id=? AND number=? AND started_at>=? AND started_at<?)<100
      AND ${canUseHeldLine} AND ${notOptedOut}`,
    values:[workspace,line.number,since,resetAt,workspace,line.number,now.toISOString(),workspace,target.number],
    contactDay:contact.contactDay,
  };
  const hourAgo=rollingHourStart(now);
  return {
    sql:`(SELECT count(*) FROM lg_telnyx_consumed WHERE workspace_id=? AND number=? AND started_at>=? AND started_at<?)<min(?,${deskLimitSql})
      AND (SELECT count(*) FROM lg_telnyx_consumed WHERE workspace_id=? AND number=? AND started_at>=?)<?
      AND ${canUseHeldLine} AND ${contact.sql}`,
    values:[workspace,line.number,since,resetAt,limit,workspace,line.number,workspace,line.number,hourAgo,hourlyLimit,workspace,line.number,now.toISOString(),...contact.values],
    contactDay:contact.contactDay,
  };
}

const limitError=()=>new RequestDenied(409,'telnyx_limit','A Telnyx volume, retry or voicemail limit has been reached.');


// Explain a failed manager request with the same query that governs the debit.
// This read never issues a ticket, discloses a customer identifier or changes routing.
async function deniedAttempt(db:D1Database,workspace:string,target:Destination,now:Date,
    language:ReturnType<typeof attemptLanguage>|undefined) {
  if(rotationOnly(target.projectId)){
    const allowed=await db.prepare(`SELECT ${notOptedOut} AS allowed`).bind(workspace,target.number).first<number>('allowed');
    return allowed?unavailable():new RequestDenied(409,'telnyx_contact_blocked','This number is on the do-not-call list.');
  }
  if(!language||!target.leadId)return limitError();
  const report=retryBudget(workspace,target,now);
  const row=await db.prepare(`SELECT * FROM (${report.sql}) WHERE ${notOptedOut}`)
    .bind(...report.values,workspace,target.number).first<RetryEvidence>();
  if(!row)return new RequestDenied(409,'telnyx_contact_blocked','This number is on the do-not-call list.');
  if(!row.reason)return limitError();
  const review=row.reason==='fortnight'?await ordinaryReview(db,workspace,target,now):undefined;
  return new RequestDenied(409,'telnyx_limit',budgetMessage({...row,reason:row.reason},target.zone,language,review));
}

async function lineUsage(db:D1Database,workspaceId:string,numbers:string[],now:Date,explain=false,mode:ProgressRead='read') {
  const {since,resetAt}=quotaWindow(now);
  const query=usageQuery(workspaceId,numbers,since,resetAt,rollingHourStart(now),hourlyLimit,explain);
  const {results}=await db.prepare(query.sql).bind(...query.values)
    .all<{number:string;used:number;hourlyUsed:number;firstUse:string|null;ceiling:number;hourlyAnchor?:string|null;
      holdInfo:string|null;restart:string;cached:string|null}>();
  const reports=await lineProgress(db,workspaceId,results,since,mode);
  return new Map(results.map(({number,used,hourlyUsed,hourlyAnchor,holdInfo,ceiling})=>{
    const report=reports.get(number)!;
    const limit=Math.min(ceiling,report.step);
    // Both windows must allow a regular call. A missed call can have a separate allowance.
    const next=explain?Math.max(used>=limit?Date.parse(resetAt):0,hourlyAnchor?Date.parse(hourlyAnchor)+3600001:0):0;
    const reviewAt=next?new Date(Math.ceil(next/60000)*60000).toISOString():undefined;
    return [number,{limit,report,ceiling,used,hourlyUsed,hourlyAnchor,reviewAt,
      pause:outboundPause(number,now)??activeHold(holdInfo?JSON.parse(holdInfo):undefined,now)}] as const;
  }));
}

function isGarageLine(line: AssignedLine) {
  return line.projectId===garagePhoneDesk;
}

const garageUser = (agent:GarageAgent) => 'member/'+garageAgents[agent].member;
const garageAgentFor = (userId:string|null|undefined) => (['earlyOperator','lateOperator'] as const)
  .find(agent=>garageUser(agent)===userId)??null;

async function garageOnShift(db:D1Database,workspace:string) {
  const active=await db.prepare(`SELECT user_id AS userId FROM lg_agent_shifts WHERE workspace_id=? AND project_id=?
    AND ended_at IS NULL AND state IN ('available','on_call','ringing') AND user_id IN (?,?)
    AND NOT EXISTS(SELECT 1 FROM lg_shift_deadlines d WHERE d.shift_id=lg_agent_shifts.id AND d.workspace_id=lg_agent_shifts.workspace_id AND d.due_at<=?)`)
    .bind(workspace,garagePhoneDesk,garageUser('earlyOperator'),garageUser('lateOperator'),new Date().toISOString()).all<{userId:string}>();
  return new Set(active.results.flatMap(row=>garageAgentFor(row.userId)??[]));
}

function garageRingingLine(lines:AssignedLine[],agent:GarageAgent|undefined,called?:string) {
  const available=lines.filter(line=>isGarageLine(line)&&agent&&line.userId===garageUser(agent));
  return available.find(line=>line.number===called)??available.find(line=>line.number!==garageRetiredOutboundDid);
}

// Shared decision for the webhook and admin preview. It performs only reads.
// No reservation, call row, notification, provider request, or quota debit here.
async function garageDestination(db:D1Database,w:string,lines:AssignedLine[],original:AssignedLine,
    remote:string|null,now:Date) {
  const number=original.number;
  const previous=remote?await db.prepare(`WITH attempts AS (
    SELECT c.user_id,c.lead_id,d.started_at,c.id FROM lg_telnyx_consumed d
    JOIN lg_telnyx_calls c ON c.workspace_id=d.workspace_id AND c.id=d.call_id
    LEFT JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id AND l.project_id=c.project_id
    WHERE c.workspace_id=? AND c.project_id=? AND c.direction='outbound' AND d.destination=?
      AND (c.lead_id IS NULL OR (l.phone=? AND l.is_test=0))
    UNION ALL
    SELECT c.operator_id,c.lead_id,c.occurred_at,c.id FROM lg_calls c JOIN lg_leads l
      ON l.workspace_id=c.workspace_id AND l.id=c.lead_id
    WHERE c.workspace_id=? AND l.project_id=? AND l.phone=? AND l.is_test=0
      AND c.request_id LIKE 'phone:%' AND c.outcome<>'attempted'
  ) SELECT user_id AS userId,lead_id AS leadId FROM attempts WHERE user_id IN (?,?)
    ORDER BY started_at DESC,id DESC LIMIT 1`)
    .bind(w,garagePhoneDesk,remote,remote,w,garagePhoneDesk,remote,garageUser('earlyOperator'),garageUser('lateOperator'))
    .first<{userId:string;leadId:string|null}>():null;
  const last=garageAgentFor(previous?.userId);
  const landing=number===garageLandingDid&&!last;
  const kind=landing?'landing' as const:last?'callback' as const:'direct' as const;
  const onShift=await garageOnShift(db,w);
  const preferred=landing?null:last??garageAgentFor(original.userId);
  const reachable=new Set(garageCrew.filter(agent=>garageRingingLine(lines,agent,number)));
  const plan=garagePlan(now,onShift,preferred,landing,reachable,!!garageRingingLine(lines,'earlyOperator'));
  const selected=garageRingingLine(lines,plan.first??undefined,number);
  const expected=landing?garageInboundOrder(now,new Set(garageCrew),null)[0]:preferred;
  const from=selected&&expected&&selected.userId!==garageUser(expected)?garageUser(expected):null;
  const missingLine=!!expected&&onShift.has(expected)&&withinGarageHours(now,expected)&&!reachable.has(expected);
  return {selected,previous,last,from,kind,plan,onShift,reachable,missingLine};
}

export async function reviewInbound(db:D1Database,config:Config,projectId:string,number:string,
    leadId:string|undefined,now:Date):Promise<InboundPreview> {
  const w=config.workspaceId,at=now.toISOString();
  const lines=await assignedLines(db,config);
  const original=lines.find(line=>line.number===number&&line.projectId===projectId);
  const remote=leadId?await db.prepare(`SELECT phone FROM lg_leads WHERE workspace_id=? AND project_id=? AND id=? AND is_test=0`)
    .bind(w,projectId,leadId).first<string>('phone'):null;
  if(leadId&&(!remote||!usNumber(remote)))throw inputError('A lead with a valid phone number on this desk is required.');
  if(!original)return {at,kind:'unassigned',first:null,next:null,seconds:0,previous:null,redirectedFrom:null,names:{}};
  const route=isGarageLine(original)?await garageDestination(db,w,lines,original,remote?usNumber(remote):null,now):null;
  const recipients=route?garageCrew.map(garageUser):[original.userId];
  const members=await db.prepare(`SELECT user_id AS userId,name FROM lg_members
    WHERE workspace_id=? AND app_role='manager' AND user_id IN (SELECT value FROM json_each(?))`)
    .bind(w,JSON.stringify(recipients)).all<{userId:string;name:string}>();
  const names=Object.fromEntries(members.results.map(row=>[row.userId,row.name]));
  if(!route)return {at,kind:'direct',first:original.userId,next:null,seconds:28,previous:null,redirectedFrom:null,names};
  const state=(agent:GarageAgent)=>({userId:garageUser(agent),onShift:route.onShift.has(agent),
    inHours:withinGarageHours(now,agent),hasLine:route.reachable.has(agent)});
  return {at,kind:route.kind,first:route.selected?.userId??null,
    next:route.plan.next?garageUser(route.plan.next):null,seconds:route.selected?route.plan.seconds:0,
    previous:route.previous?.userId??null,redirectedFrom:route.from,names,
    garage:{earlyOperator:state('earlyOperator'),lateOperator:state('lateOperator')}};
}

const consumedOrder = `FROM lg_telnyx_calls c JOIN lg_telnyx_consumed d ON d.workspace_id=c.workspace_id AND d.call_id=c.id
  WHERE c.workspace_id=? AND c.provider_id=? AND c.user_id=? AND c.project_id=? AND c.direction='outbound'`;

// Index by the normalized destination, including calls made from the dialpad.
// A provider answer may be voicemail. Only an explicit human confirmation pins a line.
const destinationOrder = `FROM lg_telnyx_consumed d JOIN lg_telnyx_calls c
    ON c.workspace_id=d.workspace_id AND c.id=d.call_id
  WHERE d.workspace_id=? AND d.destination=? AND c.provider_id=? AND c.project_id=? AND c.direction='outbound'
  ORDER BY c.human_confirmed DESC,
    CASE WHEN c.human_confirmed=1 THEN d.started_at END ASC,
    CASE WHEN c.human_confirmed=1 THEN d.rowid END ASC,
    d.started_at DESC,d.rowid DESC LIMIT 1`;
const newLeadOrder = consumedOrder+' AND c.advances_rotation=1 ORDER BY d.started_at DESC,d.rowid DESC LIMIT 1';

// A new missed call renews one return for that customer, never the whole DID.
// Recheck in the gateway INSERT so concurrent authorizations cannot spend it twice.
function returnEvidence(config:Config,line:AssignedLine,number:string) {
  return {sql:`SELECT c.id,c.line_number AS number FROM lg_telnyx_calls c
    WHERE c.workspace_id=? AND c.provider_id=? AND c.project_id=? AND c.remote_number=?
      AND c.user_id=? AND ${missed} AND c.ended_at IS NOT NULL
      AND c.id=(SELECT i.id FROM lg_telnyx_calls i WHERE i.workspace_id=c.workspace_id
        AND i.provider_id=c.provider_id AND i.project_id=c.project_id AND i.remote_number=c.remote_number
        AND i.direction='inbound' AND i.id NOT IN (SELECT value FROM json_each(?))
        ORDER BY i.offered_at DESC,i.id DESC LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM lg_telnyx_consumed d JOIN lg_telnyx_calls o
        ON o.workspace_id=d.workspace_id AND o.id=d.call_id WHERE d.workspace_id=c.workspace_id
        AND d.destination=c.remote_number AND o.project_id=c.project_id AND o.provider_id=c.provider_id
        AND d.started_at>=c.ended_at)`,
    values:[config.workspaceId,config.providerId,line.projectId,number,line.userId,JSON.stringify(config.hiddenCallIds)]};
}

async function deskOutbound(db:D1Database,config:Config,lines:AssignedLine[],target:Destination|null,now:Date,
    usage:Awaited<ReturnType<typeof lineUsage>>,language?:ReturnType<typeof attemptLanguage>,
    callback?:{id:string}|{line:string},allowReserve=false) {
  const [anchor]=lines, garage=isGarageLine(anchor);
  const number=target?.number??'';
  const active=lines.filter(line=>line.number!==garageRetiredOutboundDid);
  const budget=garage&&target?.leadId?retryBudget(config.workspaceId,target,now):null;
  const scope=[config.workspaceId,config.providerId,anchor.userId,anchor.projectId];
  const destination=[config.workspaceId,number,config.providerId,anchor.projectId];
  // Explicit clicks retain their original DID. Only the newest missed inbound can
  // grant a fresh return, including for a lead card or a pre-upgrade browser tab.
  const explicit=callback&&'id' in callback?await db.prepare(`SELECT c.line_number AS number FROM lg_telnyx_calls c
    WHERE c.workspace_id=? AND c.provider_id=? AND c.project_id=? AND c.remote_number=?
      AND c.user_id=? AND ${missed} AND c.id NOT IN (SELECT value FROM json_each(?)) AND c.id=?`)
    .bind(config.workspaceId,config.providerId,anchor.projectId,number,anchor.userId,
      JSON.stringify(config.hiddenCallIds),callback.id).first<{number:string}>():null;
  const freshQuery=returnEvidence(config,anchor,number);
  const fresh=number?await db.prepare(freshQuery.sql).bind(...freshQuery.values).first<{id:string;number:string}>():null;
  const returnLine=callback?('line' in callback?callback.line:explicit?.number):fresh?.number;
  if(callback&&!returnLine)throw forbidden();
  const renewed=!!fresh&&fresh.number===returnLine&&(!callback||!('id' in callback)||callback.id===fresh.id);
  const [previous,contact,retries]=await Promise.all([
    garage?db.prepare('SELECT c.id,c.extension '+newLeadOrder).bind(...scope).first<{id:string;extension:string}>():null,
    number?db.prepare('SELECT c.id,c.line_number AS number,c.human_confirmed AS confirmed '+destinationOrder)
      .bind(...destination).first<{id:string;number:string;confirmed:number}>():null,
    budget&&!renewed?db.prepare(budget.sql).bind(...budget.values).first<RetryEvidence>():null,
  ]);
  if(retries?.reason){
    if(allowReserve&&!contact?.confirmed&&garage&&target?.leadId&&!returnLine&&retries.reason==='fortnight'&&retries.telnyx14>=garagePrimaryAttempts){
      await garageReserve(db,config.workspaceId,anchor.userId,target,now,language);
      return {line:anchor,exhausted:true,reserve:true,advances:false,returning:false,renewed:false,pinned:!!contact?.confirmed,
        guard:{sql:'0',values:[] as string[]}};
    }
    if(language&&target){
      const review=retries.reason==='fortnight'?await ordinaryReview(db,config.workspaceId,target,now):undefined;
      throw new RequestDenied(409,'telnyx_limit',budgetMessage({...retries,reason:retries.reason},target.zone,language,review));
    }
    const messages={
      voicemail:'Voicemail was marked on two different days in the last 14 days. Calls are paused for this lead.',
      day:'The daily attempt limit for this lead has been reached across all lines.',
      fortnight:'The 14-day attempt limit for this lead has been reached across all lines.',
    };
    throw new RequestDenied(409,'telnyx_limit',messages[retries.reason]);
  }
  const canDial=(line:AssignedLine)=>{
    const row=usage.get(line.number);
    if(rotationOnly(line.projectId))return !!row&&!row.pause;
    if(renewed)return !!row&&!row.pause&&row.used<100;
    return !!row&&!row.pause&&row.used<row.limit&&row.hourlyUsed<hourlyLimit;
  };
  if(returnLine&&contact?.confirmed&&returnLine!==contact.number)
    throw new RequestDenied(409,'telnyx_pinned_unavailable','The missed call and confirmed conversation used different lines. Ask your supervisor.');
  // Keep the confirmation and the atomic guard global. If the last unanswered
  // call came from another seat, continue this seat's rotation for the same
  // destination instead of restarting on its first number every time.
  const prior=garage&&contact&&!contact.confirmed&&!returnLine&&!active.some(item=>item.number===contact.number)
    ?await db.prepare(`SELECT c.line_number AS number FROM lg_telnyx_consumed d JOIN lg_telnyx_calls c
        ON c.workspace_id=d.workspace_id AND c.id=d.call_id
        WHERE d.workspace_id=? AND d.destination=? AND c.provider_id=? AND c.project_id=?
          AND c.direction='outbound' AND c.user_id=? AND c.line_number IN (SELECT value FROM json_each(?))
        ORDER BY d.started_at DESC,d.rowid DESC LIMIT 1`)
      .bind(...destination,anchor.userId,JSON.stringify(active.map(item=>item.number))).first<{number:string}>():null;
  const history=returnLine?{number:returnLine,confirmed:true}:contact && {number:prior?.number??contact.number,confirmed:!!contact.confirmed};
  const line=selectDeskLine(active,history,previous?.extension??null,canDial);
  if(!line && history?.confirmed){
    const own=active.find(item=>item.number===history.number);
    if(!own)throw new RequestDenied(409,'telnyx_pinned_unavailable','This contact is linked to a different or inactive line. Ask your supervisor.');
    const row=usage.get(own.number);
    if(row?.pause)requireOutboundLine(own.number,now,row.pause.until);
    if(rotationOnly(own.projectId))throw unavailable();
    if(renewed)throw new RequestDenied(409,'telnyx_pinned_limit','Carrier limit reached. Try after midnight in Los Angeles.');
    const daily=row&&row.used>=row.limit;
    const until=daily?Date.parse(quotaWindow(now).resetAt):0;
    const last=row&&row.hourlyUsed>=hourlyLimit?await db.prepare(`SELECT started_at FROM lg_telnyx_consumed
      WHERE workspace_id=? AND number=? AND started_at>=? ORDER BY started_at DESC LIMIT 1 OFFSET ${hourlyLimit-1}`)
      .bind(config.workspaceId,own.number,rollingHourStart(now)).first<string>('started_at'):null;
    const review=reviewMessage(Math.max(until,last?Date.parse(last)+3600001:0),language??'en');
    const explanation=language==='ru'?(daily?'Дневной лимит закреплённой линии исчерпан.':'Часовой лимит закреплённой линии исчерпан.'):
      language==='he'?(daily?'המכסה היומית של הקו הקבוע מוצתה.':'המכסה השעתית של הקו הקבוע מוצתה.'):
      daily?'The saved line has reached its daily limit.':'The saved line has reached its rolling hourly limit.';
    throw new RequestDenied(409,'telnyx_pinned_limit',explanation+' '+review);
  }
  // Check the same contact atomically with the quota debit. A second tab, or a
  // confirmation after the user opened the dialer, must not consume a stale route.
  const guard={sql:'(SELECT c.id || c.human_confirmed '+destinationOrder+') IS ?',
    values:[...destination,contact?contact.id+String(contact.confirmed):null]};
  if(renewed){
    guard.sql+=' AND EXISTS ('+freshQuery.sql+' AND c.id=? AND c.line_number=?)';
    guard.values.push(...freshQuery.values,fresh.id,fresh.number);
  }
  if(garage&&!contact&&!returnLine){
    guard.sql+=' AND (SELECT c.id '+newLeadOrder+') IS ?';
    guard.values.push(...scope,previous?.id??null);
  }
  return {line:line??anchor,exhausted:!line,advances:garage&&!contact&&!returnLine,renewed,returning:!!returnLine,pinned:!!history?.confirmed,guard};
}

// Consuming the gateway ticket is the point at which an outbound attempt actually starts.
const lastOutbound = `FROM lg_telnyx_calls c JOIN lg_telnyx_consumed d ON d.workspace_id=c.workspace_id AND d.call_id=c.id
  WHERE c.workspace_id=? AND c.provider_id=? AND c.user_id=? AND c.project_id=? AND c.direction='outbound'
  ORDER BY d.started_at DESC,d.rowid DESC LIMIT 1`;

async function outboundChoice(db:D1Database,config:Config,lines:AssignedLine[],usage:Awaited<ReturnType<typeof lineUsage>>) {
  const {userId,projectId}=lines[0];
  const scope=[config.workspaceId,config.providerId,userId,projectId];
  const rotates=config.roundRobinUsers.has(userId)&&lines.length>1;
  const previous=rotates?await db.prepare('SELECT c.id,c.extension '+lastOutbound).bind(...scope).first<{id:string;extension:string}>():null;
  const start=lines.findIndex(line=>line.extension===previous?.extension)+1;
  const ordered=lines.slice(start).concat(lines.slice(0,start));
  const line=ordered.find(line=>{
    const row=usage.get(line.number);
    return row&&!row.pause&&row.used<row.limit&&row.hourlyUsed<hourlyLimit;
  });
  return {line:line??lines[0],exhausted:!line,
    guard:rotates?{sql:'(SELECT c.id '+lastOutbound+') IS ?',values:[...scope,previous?.id??null]}:{sql:'1=1',values:[]}};
}

// The dialer and admin diagnostics must make the same decision. This helper is
// read-only. Issuing a one-use ticket and consuming it remain in the original paths.
async function selectRoute(db:D1Database,config:Config,actor:Pick<Actor,'workspaceId'|'userId'>,
  lines:AssignedLine[],now:Date,data:{leadId?:string;number?:string;missedId?:string},requested?:AssignedLine,
  language?:ReturnType<typeof attemptLanguage>) {
  const target=await resolveDestination(db,actor.workspaceId,lines[0],data.leadId,data.number);
  if(data.missedId&&!usesDeskRotation(lines[0].projectId))throw forbidden();
  const usage=await lineUsage(db,actor.workspaceId,lines.map(l=>l.number),now);
  const policy=usesDeskRotation(lines[0].projectId)?await deskOutbound(db,config,lines,target,now,usage,language,data.missedId?{id:data.missedId}:undefined,!!data.leadId&&!requested&&!data.missedId):null;
  const {line,exhausted}=policy??(requested?{line:requested,exhausted:false}:
    await outboundChoice(db,config,lines,usage));
  if(requested && exhausted){
    if(!rotationOnly(line.projectId))throw limitError();
    requireOutboundLine(requested.number,now,usage.get(requested.number)?.pause?.until);
    throw unavailable();
  }
  if(requested && requested.extension!==line.extension)throw unavailable();
  if(exhausted){
    if(policy?.reserve)return {exhausted:true as const,target,line,policy};
    const {sql,values}=contactAllowance(actor.workspaceId,target,now);
    if(!await db.prepare(`SELECT ${sql} AS allowed`).bind(...values).first<number>('allowed'))
      throw await deniedAttempt(db,actor.workspaceId,target,now,language);
    if(!target.leadId){
      if(rotationOnly(line.projectId))throw unavailable();
      throw new RequestDenied(409,'telnyx_limit','Telnyx line limits reached. Open a matching lead to call with VoiceMOM.');
    }
    if(usesDeskRotation(line.projectId)&&!await db.prepare(`SELECT 1 FROM lg_phone_groups g
      JOIN lg_phone_providers p ON p.workspace_id=g.workspace_id AND p.id=g.provider_id AND p.enabled=1 AND p.kind='voicemom'
      JOIN lg_phone_lines l ON l.workspace_id=g.workspace_id AND l.provider_id=g.provider_id AND l.project_id=g.project_id AND l.enabled=1
      WHERE g.workspace_id=? AND g.project_id=? AND l.user_id=?`).bind(actor.workspaceId,line.projectId,actor.userId).first()){
      throw new RequestDenied(409,'telnyx_backup_unassigned',rotationOnly(line.projectId)
        ?'No eligible Telnyx line. No VoiceMOM line is assigned to your account.'
        :'Telnyx line limits reached. No VoiceMOM line is assigned to your account.');
    }
    return {exhausted:true as const,target,line,policy};
  }
  const current=usage.get(line.number)!;
  requireOutboundLine(line.number,now,current.pause?.until);
  const allowance=callAllowance(actor.workspaceId,line,target,now,current.limit,policy?.renewed);
  if(!await db.prepare(`SELECT ${allowance.sql} AS allowed`).bind(...allowance.values).first<number>('allowed'))
    throw await deniedAttempt(db,actor.workspaceId,target,now,language);
  return {exhausted:false as const,target,line,policy};
}

/** Local policy result only. Never returns registration data, signs a ticket, or contacts a carrier. */
export async function reviewLeadRoute(db:D1Database,config:Config,projectId:string,userId:string,leadId:string,now:Date) {
  const owned=(await assignedLines(db,config)).filter(l=>l.projectId===projectId&&l.userId===userId);
  const allowed=owned.filter(l=>l.number!==garageRetiredOutboundDid);
  const {workspaceId}=config;
  if(!allowed.length)return {status:'no_line'};
  let blocked:string|undefined;
  let route:Awaited<ReturnType<typeof selectRoute>>|undefined;
  try {
    route=await selectRoute(db,config,{workspaceId,userId},owned,now,{leadId});
  } catch(error) {
    if(!(error instanceof RequestDenied))throw error;
    blocked=error.code;
  }
  if(blocked==='telnyx_forbidden') {
    const reason=await db.prepare(`SELECT CASE
      WHEN is_test=1 THEN 'test_lead'
      WHEN json_type(consent_json,'$.allowed')='false' OR json_extract(consent_json,'$.withdrawnAt') IS NOT NULL THEN 'telnyx_contact_blocked'
      WHEN confirmation_status='rejected' THEN 'rejected_lead'
      WHEN quality_status<>'valid' OR duplicate_of IS NOT NULL THEN 'lead_quality'
      WHEN operator_id IS NULL THEN 'no_agent'
      ELSE 'telnyx_forbidden' END AS reason FROM lg_leads WHERE workspace_id=? AND project_id=? AND id=?`)
      .bind(workspaceId,projectId,leadId).first<string>('reason');
    return {status:reason??'telnyx_forbidden'};
  }
  if(blocked&&!['telnyx_limit','telnyx_pinned_limit','telnyx_pinned_unavailable','telnyx_backup_unassigned','telnyx_outbound_paused'].includes(blocked)){
    return {status:blocked};
  }
  const target=route?.target??await resolveDestination(db,workspaceId,owned[0],leadId);
  const numbers=allowed.map(l=>l.number);
  const budget=retryBudget(workspaceId,target,now);
  const [summary,usage,saved]=await Promise.all([
    db.prepare(budget.sql).bind(...budget.values).first<RetryEvidence>(),
    lineUsage(db,workspaceId,numbers,now,true),
    // A blocked route throws before returning its line. Recover only an
    // explicit conversation pin, never the most recent unanswered attempt.
    blocked&&usesDeskRotation(projectId)?db.prepare('SELECT c.line_number AS number,c.human_confirmed AS confirmed '+destinationOrder)
      .bind(workspaceId,target.number,config.providerId,projectId).first<{number:string;confirmed:number}>():null,
  ]);
  if(!summary)throw unavailable();
  const unmetered=rotationOnly(projectId);
  const reason=unmetered?null:summary.reason;
  const {attemptsToday,attempts14,voicemailDays,dayLimit,fortnightLimit}=summary;
  const lines=numbers.flatMap(number=>{
    const row=usage.get(number);
    if(!row)return [];
    return [{number,used:row.used,limit:unmetered?0:row.limit,hourlyUsed:row.hourlyUsed,hourlyLimit:unmetered?0:hourlyLimit,
      pausedUntil:row.pause?.until??null,
      // The inclusive SQL window still counts the debit at exactly +60m.
      hourlyResetAt:!unmetered&&row.hourlyAnchor?new Date(Date.parse(row.hourlyAnchor)+3600001).toISOString():null,
      pair:null}];
  });
  const pinned=!!(route?.policy?.pinned||saved?.confirmed);
  const next=reason==='fortnight'?await ordinaryReview(db,workspaceId,target,now):undefined;
  return {
    status:blocked==='telnyx_limit'&&reason?'limit_'+reason:blocked??(route?.exhausted?'reserve':'eligible'),
    line:route&&!route.exhausted?route.line.number:saved?.confirmed&&numbers.includes(saved.number)?saved.number:null,
    pinned,attemptsToday,attempts14,voicemailDays,contactDay:budget.contactDay,
    limits:{shared:true,dayLimit:unmetered?0:dayLimit,fortnightLimit:unmetered?0:fortnightLimit,contactZone:target.zone,lines,
      ...(unmetered?{rotationOnly:true}:{}),
      telnyx14:summary.telnyx14,mom14:summary.mom14,
      ordinaryReviewAt:next?new Date(Math.ceil(next/60_000)*60_000).toISOString():undefined,
      customerResetAt:civilCalendar(target.zone).boundary(budget.contactDay,1),lineResetAt:quotaWindow(now).resetAt},
  };
}

export async function shiftLineInventory(db:D1Database,config:Config,at:Date,current:boolean) {
  const [assigned,usage]=await Promise.all([
    assignedLines(db,config),lineUsage(db,config.workspaceId,config.lines.map(l=>l.number),at),
  ]);
  return config.lines.flatMap(({number,extension})=>{
    const info=usage.get(number);
    if(!info)return [];
    const link=assigned.find(l=>l.extension===extension);
    const unmetered=rotationOnly(link?.projectId);
    return [{number,extension,...(unmetered?{rotationOnly:true}:{}),assignment:current&&link?{projectId:link.projectId,userId:link.userId}:null,
      used:info.used,limit:unmetered?null:info.limit,pausedUntil:current?info.pause?.until??null:null,
      hourlyUsed:current?info.hourlyUsed:null,hourlyLimit:unmetered?null:hourlyLimit,inboundOnly:number===garageRetiredOutboundDid}];
  });
}

async function recording(request:Request,db:D1Database,actor:Actor,config:Config,callId:string) {
  const scope=visibleCallScope(actor,config);
  const exists=await db.prepare(`SELECT 1 FROM lg_telnyx_calls c WHERE c.workspace_id=? AND c.provider_id=? AND c.id=?
    AND c.recording_ready=1 AND c.outcome='completed' AND ${scope.sql}`)
    .bind(actor.workspaceId,config.providerId,callId,...scope.values).first();
  if(!exists)throw forbidden();
  return streamRecording(db,actor,config,callId,new URL(request.url).searchParams.has('download'));
}

export async function handleTelnyxPhone(request:Request,db:D1Database,actor:Actor,env:TelnyxEnvironment) {
  const url=new URL(request.url),config=readConfig(env);
  await actor.validate(db);
  if(url.pathname===telnyxPoolPath){
    if(url.search||!['owner','admin'].includes(actor.appRole)||actor.workspaceId!==crmWorkspaceId)throw forbidden();
    const scoped=config?.workspaceId===actor.workspaceId?config:null;
    const now=new Date();
    const assigned=scoped?await assignedLines(db,scoped):[];
    const eligible=assigned.filter(l=>l.number!==garageRetiredOutboundDid&&!outboundPause(l.number,now));
    if(request.method!=='GET'&&!(request.method==='POST'&&scoped))throw forbidden();
    const w=actor.workspaceId;
    const [pool,history]=await Promise.all([
      db.prepare(`WITH pool AS (
        SELECT workspace_id,extension,number FROM lg_telnyx_pool WHERE workspace_id=?
        UNION ALL SELECT ?,json_extract(value,'$.extension'),json_extract(value,'$.number') FROM json_each(?)
        WHERE NOT EXISTS (SELECT 1 FROM lg_telnyx_pool WHERE workspace_id=? AND (extension=json_extract(value,'$.extension') OR number=json_extract(value,'$.number')))
      ) SELECT n.extension,n.number,m.name AS manager,p.name AS desk,coalesce(v.enabled*l.enabled,0) AS enabled
        FROM pool n LEFT JOIN lg_phone_providers v ON v.workspace_id=n.workspace_id AND v.id=?
        LEFT JOIN lg_phone_lines l ON l.workspace_id=v.workspace_id AND l.provider_id=v.id AND l.extension=n.extension
        LEFT JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id
        LEFT JOIN lg_members m ON m.workspace_id=l.workspace_id AND m.user_id=l.user_id AND m.status='active'
        ORDER BY n.extension`).bind(w,w,JSON.stringify(configuredExtras(scoped)),w,scoped?.providerId??telnyxProviderId).all<PoolEntry>(),
      holdHistory(db,w),
    ]);
    await actor.validate(db);
    const manageable=eligible.filter(l=>pool.results.some(n=>n.extension===l.extension&&n.number===l.number));
    const change=request.method==='POST' ? await (await boundMutationBody(request,8192)).json().catch(()=>null) as {action?:string}|null : null;
    if(request.method==='POST'&&scoped&&change?.action!=='limit')
      return changeHold(change,db,actor,scoped.providerId,manageable,assignedFrom,now);
    const budgetLines=manageable.filter(l=>usesDeskRotation(l.projectId));
    const budgets=budgetLines.length?await lineBudgets(db,w,budgetLines,
      await lineUsage(db,w,budgetLines.map(l=>l.number),now,true),hourlyLimit,
      request.method==='GET'?{from:rollingHourStart(now),to:now.toISOString()}:undefined):new Map();
    if(request.method==='POST'&&scoped)
      return changeLineBudget(change,db,actor,scoped.providerId,manageable.filter(l=>!rotationOnly(l.projectId)),assignedFrom,budgets,now);
    await actor.validate(db);
    const inventory=pool.results.map(line=>{
      const log=history.get(line.number)??[],hold=activeHold(log[0],now);
      const link=eligible.find(l=>l.extension===line.extension&&l.number===line.number);
      const managed=assigned.some(l=>l.extension===line.extension&&l.number===line.number);
      const control=link?{agentId:link.userId,projectId:link.projectId,revision:log[0]?.revision??0,paused:!!hold}:undefined;
      return {...line,managed,control,log,...(rotationOnly(link?.projectId)?{rotationOnly:true}:{}),budget:control?budgets.get(line.number):undefined,outboundPause:outboundPause(line.number,now)??hold,inboundOnly:line.number===garageRetiredOutboundDid};
    });
    const reserves=reserveNumbers.filter(number=>!inventory.some(line=>line.number===number));
    return json({pool:[...inventory,...reserves.map(number=>({number,extension:null,manager:null,desk:null,enabled:0}))],
      configured:!!scoped,checkedAt:now.toISOString()});
  }
  if(!config||config.workspaceId!==actor.workspaceId){
    incomingScope(actor);
    if(request.method==='GET'&&url.pathname===telnyxPhonePath)return json({available:false,lines:[],calls:[],unseen:0});
    throw unavailable();
  }
  const scope=visibleCallScope(actor,config);
  if(url.pathname.startsWith(telnyxPhonePath+'/recordings/')){
    const parsed=id.safeParse(url.pathname.split('/').at(-1));
    if(request.method!=='GET'||!parsed.success)throw inputError('Select a recording.');
    return recording(request,db,actor,config,parsed.data);
  }
  if(request.method==='GET'){
    const cursor=url.searchParams.get('before'), [before,beforeId,extra]=cursor?.split('|')??[];
    const day=url.searchParams.get('day');
    if(cursor&&(!z.iso.datetime().safeParse(before).success||!id.safeParse(beforeId).success||extra!==undefined)||
        day&&!z.iso.date().safeParse(day).success)throw inputError('Select a valid day or call history page.');
    if(url.searchParams.get('view')==='attempt-audit'){
      if(!['owner','admin'].includes(actor.appRole))throw forbidden();
      const agent=z.string().min(1).max(160).safeParse(url.searchParams.get('agent'));
      if(!day||!agent.success)throw inputError('Select a day and manager for the attempt audit.');
      const from=laCalendar.boundary(day),until=laCalendar.boundary(day,1);
      const counts=await db.prepare(`SELECT
        coalesce(d.number,c.line_number) AS number, count(*) AS authorized,
        count(d.call_id) AS gatewayClaimed,
        sum(CASE WHEN d.call_id IS NULL THEN 1 ELSE 0 END) AS neverClaimed,
        sum(CASE WHEN d.call_id IS NOT NULL AND c.answered_at IS NOT NULL THEN 1 ELSE 0 END) AS answered
        FROM lg_telnyx_calls c LEFT JOIN lg_telnyx_consumed d ON d.workspace_id=c.workspace_id AND d.call_id=c.id
        WHERE c.workspace_id=? AND c.provider_id=? AND c.user_id=? AND c.direction='outbound'
          AND coalesce(d.started_at,c.offered_at)>=? AND coalesce(d.started_at,c.offered_at)<? AND ${scope.sql}
        GROUP BY coalesce(d.number,c.line_number) ORDER BY number`)
        .bind(actor.workspaceId,config.providerId,agent.data,from,until,...scope.values).all();
      await actor.validate(db);
      return json({day,zone:clientZone,counts:counts.results});
    }
    const now=new Date(),period=quotaWindow(now);
    const statsDay=day??laCalendar.date(now.getTime());
    const statsFrom=laCalendar.boundary(statsDay),statsUntil=laCalendar.boundary(statsDay,1);
    const allowDial=mayUseLine(actor);
    const missedOnly=url.searchParams.get('view')==='missed';
    const earlier=url.searchParams.get('view')==='earlier';
    if(earlier&&!cursor)throw inputError('Select a call history page.');
    // A history page is not a phone poll. Apply the calendar and caller ID
    // before pagination. Keep the line out of URLs and history cursors.
    const history=url.searchParams.get('view')==='history';
    const since=history?url.searchParams.get('since'):null;
    const line=history?request.headers.get(historyLineHeader):null;
    if(history){
      if(!['owner','admin'].includes(actor.appRole))throw forbidden();
      if(!cursor||!since||!z.iso.datetime().safeParse(since).success||new Date(since).toISOString()!==since||
          new Date(before).toISOString()!==before||before<since||line!==null&&!e164.safeParse(line).success)
        throw inputError('Select a valid call history range and line.');
    }
    const range=history?' AND c.offered_at>=?'+(line?' AND c.line_number=?':''):'';
    const params=history?[since!,...(line?[line]:[])]:[];
    const upper=cursor?' AND (c.offered_at,c.id)<(?,?)':'';
    const callPage=()=>db.prepare(`SELECT ${callFields} FROM lg_telnyx_calls c JOIN lg_projects p ON p.workspace_id=c.workspace_id AND p.id=c.project_id
        WHERE c.workspace_id=? AND c.provider_id=?${range}${upper} AND ${scope.sql}
        AND ${missedOnly?missed:'1=1'} AND (c.direction='inbound' OR EXISTS(SELECT 1 FROM lg_telnyx_consumed d WHERE d.workspace_id=c.workspace_id AND d.call_id=c.id))
        ORDER BY c.offered_at DESC,c.id DESC LIMIT 51`).bind(actor.workspaceId,config.providerId,...params,...(cursor?[before,beforeId]:[]),...scope.values).all<StoredCall>();
    async function page(rows:StoredCall[]) {
      const calls=rows.slice(0,50).map(({userId,...call})=>{void userId;return call;});
      // Only enrich already-authorized calls. A missing diagnostic must never hide the call itself.
      const ids=calls.filter(c=>c.direction==='inbound'&&(c.outcome==='unavailable'||c.forwardReason==='unavailable')).map(c=>c.id);
      if(ids.length){
        try{
          const {results}=await db.prepare(`SELECT call_id AS callId,reason,first_reason AS firstReason
            FROM lg_telnyx_line_incidents WHERE workspace_id=? AND provider_id=?
            AND call_id IN (SELECT value FROM json_each(?))`)
            .bind(actor.workspaceId,config!.providerId,JSON.stringify(ids))
            .all<{callId:string;reason:TelnyxCall['unavailableReason'];firstReason:TelnyxCall['forwardUnavailableReason']}>();
          const details=new Map(results.map(row=>[row.callId,row]));
          for(const call of calls){
            const detail=details.get(call.id);
            if(!detail)continue;
            if(call.outcome==='unavailable')call.unavailableReason=detail.reason;
            if(call.forwardReason==='unavailable')call.forwardUnavailableReason=detail.firstReason;
          }
        }catch{console.warn('Telnyx line diagnostics unavailable');}
      }
      return {calls,
        nextBefore:rows.length>50?rows[49].offeredAt+'|'+rows[49].id:null};
    }
    if(missedOnly||history||earlier){
      const rows=await callPage();
      const result=await page(rows.results);
      await actor.validate(db);
      return json(result);
    }
    const ownLines=allowDial?assignedLines(db,config,actor):Promise.resolve<AssignedLine[]>([]);
    const [lines,usage,calls,unseen,stats]=await Promise.all([
      ownLines,
      ownLines.then(rows=>rows.length?lineUsage(db,actor.workspaceId,rows.map(line=>line.number),now,true,'poll'):new Map()),
      callPage(),
      db.prepare(`SELECT count(*) AS n FROM lg_telnyx_calls c WHERE c.workspace_id=? AND c.provider_id=? AND ${missed}
        AND c.seen=0 AND ${scope.sql}`).bind(actor.workspaceId,config.providerId,...scope.values).first<number>('n'),
      db.prepare(`SELECT c.line_number AS number,c.project_id AS projectId,p.name AS project,
        (SELECT name FROM lg_members m WHERE m.workspace_id=c.workspace_id AND m.user_id=c.user_id LIMIT 1) AS manager,
        sum(c.direction='inbound') AS inbound,sum(c.direction='outbound') AS outbound,sum(c.answered_at IS NOT NULL) AS answered,
        sum(${missed}) AS missed,coalesce(sum(CASE WHEN c.ended_at IS NOT NULL AND c.answered_at IS NOT NULL
          THEN unixepoch(c.ended_at)-unixepoch(c.answered_at) ELSE 0 END),0) AS talkSeconds
        FROM lg_telnyx_calls c JOIN lg_projects p ON p.workspace_id=c.workspace_id AND p.id=c.project_id
        WHERE c.workspace_id=? AND c.provider_id=? AND c.offered_at>=? AND c.offered_at<? AND ${scope.sql}
          AND (c.direction='inbound' OR EXISTS(SELECT 1 FROM lg_telnyx_consumed d WHERE d.workspace_id=c.workspace_id AND d.call_id=c.id))
        GROUP BY c.line_number,c.project_id,c.user_id ORDER BY c.line_number,p.name`)
        .bind(actor.workspaceId,config.providerId,statsFrom,statsUntil,...scope.values).all(),
    ]);
    const nextExtensions=new Set<string>();
    for(const project of new Set(lines.map(line=>line.projectId))){
      const assigned=lines.filter(line=>line.projectId===project);
      const choice=usesDeskRotation(project)?await deskOutbound(db,config,assigned,null,now,usage)
        :await outboundChoice(db,config,assigned,usage);
      if(!choice.exhausted)nextExtensions.add(choice.line.extension);
    }
    await actor.validate(db);
    return json({available:true,releasePaused:await paused(db),window:'la_day',lines:lines.map(({userId,...line})=>{
      void userId;
      const row=usage.get(line.number);
      // Legacy receivers require numeric counts to retain their inbound
      // registrations. Zero with rotationOnly means no CRM quota, never /0.
      if(rotationOnly(line.projectId))return {...line,nextOutbound:nextExtensions.has(line.extension),
        rotationOnly:true,limit:0,remaining:0,used:row?.used,hourlyUsed:row?.hourlyUsed,
        outboundPause:row?.pause,inboundOnly:line.number===garageRetiredOutboundDid,resetAt:null};
      const limit=row?.limit??30;
      return {...line,nextOutbound:nextExtensions.has(line.extension),limit,used:row?.used,hourlyUsed:row?.hourlyUsed,hourlyLimit,
        outboundPause:row?.pause,inboundOnly:line.number===garageRetiredOutboundDid,reviewAt:row?.reviewAt,
        remaining:row?.pause||line.number===garageRetiredOutboundDid?0:Math.max(0,limit-(row?.used??0)),resetAt:period.resetAt};
    }),...await page(calls.results),unseen,
      stats:stats.results,statsDay});
  }
  if(request.method!=='POST')throw inputError('Choose an available phone action.');
  const parsed=userCommands.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)throw inputError('Check the phone number and line.');
  const data=parsed.data;
  if(data.action==='voicemail'||data.action==='conversation'){
    if(!mayUseLine(actor))throw forbidden();
    const fence=membershipFence(actor);
    const recording=data.action==='conversation';
    const marked=await db.prepare(`UPDATE lg_telnyx_calls AS c SET voicemail=?,human_confirmed=? WHERE c.workspace_id=? AND c.provider_id=? AND c.id=?
      AND c.direction='outbound' AND c.outcome='completed'
      AND (?=0 OR (c.project_id IN (?,?) AND c.lead_id IS NOT NULL AND c.answered_at<c.ended_at)) AND ${scope.sql} AND ${fence.sql}`)
      .bind(+!recording,+recording,actor.workspaceId,config.providerId,data.id,+recording,garagePhoneDesk,aduPartnerDesk,...scope.values,...fence.values).run();
    if(!marked.meta.changes)throw forbidden();
    return json({ok:true});
  }
  if(data.action==='seen'){
    if(!mayUseLine(actor))throw forbidden();
    const fence=membershipFence(actor);
    await db.prepare(`UPDATE lg_telnyx_calls AS c SET seen=1 WHERE c.workspace_id=? AND c.provider_id=? AND c.id=?
      AND ${missed} AND ${scope.sql} AND ${fence.sql}`)
      .bind(actor.workspaceId,config.providerId,data.id,...scope.values,...fence.values).run();
    return json({ok:true});
  }
  if(data.action==='connect')return json(await callRoute(config,await myLine(db,config,actor,data.extension),env,request));
  await requireOpen(db);
  const now=new Date(),fence=membershipFence(actor);
  if(!mayUseLine(actor))throw forbidden();
  const owned=await assignedLines(db,config,actor);
  const requested=data.action==='dial'?owned.find(l=>l.extension===data.extension):undefined;
  if(data.action==='dial'&&!requested)throw forbidden();
  const projectId=data.action==='dial'?requested!.projectId:data.projectId;
  const lines=owned.filter(l=>!projectId||l.projectId===projectId);
  if(!lines.length||new Set(lines.map(l=>l.projectId)).size!==1)throw forbidden();
  const language=data.leadId?attemptLanguage(request.headers.get('Accept-Language')):undefined;
  const {line,exhausted,target,policy}=await selectRoute(db,config,actor,lines,now,data,requested,language);
  if(exhausted){
    await actor.validate(db);
    return json({fallback:'voicemom',leadId:target.leadId,...(policy?.reserve?{retryReserve:true}:{})});
  }
  if(data.action==='preview'){
    await actor.validate(db);
    return json({extension:line.extension,pinned:policy?.pinned??false,...(policy?.renewed?{renewed:true}:{})});
  }
  await db.prepare(`INSERT INTO lg_telnyx_calls (workspace_id,id,provider_id,project_id,user_id,extension,line_number,remote_number,lead_id,direction,offered_at,outcome,advances_rotation)
    SELECT ?,?,?,?,?,?,?,?,?,'outbound',?,'ringing',? WHERE ${fence.sql} ON CONFLICT DO NOTHING`)
    .bind(actor.workspaceId,data.attemptId,config.providerId,line.projectId,actor.userId,line.extension,line.number,target.number,target.leadId,
      now.toISOString(),+(policy?.advances??false),...fence.values).run();
  const receipt=await db.prepare(`SELECT 1 FROM lg_telnyx_calls WHERE workspace_id=? AND id=? AND provider_id=? AND user_id=?
    AND extension=? AND remote_number=? AND offered_at>=? AND ended_at IS NULL`).bind(actor.workspaceId,data.attemptId,
      config.providerId,actor.userId,line.extension,target.number,new Date(now.getTime()-75000).toISOString()).first();
  if(!receipt)throw unavailable();
  await actor.validate(db);
  return json({...await callRoute(config,line,env,request,data.attemptId,policy?.returning),callId:data.attemptId});
}

const lineFailure=z.enum(['no_contact','unreachable']);
const providerCommands=z.discriminatedUnion('action',[
  lineReviewGatewaySnapshot,
  z.object({action:z.literal('inbound'),id,number:e164,remoteNumber:z.string().max(40).nullable(),routingVersion:z.literal(1).optional()}).strict(),
  z.object({action:z.literal('transfer'),id,reason:z.enum(['no_answer','unavailable','busy'])}).strict(),
  z.object({action:z.literal('outbound'),ticket:z.string().regex(/^a\d{1,12}\.\d{10,11}\.[a-f0-9]{32}\.[a-f0-9]{20}$/)}).strict(),
  z.object({action:z.literal('answer'),id,at:z.iso.datetime()}).strict(),
  z.object({action:z.literal('finish'),id,outcome:z.enum(['completed','missed','declined','busy','unavailable','failed','canceled']),
    unavailableReason:lineFailure.optional(),forwardUnavailableReason:lineFailure.optional(),
    startedAt:z.iso.datetime(),answeredAt:z.iso.datetime().nullable(),endedAt:z.iso.datetime(),recording:z.boolean().default(false)}).strict(),
]);

export async function handleTelnyxProvider(request:Request,db:D1Database|undefined,env:TelnyxEnvironment) {
  if(new URL(request.url).pathname!==telnyxProviderPath||request.method!=='POST')throw forbidden();
  const config=readConfig(env);
  const token=request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!config||!token||!bytesEqual(token,sign(config.key,'telnyx.provider')))throw forbidden();
  if(!db)throw new RequestDenied(503,'telnyx_db','Telnyx call history is unavailable.');
  const parsed=providerCommands.safeParse(await (await boundMutationBody(request,131072)).json().catch(()=>null));
  if(!parsed.success)throw inputError('Invalid gateway event.');
  const data=parsed.data, w=config.workspaceId, now=new Date();
  if(data.action==='lineReview-cdr')return await saveLineReviewGatewaySnapshot(db,w,data);
  if(data.action==='transfer'){
    const active=await garageOnShift(db,w);
    if(!garageInboundOrder(now,active,null).includes('earlyOperator'))return json({available:false});
    const line=garageRingingLine(await assignedLines(db,config),'earlyOperator');
    if(!line)return json({available:false});
    const event=await db.prepare(`UPDATE lg_telnyx_calls SET forward_from=user_id,forward_reason=?,forward_at=?,user_id=?,extension=?
      WHERE workspace_id=? AND provider_id=? AND project_id=? AND id=? AND user_id=? AND direction='inbound'
        AND call_kind='landing' AND outcome='ringing' AND answered_at IS NULL AND ended_at IS NULL AND forward_at IS NULL
        AND offered_at>=? AND EXISTS(SELECT 1 FROM lg_agent_shifts WHERE workspace_id=? AND project_id=? AND user_id=? AND ended_at IS NULL
          AND state IN ('available','on_call','ringing')
          AND NOT EXISTS(SELECT 1 FROM lg_shift_deadlines d WHERE d.shift_id=lg_agent_shifts.id AND d.workspace_id=lg_agent_shifts.workspace_id AND d.due_at<=?))`)
      .bind(data.reason,now.toISOString(),line.userId,line.extension,w,config.providerId,garagePhoneDesk,data.id,garageUser('lateOperator'),
        new Date(now.getTime()-60_000).toISOString(),w,garagePhoneDesk,line.userId,now.toISOString()).run();
    return json(event.meta.changes?{available:true,id:data.id,extension:line.extension}:{available:false});
  }
  if(data.action==='inbound'){
    const number=data.number;
    const lines=await assignedLines(db,config);
    const original=lines.find(line=>line.number===number);
    if(!original)return json({available:false});
    const remote=data.remoteNumber?usNumber(data.remoteNumber):null;
    const eligible=remote?await db.prepare(`SELECT l.id FROM lg_leads l WHERE l.workspace_id=? AND l.project_id=?
      AND l.phone=? AND l.is_test=0 ORDER BY l.created_at DESC LIMIT 2`).bind(w,original.projectId,remote).all<{id:string}>():null;
    let leadId=eligible?.results.length===1?eligible.results[0].id:null;
    let assigned=original, kind:string|null=null, from:string|null=null, reason:string|null=null, noAgent=false, ringSeconds=28;
    if(data.routingVersion&&isGarageLine(original)){
      const route=await garageDestination(db,w,lines,original,remote,now);
      leadId=route.previous?.leadId??leadId;
      kind=route.kind==='direct'?'inbound':route.kind;
      assigned=route.selected??original;
      noAgent=!route.selected;
      from=route.from;
      if(from||noAgent)reason=route.missingLine?'unavailable':'off_shift';
      ringSeconds=route.plan.seconds;
    }
    const created=await db.prepare(`INSERT INTO lg_telnyx_calls
      (workspace_id,id,provider_id,project_id,user_id,extension,line_number,remote_number,lead_id,direction,offered_at,outcome,ended_at,call_kind,forward_from,forward_reason,forward_at)
      SELECT ?,?,?,?,?,?,?,?,?,'inbound',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 ${assignedFrom} AND l.extension=? AND l.user_id=? AND p.id=?)
      ON CONFLICT DO NOTHING`).bind(w,data.id,config.providerId,assigned.projectId,assigned.userId,assigned.extension,number,remote,
        leadId,now.toISOString(),noAgent?'missed':'ringing',noAgent?now.toISOString():null,kind,from,reason??(noAgent?'off_shift':null),
        reason||noAgent?now.toISOString():null,w,config.providerId,assigned.extension,assigned.userId,assigned.projectId).run();
    if(!created.meta.changes||noAgent)return json({available:false});
    return json({available:true,extension:assigned.extension,id:data.id,...(kind?{ringSeconds,canTransfer:ringSeconds===transferAfter}:{})});
  }
  if(data.action==='outbound'){
    const [ext,expiry,callId,proof]=data.ticket.slice(1).split('.');
    const seconds=Math.floor(now.getTime()/1000),ticket=[ext,expiry,callId].join('.');
    const returning=bytesEqual(proof,sign(config.key,'telnyx.return.'+ticket).slice(0,20));
    if(Number(expiry)<seconds||Number(expiry)>seconds+75||!returning&&!bytesEqual(proof,sign(config.key,'telnyx.call.'+ticket).slice(0,20)))throw forbidden();
    const call=await db.prepare(`SELECT ${callFields} FROM lg_telnyx_calls c JOIN lg_projects p
      ON p.workspace_id=c.workspace_id AND p.id=c.project_id WHERE c.workspace_id=? AND c.provider_id=? AND c.id=?
      AND c.extension=? AND c.direction='outbound' AND c.ended_at IS NULL AND c.offered_at>=?`)
      .bind(w,config.providerId,callId,ext,new Date(now.getTime()-80000).toISOString()).first<StoredCall>();
    const assigned=(await assignedLines(db,config)).filter(row=>row.userId===call?.userId&&row.projectId===call.projectId);
    const line=assigned.find(row=>row.extension===ext&&row.number===call?.lineNumber);
    if(!call||!line||!call.remoteNumber)throw forbidden();
    const target=await resolveDestination(db,w,line,call.leadId??undefined,call.leadId?undefined:call.remoteNumber);
    if(target.number!==call.remoteNumber)throw forbidden();
    const claimedAt=new Date();
    const usage=await lineUsage(db,w,assigned.map(l=>l.number),claimedAt,false,'claim');
    const current=usage.get(line.number)!;
    requireOutboundLine(line.number,claimedAt,current.pause?.until);
    let renewed=false;
    let guard:{sql:string;values:(string|null)[]}={sql:'1=1',values:[]};
    if(usesDeskRotation(line.projectId)||config.roundRobinUsers.has(line.userId)&&assigned.length>1){
      const choice=usesDeskRotation(line.projectId)?await deskOutbound(db,config,assigned,target,claimedAt,usage,undefined,returning?{line:line.number}:undefined)
        :await outboundChoice(db,config,assigned,usage);
      if(choice.exhausted||choice.line.extension!==ext)throw rotationOnly(line.projectId)?unavailable():limitError();
      renewed='renewed' in choice&&choice.renewed===true;
      guard=choice.guard;
    }
    // Two tabs may obtain different tickets before either call reaches the
    // gateway. One overlapping request must not ring the same customer twice.
    if(rotationOnly(line.projectId)){
      guard.sql+=` AND NOT EXISTS (SELECT 1 FROM lg_telnyx_consumed d JOIN lg_telnyx_calls c
        ON c.workspace_id=d.workspace_id AND c.id=d.call_id
        WHERE d.workspace_id=? AND d.destination=? AND d.started_at>=?
          AND c.project_id=? AND c.user_id=? AND c.ended_at IS NULL)`;
      guard.values.push(w,target.number,call.offeredAt,line.projectId,line.userId);
    }
    const allowance=callAllowance(w,line,target,claimedAt,current.limit,renewed);
    // D1 serializes this statement. The line counter and one-use ticket are claimed together before dialing.
    const claimed=await db.prepare(`INSERT INTO lg_telnyx_consumed(workspace_id,call_id,started_at,number,destination,contact_day)
      SELECT ?,?,?,?,?,? WHERE ${outboundOpen} AND (${allowance.sql}) AND ${guard.sql} AND EXISTS(SELECT 1 ${assignedFrom}
          AND l.extension=? AND l.user_id=? AND p.id=?) ON CONFLICT DO NOTHING`)
      .bind(w,callId,claimedAt.toISOString(),line.number,target.number,allowance.contactDay,...allowance.values,...guard.values,
        w,config.providerId,ext,line.userId,line.projectId).run();
    if(!claimed.meta.changes)throw new RequestDenied(409,'telnyx_dial_unavailable',rotationOnly(line.projectId)
      ?'Call authorization expired or the route changed. Check the line again.'
      :'Call authorization expired, changed or reached the line limit.');
    return json({id:callId,destination:call.remoteNumber,callerId:line.number});
  }

  if(data.action==='answer'){
    if(Date.parse(data.at)>now.getTime()+60000)throw inputError('Future answer time.');
    await db.prepare(`UPDATE lg_telnyx_calls SET answered_at=?,outcome='answered' WHERE workspace_id=?
      AND provider_id=? AND id=? AND outcome='ringing' AND ended_at IS NULL AND ? >= strftime('%Y-%m-%dT%H:%M:%S.000Z',offered_at)
      AND (direction='inbound' OR EXISTS(SELECT 1 FROM lg_telnyx_consumed d WHERE d.workspace_id=? AND d.call_id=?))`)
      .bind(data.at,w,config.providerId,data.id,data.at,w,data.id).run();
    return json({ok:true});
  }
  const {id:callId,outcome,answeredAt,endedAt,startedAt}=data;
  if(endedAt<startedAt||Date.parse(endedAt)>now.getTime()+60000||
    Boolean(answeredAt)!==(outcome==='completed')||answeredAt&&(answeredAt<startedAt||answeredAt>endedAt)){
    throw inputError('Invalid call timestamps or outcome.');
  }
  const old=await db.prepare(`SELECT ${callFields} FROM lg_telnyx_calls c JOIN lg_projects p ON p.workspace_id=c.workspace_id AND p.id=c.project_id
    WHERE c.workspace_id=? AND c.provider_id=? AND c.id=?`).bind(w,config.providerId,callId).first<StoredCall>();
  if(!old)throw new RequestDenied(404,'telnyx_call_missing','Call not found.');
  const reason=data.unavailableReason??null,firstReason=data.forwardUnavailableReason??null;
  if((reason||firstReason)&&(old.direction!=='inbound'||reason&&outcome!=='unavailable'||firstReason&&old.forwardReason!=='unavailable')){
    throw inputError('Line diagnostics do not match the call.');
  }
  // Store evidence separately after the final receipt. A retry can safely finish this write.
  const saveIncident=async()=>{
    if(!reason&&!firstReason)return;
    await db.prepare(`INSERT INTO lg_telnyx_line_incidents(workspace_id,provider_id,call_id,reason,first_reason)
      VALUES(?,?,?,?,?) ON CONFLICT(workspace_id,provider_id,call_id) DO NOTHING`)
      .bind(w,config.providerId,callId,reason,firstReason).run();
  };
  if(old.endedAt){
    if(old.outcome!==outcome||old.answeredAt!==answeredAt||old.endedAt!==endedAt)
      throw new RequestDenied(409,'telnyx_event_changed','The call already has a different final result.');
    await saveIncident();
    return json({ok:true});
  }
  if(Math.abs(Date.parse(startedAt)-Date.parse(old.offeredAt))>120000||old.answeredAt&&!answeredAt){
    throw inputError('Call times do not match the original offer.');
  }
  const result=outcome==='completed'?'connected':outcome==='missed'?'no_answer':outcome==='busy'?'busy':'failed';
  const duration=answeredAt?Math.max(0,Math.floor((Date.parse(endedAt)-Date.parse(answeredAt))/1000)):0;
  const recordAt=now.toISOString();
  const [changed]=await db.batch([
    db.prepare(`UPDATE lg_telnyx_calls SET outcome=?,offered_at=?,answered_at=?,ended_at=?,recording_ready=?
      WHERE workspace_id=? AND provider_id=? AND id=? AND ended_at IS NULL AND
      (direction='inbound' OR EXISTS(SELECT 1 FROM lg_telnyx_consumed d WHERE d.workspace_id=? AND d.call_id=?))`)
      .bind(outcome,startedAt,answeredAt,endedAt,+Boolean(answeredAt&&data.recording),w,config.providerId,callId,w,callId),
    db.prepare(`INSERT INTO lg_calls(id,workspace_id,lead_id,operator_id,request_id,payload_hash,outcome,duration_seconds,note,occurred_at,created_at)
      SELECT ?,c.workspace_id,c.lead_id,c.user_id,?,?,?,?,'Telnyx',c.offered_at,?
      FROM lg_telnyx_calls c JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id AND l.project_id=c.project_id
      WHERE c.workspace_id=? AND c.id=? AND c.direction='outbound' AND c.outcome=? AND c.ended_at=?
      ON CONFLICT(workspace_id,lead_id,request_id) DO NOTHING`)
      .bind(crypto.randomUUID(),'telnyx:'+callId,callId,result,duration,recordAt,w,callId,outcome,endedAt),
    db.prepare(`UPDATE lg_leads SET first_call_at=? WHERE workspace_id=? AND id=? AND (first_call_at IS NULL OR first_call_at>?)
      AND EXISTS(SELECT 1 FROM lg_calls WHERE workspace_id=? AND lead_id=? AND request_id=?)`)
      .bind(startedAt,w,old.leadId,startedAt,w,old.leadId,'telnyx:'+callId),
  ]);
  if(!changed.meta.changes){
    const final=await db.prepare(`SELECT ended_at AS endedAt,answered_at AS answeredAt,outcome FROM lg_telnyx_calls
      WHERE workspace_id=? AND id=?`).bind(w,callId).first<{endedAt:string;answeredAt:string|null;outcome:string}>();
    if(final?.endedAt!==endedAt||final.answeredAt!==answeredAt||final.outcome!==outcome)
      throw new RequestDenied(409,'telnyx_event_changed','The call could not be reconciled with its gateway attempt.');
  }
  await saveIncident();
  return json({ok:true});
}
