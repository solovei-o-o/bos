import {z} from 'zod';
import {crmWorkspaceId,type ResolvedSiteActor} from './accounts.ts';
import {privateHeaders,RequestDenied} from './identity.ts';
import {lineReviewAuditStart,lineReviewAuditEnd,lineReviewAuditOpen,lineReviewAuditClientSteps,phoneAuditAgent,phoneAuditAgents,type PhoneAuditAgent,type LineReviewAuditData,type LineReviewAuditEvent} from '../lib/lineReview-call-audit.ts';
import {voiceMomConnection,voiceMomHistory,type VoiceMomEnvironment} from './voicemom-recordings.ts';

const id=z.string().regex(/^[a-f0-9]{32}$/);
const code=z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const attempt=z.object({id,step:z.enum(lineReviewAuditClientSteps),code:code.optional()}).strict();
export const lineReviewGatewaySnapshot=z.object({
  action:z.literal('lineReview-cdr'),
  observedAt:z.iso.datetime(),
  agent:z.enum(['lineReview','earlyOperator','lateOperator']).default('lineReview'),
  calls:z.array(z.object({id,at:z.iso.datetime(),extension:z.string().regex(/^\d{4,5}$/),
    outcome:z.enum(['ANSWERED','NO ANSWER','BUSY','FAILED','CONGESTION','OTHER']),
    talkSeconds:z.number().int().min(0).max(86400),providerLeg:z.boolean(),
    direction:z.enum(['inbound','outbound']).optional(),lineNumber:z.string().regex(/^\+1\d{10}$/).optional()}).strict()).max(350),
}).strict();
const json=(body:unknown)=>Response.json(body,{headers:privateHeaders});
const denied=()=>new RequestDenied(403,'lineReview_audit_forbidden','Call audit access denied.');
const prefix=(agent:PhoneAuditAgent)=>agent==='lineReview'?'':agent+':';

export async function saveLineReviewGatewaySnapshot(db:D1Database,workspace:string,body:z.infer<typeof lineReviewGatewaySnapshot>) {
  const observed=Date.parse(body.observedAt);
  const allowed:readonly string[]=phoneAuditAgents[body.agent].extensions;
  if(workspace!==crmWorkspaceId||observed>Date.now()+60_000||
    body.calls.some(call=>!allowed.includes(call.extension)||!lineReviewAuditOpen(call.at)||Date.parse(call.at)>observed)){
    throw new RequestDenied(422,'lineReview_audit_snapshot','Invalid call snapshot.');
  }
  if(Date.now()>Date.parse(lineReviewAuditEnd)+15*60_000)return json({ok:true});
  await db.prepare(`INSERT INTO lg_line_review_call_audit (workspace_id,id,step,at,data) VALUES (?,?,'cdr',?,?)
    ON CONFLICT(workspace_id,id,step) DO UPDATE SET at=excluded.at,data=excluded.data WHERE excluded.at>=lg_line_review_call_audit.at`)
    .bind(workspace,prefix(body.agent)+'gateway',body.observedAt,JSON.stringify(body.calls)).run();
  return json({ok:true});
}

export async function recordLineReviewRejection(db:D1Database,actor:ResolvedSiteActor,body:unknown,error:unknown) {
  const agent=phoneAuditAgent(actor.userId);
  if(!agent||phoneAuditAgents[agent].userId!==actor.userId||actor.workspaceId!==crmWorkspaceId||!lineReviewAuditOpen())return;
  const entry=z.object({action:z.enum(['dial','dial-primary']),attemptId:id}).safeParse(body);
  if(!entry.success)return;
  const reason=error instanceof RequestDenied&&code.safeParse(error.code).success?error.code:'server_error';
  await db.prepare(`INSERT OR IGNORE INTO lg_line_review_call_audit (workspace_id,id,step,at,data) VALUES (?,?,'crm_rejected',?,?)`)
    .bind(actor.workspaceId,prefix(agent)+entry.data.attemptId,new Date().toISOString(),reason).run();
}

export async function handleLineReviewCallAudit(request:Request,db:D1Database,actor:ResolvedSiteActor,env:VoiceMomEnvironment) {
  if(actor.workspaceId!==crmWorkspaceId)throw denied();
  await actor.validate(db);
  if(request.method==='POST'){
    const agent=phoneAuditAgent(actor.userId);
    if(!agent||phoneAuditAgents[agent].userId!==actor.userId||actor.appRole!=='manager')throw denied();
    if(!lineReviewAuditOpen())return json({ok:true});
    const input=attempt.safeParse(await request.json().catch(()=>null));
    if(!input.success)throw new RequestDenied(422,'lineReview_audit_input','Invalid browser event.');
    await db.prepare(`INSERT OR IGNORE INTO lg_line_review_call_audit (workspace_id,id,step,at,data) VALUES (?,?,?,?,?)`)
      .bind(actor.workspaceId,prefix(agent)+input.data.id,input.data.step,new Date().toISOString(),input.data.code??null).run();
    return json({ok:true});
  }
  if(request.method!=='GET'||!['owner','admin'].includes(actor.appRole))throw denied();
  const params=new URL(request.url).searchParams;
  const selected=z.enum(['lineReview','earlyOperator','lateOperator']).safeParse(params.get('agent')??'lineReview');
  if(!selected.success)throw new RequestDenied(422,'phone_audit_agent','Select an audited employee.');
  const agent=selected.data,{userId,voiceMom:voiceExtension}=phoneAuditAgents[agent];
  if(params.get('source')==='voicemom'){
    const connection=voiceMomConnection(env), seen=new Map<string,{at:string;outcome:string}>();
    for(let page=1;page<=20;page++){
      const result=await voiceMomHistory(connection,Date.parse(lineReviewAuditStart),Date.parse(lineReviewAuditEnd),page,voiceExtension);
      for(const call of result.rows)if(lineReviewAuditOpen(call.startedAt))seen.set(call.id,{at:call.startedAt,outcome:call.disposition});
      if(!result.hasMore){
        await actor.validate(db);
        return json({calls:[...seen.values()]});
      }
    }
    throw new RequestDenied(502,'lineReview_audit_provider_incomplete','The provider returned too many pages.');
  }
  const w=actor.workspaceId,key=prefix(agent);
  const [events,telnyx,voiceMom,gateway,incoming]=await Promise.all([
    db.prepare(`SELECT substr(id,?) AS id,step,at,data AS code FROM lg_line_review_call_audit
      WHERE workspace_id=? AND step<>'cdr' AND
      (CASE WHEN ?='' THEN instr(id,':')=0 ELSE substr(id,1,length(?))=? END)
      ORDER BY at DESC,id LIMIT 1500`).bind(key.length+1,w,key,key,key).all<LineReviewAuditEvent>(),
    db.prepare(`SELECT c.id,c.extension,c.offered_at AS at,d.started_at AS gatewayAt,c.outcome,c.ended_at AS endedAt
      FROM lg_telnyx_calls c LEFT JOIN lg_telnyx_consumed d ON c.workspace_id=d.workspace_id AND c.id=d.call_id
      WHERE c.workspace_id=? AND c.user_id=? AND c.direction='outbound'
      AND c.offered_at>=? AND c.offered_at<? ORDER BY c.offered_at DESC,c.id`)
      .bind(w,userId,lineReviewAuditStart,lineReviewAuditEnd).all<LineReviewAuditData['telnyx'][number]>(),
    db.prepare(`SELECT occurred_at AS at,outcome FROM lg_calls WHERE workspace_id=? AND operator_id=? AND request_id LIKE 'phone:%'
      AND occurred_at>=? AND occurred_at<? ORDER BY occurred_at DESC,id`)
      .bind(w,userId,lineReviewAuditStart,lineReviewAuditEnd).all<LineReviewAuditData['voiceMom'][number]>(),
    db.prepare(`SELECT at,data FROM lg_line_review_call_audit WHERE workspace_id=? AND id=? AND step='cdr'`)
      .bind(w,key+'gateway').first<{at:string;data:string}>(),
    db.prepare(`SELECT c.id,c.extension,c.offered_at AS at,c.outcome,c.ended_at AS endedAt,c.answered_at AS answeredAt,
      c.line_number AS lineNumber,c.call_kind AS kind,c.forward_reason AS forwardReason,
      (SELECT name FROM lg_members m WHERE m.workspace_id=c.workspace_id AND m.user_id=c.forward_from LIMIT 1) AS forwardedFrom
      FROM lg_telnyx_calls c WHERE c.workspace_id=? AND c.user_id=? AND c.direction='inbound'
      AND c.offered_at>=? AND c.offered_at<? ORDER BY c.offered_at DESC,c.id`)
      .bind(w,userId,lineReviewAuditStart,lineReviewAuditEnd).all<NonNullable<LineReviewAuditData['incoming']>[number]>(),
  ]);
  await actor.validate(db);
  const data:LineReviewAuditData={events:events.results,telnyx:telnyx.results,voiceMom:voiceMom.results,incoming:incoming.results,
    gateway:gateway?{observedAt:gateway.at,calls:JSON.parse(gateway.data)}:null};
  return json(data);
}
