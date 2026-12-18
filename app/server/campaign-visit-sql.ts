/** Expects a scoped visible(workspace_id, id, project_id, hostname) CTE.
 * The caller chooses the reporting calendar. Only SQL constants go in range.
 * Shared by the buyer's analytics and admin diagnostics. */
export function campaignVisitsCTE(range:(col:string)=>string){
  // A live chat visit was validated against its source project, origin and public cid at entry.
  // Keep the original route for older links even after the buyer edits or archives a campaign.
  const chatCid="CASE WHEN json_valid(v.attribution) THEN json_extract(v.attribution,'$.cid') END";
  return `report_visits AS (
    SELECT c.id AS campaignId,v.visited_at,v.landing_variant,v.utm_source,v.utm_medium,v.utm_content,v.device
      FROM visible c CROSS JOIN lg_garage_campaign_visits v ON v.workspace_id=c.workspace_id AND v.campaign_id=c.id
      WHERE ${range('v.visited_at')}
    UNION ALL
    SELECT c.id,v.started_at,'chat',json_extract(v.attribution,'$.utm_source'),
      json_extract(v.attribution,'$.utm_medium'),json_extract(v.attribution,'$.utm_content'),'unknown'
    FROM visible c JOIN lg_garage_chat_visits v ON v.workspace_id=c.workspace_id AND v.project_id=c.project_id
      AND v.is_test=0 AND v.room='' AND c.hostname LIKE '%.click' AND v.origin='https://'||c.hostname
    LEFT JOIN lg_campaign_landing_routes r ON r.workspace_id=v.workspace_id AND r.id=${chatCid}
    WHERE ${range('v.started_at')} AND coalesce(r.campaign_id,${chatCid})=c.id
      AND (r.id IS NULL OR r.variant='chat')
      AND NOT EXISTS (SELECT 1 FROM lg_garage_campaign_visits saved
        WHERE saved.workspace_id=v.workspace_id AND saved.campaign_id=c.id AND saved.visit_id=v.id))`;
}
