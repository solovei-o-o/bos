import type { TrafficAgent } from '../lib/traffic-reports.ts';

export const reportFundingMovements = `
  SELECT json_extract(body,'$.fundingId') AS fundingId, json_extract(body,'$.topupDay') AS day,
    CASE WHEN json_extract(body,'$.legacyTopupId') IS NULL THEN json_extract(body,'$.topupMinor') ELSE 0 END AS funded,
    json_extract(body,'$.feeMinor') AS fee, json_extract(body,'$.setupMinor') AS setup
  FROM lg_traffic_report_events e WHERE e.workspace_id=? AND e.kind='published' AND e.version=(
    SELECT max(p.version) FROM lg_traffic_report_events p
    WHERE p.workspace_id=e.workspace_id AND p.report_id=e.report_id AND p.kind='published')
`;

export function fundingTotals(workspace:string,from:string,to:string,cabinet?:string) {
  const sql=`WITH movements AS (
    SELECT funding_id AS fundingId, booked_on AS day, amount_minor AS funded,0 AS fee,0 AS setup
      FROM lg_buyer_funding_topups WHERE workspace_id=? AND booked_on<=?
    UNION ALL
    SELECT * FROM (${reportFundingMovements}) WHERE day<=?
  ), funding AS (
    SELECT fundingId,
      sum(CASE WHEN day<? THEN funded-fee-setup ELSE 0 END) AS opening,
      sum(CASE WHEN day>=? THEN funded ELSE 0 END) AS funded,
      sum(CASE WHEN day>=? THEN fee ELSE 0 END) AS fee,
      sum(CASE WHEN day>=? THEN setup ELSE 0 END) AS setup,
      sum(funded-fee-setup) AS net FROM movements GROUP BY fundingId
  ), spend AS (
    SELECT buyer_funding_id AS fundingId,sum(amount_minor) AS total,
      sum(CASE WHEN buyer_report_day>=? THEN amount_minor ELSE 0 END) AS period FROM lg_spend
    WHERE workspace_id=? AND buyer_report_day<=? AND currency='USD' GROUP BY buyer_funding_id
  )
  SELECT f.id,f.name,f.cabinet,CASE WHEN f.cabinet LIKE 'channel:%' THEN substr(f.cabinet,9)
    ELSE coalesce(m.name,'Former buyer') END AS buyer,
    coalesce(b.opening,0)-coalesce(s.total-s.period,0) AS openingMinor,
    coalesce(b.funded,0) AS fundedMinor,coalesce(b.fee,0) AS feeMinor,coalesce(b.setup,0) AS setupMinor,
    coalesce(s.period,0) AS spentMinor,coalesce(b.net-s.total,b.net,-s.total,0) AS balanceMinor
  FROM lg_buyer_funding_sources f LEFT JOIN funding b ON b.fundingId=f.id LEFT JOIN spend s ON s.fundingId=f.id
    LEFT JOIN lg_members m ON m.workspace_id=f.workspace_id AND f.cabinet='member:'||m.id
  WHERE f.workspace_id=? AND (? IS NULL OR f.cabinet=?) ORDER BY buyer,f.name,f.id`;
  return {sql,values:[workspace,to, workspace,to, from,from,from,from, from,workspace,to, workspace,cabinet??null,cabinet??null]};
}
export async function trafficAgents(db:D1Database,workspace:string,from:string,to:string,cabinet?:string) {
  const {sql,values}=fundingTotals(workspace,from,to,cabinet);
  const rows=await db.prepare(sql).bind(...values).all<TrafficAgent>();
  return rows.results;
}
