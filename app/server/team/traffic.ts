import { z } from 'zod';
import type {TrafficHour} from '../../lib/team-insights.ts';
import { uploadLimit } from '../../lib/team-costs.ts';
import { dayOffset } from '../../lib/team.ts';
import { buyerCampaignScope,resolveBuyerCabinet } from '../buyer-cabinets.ts';
import { campaignPerformance } from '../campaign-performance.ts';
import { audit,conflict,forbidden,input,invalid,parse,type Team } from './access.ts';

const cents=z.number().int().min(0).max(100_000_000_000);
const entry=z.object({id:z.uuid(),day:z.iso.date(),spend:cents,revenue:cents.nullable(),revision:z.number().int().nonnegative()}).strict();
const write=z.union([entry,z.object({rows:z.array(entry).min(1).max(uploadLimit)}).strict()]);
type Performance={
  startDate:string;endDate:string;coverageStartedAt:string;
  campaigns:{id:string;name:string;visits:number;submitted:number;confirmed:number;confirmedFromSubmitted:number}[];
  daily:{date:string;visits:number;submitted:number;confirmed:number}[];
  hourly?:TrafficHour[];asOf?:string;
  landings:{campaignId:string;variant:string|null;visits:number;submitted:number;confirmedFromSubmitted:number}[];
  breakdowns:Record<string,{label:string;visits:number}[]>;
  recent:{at:string;kind:string;campaignId:string;leadId:string}[];
};
export async function traffic(req:Request,t:Team){
  if(!t.buyer)throw forbidden();
  const {db,actor,workspace}=t;
  const buyer=await resolveBuyerCabinet(req,db,actor),scope=buyerCampaignScope(buyer);
  const today=new Date().toISOString().slice(0,10);
  if(req.method!=='GET'){
    const p=await input(req,write);
    const rows='rows' in p?p.rows:[p];
    if(rows.some(r=>r.day>today)||new Set(rows.map(r=>r.id+'/'+r.day)).size!==rows.length)throw invalid();
    // Check the entire import in one statement. One stale revision or revoked
    // campaign must leave every row unchanged. No financial ledger entries.
    const [changed]=await db.batch([
      db.prepare(`WITH incoming AS (
          SELECT json_extract(value,'$.id') AS cid,json_extract(value,'$.day') AS day,
          json_extract(value,'$.spend') AS spend,json_extract(value,'$.revenue') AS revenue,
          json_extract(value,'$.revision') AS revision FROM json_each(?)
        ), checked AS MATERIALIZED (
          SELECT c.workspace_id,i.* FROM incoming i JOIN lg_garage_campaigns c ON c.id=i.cid
          LEFT JOIN lg_team_traffic_costs x ON x.workspace_id=c.workspace_id AND x.campaign_id=i.cid AND x.day=i.day
          WHERE ${scope.sql} AND coalesce(x.revision,0)=i.revision AND ${t.fence.sql}
        )
        INSERT INTO lg_team_traffic_costs(workspace_id,campaign_id,day,spend,revenue,member_id,revision,updated_at)
        SELECT workspace_id,cid,day,spend,revenue,?,revision+1,? FROM checked WHERE (SELECT count(*) FROM checked)=?
        ON CONFLICT(workspace_id,campaign_id,day) DO UPDATE SET spend=excluded.spend,revenue=excluded.revenue,
          member_id=excluded.member_id,revision=excluded.revision,updated_at=excluded.updated_at`)
        .bind(JSON.stringify(rows),...scope.values,...t.fence.values,t.key,new Date().toISOString(),rows.length),
      'rows' in p?audit(t,'traffic.import',crypto.randomUUID(),{changes:rows.map(r=>[r.id,r.day,r.revision+1])},rows.length)
        :audit(t,'traffic.report',p.id,{day:p.day,revision:p.revision+1}),
    ]);
    if(changed.meta.changes!==rows.length)throw conflict();
    return {ok:true,changed:rows.length};
  }
  const url=new URL(req.url);
  const {from,to,campaignId}=parse(z.object({from:z.iso.date(),to:z.iso.date(),campaignId:z.uuid().optional(),
    channel:z.string().optional(),buyerId:z.string().optional()}).strict(),Object.fromEntries(url.searchParams));
  const days=1+(Date.parse(to)-Date.parse(from))/86400000;
  if(days<=0||days>90||to>today)throw invalid();
  const previous=dayOffset(from,-days), priorEnd=dayOffset(from,-1);
  const report=async(start:string,end:string)=>{
    const target=new URL(url);
    target.searchParams.set('from',start);target.searchParams.set('to',end);
    const result=await campaignPerformance(new Request(target),db,actor,start===from);
    return await result.json() as Performance;
  };
  const visible=`FROM lg_garage_campaigns c WHERE ${scope.sql} AND (? IS NULL OR c.id=?)`;
  const values=[...scope.values,campaignId??null,campaignId??null];
  const [current,prior,costs,postbacks]=await Promise.all([
    report(from,to),report(previous,priorEnd),
    db.prepare(`SELECT campaign_id AS id,day,spend,revenue,revision FROM lg_team_traffic_costs WHERE workspace_id=?
      AND campaign_id IN (SELECT c.id ${visible}) AND day BETWEEN ? AND ? ORDER BY day DESC`)
      .bind(workspace,...values,previous,to).all<{id:string;day:string;spend:number;revenue:number|null;revision:number}>(),
    db.prepare(`SELECT x.campaign_id AS id,x.provider,x.event_stage AS stage,x.state,count(*) AS total
      FROM lg_garage_lead_conversions x JOIN lg_leads l ON l.workspace_id=x.workspace_id AND l.id=x.lead_id
      WHERE x.workspace_id=? AND x.campaign_id IN (SELECT c.id ${visible}) AND l.is_test=0
      AND l.created_at>=? AND l.created_at<? GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`)
      .bind(workspace,...values,from,dayOffset(to,1)).all<{id:string;provider:string;stage:string;state:string;total:number}>(),
  ]);
  return {current,prior:{startDate:previous,endDate:priorEnd,campaigns:prior.campaigns},costs:costs.results,postbacks:postbacks.results};
}
