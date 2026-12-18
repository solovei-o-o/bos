import { facebookReviewForms,matchingFormIds } from './meta-lead-forms.ts'
import { deskSearch } from './desk-search.ts'
import { sourceQueries } from './shift-source-sql.ts'
import type { ReviewQuery } from '../lib/shift-review.ts'

/** All caller-provided values enter through bind(). Each CTE starts with a workspace
 * and time range. The provider id stays null if the Telnyx scope cannot be resolved.
 * Prefer first-hand claims over the copies in the general-purpose activity log. */
export const bounds=`WITH b(w,provider,hidden,start,end,now,desk,agent) AS
    (SELECT ?,?,?,?,?,?,?,?)`
const scoped=(alias:string,user='user_id')=>
  `(b.desk IS NULL OR ${alias}.project_id=b.desk) AND (b.agent IS NULL OR ${alias}.${user}=b.agent)`
const visible=(alias:string)=>`${alias}.provider_id=b.provider AND ${alias}.id NOT IN (SELECT value FROM json_each(b.hidden))`
const missedOutcomes="('missed','declined','busy','unavailable','failed')"
export const missedCondition=`c.direction='inbound' AND c.outcome IN ${missedOutcomes}`
const phoneProof=(alias:string)=>`${alias}.checked_final=1 AND ${alias}.provider_call_id IS NOT NULL`
const telLink=`ON c.workspace_id=d.workspace_id AND c.id=d.call_id AND c.direction='outbound'`
const linked=(alias:string)=>`ON ${alias}.workspace_id=c.workspace_id AND ${alias}.lead_id=c.lead_id
    AND ${alias}.user_id=c.operator_id AND ${alias}.attempt_id=substr(c.request_id,length('phone:'||c.operator_id||':')+1)`
const momCalls=`FROM b CROSS JOIN lg_calls c
    JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id
    LEFT JOIN lg_shift_outbound_attempts a ${linked('a')} AND a.project_id=l.project_id
    WHERE c.workspace_id=b.w AND c.occurred_at>=b.start AND c.occurred_at<b.end
      AND c.request_id LIKE 'phone:%' AND c.request_id GLOB 'phone:*:*'
      AND substr(c.request_id,1,length('phone:'||c.operator_id||':'))='phone:'||c.operator_id||':'
      AND (b.desk IS NULL OR l.project_id=b.desk) AND (b.agent IS NULL OR c.operator_id=b.agent)`
const inbound=`FROM b CROSS JOIN lg_telnyx_calls c
    WHERE c.workspace_id=b.w AND ${visible('c')} AND c.offered_at>=b.start AND c.offered_at<b.end
      AND c.direction='inbound' AND ${scoped('c')}`
const consumed=`FROM b CROSS JOIN lg_telnyx_consumed d JOIN lg_telnyx_calls c ${telLink}
    WHERE d.workspace_id=b.w AND d.started_at>=b.start AND d.started_at<b.end
      AND ${visible('c')} AND ${scoped('c')}`
const seconds=`CASE WHEN c.ended_at IS NOT NULL AND c.answered_at IS NOT NULL
    THEN max(0,unixepoch(c.ended_at)-unixepoch(c.answered_at)) ELSE 0 END`
const info=`c.project_id,c.user_id,c.line_number,'telnyx'`
const outcome=`c.answered_at IS NOT NULL,c.human_confirmed=1 AND c.voicemail=0,c.voicemail,
    ${seconds},c.recording_ready=1 AND c.outcome='completed'`

export const activities=`${bounds},
  activity(projectId,userId,number,provider,at,outbound,inbound,missed,pending,answered,human,voicemail,seconds,recordings) AS (
    SELECT ${info},d.started_at,1,0,0,0,${outcome} ${consumed}
    UNION ALL SELECT ${info},c.offered_at,0,1,c.outcome IN ${missedOutcomes},0,${outcome} ${inbound}
    UNION ALL SELECT ${info},c.offered_at,0,0,0,1,0,0,0,0,0
      FROM b CROSS JOIN lg_telnyx_calls c
      WHERE c.workspace_id=b.w AND ${visible('c')} AND c.offered_at>=b.start AND c.offered_at<b.end
        AND c.direction='outbound' AND ${scoped('c')} AND NOT EXISTS
          (SELECT 1 FROM lg_telnyx_consumed d WHERE d.workspace_id=c.workspace_id AND d.call_id=c.id)
    UNION ALL SELECT l.project_id,c.operator_id,coalesce(a.extension,''),'voicemom',c.occurred_at,
        CASE WHEN ${phoneProof('a')} THEN 1 ELSE 0 END,0,0,CASE WHEN ${phoneProof('a')} THEN 0 ELSE 1 END,
        CASE WHEN ${phoneProof('a')} AND c.outcome='connected' THEN 1 ELSE 0 END,0,0,0,0
      ${momCalls}
  ) SELECT projectId,userId,number,provider,max(at) lastAt,sum(outbound) outbound,sum(inbound) inbound,
      sum(missed) missed,sum(pending) pending,sum(answered) answered,sum(human) human,sum(voicemail) voicemail,
      sum(seconds) seconds,sum(recordings) recordings FROM activity
    GROUP BY projectId,userId,number,provider ORDER BY projectId,userId,provider,number`

export const diagnosticSignals=`${bounds}
  SELECT s.project_id projectId,s.user_id userId,s.stage,s.reason,count(*) count,sum(s.pressed) pressed,
    max(s.received_at) lastAt
  FROM b CROSS JOIN lg_phone_attempt_signals s
  WHERE s.workspace_id=b.w AND s.received_at>=b.start AND s.received_at<b.end AND ${scoped('s')}
    AND (b.provider IS NULL OR s.id NOT IN (SELECT value FROM json_each(b.hidden)))
  GROUP BY s.project_id,s.user_id,s.stage,s.reason ORDER BY lastAt DESC`

export const incidents=`${bounds}, events AS (
  SELECT c.id,c.project_id projectId,c.user_id userId,c.line_number line,c.remote_number phone,c.lead_id leadId,
    c.direction,c.forward_at forwardedAt,c.answered_at answeredAt,c.ended_at endedAt,
    c.offered_at at,c.outcome,c.forward_from forwardedFrom,c.forward_reason forwardReason,i.reason,i.first_reason firstReason,
    trim(l.first_name||' '||l.last_name) name
  FROM b CROSS JOIN lg_telnyx_calls c
  LEFT JOIN lg_telnyx_line_incidents i ON i.workspace_id=c.workspace_id AND i.provider_id=c.provider_id AND i.call_id=c.id
  LEFT JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id AND l.project_id=c.project_id
  WHERE c.workspace_id=b.w AND ${visible('c')} AND c.offered_at>=b.start AND c.offered_at<b.end
    AND (b.desk IS NULL OR c.project_id=b.desk)
    -- A transferred call may succeed for its second recipient. Only attribute
    -- an issue to a leg with actual failure evidence, once per call overall.
    AND (((b.agent IS NULL OR c.user_id=b.agent)
          AND (i.reason IS NOT NULL OR c.outcome IN ('unavailable','failed')))
      OR (c.direction='inbound' AND (b.agent IS NULL OR c.forward_from=b.agent)
          AND (c.forward_reason='unavailable' OR i.first_reason IS NOT NULL)))
)`

// Rank after filtering inbound calls and before searching or paginating. A new
// miss starts fresh. A phone that is withheld cannot identify a previous caller.
const remote=`CASE WHEN c.remote_number GLOB '+1[2-9]?????????' AND length(c.remote_number)=12 AND
  substr(c.remote_number,2) NOT GLOB '*[^0-9]*' THEN c.remote_number ELSE NULL END`
const group=`c.project_id,coalesce(${remote},'id:'||c.id)`
// Plan the callback and first-dial lookups from the small set of matching
// calls. Letting SQLite start at the day's usage can rescan every later
// debit per lead. CROSS JOIN here pins the lookup order, with a keyed ON.
const telReturn=`(SELECT json_object('provider','telnyx','line',t.line_number,'userId',t.user_id,
    'at',d.started_at,'outcome',t.outcome,'human',t.human_confirmed AND NOT t.voicemail,'voicemail',t.voicemail)
  FROM lg_telnyx_calls t CROSS JOIN lg_telnyx_consumed d ON d.workspace_id=t.workspace_id AND d.call_id=t.id
  WHERE t.workspace_id=b.w AND t.project_id=r.projectId AND t.remote_number=r.phone AND ${visible('t')}
    AND t.direction='outbound' AND d.started_at>r.at AND (r.endedAt IS NULL OR d.started_at>=r.endedAt) AND d.started_at<=b.now
    AND NOT EXISTS(SELECT 1 FROM lg_leads lt WHERE lt.workspace_id=t.workspace_id AND lt.id=t.lead_id AND lt.is_test=1)
  ORDER BY d.started_at,t.id LIMIT 1)`
const momReturn=`(SELECT json_object('provider','voicemom','line',a.extension,'userId',a.user_id,
    'at',a.offered_at,'outcome',c.outcome,'human',0,'voicemail',0)
  FROM lg_shift_outbound_attempts a JOIN lg_calls c ON c.workspace_id=a.workspace_id AND c.operator_id=a.user_id
    AND c.lead_id=a.lead_id AND c.request_id='phone:'||a.user_id||':'||a.attempt_id
  JOIN lg_leads l ON l.workspace_id=a.workspace_id AND l.id=a.lead_id AND l.project_id=a.project_id AND l.is_test=0
  WHERE a.workspace_id=b.w AND a.project_id=r.projectId AND a.phone=r.phone AND ${phoneProof('a')}
    AND a.offered_at>r.at AND (r.endedAt IS NULL OR a.offered_at>=r.endedAt) AND a.offered_at<=b.now ORDER BY a.offered_at,a.call_id LIMIT 1)`
export const missed=`${bounds}, ranked AS (
    SELECT c.id,c.project_id projectId,c.user_id userId,c.lead_id leadId,${remote} phone,c.line_number line,
      c.direction,c.forward_at forwardedAt,c.answered_at answeredAt,c.ended_at endedAt,
      c.offered_at at,c.outcome,c.seen,c.forward_from forwardedFrom,c.forward_reason forwardReason,
      row_number() OVER (PARTITION BY ${group} ORDER BY c.offered_at DESC,c.id DESC) rn,
      count(*) OVER (PARTITION BY ${group}) count
      ${inbound} AND c.outcome IN ${missedOutcomes}
  ), latest AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.phone IS NOT NULL THEN ${telReturn} END tel,
      CASE WHEN r.phone IS NOT NULL THEN ${momReturn} END mom
    FROM b CROSS JOIN ranked r WHERE r.rn=1
  ), matched AS (
    SELECT r.id,r.projectId,r.userId,r.leadId,r.phone,r.line,r.at,r.outcome,r.seen,r.forwardedFrom,r.forwardReason,r.count,
      r.direction,r.forwardedAt,r.answeredAt,r.endedAt,
      trim(l.first_name||' '||l.last_name) name,i.reason,i.first_reason firstReason,
      coalesce(v.revision,0) revision,v.decision,v.at reviewedAt,
      coalesce(m.name,CASE WHEN v.reviewer IS NOT NULL THEN 'Admin' END) reviewer,
      CASE WHEN r.tel IS NULL THEN r.mom WHEN r.mom IS NULL OR
        json_extract(r.tel,'$.at')<=json_extract(r.mom,'$.at') THEN r.tel ELSE r.mom END AS returned
    FROM b CROSS JOIN latest r
    LEFT JOIN lg_leads l ON l.workspace_id=b.w AND l.id=r.leadId AND l.project_id=r.projectId
    LEFT JOIN lg_telnyx_line_incidents i ON i.workspace_id=b.w AND i.provider_id=b.provider AND i.call_id=r.id
    LEFT JOIN lg_missed_call_reviews v ON v.workspace_id=b.w AND v.call_id=r.id
      AND v.revision=(SELECT max(z.revision) FROM lg_missed_call_reviews z WHERE z.workspace_id=b.w AND z.call_id=r.id)
    LEFT JOIN lg_members m ON m.workspace_id=b.w AND m.user_id=v.reviewer
  ), events AS (
    SELECT m.*,CASE
      WHEN m.returned IS NULL THEN NULL
      WHEN json_extract(m.returned,'$.provider')<>'telnyx' OR coalesce(m.line,'') NOT LIKE '+%'
        OR coalesce(json_extract(m.returned,'$.line'),'') NOT LIKE '+%' THEN 'unverifiedLine'
      WHEN json_extract(m.returned,'$.line')=m.line THEN 'sameLine'
      ELSE 'otherLine'
    END AS returnLine FROM matched m
  )`

const decided="coalesce(decision,'reopen')<>'reopen'"
const stillOpen=`returned IS NULL AND NOT (${decided})`
export const missedCounts=`${missed} SELECT count(*) callers,coalesce(sum(count),0) misses,
  count(*) FILTER(WHERE returned IS NULL AND phone IS NOT NULL) unreturned,
  count(*) FILTER(WHERE ${stillOpen}) open,count(*) FILTER(WHERE ${decided}) reviewed,
  count(*) FILTER(WHERE ${stillOpen} AND phone IS NOT NULL) toCheck,
  count(*) FILTER(WHERE returnLine='sameLine') sameLine,
  count(*) FILTER(WHERE returnLine='otherLine') otherLine,
  count(*) FILTER(WHERE returnLine='unverifiedLine') unverifiedLine,
  count(*) FILTER(WHERE phone IS NULL) unknown FROM events`

// Compare new applications by exact lead id. A later attempt by another manager
// is still follow-up. A different lead with the same phone is not.
const leadTel=`SELECT d.started_at at,t.user_id caller FROM lg_telnyx_calls t
    CROSS JOIN lg_telnyx_consumed d ON d.workspace_id=t.workspace_id AND d.call_id=t.id
    WHERE t.workspace_id=b.w AND t.project_id=l.project_id AND t.lead_id=l.id AND ${visible('t')}
      AND t.direction='outbound' AND d.started_at>=l.created_at AND d.started_at<=b.now`
const leadMom=`SELECT a.offered_at at,a.user_id caller FROM lg_shift_outbound_attempts a
    WHERE a.workspace_id=b.w AND a.project_id=l.project_id AND a.lead_id=l.id AND ${phoneProof('a')}
      AND a.offered_at>=l.created_at AND a.offered_at<=b.now`
const leadDials=`${leadTel} UNION ALL ${leadMom}`
export const leads=`${bounds}, events AS MATERIALIZED (
    SELECT l.id,l.project_id projectId,l.operator_id userId,l.id leadId,l.phone,
      trim(l.first_name||' '||l.last_name) name,l.created_at at,l.source_id sourceId,
      coalesce(s.name,'—') source,substr(coalesce(l.campaign,''),1,200) campaign,
      coalesce(l.facebook_form_id,'') formId,l.is_test isTest,
      coalesce(l.questionnaire_count,0) answers,length(trim(coalesce(l.phone,'')))>0 hasPhone,
      CASE WHEN l.is_test=0 THEN (SELECT min(at) FROM (${leadDials})) END firstDial
    FROM b CROSS JOIN lg_leads l
      LEFT JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.project_id=l.project_id AND s.id=l.source_id
    WHERE l.workspace_id=b.w AND l.is_test IN (0,1) AND l.created_at>=b.start AND l.created_at<b.end AND ${scoped('l','operator_id')}
  )`
export const leadCounts=`${leads}
  SELECT count(*) FILTER(WHERE isTest=0) leads,count(*) FILTER(WHERE isTest=1) tests,
    count(*) FILTER(WHERE isTest=0 AND firstDial IS NULL) withoutCall,
    count(*) FILTER(WHERE isTest=0 AND (hasPhone=0 OR answers=0)) incomplete,
    max(at) FILTER(WHERE isTest=0) lastLead FROM events`
const leadRows=`${leads}, rows_data AS (
  SELECT e.id,e.projectId,e.userId,e.leadId,e.phone,e.name,e.at,e.source,e.sourceId,e.campaign,e.formId,
    e.answers,e.hasPhone,e.firstDial,CASE WHEN e.firstDial IS NOT NULL THEN
      (SELECT caller FROM (${leadDials}) ORDER BY at DESC,caller LIMIT 1) END lastAgent
    FROM b CROSS JOIN events e CROSS JOIN lg_leads l ON l.id=e.id AND l.workspace_id=b.w WHERE e.isTest=0
)`
const sources=`${leads}, rows_data AS (
  SELECT projectId,sourceId id,source,campaign,formId,count(*) FILTER(WHERE isTest=0) count,
    count(*) FILTER(WHERE isTest=0 AND hasPhone=1) withPhone,
    count(*) FILTER(WHERE isTest=0 AND answers>0) withAnswers,
    count(*) FILTER(WHERE isTest=0 AND firstDial IS NOT NULL) withCall,
    count(*) FILTER(WHERE isTest=1) tests,max(at) FILTER(WHERE isTest=0) lastAt
  FROM events GROUP BY projectId,sourceId,source,campaign,formId
)`

// The expectation is an actual entry in Comments from the caller after their
// most recent dial. Status changes, CRM events and other users' notes do not count.
export const notes=`${bounds}, dial(id,projectId,userId,leadId,at,provider,line,outcome,recording,voicemail) AS (
    SELECT c.id,c.project_id,c.user_id,c.lead_id,d.started_at,'telnyx',c.line_number,c.outcome,
      c.recording_ready=1 AND c.outcome='completed',c.voicemail ${consumed}
      AND c.lead_id IS NOT NULL AND c.ended_at IS NOT NULL
    UNION ALL SELECT c.id,l.project_id,c.operator_id,c.lead_id,c.occurred_at,'voicemom',a.extension,c.outcome,
      0,0 ${momCalls} AND ${phoneProof('a')}
  ), latest AS (
    SELECT *,row_number() OVER (PARTITION BY projectId,userId,leadId ORDER BY at DESC,id DESC) rn,
      count(*) OVER (PARTITION BY projectId,userId,leadId) attempts FROM dial
  ), events AS (
    SELECT n.id,n.projectId,n.userId,n.leadId,n.at,n.provider,n.line,n.outcome,n.recording,n.voicemail,n.attempts,
      trim(l.first_name||' '||l.last_name) name,l.phone
    FROM b CROSS JOIN latest n
      CROSS JOIN lg_leads l ON l.workspace_id=b.w AND l.id=n.leadId AND l.project_id=n.projectId AND l.is_test=0
    WHERE n.rn=1 AND NOT EXISTS(SELECT 1 FROM lg_lead_comments m
      WHERE m.workspace_id=b.w AND m.lead_id=n.leadId AND m.author_id=n.userId AND m.created_at>=n.at
        AND m.created_at<=b.now AND length(trim(m.body))>0)
  )`

const missedFilters:Record<string,string>={open:stillOpen,returned:'returned IS NOT NULL',otherLine:"returnLine='otherLine'",
  unreturned:'returned IS NULL AND phone IS NOT NULL',reviewed:decided}
const leadFilters:Record<string,string>={without:'firstDial IS NULL',with:'firstDial IS NOT NULL',incomplete:'(hasPhone=0 OR answers=0)'}

const {intake,landing,forms}=sourceQueries(bounds)
export function pageQuery(input:ReviewQuery) {
  const {view,filter,search,sourceId,campaign}=input
  const cte={missed,notes,incidents,leads:leadRows,sources,intake,landing,forms}[view]
  const table=['leads','sources','intake','landing','forms'].includes(view)?'rows_data':'events'
  const clauses:string[]=[]
  const extra:(string|null)[]=view==='forms'?[JSON.stringify(facebookReviewForms)]:[]
  if(view==='missed'&&missedFilters[filter])clauses.push(missedFilters[filter])
  if(view==='leads'&&leadFilters[filter])clauses.push(leadFilters[filter])
  if(view==='leads'&&sourceId){clauses.push('sourceId=?');extra.push(sourceId)}
  if(view==='leads'&&campaign!==undefined){clauses.push('campaign=?');extra.push(campaign)}
  if(view==='leads'&&input.formId!==undefined){clauses.push('formId=?');extra.push(input.formId)}
  if(view==='leads'&&input.landing){
    clauses.push(`EXISTS(SELECT 1 FROM b CROSS JOIN lg_garage_campaign_leads a
      JOIN lg_garage_campaigns k ON k.workspace_id=a.workspace_id AND k.id=a.campaign_id
      WHERE a.workspace_id=b.w AND a.lead_id=rows_data.leadId AND a.campaign_id=? AND a.landing_variant IS ?
        AND k.source_id=rows_data.sourceId AND a.submitted_at>=b.start AND a.submitted_at<b.end)`)
    extra.push(input.landing.id,input.landing.variant)
  }
  if(search){
    const fields=view==='intake'?['source']:view==='forms'?['source','formId']:
      view==='landing'?['source','campaign','hostname','variant']:
      view==='sources'?['source','campaign','formId']:
      view==='leads'?['name','phone','source','campaign','formId']:['name','phone','line']
    const ids=view==='leads'||view==='sources'||view==='forms'?matchingFormIds(search):[]
    const match=deskSearch(fields,search)
    clauses.push(ids.length?`(${match.sql} OR formId IN (SELECT value FROM json_each(?)))`:match.sql)
    extra.push(...match.values)
    if(ids.length)extra.push(JSON.stringify(ids))
  }
  const order=view==='intake'?'unresolved DESC,active DESC,count=0 DESC,source,projectId,id':
    view==='forms'?'active DESC,lastAt DESC,source,projectId,id,formId':
    view==='landing'?'visits DESC,count DESC,campaign,id,variant':
    view==='sources'?'lastAt DESC,projectId,id,campaign,formId':'at DESC,id DESC'
  const where=clauses.length?'WHERE '+clauses.join(' AND '):''
  const selection=`${cte} SELECT *,count(*) OVER () rowTotal FROM ${table} ${where} ORDER BY ${order} LIMIT ? OFFSET ?`
  return {selection,extra}
}

// Same fences and attempt semantics as activities. Never select caller numbers or notes.
export const diagnosticCalls=`${bounds}
  SELECT d.started_at at,'telnyx' provider,c.extension line,c.user_id agent,c.direction,
    c.outcome,c.answered_at IS NOT NULL answered,c.human_confirmed=1 AND c.voicemail=0 human,
    c.voicemail,0 missed,NULL forwardedFrom,NULL reason,1 verified ${consumed}
  UNION ALL SELECT c.offered_at,'telnyx',c.extension,c.user_id,c.direction,c.outcome,
    c.answered_at IS NOT NULL,c.human_confirmed=1 AND c.voicemail=0,c.voicemail,
    c.outcome IN ${missedOutcomes},c.forward_from,c.forward_reason,1 ${inbound}
  UNION ALL SELECT c.occurred_at,'voicemom',a.extension,c.operator_id,'outbound',c.outcome,
    c.outcome='connected',0,0,0,NULL,NULL,${phoneProof('a')} ${momCalls}
  ORDER BY at DESC LIMIT 501`
