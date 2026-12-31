import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { crmWorkspaceId, hasDeskSupervision, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { readBrowserGateway } from './browser-gateway.ts';
import { readBuyerRecordingLead } from './buying.ts';
import { leadScope } from './leadgen.ts';
import { telnyxLeadMedia, type TelnyxEnvironment } from './telnyx-gateway.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

type Actor = ResolvedSiteActor;
type Line = { extension: string; projectId: string; projectName: string; operatorName: string | null };
type Lead = { id: string; projectId: string; phone: string; createdAt: string; isTest: number };
type Match = { id: string; name: string; operatorName: string | null };
type History = { id: string; extension: string; phone: string; startedAt: string; disposition: string;
  durationSeconds: number; talkSeconds: number; stage: string | null };
export type VoiceMomEnvironment = TelnyxEnvironment & {
  VOICEMOM_API_KEY?: string;
  VOICEMOM_RECORDINGS_RELAY_TOKEN?: string;
  LEADGEN_WEBRTC_GATEWAY?: string;
};
type Connection = { key:string; relay?:{ origin:string; token:string } };
const day = 86_400_000;
const providerPageSize = 100;
const missing = () => new RequestDenied(404, 'recording_not_found', 'Recording unavailable.');
const invalid = () => new RequestDenied(422, 'recording_query_invalid', 'Check the call history filters.');
const upstream = () => new RequestDenied(502, 'recording_provider_unavailable', 'The phone provider is unavailable. Please retry.');
const forbidden = () => new RequestDenied(403, 'recording_forbidden', 'Call history is unavailable for this account.');
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dateFilter = z.iso.date().optional();
const query = z.object({
  from: dateFilter, to: dateFilter, page: z.coerce.number().int().min(1).max(100_000).default(1),
  projectId: z.string().max(160).optional(), extension: z.string().regex(/^\d{1,12}$/).optional(),
}).strict();
const idFormat = /^\d{10}\.\d{1,20}$/;
const providerUrl = 'https://panel.voicemom.co/';
const buyerPaths = /^\/api\/leadgen\/buying\/leads\/([^/]+)\/recordings(?:\/audio\/([^/]+))?$/;
const paths = /^\/api\/(?:admin\/)?leadgen\/(?:leads\/([^/]+)\/recordings|(supervisor\/calls))(?:\/audio\/([^/]+))?$/;

export function voiceMomConnection(env: VoiceMomEnvironment): Connection {
  if (!env.VOICEMOM_API_KEY) throw upstream();
  const token = env.VOICEMOM_RECORDINGS_RELAY_TOKEN;
  const gateway = token ? readBrowserGateway(env.LEADGEN_WEBRTC_GATEWAY, crmWorkspaceId) : null;
  const relay = token ? { origin:gateway?.httpsOrigin ?? 'https://workspace.invalid', token } : undefined;
  return { key:env.VOICEMOM_API_KEY, relay };
}

function phoneNumber(raw: unknown): string | null {
  const phone = String(raw ?? '').trim();
  if (!/^[+\d(). -]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, '');
  if (/^[2-9]\d{9}$/.test(digits)) return '+1' + digits;
  return /^1[2-9]\d{9}$/.test(digits) ? '+' + digits : null;
}
async function readLead(db: D1Database, actor: Actor, id: string) {
  const scope = leadScope(actor);
  const row = await db.prepare(`SELECT l.id,l.project_id AS projectId,l.phone,l.created_at AS createdAt,l.is_test AS isTest
    FROM lg_leads l WHERE l.workspace_id=? AND l.id=? AND ${scope.sql}`).bind(actor.workspaceId, id, ...scope.args).first<Lead>();
  if (!row) throw missing();
  return row;
}
async function deskLines(db: D1Database, actor: Actor, lead?: Lead) {
  const fence = membershipFence(actor);
  const allDesks = !lead && (actor.appRole==='owner'||actor.appRole==='admin');
  const restriction = lead ? 'p.id=?' : allDesks ? '1=1' : 'p.id IN (SELECT value FROM json_each(?))';
  const result = await db.prepare(`SELECT DISTINCT pl.extension,p.id AS projectId,p.name AS projectName,m.name AS operatorName
    FROM lg_phone_lines pl JOIN lg_phone_groups g ON g.workspace_id=pl.workspace_id AND g.project_id=pl.project_id AND g.provider_id=pl.provider_id
    JOIN lg_phone_providers provider ON provider.workspace_id=g.workspace_id AND provider.id=g.provider_id
    JOIN lg_projects p ON p.workspace_id=pl.workspace_id AND p.id=pl.project_id
    JOIN lg_core_node_projects mapping ON mapping.workspace_id=p.workspace_id AND mapping.project_id=p.id
    LEFT JOIN lg_members m ON m.workspace_id=pl.workspace_id AND m.user_id=pl.user_id
    WHERE pl.workspace_id=? AND provider.kind='voicemom' AND provider.domain='192.0.2.83'
      AND ((mapping.node_id='adu' AND pl.extension IN ('3599','3600','3601','12745','12746','12747'))
        OR (mapping.node_id='garage' AND pl.extension IN ('12748','11889')))
      AND ${fence.sql} AND ${restriction} ORDER BY p.name,pl.extension`)
    .bind(actor.workspaceId,...fence.values,...(allDesks?[]:[lead?.projectId ?? JSON.stringify(actor.projectIds)])).all<Line>();
  return result.results;
}
async function post(connection: Connection, method: 'get_call_history_filter' | 'get_audio_record', fields: Record<string,string>) {
  try {
    const target = connection.relay
      ? connection.relay.origin + '/voice-recordings/' + (method === 'get_audio_record' ? 'audio' : 'history')
      : providerUrl + '?loc=voip_api_' + method;
    return await fetch(target, {
      headers: connection.relay ? {'X-bos-Recordings': connection.relay.token} : undefined,
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(method==='get_audio_record'?120_000:25_000),
      body:new URLSearchParams({...fields, apikey:connection.key}),
    });
  } catch { throw upstream(); }
}
function parseHistory(v: Record<string,unknown>): History | null {
  const id = String(v.call_id ?? ''), phone = phoneNumber(v.dst), extension = String(v.src ?? '');
  if (!idFormat.test(id) || !phone || !/^\d{1,12}$/.test(extension)) return null;
  // The Asterisk unique ID embeds the UTC start epoch. The separate start field is a provider-local wall clock.
  const startedAt = new Date(Number(id.split('.')[0]) * 1000).toISOString();
  const seconds = (n:unknown) => Math.max(0, Math.trunc(Number(n) || 0));
  return {id, phone, extension, startedAt, stage: typeof (v.user_login??v.stage)==='string'?String(v.user_login??v.stage).slice(0,100):null,
    disposition:String(v.disposition ?? '').slice(0,40), durationSeconds:seconds(v.duration), talkSeconds:seconds(v.billsec)};
}
export async function voiceMomHistory(connection: Connection, from: number, to: number, page: number, extension?: string, phone?: string) {
  // The provider's date filter uses its local wall clock. Pad it, then enforce UTC dates on the returned rows.
  const fields = {sdate:ymd(from-day)+' 00:00:00',edate:ymd(to+day)+' 23:59:59',page:String(page),...(extension?{src:extension}:{})};
  const response = await post(connection,'get_call_history_filter',{...fields,...(phone?{dst:phone.slice(1)}:{})});
  if (!response.ok) { await response.body?.cancel(); throw upstream(); }
  const records: unknown = await response.json().catch(() => null);
  if (!Array.isArray(records)) throw upstream();
  const all = new Map<string,History>();
  for (const row of records) {
    if (!row || typeof row!=='object') continue;
    const call = parseHistory(row);
    if (call && (!phone || call.phone===phone) && (!extension || call.extension===extension) &&
      call.startedAt.slice(0,10)>=ymd(from) && call.startedAt.slice(0,10)<=ymd(to)) all.set(call.id,call);
  }
  return {rows:[...all.values()].sort((a,b) => b.startedAt.localeCompare(a.startedAt)||b.id.localeCompare(a.id)),
    hasMore:records.length>=providerPageSize};
}
export async function matchContacts(db: D1Database, actor: Pick<Actor,'workspaceId'>,
  calls: {id:string;projectId:string;phone:string;startedAt:string;extension?:string}[]) {
  const matches=new Map<string,Match>();
  if (!calls.length) return matches;
  // A PBX record identifies a line and a phone. For a number shared by multiple leads on one desk,
  // only a matching CRM dial attempt can distinguish which lead was actually contacted.
  const rows=await db.prepare(`WITH dial AS (
      SELECT json_extract(value,'$.id') AS call_id,json_extract(value,'$.projectId') AS project_id,
        json_extract(value,'$.phone') AS phone,json_extract(value,'$.extension') AS extension,
        julianday(json_extract(value,'$.startedAt')) AS at FROM json_each(?))
    SELECT dial.call_id AS callId,l.id,trim(l.first_name||' '||l.last_name) AS name,
      c.id AS attemptId,m.name AS operatorName
    FROM dial JOIN lg_leads l ON l.workspace_id=? AND l.project_id=dial.project_id AND l.is_test=0
      AND l.phone IN (dial.phone,substr(dial.phone,2),substr(dial.phone,3)) AND julianday(l.created_at)<=dial.at+1.0/86400
    LEFT JOIN lg_calls c ON c.workspace_id=l.workspace_id AND c.lead_id=l.id AND c.request_id LIKE 'phone:%'
      AND julianday(c.occurred_at) BETWEEN dial.at-120.0/86400 AND dial.at+10.0/86400
      AND (dial.extension IS NULL OR EXISTS (
        SELECT 1 FROM lg_shift_outbound_attempts a WHERE a.workspace_id=c.workspace_id
          AND a.project_id=l.project_id AND a.user_id=c.operator_id AND a.lead_id=l.id
          AND a.extension=dial.extension AND a.phone=dial.phone AND c.request_id='phone:'||a.user_id||':'||a.attempt_id))
    LEFT JOIN lg_members m ON m.workspace_id=c.workspace_id AND m.user_id=c.operator_id`)
    .bind(JSON.stringify(calls),actor.workspaceId).all<{callId:string;id:string;name:string;attemptId:string|null;operatorName:string|null}>();
  const groups=new Map<string,typeof rows.results>();
  for (const row of rows.results) { const group=groups.get(row.callId)??[]; group.push(row); groups.set(row.callId,group); }
  for (const [id,group] of groups) {
    const attempts=group.filter(r=>r.attemptId);
    const candidates=attempts.length?attempts:group;
    if (new Set(candidates.map(r=>r.id)).size!==1) continue;
    const row=candidates[0];
    matches.set(id,{id:row.id,name:row.name,operatorName:candidates.length===1?row.operatorName:null});
  }
  return matches;
}
function digest(key: string, ...values: (string|number)[]) {
  return createHmac('sha256',key).update(JSON.stringify(['crm-voicemom-recording-v1',...values])).digest('base64url');
}
type TicketLine = Pick<Line,'projectId'|'extension'>;
function playbackTicket(key:string, actor:Actor, lead:Lead|undefined, line:TicketLine, id:string, expires:number, buyerScope?:string) {
  const auth = digest(key,actor.workspaceId,actor.userId,actor.appRole,actor.membershipRevision??0,
    line.projectId,line.extension,lead?.id??'',lead ? phoneNumber(lead.phone)??'' : '',id,expires,...(buyerScope === undefined ? [] : ['buyer', buyerScope]));
  return [id,line.extension,expires,auth].join('~');
}
function verifyTicket(key:string,actor:Actor,lead:Lead|undefined,line:TicketLine,token:string,buyerScope?:string) {
  const [id,,expiry]=token.split('~'), expires=Number(expiry);
  if (!Number.isSafeInteger(expires) || expires>Date.now()+3600001) throw missing();
  const a=Buffer.from(token), b=Buffer.from(playbackTicket(key,actor,lead,line,id,expires,buyerScope));
  if (a.length!==b.length || !timingSafeEqual(a,b)) throw missing();
  if (expires<=Date.now()) throw new RequestDenied(410,'recording_link_expired','Refresh the call history to listen.');
  return id;
}
// The shift log can play only a call matched to one confirmed provider record during reconciliation.
export async function withShiftRecordingLinks(db:D1Database,actor:Actor,rows:Record<string,unknown>[],key?:string) {
  const answered=rows.filter(r=>r.direction==='outbound' && r.verifiedAnswered===true);
  if (!key || !answered.length || !hasDeskSupervision(actor)) return rows;
  const [lines,matches]=await Promise.all([
    deskLines(db,actor),
    db.prepare(`SELECT a.call_id AS id,a.user_id AS userId,a.project_id AS projectId,a.extension,a.provider_call_id AS providerId
      FROM lg_shift_outbound_attempts a JOIN json_each(?) r
        ON a.call_id=json_extract(r.value,'$.id') AND a.user_id=json_extract(r.value,'$.userId') AND a.project_id=json_extract(r.value,'$.projectId')
      WHERE a.workspace_id=? AND a.checked_final=1 AND a.provider_call_id IS NOT NULL`)
      .bind(JSON.stringify(answered.map(({id,userId,projectId})=>({id,userId,projectId}))),actor.workspaceId)
      .all<{id:string;userId:string;projectId:string;extension:string;providerId:string}>(),
  ]);
  const urls=new Map<string,string>();
  for (const record of matches.results) {
    const line=lines.find(l=>l.projectId===record.projectId && l.extension===record.extension);
    if (line && idFormat.test(record.providerId)) {
      const ticket=playbackTicket(key,actor,undefined,line,record.providerId,Date.now()+3600000);
      urls.set(record.id,'/api/leadgen/supervisor/calls/audio/'+ticket);
    }
  }
  return rows.map(row=>({...row,audioUrl:urls.get(String(row.id))??null}));
}
async function audio(connection:Connection, db:D1Database, actor:Actor, lead:Lead|undefined, lines:Line[], token:string, buyerScope?:string) {
  const [id,ext] = token.split('~');
  const line = lines.find(l => l.extension===ext);
  if (!line || !idFormat.test(id)) throw missing();
  verifyTicket(connection.key,actor,lead,line,token,buyerScope);
  if (lead) {
    const phone=phoneNumber(lead.phone);
    if (!phone || lead.isTest) throw missing();
    const startedAt=new Date(Number(id.split('.')[0])*1000).toISOString();
    const matches=await matchContacts(db,actor,[{id,projectId:lead.projectId,phone,startedAt}]);
    if (matches.get(id)?.id!==lead.id) throw missing();
  }
  await actor.validate(db);
  const response=await post(connection,'get_audio_record',{call_id:id});
  const mime=(response.headers.get('Content-Type')??'').split(';')[0].trim().toLowerCase();
  if (!response.ok || !response.body || !['audio/wav','audio/wave','audio/x-wav'].includes(mime)) {
    await response.body?.cancel();
    if (response.ok || response.status===404) throw missing();
    throw upstream();
  }
  const headers=new Headers({...privateHeaders,'Content-Type':'audio/wav','Content-Disposition':'inline'});
  const size=response.headers.get('content-length');
  if (size && /^\d+$/.test(size) && !response.headers.has('content-encoding')) headers.set('Content-Length',size);
  return new Response(response.body,{headers});
}

export async function handleVoiceMomRecordings(request:Request, db:D1Database, actor:Actor, env:VoiceMomEnvironment) {
  const url=new URL(request.url), route=paths.exec(url.pathname), buyerRoute=buyerPaths.exec(url.pathname);
  if (!route && !buyerRoute) return null;
  if (request.method!=='GET') throw new RequestDenied(405,'recording_method','Use GET.');
  const supervisor=Boolean(route?.[2]);
  if (actor.workspaceId!==crmWorkspaceId || (!buyerRoute && (supervisor ? !['admin','owner'].includes(actor.appRole) && !hasDeskSupervision(actor) && !(actor.role==='supervisor' && actor.appRole==='supervisor' && actor.membershipId)
    : !['manager','admin','owner'].includes(actor.appRole)))) throw forbidden();
  await actor.validate(db);
  const leadId = supervisor ? undefined : decodeURIComponent((buyerRoute ?? route)![1]);
  const lead = leadId === undefined ? undefined : buyerRoute
    ? await readBuyerRecordingLead(request, db, actor, leadId)
    : await readLead(db,actor,leadId);
  if (!supervisor && !lead) throw missing();
  const filters = new URLSearchParams(url.searchParams);
  const scopeParams = new URLSearchParams();
  if (buyerRoute) for (const name of ['channel','buyerId']) {
    const value = filters.get(name);
    if (value) scopeParams.set(name, value);
    filters.delete(name);
  }
  const buyerScope = buyerRoute ? scopeParams.toString() : undefined;
  const token = buyerRoute?.[2] ?? route?.[3];
  const phone=lead && !lead.isTest ? phoneNumber(lead.phone) : null;
  const telnyx=lead && phone ? telnyxLeadMedia(db,actor,env,lead,phone) : null;
  const ticketLine={extension:'telnyx',projectId:lead?.projectId??''};
  if (token?.startsWith('telnyx.')) {
    if (!lead || !telnyx) throw missing();
    const id=verifyTicket(telnyx.ticketKey,actor,lead,ticketLine,token,buyerScope);
    return telnyx.play(id.slice('telnyx.'.length));
  }
  const lines=await deskLines(db,actor,lead ?? undefined);
  if (token) return audio(voiceMomConnection(env),db,actor,lead ?? undefined,lines,token,buyerScope);
  const parsed=query.safeParse(Object.fromEntries(filters));
  if (!parsed.success) throw invalid();
  const q=parsed.data;
  if (!supervisor && (q.projectId || q.extension)) throw invalid();
  const projects=[...new Map(lines.map(l=>[l.projectId,{id:l.projectId,name:l.projectName}])).values()];
  if (q.projectId && !projects.some(p=>p.id===q.projectId)) throw missing();
  const selected=lines.filter(l=>(!q.projectId || l.projectId===q.projectId) && (!q.extension || l.extension===q.extension));
  if (q.extension && !selected.length) throw missing();
  const available=Boolean(telnyx || selected.length && (!lead || phone));
  const result=buyerRoute ? {available,page:q.page} : {available,projects,lines:lines.map(l=>({extension:l.extension,projectId:l.projectId,operatorName:l.operatorName})),page:q.page};
  if (!available) return Response.json({...result,calls:[],hasMore:false},{headers:privateHeaders});
  const now=Date.now();
  const from=Date.parse(q.from??(lead?ymd(Date.parse(lead.createdAt)):ymd(now-29*day))), to=Date.parse(q.to??ymd(now));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from>to) throw invalid();
  const audioPath=(ticket:string)=>url.pathname+'/audio/'+ticket+(buyerScope ? '?' + buyerScope : '');
  const recorded=telnyx ? await telnyx.list(from,to+day,(q.page-1)*providerPageSize,providerPageSize+1) : [];
  const telnyxRows=telnyx && lead ? recorded.slice(0,providerPageSize).map(row=>{
    const id='telnyx.'+row.id;
    const talkSeconds=Math.max(0,Math.round((Date.parse(row.endedAt)-Date.parse(row.answeredAt))/1000))||0;
    const audioUrl=audioPath(playbackTicket(telnyx.ticketKey,actor,lead,ticketLine,id,now+3600000,buyerScope));
    const item={id,startedAt:row.startedAt,disposition:'ANSWERED',talkSeconds,audioUrl};
    return buyerRoute ? item : {...item,extension:row.extension,projectId:lead.projectId,leadId:lead.id};
  }) : [];
  // VoiceMOM can be down or unassigned while Telnyx has playable recordings.
  const loadVoiceMom=async()=>{
    if(!selected.length)return {rows:[],hasMore:false,key:''};
    const connection=voiceMomConnection(env);
    const page=await voiceMomHistory(connection,from,to,q.page,selected.length===1?selected[0].extension:undefined,phone??undefined);
    return {...page,key:connection.key};
  };
  let partial=false;
  const page=await loadVoiceMom().catch(error=>{
    if (!telnyxRows.length || !(error instanceof RequestDenied) || error.code!=='recording_provider_unavailable') throw error;
    partial=true;
    return {rows:[],hasMore:false,key:''};
  });
  const byExt=new Map(selected.map(line=>[line.extension,line]));
  const allowed=page.rows.filter(call=>byExt.has(call.extension));
  const contacts=await matchContacts(db,actor,allowed.map(c=>({id:c.id,projectId:byExt.get(c.extension)!.projectId,phone:c.phone,startedAt:c.startedAt})));
  const calls=allowed.flatMap<Record<string,unknown>>(call=>{
    const line=byExt.get(call.extension)!, contact=contacts.get(call.id);
    if (lead && lead.id!==contact?.id) return [];
    const hasAudio=call.disposition.toUpperCase()==='ANSWERED' && call.talkSeconds>0;
    const audioUrl=hasAudio?audioPath(playbackTicket(page.key,actor,lead ?? undefined,line,call.id,now+3600000,buyerScope)):null;
    if (buyerRoute) return audioUrl ? [{id:call.id,startedAt:call.startedAt,disposition:call.disposition,talkSeconds:call.talkSeconds,audioUrl}] : [];
    return [{id:call.id,startedAt:call.startedAt,projectId:line.projectId,projectName:line.projectName,extension:line.extension,
      operatorName:contact?.operatorName ?? (call.stage && call.stage!==call.extension ? call.stage : line.operatorName),phone:call.phone,
      leadId:contact?.id??null,leadName:contact?.name??null,disposition:call.disposition,durationSeconds:call.durationSeconds,
      talkSeconds:call.talkSeconds,audioUrl,
      ...(supervisor && audioUrl && contact?.id && ['owner','admin'].includes(actor.appRole) ? {canDownload:true} : {})}];
  });
  await actor.validate(db);
  if(telnyxRows.length){
    calls.push(...telnyxRows);
    calls.sort((a,b)=>String(b.startedAt).localeCompare(String(a.startedAt)));
  }
  return Response.json({...result,calls,hasMore:page.hasMore||recorded.length>providerPageSize,
    ...(partial?{partial:true}:{})},{headers:privateHeaders});
}
