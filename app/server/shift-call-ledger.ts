import type {Config} from './telnyx-gateway.ts'

/**
 * One row per offered agent leg. The existing PBX shift journal is authoritative for
 * its own legs, not a mirror of Telnyx. Never turn an unclaimed caller ticket,
 * a click, a status edit, a hidden call or a test lead into a paid dial.
 * The outer query supplies visible(id), fenced by signed-in workspace and desk.
 */
export type ShiftCarrier = Pick<Config,'workspaceId'|'providerId'|'hiddenCallIds'>
export const shiftCarrier = (workspace:string,config?:ShiftCarrier|null) =>
  config?.workspaceId===workspace ? config : null

// Reuse in the history, report, live board and CSV. No writes, remote requests
// or polling the provider on report reads. Half-open intervals are always UTC.
export function reportCalls(workspace:string,from:string,to:string,userId:string|undefined,config?:ShiftCarrier|null) {
  const carrier=shiftCarrier(workspace,config)
  return {
    values:[workspace,from,to,new Date(Date.parse(from)-60000).toISOString(),userId??null,carrier?.providerId??null,JSON.stringify(carrier?.hiddenCallIds??[])],
    sql:`, selection(w,lo,hi,handoff_lo,agent,provider,hidden) AS (SELECT ?,?,?,?,?,?,?),
    native_calls AS (
      -- Consumed, not just requested. A copied telnyx: entry in lg_calls is not a second call.
      SELECT t.*,d.started_at AS start_time FROM selection b
      CROSS JOIN lg_telnyx_consumed d ON d.workspace_id=b.w AND d.started_at>=b.lo AND d.started_at<b.hi
      JOIN lg_telnyx_calls t ON t.workspace_id=d.workspace_id AND t.id=d.call_id AND t.provider_id=b.provider
      JOIN visible v ON v.id=t.project_id
      WHERE t.direction='outbound' AND (b.agent IS NULL OR t.user_id=b.agent)
        AND t.id NOT IN (SELECT value FROM json_each(b.hidden))
      UNION ALL
      SELECT t.*,coalesce(t.forward_at,t.offered_at) FROM selection b
      CROSS JOIN lg_telnyx_calls t ON t.workspace_id=b.w AND t.provider_id=b.provider
      JOIN visible v ON v.id=t.project_id
      -- The provider accepts transfers for at most 60s after the offer (see telnyx.ts).
      -- Include the minute across a report boundary without scanning the entire history.
      WHERE t.direction='inbound' AND t.offered_at>=b.handoff_lo AND t.offered_at<b.hi
        AND (t.offered_at>=b.lo OR t.forward_at>=b.lo)
        AND (b.agent IS NULL OR t.user_id=b.agent OR t.forward_from=b.agent)
        AND t.id NOT IN (SELECT value FROM json_each(b.hidden))
    ),
    legs(workspace_id,project_id,user_id,call_id,shift_ref,direction,offered_at,answered_at,ended_at,verified_answered,
         disposition,raw_state,provider,line,media_id,lead_id,forwarded,confirmed,voicemail) AS (
      SELECT t.workspace_id,t.project_id,t.user_id,'telnyx:'||t.id,NULL,t.direction,t.start_time,t.answered_at,t.ended_at,
        CASE WHEN t.direction='outbound' AND (t.answered_at IS NOT NULL OR t.ended_at IS NOT NULL)
             THEN t.answered_at IS NOT NULL AND t.voicemail=0 END,
        NULL,CASE
          WHEN t.direction='inbound' AND t.forward_reason='off_shift' AND t.outcome='missed' AND t.ended_at=t.offered_at THEN 'unrouted'
          WHEN t.voicemail=1 THEN 'voicemail'
          WHEN t.ended_at IS NULL THEN CASE WHEN t.answered_at IS NULL THEN 'offered' ELSE 'answered' END
          WHEN t.answered_at IS NOT NULL THEN 'ended'
          WHEN t.direction='inbound' AND t.outcome='missed' THEN 'missed'
          WHEN t.outcome IN ('busy','failed','unavailable','declined','canceled') THEN t.outcome ELSE 'ended' END,
        'telnyx',t.line_number,
        CASE WHEN t.outcome='completed' AND t.recording_ready=1 AND length(t.id)=32 AND t.id NOT GLOB '*[^a-f0-9]*' THEN t.id END,
        t.lead_id,CASE WHEN t.forward_from IS NOT NULL THEN 'received' END,1,t.voicemail
      FROM native_calls t
      UNION ALL
      -- Only the first leg of a real handoff. An off-shift route was skipped, not missed.
      SELECT t.workspace_id,t.project_id,t.forward_from,'telnyx:'||t.id||':first',NULL,'inbound',t.offered_at,NULL,t.forward_at,NULL,NULL,
        CASE t.forward_reason WHEN 'no_answer' THEN 'missed' ELSE t.forward_reason END,
        'telnyx',t.line_number,NULL,t.lead_id,'sent',1,0
      FROM native_calls t WHERE t.direction='inbound' AND t.forward_from<>t.user_id AND t.forward_at IS NOT NULL
        AND t.forward_reason IN ('no_answer','busy','unavailable')
      UNION ALL
      SELECT s.workspace_id,s.project_id,s.user_id,s.call_id,s.shift_id,s.direction,s.offered_at,s.answered_at,s.ended_at,
        s.verified_answered,s.disposition,s.state,CASE WHEN a.extension<>'' THEN 'voicemom' ELSE 'pbx' END,
        nullif(a.extension,''),NULL,a.lead_id,NULL,
        CASE WHEN a.call_id IS NULL OR s.verified_answered IS NOT NULL OR (a.checked_final=1 AND a.provider_call_id IS NOT NULL) THEN 1 ELSE 0 END,0
      FROM selection b CROSS JOIN lg_agent_shift_calls s ON s.workspace_id=b.w AND s.offered_at>=b.lo AND s.offered_at<b.hi
      JOIN visible v ON v.id=s.project_id
      LEFT JOIN lg_shift_outbound_attempts a ON a.workspace_id=s.workspace_id AND a.user_id=s.user_id
        AND a.project_id=s.project_id AND a.call_id=s.call_id AND s.direction='outbound'
      WHERE (b.agent IS NULL OR s.user_id=b.agent)
        AND NOT EXISTS (SELECT 1 FROM lg_telnyx_calls n WHERE n.workspace_id=s.workspace_id AND n.project_id=s.project_id
          AND n.id=CASE WHEN s.call_id LIKE 'pbx:%' THEN substr(s.call_id,-32) WHEN s.call_id LIKE 'telnyx:%' THEN substr(s.call_id,8) ELSE s.call_id END
          AND (s.call_id=n.id OR s.call_id='telnyx:'||n.id OR s.call_id='pbx:'||n.provider_id||':'||n.extension||':'||n.id))
      UNION ALL
      -- VoiceMOM can provide a final CDR without a shift. Do not synthesize an answer time from duration.
      SELECT a.workspace_id,a.project_id,a.user_id,a.call_id,NULL,'outbound',a.offered_at,NULL,NULL,
        CASE WHEN a.checked_final=1 AND a.provider_call_id IS NOT NULL THEN c.outcome='connected' END,
        NULL,CASE WHEN a.checked_final=0 OR a.provider_call_id IS NULL THEN 'pending_cdr' WHEN c.outcome='busy' THEN 'busy'
          WHEN c.outcome='failed' THEN 'failed' ELSE 'ended' END,
        'voicemom',a.extension,NULL,a.lead_id,NULL,a.checked_final=1 AND a.provider_call_id IS NOT NULL,0
      FROM selection b CROSS JOIN lg_shift_outbound_attempts a ON a.workspace_id=b.w AND a.offered_at>=b.lo AND a.offered_at<b.hi
      JOIN visible v ON v.id=a.project_id
      JOIN lg_calls c ON c.workspace_id=a.workspace_id AND c.lead_id=a.lead_id AND c.operator_id=a.user_id
        AND c.request_id='phone:'||a.user_id||':'||a.attempt_id
      WHERE a.extension<>'' AND (b.agent IS NULL OR a.user_id=b.agent)
        AND NOT EXISTS(SELECT 1 FROM lg_agent_shift_calls s WHERE s.workspace_id=a.workspace_id AND s.user_id=a.user_id AND s.call_id=a.call_id)
    ),
    attached AS MATERIALIZED (
      SELECT l.*,coalesce(
        -- A verified CDR may round a subsecond start down. Retain an original
        -- receipt only while the boundaries have not been administratively changed.
        CASE WHEN l.shift_ref IS NOT NULL AND NOT EXISTS(
          SELECT 1 FROM lg_shift_edits a WHERE a.workspace_id=l.workspace_id AND a.shift_id=l.shift_ref)
        THEN l.shift_ref END,(
        SELECT sh.id FROM lg_agent_shifts sh WHERE sh.workspace_id=l.workspace_id AND sh.project_id=l.project_id
          AND sh.user_id=l.user_id AND sh.started_at<=l.offered_at AND (sh.ended_at IS NULL OR sh.ended_at>l.offered_at)
        ORDER BY sh.started_at DESC,sh.id LIMIT 1)) AS shift_id
      FROM legs l CROSS JOIN selection b
      WHERE l.offered_at>=b.lo AND l.offered_at<b.hi AND (b.agent IS NULL OR l.user_id=b.agent)
        AND NOT EXISTS (SELECT 1 FROM lg_leads e WHERE e.workspace_id=l.workspace_id AND e.id=l.lead_id
          AND (e.project_id<>l.project_id OR e.is_test=1))
    ),
    calls AS (
      SELECT l.*,CASE
        WHEN l.raw_state='missed' AND l.shift_id IS NOT NULL THEN
          CASE (SELECT e.state FROM lg_agent_shift_events e WHERE e.shift_id=l.shift_id AND e.workspace_id=l.workspace_id
            AND e.user_id=l.user_id AND e.project_id=l.project_id AND e.state IS NOT NULL AND e.at<=l.offered_at
            ORDER BY e.at DESC,e.rowid DESC LIMIT 1)
            WHEN 'available' THEN 'rona' WHEN 'on_call' THEN 'busy' ELSE 'missed' END
        ELSE l.raw_state END AS state
      FROM attached l
    )`,
  }
}
