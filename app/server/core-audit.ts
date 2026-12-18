import { utcDateTime } from './date-time.ts';
import { z } from 'zod';
import { RequestDenied } from './identity.ts';
import type { ResolvedSiteActor } from './accounts.ts';

type Actor=ResolvedSiteActor;
type Stamp={runId:string;actor:Actor;operation:string;channel:'site'|'dot'};
const safeSegments=new Set('aios job symbiotic worker-handoff node-work owner-decision client-handoff comms shared-mail publishing community core leadgen access members technical tools events keys intake sources projects teams clients spend leads manual assign calls phone sales-routing sales-result qualify answers route feedback deliveries ops dot settings requests chat balance feed finance calendar materials planning clickup import goals budget handoffs onboarding field-report affiliate-intake partner dispatch member annotations contact tags comments integrations destinations retry'.split(' '));
const verbCodes=new Set('run settings issue revoke share_page connect disconnect send read post like publish unpublish mark_read save_draft discard_draft sync draft check create edit update archive restore initialize create_node link_project create_entry update_sprint update_task create_goal confirm role goal save submit approve decline revise return create_request request reply assign qualify dispatch partner field-report revenue media_spend expense accrual settlement record void cancel'.split(' '));
// Only operation vocabulary is captured. Form values, credentials and private Dot/financial text never enter this journal.
export async function describeMutation(request:Request){
  const path=new URL(request.url).pathname.split('/').filter(Boolean).filter(v=>v!=='api'&&v!=='admin');
  const parts=path.map(v=>safeSegments.has(v)?v:'item');
  let verb='';
  if(path[0]==='core'){
    try{const body=await request.clone().json() as Record<string,unknown>;
      const value=body.action??body.choice??body.step??body.kind;if(typeof value==='string'&&verbCodes.has(value))verb='.'+value;
    }catch{/* Route validates its own payload. */}
  }
  return request.method.toLowerCase()+'.'+parts.join('.')+verb;
}
async function append(db:D1Database,s:Stamp,phase:string,status:number|null){
  await db.prepare('INSERT INTO lg_core_action_log(workspace_id,run_id,phase,actor_id,actor_name,app_role,channel,operation,http_status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(s.actor.workspaceId,s.runId,phase,s.actor.userId,s.actor.label,s.actor.appRole,s.channel,s.operation,status,new Date().toISOString()).run();
}
export async function beginCommand(db:D1Database,actor:Actor,operation:string,channel:Stamp['channel']){
  const s={runId:crypto.randomUUID(),actor,operation,channel};await append(db,s,'started',null);return s;
}
export async function endCommand(db:D1Database,s:Stamp,status:number){
  // The durable start survives an interrupted worker. An absent outcome stays visibly unconfirmed.
  try{await append(db,s,status<400?'ok':'failed',status);}catch{console.error('Corporate command acknowledgement was not recorded.');}
}
export async function readAudit(db:D1Database,a:Actor,raw:unknown={}){
  const input=z.object({before:utcDateTime.optional(),cursor:z.guid().optional(),channel:z.enum(['site','dot']).optional()}).strict()
    .refine(v=>Boolean(v.before)===Boolean(v.cursor)).parse(raw);
  await a.validate(db);
  const scope=a.appRole==='owner'?'':' AND s.actor_id=?';
  const res=await db.prepare(`SELECT s.run_id AS id,s.actor_name AS actor,s.app_role AS role,s.channel,s.operation,
      s.created_at AS at,coalesce(f.phase,'unconfirmed') AS outcome,f.http_status AS status
    FROM lg_core_action_log s LEFT JOIN lg_core_action_log f ON s.workspace_id=f.workspace_id AND s.run_id=f.run_id AND f.phase IN ('ok','failed')
    WHERE s.workspace_id=? AND s.phase='started'${scope}${input.channel?' AND s.channel=?':''}${input.before?' AND (s.created_at,s.run_id)<(?,?)':''}
    ORDER BY s.created_at DESC,s.run_id DESC LIMIT 41`).bind(a.workspaceId,...(scope?[a.userId]:[]),...(input.channel?[input.channel]:[]),...(input.before?[input.before,input.cursor!]:[])).all<{id:string;at:string;actor:string;role:string;channel:string;operation:string;outcome:string;status:number|null}>();
  await a.validate(db);
  const entries=res.results.slice(0,40),last=entries.at(-1);
  return {entries,next:res.results.length>40&&last?{before:last.at,cursor:last.id}:null};
}
export async function handleAudit(request:Request,db:D1Database,a:Actor){
  const url=new URL(request.url);if(url.pathname!=='/api/core/audit')return null;
  if(request.method!=='GET')throw new RequestDenied(405,'audit_method','The journal is read-only.');
  try{return Response.json(await readAudit(db,a,Object.fromEntries(url.searchParams)));}catch(e){if(e instanceof z.ZodError)throw new RequestDenied(422,'audit_input','Invalid filter.');throw e;}
}
