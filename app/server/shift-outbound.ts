import {z} from 'zod'
import {readBrowserGateway} from './browser-gateway.ts'
import {matchesVoiceMomAttempt} from './phone-attempt.ts'
import {parsePhoneNumberFromString} from 'libphonenumber-js'
import {crmWorkspaceId,membershipFence,type ResolvedSiteActor} from './accounts.ts'
import {privateHeaders,RequestDenied} from './identity.ts'
import {recordShiftCallEvent,recordVerifiedOutboundResult} from './shift-calls.ts'
import {activeShift,callById} from './shift-store.ts'
import {voiceMomConnection,voiceMomHistory,type VoiceMomEnvironment} from './voicemom-recordings.ts'

type Environment=VoiceMomEnvironment & {LEADGEN_WEBRTC_GATEWAY?:string}
type Attempt={workspace_id:string;project_id:string;user_id:string;lead_id:string;attempt_id:string;call_id:string;extension:string;phone:string;offered_at:string;provider_call_id:string|null;checked_final:number;next_check_at:string}
const iso=(ms:number)=>new Date(ms).toISOString()
const minute=60_000
const retryDelay=2*minute
const sourceWindow=15_000
const clockSkew=1000
const reconcileHorizon=7*24*60*minute
const outcomes=new Map([
 ['ANSWERED','connected'],['NO ANSWER','no_answer'],['BUSY','busy'],['FAILED','failed'],
 ['CONGESTION','failed'],['CANCEL','cancelled'],['CANCELED','cancelled'],['CANCELLED','cancelled'],
])
const missing=()=>new RequestDenied(404,'shift_attempt_missing','The requested call is unavailable.')
const closeInput=z.object({callId:z.string().regex(/^out:(?:\d{1,12}|crm):[\da-f-]{36}$/),action:z.enum(['finish','status'])}).strict()

export async function prepareShiftDial(db:D1Database,actor:ResolvedSiteActor,projectId:string,attemptId:string){
 if(actor.appRole!=='manager'||actor.membershipRole==='desk_supervisor')return null
 const s=await activeShift(db,actor.workspaceId,actor.userId)
 if(s?.project_id!==projectId)return null
 const prior=await db.prepare('SELECT project_id,call_id FROM lg_shift_outbound_attempts WHERE workspace_id=? AND user_id=? AND attempt_id=?')
   .bind(actor.workspaceId,actor.userId,attemptId).first<{project_id:string;call_id:string}>()
 if(prior){
  const existing=await callById(db,actor.workspaceId,actor.userId,prior.call_id)
  if(prior.project_id!==projectId||existing?.ended_at||existing&&existing.shift_id!==s.id)throw new RequestDenied(409,'shift_attempt_closed','Use a new dial attempt.')
  return s.id
 }
 if(s.state==='on_call')throw new RequestDenied(409,'shift_finish_call','Finish the active call first.')
 return s.id
}
// This fence runs in the same D1 write transaction as the CRM authorization. The first tab's
// durable CRM attempt reserves the agent even before its shift event has been materialized.
export const shiftAttemptFence=` AND EXISTS(SELECT 1 FROM lg_agent_shifts s WHERE s.id=? AND s.workspace_id=l.workspace_id
 AND s.project_id=l.project_id AND s.ended_at IS NULL AND NOT EXISTS(
   SELECT 1 FROM lg_calls c JOIN lg_leads other ON other.workspace_id=c.workspace_id AND other.id=c.lead_id
   LEFT JOIN lg_shift_outbound_attempts a ON a.workspace_id=c.workspace_id AND a.user_id=c.operator_id AND a.lead_id=c.lead_id AND c.request_id='phone:'||a.user_id||':'||a.attempt_id
   LEFT JOIN lg_agent_shift_calls sc ON sc.workspace_id=a.workspace_id AND sc.user_id=a.user_id AND sc.call_id=a.call_id
   WHERE c.workspace_id=s.workspace_id AND c.operator_id=s.user_id AND c.occurred_at>=s.started_at AND other.project_id=s.project_id
   AND c.outcome='attempted' AND c.request_id LIKE 'phone:%' AND c.request_id<>? AND sc.ended_at IS NULL))`
// A dedicated provider line can reconcile a CRM call even when the manager is off shift.
export async function registerOutboundAttempt(db:D1Database,actor:ResolvedSiteActor,projectId:string,leadId:string,attemptId:string,phone:string,extension:string|null,onShift:boolean){
 const w=actor.workspaceId,u=actor.userId
 const owned=extension?await db.prepare(`SELECT 1 FROM lg_phone_lines l JOIN lg_phone_providers p ON p.workspace_id=l.workspace_id AND p.id=l.provider_id
   WHERE l.workspace_id=? AND l.project_id=? AND l.user_id=? AND l.extension=? AND l.enabled=1 AND p.enabled=1 AND p.kind='voicemom' AND p.domain='192.0.2.83'`)
   .bind(w,projectId,u,extension).first():null
 const ext=owned?extension!:'',callId='out:'+(ext||'crm')+':'+attemptId
 if(!ext&&!onShift)return null
 await db.prepare(`INSERT INTO lg_shift_outbound_attempts(workspace_id,project_id,user_id,lead_id,attempt_id,call_id,extension,phone,offered_at,next_check_at)
    SELECT c.workspace_id,?,c.operator_id,c.lead_id,?,?,?,?,c.occurred_at,? FROM lg_calls c
    WHERE c.workspace_id=? AND c.lead_id=? AND c.operator_id=? AND c.request_id=? ON CONFLICT DO NOTHING`)
   .bind(projectId,attemptId,callId,ext,phone,iso(Date.now()+minute),w,leadId,u,'phone:'+u+':'+attemptId).run()
 const row=await db.prepare('SELECT * FROM lg_shift_outbound_attempts WHERE workspace_id=? AND user_id=? AND attempt_id=?').bind(w,u,attemptId).first<Attempt>()
 if(!row)return null
 if(row.lead_id!==leadId||row.project_id!==projectId||row.phone!==phone)throw new RequestDenied(409,'shift_attempt_conflict','Use a new dial attempt.')
 if(!onShift)return null
 await recordShiftCallEvent(db,{workspaceId:w,projectId,userId:u,direction:'outbound',type:'offered',callId:row.call_id,eventId:row.call_id+':authorized',occurredAt:row.offered_at})
 return row.call_id
}

export async function handleShiftOutbound(request:Request,db:D1Database,actor:ResolvedSiteActor){
 if(request.method!=='POST'||actor.appRole!=='manager'||actor.role!=='operator'||actor.membershipRole==='desk_supervisor')throw missing()
 await actor.validate(db)
 const input=closeInput.safeParse(await request.json().catch(()=>null))
 if(!input.success)throw new RequestDenied(422,'shift_attempt_input','Invalid call request.')
 const {callId,action}=input.data,f=membershipFence(actor)
 const row=await db.prepare(`SELECT a.* FROM lg_shift_outbound_attempts a JOIN lg_projects p ON p.workspace_id=a.workspace_id AND p.id=a.project_id
   JOIN lg_operator_grants g ON g.workspace_id=p.workspace_id AND g.project_id=p.id AND g.user_id=a.user_id AND g.active=1
   WHERE a.workspace_id=? AND a.user_id=? AND a.call_id=? AND p.active=1 AND ${f.sql}`).bind(actor.workspaceId,actor.userId,callId,...f.values).first<Attempt>()
 if(!row)throw missing()
 let call=await callById(db,row.workspace_id,row.user_id,callId)
 if(!call)throw missing()
 if(action==='finish'&&!call.ended_at){
  // An authenticated operator can end their own attempt. This records no answer or talk credit.
  const eventId=callId+':operator-finish'
  try{await recordShiftCallEvent(db,{workspaceId:row.workspace_id,projectId:row.project_id,userId:row.user_id,callId,direction:'outbound',type:'ended',eventId,occurredAt:iso(Date.now())})}
  catch(cause){if(!(await callById(db,row.workspace_id,row.user_id,callId))?.ended_at)throw cause}
  call=await callById(db,row.workspace_id,row.user_id,callId)
 }
 return Response.json({ended:!!call?.ended_at,disposed:!!call?.disposition,verified:row.checked_final===1},{headers:privateHeaders})
}

async function reconcile(db:D1Database,row:Attempt,env:Environment,now:number){
 const at=Date.parse(row.offered_at)
 if(!env.VOICEMOM_API_KEY||!row.extension||row.workspace_id!==crmWorkspaceId)return false
 const result=await voiceMomHistory(voiceMomConnection(env),at-clockSkew,at+sourceWindow,1,row.extension,row.phone)
 const matches=result.rows.filter(item=>{
  const delta=Date.parse(item.startedAt)-at
  return delta>=-clockSkew&&delta<=sourceWindow&&(!row.provider_call_id||item.id===row.provider_call_id)
 })
 if(result.hasMore||matches.length!==1)return false
 const evidence=matches[0],start=Date.parse(evidence.startedAt)
 // Match other dials as well, including older records whose original line is unknown.
 const recent=await db.prepare(`SELECT c.request_id,c.operator_id,c.lead_id,coalesce(a.phone,l.phone) AS phone FROM lg_calls c
   JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id
   LEFT JOIN lg_shift_outbound_attempts a ON a.workspace_id=c.workspace_id AND a.user_id=c.operator_id AND a.lead_id=c.lead_id
     AND c.request_id='phone:'||a.user_id||':'||a.attempt_id
   WHERE c.workspace_id=? AND c.occurred_at BETWEEN ? AND ? AND c.request_id LIKE 'phone:%'
     AND (a.extension IS NULL OR a.extension='' OR a.extension=?) LIMIT 101`)
   .bind(row.workspace_id,iso(start-sourceWindow),iso(start+clockSkew),row.extension).all<{request_id:string;operator_id:string;lead_id:string;phone:string}>()
 if(recent.results.length>100)return false
 const rivals=recent.results.filter(call=>parsePhoneNumberFromString(call.phone,'US')?.number===row.phone)
 const winner=rivals[0]
 const requestId='phone:'+row.user_id+':'+row.attempt_id
 if(rivals.length!==1||winner.request_id!==requestId||winner.operator_id!==row.user_id||winner.lead_id!==row.lead_id)return false
 const disposition=evidence.disposition.toUpperCase().trim()
 const outcome=outcomes.get(disposition)
 if(!outcome)return false
 const duration=Math.max(evidence.durationSeconds,evidence.talkSeconds),ended=start+duration*1000
 if(!Number.isFinite(ended)||ended>now+5000||ended<at-clockSkew||duration>86400)return false
 // Claim the carrier's immutable ID before attaching it. If the worker is interrupted a repeat
 // can complete the same claim; a different attempt can never reuse the recording or its metrics.
 const claim=await db.prepare(`UPDATE OR IGNORE lg_shift_outbound_attempts SET provider_call_id=?,next_check_at=min(next_check_at,?)
   WHERE workspace_id=? AND call_id=? AND (provider_call_id IS NULL OR provider_call_id=?)`)
   .bind(evidence.id,iso(now+retryDelay),row.workspace_id,row.call_id,evidence.id).run()
 if(!claim.meta.changes)return false
 const shiftCall=await callById(db,row.workspace_id,row.user_id,row.call_id)
 if(shiftCall?.verified_answered!=null&&shiftCall.verified_answered!==Number(outcome==='connected'))return false
 if(shiftCall?.verified_answered===null){
  await recordVerifiedOutboundResult(db,{workspaceId:row.workspace_id,projectId:row.project_id,userId:row.user_id,callId:row.call_id,
    eventId:row.call_id+':cdr:'+evidence.id,startedAt:evidence.startedAt,answeredAt:null,endedAt:iso(ended),answered:outcome==='connected'})
 }
 await db.batch([
  db.prepare(`UPDATE lg_calls SET outcome=?,duration_seconds=? WHERE workspace_id=? AND lead_id=? AND operator_id=? AND request_id=?
    AND outcome='attempted'`).bind(outcome,duration,row.workspace_id,row.lead_id,row.user_id,requestId),
  db.prepare(`UPDATE lg_shift_outbound_attempts SET checked_final=1 WHERE workspace_id=? AND call_id=? AND provider_call_id=?`)
    .bind(row.workspace_id,row.call_id,evidence.id),
 ])
 return true
}

async function queueRecentUnlinkedDials(db:D1Database,now:number,env:Environment){
 // Historical off-shift dials did not have a queue row. Require a single dedicated VoiceMOM line,
 // the signature of a CRM dial, and a unique carrier match before updating any legacy call.
 const missing=await db.prepare(`WITH own_lines AS (
   SELECT l.workspace_id,l.project_id,l.user_id,min(l.extension) AS extension
   FROM lg_phone_lines l JOIN lg_phone_providers p ON p.workspace_id=l.workspace_id AND p.id=l.provider_id
   WHERE l.workspace_id=? AND l.enabled=1 AND p.enabled=1 AND p.kind='voicemom' AND p.domain='192.0.2.83' AND l.user_id IS NOT NULL
   GROUP BY l.workspace_id,l.project_id,l.user_id HAVING count(*)=1
 ) SELECT c.request_id,c.payload_hash,c.workspace_id,l.project_id,c.operator_id,c.lead_id,l.phone,o.extension,c.occurred_at
   FROM lg_calls c JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id AND l.is_test=0
   JOIN own_lines o ON o.workspace_id=l.workspace_id AND o.project_id=l.project_id AND o.user_id=c.operator_id
   WHERE c.workspace_id=? AND c.occurred_at>=? AND c.occurred_at<=? AND c.outcome='attempted'
     AND c.request_id LIKE 'phone:%' AND NOT EXISTS(SELECT 1 FROM lg_shift_outbound_attempts a
      WHERE a.workspace_id=c.workspace_id AND a.user_id=c.operator_id AND a.attempt_id=substr(c.request_id,length('phone:'||c.operator_id||':')+1))
   ORDER BY c.occurred_at DESC,c.id LIMIT 32`).bind(crmWorkspaceId,crmWorkspaceId,iso(now-reconcileHorizon),iso(now-minute))
  .all<{request_id:string;payload_hash:string;workspace_id:string;project_id:string;operator_id:string;lead_id:string;phone:string;extension:string;occurred_at:string}>()
 const gateway=missing.results.length ? readBrowserGateway(env.LEADGEN_WEBRTC_GATEWAY,crmWorkspaceId)?.domain : undefined
 const inserts:D1PreparedStatement[]=[]
 for(const row of missing.results){
  const id=row.request_id.slice(('phone:'+row.operator_id+':').length)
  const phone=parsePhoneNumberFromString(row.phone,'US')?.number
  if(!phone||!z.uuidv4().safeParse(id).success||!matchesVoiceMomAttempt(row,gateway))continue
  inserts.push(db.prepare(`INSERT INTO lg_shift_outbound_attempts
    (workspace_id,project_id,user_id,lead_id,attempt_id,call_id,extension,phone,offered_at,next_check_at)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
    .bind(row.workspace_id,row.project_id,row.operator_id,row.lead_id,id,'out:'+row.extension+':'+id,row.extension,phone,row.occurred_at,iso(now)))
 }
 if(inserts.length)await db.batch(inserts)
}

// Durable, bounded carrier reconciliation also works after a browser tab is closed.
export async function reconcileShiftOutbound(db:D1Database|undefined,env:Environment,limit=8){
 if(!db||!env.VOICEMOM_API_KEY)return
 const now=Date.now()
 await queueRecentUnlinkedDials(db,now,env)
 const rows=await db.prepare(`SELECT a.* FROM lg_shift_outbound_attempts a
   WHERE a.workspace_id=? AND a.extension<>'' AND a.offered_at>=?
     AND (a.next_check_at<=? OR (a.provider_call_id IS NOT NULL AND a.next_check_at>?))
     AND EXISTS(SELECT 1 FROM lg_calls c WHERE c.workspace_id=a.workspace_id AND c.lead_id=a.lead_id AND c.operator_id=a.user_id
       AND c.request_id='phone:'||a.user_id||':'||a.attempt_id AND c.outcome='attempted')
   ORDER BY a.provider_call_id IS NULL,a.next_check_at,a.offered_at LIMIT ?`)
   .bind(crmWorkspaceId,iso(now-reconcileHorizon),iso(now),iso(now+retryDelay+sourceWindow),Math.min(12,limit)).all<Attempt>()
 await Promise.all(rows.results.map(async row=>{
  const age=now-Date.parse(row.offered_at)
  // A previous worker may have claimed the CDR while leaving its long search delay in place.
  const backoff=row.provider_call_id||age<=60*minute?retryDelay:30*minute
  const leaseUntil=iso(now+backoff)
  const lease=await db.prepare('UPDATE lg_shift_outbound_attempts SET next_check_at=? WHERE workspace_id=? AND call_id=? AND next_check_at=?')
    .bind(leaseUntil,row.workspace_id,row.call_id,row.next_check_at).run()
  if(!lease.meta.changes)return
  try{await reconcile(db,row,env,now)}catch{
   await db.prepare('UPDATE lg_shift_outbound_attempts SET next_check_at=? WHERE workspace_id=? AND call_id=? AND next_check_at=?')
    .bind(iso(now+retryDelay),row.workspace_id,row.call_id,leaseUntil).run()
   console.warn('Shift call reconciliation deferred')
  }
 }))
}
