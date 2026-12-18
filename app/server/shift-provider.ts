import {createHash,timingSafeEqual} from 'node:crypto'
import {z} from 'zod'
import {boundMutationBody,privateHeaders,RequestDenied} from './identity.ts'
import {recordShiftCallEvent,shiftRoutingState} from './shift-calls.ts'

export type ShiftProviderEnvironment={LEADGEN_SHIFT_PROVIDER_KEYS?:string}
export const shiftProviderPrefix='/api/leadgen/phone/shift-'
const line=z.object({providerId:z.guid(),extension:z.string().regex(/^\d{1,12}$/)}).strict()
const event=line.extend({legId:z.string().regex(/^[\w.-]{1,128}$/),eventId:z.string().regex(/^[\w.-]{1,128}$/),
 occurredAt:z.iso.datetime({offset:true}),type:z.enum(['offered','answered','ended','rona','busy','overflow','failed'])}).strict()
const credential=z.object({workspaceId:z.string().min(1).max(160),sha256:z.string().regex(/^[0-9a-f]{64}$/)}).strict()
const denied=()=>new RequestDenied(401,'shift_provider_auth','Provider authentication required.')
const reply=(data:unknown)=>Response.json(data,{headers:privateHeaders})

// Inbound router calls routing before delivery, then posts the events for that individual agent leg.
// Caller identity and project come exclusively from the credential and provisioned extension.
export async function handleShiftProvider(request:Request,db:D1Database|undefined,env:ShiftProviderEnvironment){
 const path=new URL(request.url).pathname
 const routing=path===shiftProviderPrefix+'routing'
 if(!routing && path!==shiftProviderPrefix+'events')throw new RequestDenied(404,'shift_route_missing','Unknown telephony route.')
 if(request.method!=='POST')throw new RequestDenied(405,'shift_provider_method','Use POST.')
 const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1]
 if(!token||!env.LEADGEN_SHIFT_PROVIDER_KEYS)throw denied()
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new RequestDenied(415,'shift_provider_format','Send JSON.')
 const raw=await (await boundMutationBody(request,4096)).json().catch(()=>null)
 const data=(routing?line:event).safeParse(raw)
 if(!data.success)throw new RequestDenied(422,'shift_provider_input','Invalid extension or agent leg event.')
 let configured:unknown
 try {configured=JSON.parse(env.LEADGEN_SHIFT_PROVIDER_KEYS)?.[data.data.providerId]}catch{throw denied()}
 const key=credential.safeParse(configured)
 if(!key.success||!timingSafeEqual(createHash('sha256').update(token).digest(),Buffer.from(key.data.sha256,'hex')))throw denied()
 if(!db)throw new RequestDenied(503,'shift_database','Shift database unavailable.')
 const {providerId,extension}=data.data,w=key.data.workspaceId
 const ev=routing?null:event.parse(raw)
 const callId=ev?'pbx:'+providerId+':'+extension+':'+ev.legId:''
 // Bind follow-up events to the person who received the original offer even if line assignments change.
 const original=ev?await db.prepare('SELECT project_id AS projectId,user_id AS userId FROM lg_agent_shift_calls WHERE workspace_id=? AND call_id=? LIMIT 1').bind(w,callId).first<{projectId:string;userId:string}>():null
 const assigned=original??await db.prepare(`SELECT line.project_id AS projectId,line.user_id AS userId FROM lg_phone_lines line
  JOIN lg_phone_providers p ON p.workspace_id=line.workspace_id AND p.id=line.provider_id AND p.enabled=1
  JOIN lg_phone_groups g ON g.workspace_id=line.workspace_id AND g.project_id=line.project_id AND g.provider_id=p.id
  JOIN lg_projects project ON project.workspace_id=line.workspace_id AND project.id=line.project_id AND project.active=1
  JOIN lg_operator_grants grant_ ON grant_.workspace_id=line.workspace_id AND grant_.project_id=line.project_id AND grant_.user_id=line.user_id AND grant_.active=1
  JOIN lg_members m ON m.workspace_id=line.workspace_id AND m.user_id=line.user_id AND m.app_role IN ('manager','desk_supervisor') AND m.status='active'
  WHERE line.workspace_id=? AND line.provider_id=? AND line.extension=? AND line.enabled=1`).bind(w,providerId,extension).first<{projectId:string;userId:string}>()
 if(!assigned){if(routing)return reply({available:false,state:'offline'});throw new RequestDenied(404,'shift_line_unassigned','Unknown agent leg or line.')}
 if(!ev)return reply(await shiftRoutingState(db,w,assigned.projectId,assigned.userId))
 if(Date.parse(ev.occurredAt)>Date.now()+5000)throw new RequestDenied(422,'shift_provider_clock','Future provider event.')
 if(!original && Date.parse(ev.occurredAt)<Date.now()-300000)throw new RequestDenied(409,'shift_provider_stale','Initial agent event is too old to confirm current assignment.')
 const result=await recordShiftCallEvent(db,{workspaceId:w,...assigned,callId,eventId:callId+':'+ev.eventId,direction:'inbound',type:ev.type,occurredAt:ev.occurredAt})
 return reply(result)
}
