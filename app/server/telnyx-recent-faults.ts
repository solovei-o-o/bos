// Admin inventory only. Reuse the per-number hour index, not the live poll
// or call authorization. A retry rejection, active call or no answer does
// not imply a line fault. Never send a destination or customer ID to the UI.
export const recentFaultSql=`WITH finished AS (
  SELECT d.number,c.outcome IN ('failed','unavailable') AS fault,
    row_number() OVER (PARTITION BY d.number ORDER BY c.ended_at DESC,d.started_at DESC,d.call_id DESC) AS position
  FROM json_each(?) n CROSS JOIN lg_telnyx_consumed d INDEXED BY lg_telnyx_usage_by_number
  JOIN lg_telnyx_calls c ON c.workspace_id=d.workspace_id AND c.id=d.call_id AND c.line_number=d.number
  WHERE d.workspace_id=? AND d.number=n.value AND d.started_at>=? AND d.started_at<=?
    AND c.direction='outbound' AND c.ended_at IS NOT NULL AND c.ended_at<=?
    AND NOT EXISTS (SELECT 1 FROM lg_leads l WHERE l.workspace_id=d.workspace_id AND l.id=c.lead_id AND l.is_test=1)
) SELECT number,sum(fault) AS failed,count(*) AS total FROM finished WHERE position<=5
  GROUP BY number HAVING sum(fault)>=3 AND max(position=1 AND fault)=1`
