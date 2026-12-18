import { campaignVisitsCTE } from './campaign-visit-sql.ts'

// Unlike deliveries, the last intake response is a live, source-wide
// observation. Never use it to infer how many leads arrived on a past date.
export function sourceQueries(bounds:string) {
  const intake=`${bounds}, receipts AS (
    SELECT l.project_id,l.source_id,count(*) FILTER(WHERE l.is_test=0) count,
      count(*) FILTER(WHERE l.is_test=1) tests,max(l.created_at) FILTER(WHERE l.is_test=0) lastAt,
      count(*) FILTER(WHERE l.is_test=0 AND length(trim(l.phone))>0) phones,
      count(*) FILTER(WHERE l.is_test=0 AND coalesce(l.questionnaire_count,0)>0) answers
    FROM b CROSS JOIN lg_leads l WHERE l.workspace_id=b.w AND l.is_test IN (0,1)
      AND l.created_at>=b.start AND l.created_at<b.end AND (b.desk IS NULL OR l.project_id=b.desk)
    GROUP BY l.project_id,l.source_id
  ), rows_data AS (
    SELECT s.id,s.project_id projectId,s.name source,
      (s.active=1 AND p.active=1 AND team.active=1) active,k.active keyActive,
      coalesce(n.count,0) count,coalesce(n.tests,0) tests,
      coalesce(n.phones,0) phones,coalesce(n.answers,0) answers,n.lastAt,
      i.last_success_at acceptedAt,i.last_error_at errorAt,
      CASE WHEN i.last_error_at IS NOT NULL AND (i.last_success_at IS NULL OR i.last_error_at>=i.last_success_at)
        THEN 1 ELSE 0 END unresolved,
      CASE WHEN i.last_error_at IS NULL THEN NULL
        WHEN i.last_error_code IN ('buyer_input_invalid','buyer_request_too_large','buyer_invalid_consent',
          'leadgen_intake_conflict','leadgen_inbound_phone','buyer_key_invalid','source_changed',
          'source_inactive','ops_source_unavailable','buyer_intake_failed') THEN i.last_error_code
        ELSE 'unknown' END errorCode
    FROM b CROSS JOIN lg_sources s
      JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
      JOIN lg_teams team ON team.workspace_id=s.workspace_id AND team.id=s.team_id
      LEFT JOIN lg_intake_keys k ON k.workspace_id=s.workspace_id AND k.source_id=s.id
      LEFT JOIN lg_traffic_intake_status i ON i.workspace_id=s.workspace_id AND i.source_id=s.id
      LEFT JOIN receipts n ON n.project_id=s.project_id AND n.source_id=s.id
    WHERE s.workspace_id=b.w AND (b.desk IS NULL OR s.project_id=b.desk)
  )`

  // The allowlist is only evidence that the CRM accepts a particular shape
  // on that route. A receipt on another form does not show this Zap is running.
  const forms=`${bounds}, approved AS (
    SELECT f.value->>'id' formId,f.value->>'projectId' projectId,f.value->>'sourceId' sourceId,
      f.value->>'questionnaire' requiresAnswers FROM json_each(?) f
  ), receipts AS (
    SELECT l.project_id projectId,l.source_id sourceId,l.facebook_form_id formId,
      count(*) FILTER(WHERE l.is_test=0) count,count(*) FILTER(WHERE l.is_test=1) tests,
      max(l.created_at) FILTER(WHERE l.is_test=0) lastAt,
      count(*) FILTER(WHERE l.is_test=0 AND length(trim(l.phone))>0) phones,
      count(*) FILTER(WHERE l.is_test=0 AND coalesce(l.questionnaire_count,0)>0) answers
    FROM b CROSS JOIN lg_leads l WHERE l.workspace_id=b.w AND l.is_test IN (0,1)
      AND l.created_at>=b.start AND l.created_at<b.end AND (b.desk IS NULL OR l.project_id=b.desk)
      AND length(l.facebook_form_id) BETWEEN 1 AND 30 AND l.facebook_form_id NOT GLOB '*[^0-9]*'
    GROUP BY l.project_id,l.source_id,l.facebook_form_id
  ), observed AS (
    SELECT projectId,sourceId,formId FROM receipts UNION SELECT projectId,sourceId,formId FROM approved
  ), rows_data AS (
    SELECT s.id,s.project_id projectId,s.name source,o.formId,a.requiresAnswers,
      coalesce(r.count,0) count,coalesce(r.tests,0) tests,coalesce(r.phones,0) phones,
      coalesce(r.answers,0) answers,r.lastAt,(s.active=1 AND p.active=1 AND team.active=1) active
    FROM b CROSS JOIN observed o
      JOIN lg_sources s ON s.workspace_id=b.w AND s.project_id=o.projectId AND s.id=o.sourceId
      JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
      JOIN lg_teams team ON team.workspace_id=s.workspace_id AND team.id=s.team_id
      LEFT JOIN receipts r ON r.projectId=o.projectId AND r.sourceId=o.sourceId AND r.formId=o.formId
      LEFT JOIN approved a ON a.projectId=o.projectId AND a.sourceId=o.sourceId AND a.formId=o.formId
    WHERE b.desk IS NULL OR s.project_id=b.desk
  )`

  const date=(col:string)=>`${col}>=(SELECT start FROM b) AND ${col}<(SELECT end FROM b)`
  const landing=`${bounds}, visible AS MATERIALIZED (
    SELECT c.workspace_id,c.id,c.source_id sourceId,c.name campaign,s.name source,c.hostname,s.project_id,
      c.archived_at archivedAt,coalesce(c.landing_variants,json_array(c.variant)) variants
    FROM b CROSS JOIN lg_garage_campaigns c JOIN lg_sources s ON s.workspace_id=c.workspace_id AND s.id=c.source_id
    WHERE c.workspace_id=b.w AND (b.desk IS NULL OR s.project_id=b.desk)
  ), ${campaignVisitsCTE(date)}, traffic(campaignId,variant,at,visit,lead,answers,phone) AS (
    SELECT campaignId,landing_variant,visited_at,1,0,0,0 FROM report_visits
    UNION ALL
    SELECT c.id,g.landing_variant,l.created_at,0,1,coalesce(l.questionnaire_count,0)>0,length(trim(l.phone))>0
    FROM visible c CROSS JOIN lg_garage_campaign_leads g ON g.workspace_id=c.workspace_id AND g.campaign_id=c.id
      JOIN lg_leads l ON l.workspace_id=g.workspace_id AND l.id=g.lead_id AND l.source_id=c.sourceId
        AND l.project_id=c.project_id AND l.is_test=0
    WHERE ${date('g.submitted_at')} AND ${date('l.created_at')}
  ), grouped AS (
    SELECT campaignId,variant,sum(visit) visits,sum(lead) count,sum(answers) answers,sum(phone) phones,
      max(at) FILTER(WHERE visit=1) lastVisit,max(at) FILTER(WHERE lead=1) lastAt
    FROM traffic GROUP BY campaignId,variant
  ), variants AS (
    SELECT c.id campaignId,v.value variant FROM visible c,json_each(c.variants) v WHERE c.archivedAt IS NULL
    UNION SELECT campaignId,variant FROM grouped
  ), rows_data AS (
    SELECT c.id,c.project_id projectId,c.sourceId,c.source,c.campaign,c.hostname,c.archivedAt,v.variant,
      coalesce(g.visits,0) visits,coalesce(g.count,0) count,coalesce(g.answers,0) answers,coalesce(g.phones,0) phones,
      g.lastVisit,g.lastAt,a.started_at coverageSince,coalesce(a.started_at<=b.start,0) fullDay
    FROM b CROSS JOIN visible c JOIN variants v ON v.campaignId=c.id
    LEFT JOIN grouped g ON g.campaignId=c.id AND g.variant IS v.variant
    LEFT JOIN lg_garage_analytics_coverage a ON a.workspace_id=c.workspace_id
  )`
  return {intake,landing,forms}
}
