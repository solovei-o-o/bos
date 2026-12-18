import {normalCeiling} from '../lib/telnyx-holds.ts'

// The leading index columns are workspace and DID. Look up the day's saved
// policy, then visit only today's or the rolling hour's records.
// At LA midnight the start of the rolling hour is still on the prior day.
export function usageQuery(workspace:string,numbers:string[],since:string,resetAt:string,hourAgo:string,limit:number,explain:boolean) {
  if(!Number.isSafeInteger(limit)||limit<1)throw new RangeError('Invalid rolling limit')
  // Only saturated lines need the extra indexed lookup. Keep the 12-second
  // phone poll on the same query as ordinary usage.
  const anchor=explain?`,CASE WHEN sum(CASE WHEN d.started_at>=? THEN 1 ELSE 0 END)>=${limit}
     THEN (SELECT z.started_at FROM lg_telnyx_consumed z
       WHERE z.workspace_id=? AND z.number=line.value AND z.started_at>=?
       ORDER BY z.started_at DESC LIMIT 1 OFFSET ${limit-1}) END AS hourlyAnchor`:''
  const sql=`SELECT line.value AS number,
    coalesce((SELECT p.daily_limit FROM lg_telnyx_line_limits p
      WHERE p.workspace_id=? AND p.number=line.value AND p.at<? ORDER BY p.revision DESC LIMIT 1),${normalCeiling}) AS ceiling,
    (SELECT json_object('day',s.day,'basis',s.basis,'summary',s.summary) FROM lg_telnyx_line_days s
      WHERE s.workspace_id=? AND s.number=line.value AND s.day<=? ORDER BY s.day DESC LIMIT 1) AS cached,
    max(coalesce((SELECT h.at FROM lg_telnyx_line_holds h
      WHERE h.workspace_id=? AND h.number=line.value AND h.reason='spam' AND h.at<? ORDER BY h.revision DESC LIMIT 1),''),
      coalesce((SELECT z.at FROM lg_telnyx_line_limits z
      WHERE z.workspace_id=? AND z.number=line.value AND z.previous_limit=20 AND z.at<? ORDER BY z.revision DESC LIMIT 1),'')) AS restart,
    (SELECT first.started_at FROM lg_telnyx_consumed first WHERE first.workspace_id=? AND first.number=line.value
      ORDER BY first.started_at LIMIT 1) AS firstUse,
    sum(CASE WHEN d.started_at>=? AND d.started_at<? THEN 1 ELSE 0 END) AS used,
    sum(CASE WHEN d.started_at>=? THEN 1 ELSE 0 END) AS hourlyUsed${anchor},
    (SELECT json_object('until',h.until_at,'reason',h.reason) FROM lg_telnyx_line_holds h
      WHERE h.workspace_id=? AND h.number=line.value ORDER BY h.revision DESC LIMIT 1) AS holdInfo
    FROM json_each(?) line LEFT JOIN lg_telnyx_consumed d ON d.workspace_id=? AND d.number=line.value AND d.started_at>=?
    GROUP BY line.value`
  const values=[workspace,resetAt,workspace,since,workspace,resetAt,workspace,resetAt,
    workspace,since,resetAt,hourAgo,...(explain?[hourAgo,workspace,hourAgo]:[]),workspace,JSON.stringify(numbers),workspace,since<hourAgo?since:hourAgo]
  return {sql,values}
}

export const lineHoldEnd=`(SELECT until_at FROM lg_telnyx_line_holds WHERE workspace_id=? AND number=? ORDER BY revision DESC LIMIT 1)`
export const canUseHeldLine=`coalesce(${lineHoldEnd},'')<=?`
// Read again in the same statement that consumes a ticket. A limit can be
// lowered after the browser is authorized and before the gateway accepts it.
export const deskLimitSql=`coalesce((SELECT daily_limit FROM lg_telnyx_line_limits
  WHERE workspace_id=? AND number=? ORDER BY revision DESC LIMIT 1),${normalCeiling})`
