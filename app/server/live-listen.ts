import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { crmWorkspaceId, hasDeskSupervision, membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { browserIceServers, readBrowserGateway } from './browser-gateway.ts';
import { privateHeaders, RequestDenied } from './identity.ts';
import { matchContacts } from './voicemom-recordings.ts';

export const liveListenPath = '/api/leadgen/phone/live';
type Gateway = NonNullable<ReturnType<typeof readBrowserGateway>>;
const callId = z.string().regex(/^\d{10}[.]\d{1,12}$/);
const call = z.object({ id:callId, extension:z.string().regex(/^\d{1,12}$/), connected:z.boolean(),
  destination:z.string().regex(/^\+1\d{10}$/).optional() }).strict();
const directory = z.object({calls:z.array(call).max(100)}).strict();
const unavailable = () => new RequestDenied(503, 'live_phone_unavailable', 'Live calls are temporarily unavailable.');
const forbidden = () => new RequestDenied(403, 'live_phone_forbidden', 'Live calls are unavailable for this account.');
const gone = () => new RequestDenied(409, 'live_call_ended', 'This call is no longer available.');
const sign = (gateway:Gateway, payload:string) => createHmac('sha256',gateway.secret).update(payload).digest('hex');
const nonce = () => randomBytes(8).toString('hex');
const result = (data:unknown) => Response.json(data,{headers:privateHeaders});

async function activeCalls(gateway:Gateway) {
  const stamp = Math.floor(Date.now()/1000) + '.' + nonce();
  try {
    const reply = await fetch(gateway.httpsOrigin + '/crm-live/v1/calls',{
      headers:{Authorization:'Bearer ' + stamp + '.' + sign(gateway,'live.list.'+stamp),Accept:'application/json',
        'X-CRM-Call-Fields':'destination'},
      redirect:'manual', signal:AbortSignal.timeout(4500),
    });
    if (!reply.ok) { await reply.body?.cancel(); throw unavailable(); }
    return directory.parse(await reply.json()).calls;
  } catch { throw unavailable(); }
}

async function permittedLines(db:D1Database, actor:ResolvedSiteActor, allDesks:boolean) {
  const f = membershipFence(actor);
  const scope = allDesks ? '' : ' AND p.id IN (SELECT value FROM json_each(?))';
  const {results} = await db.prepare(`SELECT DISTINCT l.extension,p.id AS deskId,p.name AS desk,
      CASE WHEN m.status='active' THEN m.name END AS operator
    FROM lg_phone_lines l JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id AND p.active=1
    JOIN lg_phone_groups g ON g.workspace_id=l.workspace_id AND g.project_id=l.project_id AND g.provider_id=l.provider_id
    JOIN lg_phone_providers v ON v.workspace_id=l.workspace_id AND v.id=l.provider_id
    JOIN lg_core_node_projects desk ON desk.workspace_id=p.workspace_id AND desk.project_id=p.id
    LEFT JOIN lg_members m ON m.workspace_id=l.workspace_id AND m.user_id=l.user_id
    WHERE l.workspace_id=? AND l.enabled=1 AND v.enabled=1 AND v.kind='voicemom' AND v.domain='192.0.2.83'
      AND ((desk.node_id='adu' AND l.extension IN ('3599','3600','3601','12745','12746','12747'))
        OR (desk.node_id='garage' AND l.extension='12748')) AND ${f.sql}${scope}`)
    .bind(actor.workspaceId,...f.values,...(allDesks?[]:[JSON.stringify(actor.projectIds)]))
    .all<{extension:string;deskId:string;desk:string;operator:string|null}>();
  return results;
}

export async function handleLiveListen(request:Request, db:D1Database, actor:ResolvedSiteActor, rawGateway?:string) {
  const admin = actor.role==='admin' && (actor.appRole==='admin'||actor.appRole==='owner');
  const supervisor = hasDeskSupervision(actor) || (actor.appRole==='supervisor' && actor.role==='supervisor' && !!actor.membershipId);
  if (actor.workspaceId!==crmWorkspaceId || (!admin && !supervisor)) throw forbidden();
  // Supervisors can see the assigned desk directory. The read-only role never joins audio.
  if (actor.role==='supervisor' && (request.method!=='GET' || !actor.capabilities.includes('calls.read'))) throw forbidden();
  if (!['GET','POST'].includes(request.method)) throw new RequestDenied(405,'live_phone_method','Use GET or POST.');
  const input = request.method==='POST' ? z.object({id:callId}).strict().safeParse(await request.json().catch(()=>null)) : null;
  if (input && !input.success) throw new RequestDenied(422,'live_phone_input','Select an active call.');
  const gateway = readBrowserGateway(rawGateway,actor.workspaceId);
  if (!gateway) {
    if (input) throw unavailable();
    return result({available:false,calls:[]});
  }
  await actor.validate(db);
  const lines = await permittedLines(db,actor,admin);
  // An ambiguous line assignment never grants access to a recording or live bridge.
  const allowed = new Map(lines.filter(line=>lines.filter(other=>other.extension===line.extension).length===1)
    .map(line=>[line.extension,line]));
  const calls = allowed.size ? (await activeCalls(gateway)).flatMap(call=>{
    const line = allowed.get(call.extension);
    return line ? [{...call,...line}] : [];
  }) : [];
  if (!input) {
    const contacts = await matchContacts(db,actor,calls.flatMap(call=>call.destination ? [{
      id:call.id,projectId:call.deskId,extension:call.extension,phone:call.destination,
      startedAt:new Date(Number(call.id.split('.')[0])*1000).toISOString(),
    }] : [])).catch(()=>{
      console.warn('Live call contact lookup unavailable');
      return null;
    });
    await actor.validate(db);
    return result({available:true,calls:calls.map(({destination,...call})=>({
      ...call,phone:destination??null,leadName:contacts?.get(call.id)?.name||null,
    }))});
  }
  await actor.validate(db);

  const selected = calls.find(call=>call.id===input.data?.id && call.connected);
  if (!selected) throw gone();
  const f = membershipFence(actor);
  const audit = await db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
    SELECT ?,?,?, 'phone.live_listen',?,?,? WHERE ${f.sql}`)
    .bind(crypto.randomUUID(),actor.workspaceId,actor.userId,selected.id,
      JSON.stringify({deskId:selected.deskId,extension:selected.extension}),new Date().toISOString(),...f.values).run();
  if (!audit.meta.changes) throw forbidden();
  // Asterisk extension names can carry at most 79 characters. The unique channel ID
  // already identifies both the desk and the call at the gateway.
  const payload = [selected.id,Math.floor(Date.now()/1000)+35,nonce()].join('.');
  return result({wss:gateway.wss,domain:gateway.domain,password:sign(gateway,'live.listener.login'),
    target:'sip:m'+payload+'.'+sign(gateway,'live.listen.'+payload).slice(0,24)+'@'+gateway.domain,
    iceServers:await browserIceServers(gateway.turn,'crm-listener') ?? [{urls:'stun:'+gateway.domain+':3478'}]});
}

// Never issue a listening ticket or resolve contacts for the diagnostic client.
export async function voiceDirectoryCounts(raw?:string) {
  const gateway=readBrowserGateway(raw,crmWorkspaceId)
  if(!gateway)return null
  const rows=await activeCalls(gateway)
  return {listed:rows.length,connected:rows.filter(r=>r.connected).length}
}
