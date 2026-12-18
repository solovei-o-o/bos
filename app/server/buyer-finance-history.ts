import {historyEligible,workspace,projects} from './buyer-history-access.ts';
import type {BuyerFinanceHistory} from '../lib/buyer-finance-history.ts';
import type {ResolvedSiteActor} from './accounts.ts';
import {resolveBuyerCabinet} from './buyer-cabinets.ts';
import {RequestDenied,privateHeaders} from './identity.ts';

const cabinet='member:00000000-0000-4000-8000-acccc9f2576c';
// Primary ledger identities and the publication cutoff were verified before closing this buyer cabinet.
const wallet='00000000-0000-4000-8000-767a7da5a710';
const topup='00000000-0000-4000-8000-00522a18e116';
const capturedAt='2026-12-09T13:50:08.672Z';
const oldGarage='00000000-0000-4000-8000-27f64c226fad';
const oldAdu='00000000-0000-4000-8000-308895eca3bf';
const garageSpend=['00000000-0000-4000-8000-1267d1b8ec89','00000000-0000-4000-8000-500281af43c2'];
const aduSpend='00000000-0000-4000-8000-076390dd7683';
const forbidden=()=>new RequestDenied(403,'finance_history_forbidden','Finance history is unavailable for this cabinet.');
type Wallet=BuyerFinanceHistory['funding'][number];
type Topup=BuyerFinanceHistory['topups'][number];
type Spend=BuyerFinanceHistory['spend'][number];
type Snapshot=BuyerFinanceHistory['snapshots'][number];

export async function buyerFinanceHistory(request:Request,db:D1Database,actor:ResolvedSiteActor) {
  if(request.method!=='GET')return new Response(null,{status:405,headers:{...privateHeaders,Allow:'GET'}});
  const params=new URL(request.url).searchParams;
  if(!historyEligible(actor)||params.size!==1||params.get('channel')!=='meta')throw forbidden();
  const buyer=await resolveBuyerCabinet(request,db,actor);
  const [allowed,funding,topups,spend,snapshots]=await db.batch([
    db.prepare('SELECT 1 WHERE '+buyer.fence.sql).bind(...buyer.fence.values),
    db.prepare(`SELECT id,name FROM lg_buyer_funding_sources WHERE workspace_id=? AND cabinet=? AND id=? ORDER BY name,id`)
      .bind(workspace,cabinet,wallet),
    db.prepare(`SELECT t.id,t.funding_id AS fundingId,t.booked_on AS day,t.amount_minor AS amountMinor
      FROM lg_buyer_funding_topups t JOIN lg_buyer_funding_sources f ON f.workspace_id=t.workspace_id AND f.id=t.funding_id
      WHERE f.workspace_id=? AND f.cabinet=? AND f.id=? AND t.id=? ORDER BY day DESC,t.id`).bind(workspace,cabinet,wallet,topup),
    db.prepare(`SELECT s.id,coalesce(s.buyer_funding_id,'') AS fundingId,s.source_id AS sourceId,a.name AS sourceName,p.name AS project,
      s.buyer_report_day AS day,s.buyer_report_label AS label,s.amount_minor AS amountMinor,s.buyer_revision AS revision
      FROM lg_spend s JOIN lg_sources a ON a.workspace_id=s.workspace_id AND a.id=s.source_id AND a.project_id=s.project_id
      JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id
      JOIN lg_buyer_funding_sources f ON f.workspace_id=s.workspace_id AND f.cabinet=s.buyer_cabinet AND f.id=s.buyer_funding_id
      WHERE s.workspace_id=? AND s.buyer_cabinet=? AND f.id=? AND s.currency='USD'
        AND ((s.project_id=? AND s.source_id=? AND s.id IN (?,?)) OR (s.project_id=? AND s.source_id=? AND s.id=?))
      ORDER BY day DESC,s.id`).bind(workspace,cabinet,wallet,projects[0],oldGarage,...garageSpend,projects[1],oldAdu,aduSpend),
    db.prepare(`SELECT id,report_id AS reportId,version,kind,occurred_at AS occurredAt,
      json_extract(body,'$.from') AS "from",json_extract(body,'$.to') AS "to",json_extract(body,'$.fundingId') AS fundingId,
      json_extract(body,'$.legacyTopupId') AS legacyTopupId,json_extract(body,'$.topupMinor') AS topupMinor,
      json_extract(body,'$.feeMinor') AS feeMinor,json_extract(body,'$.setupMinor') AS setupMinor,
      json_extract(body,'$.spendMinor') AS spendMinor,json_extract(body,'$.balanceAfterMinor') AS balanceAfterMinor
      FROM lg_traffic_report_events WHERE workspace_id=? AND cabinet=? AND occurred_at<=?
        AND json_extract(body,'$.fundingId')=? AND (json_extract(body,'$.legacyTopupId') IS NULL OR json_extract(body,'$.legacyTopupId')=?)
        AND NOT EXISTS(SELECT 1 FROM json_each(body,'$.lines') l WHERE coalesce(json_extract(l.value,'$.sourceId'),'') NOT IN (?,?))
      ORDER BY occurred_at DESC,rowid DESC`).bind(workspace,cabinet,capturedAt,wallet,topup,oldAdu,oldGarage),
  ]);
  if(!allowed.results.length)throw forbidden();
  await actor.validate(db);
  if(!await db.prepare('SELECT 1 WHERE '+buyer.fence.sql).bind(...buyer.fence.values).first())throw forbidden();
  const wallets=new Map((funding.results as Pick<Wallet,'id'|'name'>[]).map(f=>[f.id,{...f,fundedMinor:0,feeMinor:0,setupMinor:0,spentMinor:0,balanceMinor:0}]));
  const entries=topups.results as Topup[], expenses=spend.results as Spend[], history=snapshots.results as Snapshot[];
  for(const t of entries){const w=wallets.get(t.fundingId);if(w)w.fundedMinor+=t.amountMinor;}
  for(const s of expenses){const w=wallets.get(s.fundingId);if(w)w.spentMinor+=s.amountMinor;}
  // Published report revisions replace one another; a linked primary top-up is already in the wallet.
  const latest=new Map<string,Snapshot>();
  for(const s of history)if(s.kind==='published' && (!latest.has(s.reportId)||latest.get(s.reportId)!.version<s.version))latest.set(s.reportId,s);
  for(const s of latest.values()){
    const w=s.fundingId ? wallets.get(s.fundingId) : undefined;
    if(!w)continue;
    if(!s.legacyTopupId)w.fundedMinor+=s.topupMinor??0;
    w.feeMinor+=s.feeMinor??0;
    w.setupMinor+=s.setupMinor??0;
  }
  for(const w of wallets.values())w.balanceMinor=w.fundedMinor-w.feeMinor-w.setupMinor-w.spentMinor;
  const result:BuyerFinanceHistory={currency:'USD',funding:[...wallets.values()],topups:entries,spend:expenses,snapshots:history};
  return Response.json(result,{headers:privateHeaders});
}
