import {garagePhoneDesk} from './garage-phone-routing.ts';
import type {TelnyxCall} from '../lib/telnyx.ts';

type StoredCall=TelnyxCall & {userId:string};
export const callFields = `c.id,(SELECT name FROM lg_members m WHERE m.workspace_id=c.workspace_id AND m.user_id=c.user_id LIMIT 1) AS manager,c.extension,c.line_number AS lineNumber,c.remote_number AS remoteNumber,c.lead_id AS leadId,
  c.project_id AS projectId,p.name AS project,c.user_id AS userId,c.direction,c.outcome,c.offered_at AS offeredAt,
  c.answered_at AS answeredAt,c.ended_at AS endedAt,c.seen,c.recording_ready AS recording,c.voicemail,
  c.human_confirmed AS humanConfirmed,c.call_kind AS callKind,c.forward_reason AS forwardReason,c.forward_at AS forwardAt,
  (SELECT name FROM lg_members m WHERE m.workspace_id=c.workspace_id AND m.user_id=c.forward_from LIMIT 1) AS forwardedFrom`;
export const consumedCalls = `(c.direction='inbound' OR EXISTS(SELECT 1 FROM lg_telnyx_consumed d
  WHERE d.workspace_id=c.workspace_id AND d.call_id=c.id))`;

export async function leadTelnyxHistory(db:D1Database,workspace:string,projectId:string,leadId:string) {
  const result=await db.prepare(`SELECT ${callFields} FROM lg_telnyx_calls c JOIN lg_projects p
    ON p.workspace_id=c.workspace_id AND p.id=c.project_id
    WHERE c.workspace_id=? AND c.project_id=? AND c.lead_id=? AND ${consumedCalls}
    ORDER BY c.offered_at DESC,c.id DESC`).bind(workspace,projectId,leadId).all<StoredCall>();
  return result.results.map(({userId, ...call})=>({...call,agentId:userId}));
}

export async function enrichGarageCallSummaries<T extends Record<string,unknown>>(db:D1Database,workspace:string,leads:T[]) {
  const ids=leads.filter(lead=>lead.projectId===garagePhoneDesk).map(lead=>lead.id);
  if(!ids.length)return leads;
  const result=await db.prepare(`WITH history AS (
    SELECT c.lead_id,c.operator_id,c.occurred_at,c.id FROM lg_calls c
    WHERE c.workspace_id=? AND c.lead_id IN (SELECT value FROM json_each(?))
  ), ranked AS (
    SELECT h.lead_id,h.operator_id,(SELECT m.name FROM lg_members m WHERE m.workspace_id=? AND m.user_id=h.operator_id LIMIT 1) AS name,
      row_number() OVER (PARTITION BY h.lead_id ORDER BY h.occurred_at,h.id) AS first_rank,
      row_number() OVER (PARTITION BY h.lead_id ORDER BY h.occurred_at DESC,h.id DESC) AS last_rank
    FROM history h
  ), second_agent AS (
    SELECT r.lead_id,r.name,row_number() OVER (PARTITION BY r.lead_id ORDER BY r.first_rank) AS rank
    FROM ranked r JOIN ranked f ON f.lead_id=r.lead_id AND f.first_rank=1 AND f.operator_id<>r.operator_id
  ) SELECT lead_id AS leadId,count(*) AS attempts,max(CASE WHEN first_rank=1 THEN name END) AS first,
    max(CASE WHEN last_rank=1 THEN name END) AS last,
    (SELECT name FROM second_agent s WHERE s.lead_id=ranked.lead_id AND s.rank=1) AS second
    FROM ranked GROUP BY lead_id`)
    .bind(workspace,JSON.stringify(ids),workspace).all<{leadId:string;attempts:number;first:string|null;last:string|null;second:string|null}>();
  const summary=new Map(result.results.map(({leadId,...entry})=>[leadId,entry]));
  return leads.map(lead=>summary.has(String(lead.id))?{...lead,callSummary:summary.get(String(lead.id))}:lead);
}
