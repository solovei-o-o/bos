import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { type ResolvedSiteActor as Actor } from './accounts';
import { consumedCalls } from './garage-call-history';
import { privateHeaders, privateJson, RequestDenied } from './identity';

export type TelnyxEnvironment = {LEADGEN_TELNYX?:string;LEADGEN_TELNYX_HIDDEN_CALL_IDS?:string;LEADGEN_TELNYX_ROUND_ROBIN_USERS?:string;LEADGEN_WEBRTC_GATEWAY?:string};
export const lineReceipt = (revision:number,replayed:boolean) => privateJson({revision,replayed});
export const extension = z.string().regex(/^\d{1,12}$/);
export const id = z.string().regex(/^[a-f0-9]{32}$/);
export const e164 = z.string().regex(/^\+1[2-9]\d{9}$/);
const configSchema = z.object({
  workspaceId:z.string().min(1), providerId:z.uuid(), wss:z.url(), key:z.string().regex(/^[0-9a-f]{64}$/),
  lines:z.array(z.object({extension,number:e164}).strict()).min(1).max(25),
  hiddenCallIds:z.array(id).max(100).default([]),
}).strict();
export const sign = (key:string,text:string) => createHmac('sha256',key).update(text).digest('hex');

// Only the configured line pool belongs to this installation.
export const supplementalLines: {extension:string;number:string}[] = [];

export function readConfig(env:TelnyxEnvironment) {
  try {
    const config = configSchema.parse(JSON.parse(env.LEADGEN_TELNYX??''));
    const url = new URL(config.wss);
    if (url.protocol!=='wss:'||url.username||url.password||url.search||url.hash||
        new Set(config.lines.map(line=>line.extension)).size!==config.lines.length||
        new Set(config.lines.map(line=>line.number)).size!==config.lines.length) return null;
    const extraHiddenIds=(env.LEADGEN_TELNYX_HIDDEN_CALL_IDS??'').split(',').slice(0,100)
      .map(value=>value.trim()).filter(value=>id.safeParse(value).success);
    const roundRobinUsers=new Set((env.LEADGEN_TELNYX_ROUND_ROBIN_USERS??'').split(',').map(value=>value.trim()).filter(Boolean));
    return {...config,roundRobinUsers,hiddenCallIds:[...new Set([...config.hiddenCallIds,...extraHiddenIds])],
      wss:url.href,domain:url.hostname,httpsOrigin:'https://'+url.host};
  } catch {return null;}
}
export type Config = NonNullable<ReturnType<typeof readConfig>>;

// Shared by the admin lead filter and playback. The caller must still constrain
// workspace, configured provider, desk, lead and the current destination.
export const telnyxMediaProof=`c.outcome='completed' AND c.recording_ready=1
    AND length(c.id)=32 AND c.id NOT GLOB '*[^a-f0-9]*'
    AND c.id NOT IN (SELECT value FROM json_each(?)) AND ${consumedCalls}`;

// The caller must resolve the current cabinet's lead on both list and playback.
// A shared phone number alone never grants access to a different lead's audio.
export function telnyxLeadMedia(db:D1Database,actor:Actor,env:TelnyxEnvironment,
    lead:{id:string;projectId:string},phone:string) {
  const config=readConfig(env);
  if(!config || config.workspaceId!==actor.workspaceId ||
      !['affiliate','buying_head','owner','admin'].includes(actor.appRole))return null;
  const where=`FROM lg_telnyx_calls c WHERE c.workspace_id=? AND c.provider_id=? AND c.project_id=?
    AND c.lead_id=? AND c.remote_number=? AND ${telnyxMediaProof}`;
  const args=[actor.workspaceId,config.providerId,lead.projectId,lead.id,phone,JSON.stringify(config.hiddenCallIds)];
  return {
    ticketKey:sign(config.key,'telnyx.lead-playback.v1'),
    async list(from:number,until:number,offset:number,limit:number){
      const {results}=await db.prepare(`SELECT c.id,c.offered_at AS startedAt,c.answered_at AS answeredAt,
        c.ended_at AS endedAt,c.extension ${where} AND c.offered_at>=? AND c.offered_at<?
        ORDER BY c.offered_at DESC,c.id DESC LIMIT ? OFFSET ?`)
        .bind(...args,new Date(from).toISOString(),new Date(until).toISOString(),limit,offset)
        .all<{id:string;startedAt:string;answeredAt:string;endedAt:string;extension:string}>();
      return results.filter(row=>id.safeParse(row.id).success);
    },
    async play(callId:string){
      if(!id.safeParse(callId).success || !await db.prepare('SELECT 1 '+where+' AND c.id=?').bind(...args,callId).first())
        throw new RequestDenied(404,'recording_not_found','Recording unavailable.');
      return streamRecording(db,actor,config,callId,false);
    },
  };
}

export async function streamRecording(db:D1Database,actor:Actor,config:Config,callId:string,download:boolean) {
  await actor.validate(db);
  const response=await fetch(config.httpsOrigin+'/crm-telnyx/v1/recordings/'+callId,{
    headers:{Authorization:'Bearer '+sign(config.key,'telnyx.recording.'+callId),Accept:'audio/wav'},
    redirect:'manual',signal:AbortSignal.timeout(10000),
  }).catch(()=>null);
  if(!response?.ok||!response.body||!/^audio\/(?:x-)?wav(?:;|$)/i.test(response.headers.get('Content-Type')??'')){
    await response?.body?.cancel();
    throw new RequestDenied(response?.status===404?404:502,'telnyx_recording','Recording unavailable.');
  }
  await actor.validate(db);
  return new Response(response.body,{headers:{...privateHeaders,'Content-Type':'audio/wav',
    'Content-Disposition':download?'attachment; filename="US-Telnyx-'+callId+'.wav"':'inline'}});
}
