import {protect,reveal,readable,sign} from './payables/private.ts'
import {z} from 'zod';
import {categories, currencies, units,usdtContract, type Currency, type Department} from '../../lib/team.ts';
import {audit, body, conflict, forbidden, input, invalid, line, now, type Team} from './access.ts';

const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('request'),id:z.uuid(),purpose:body(800),category:z.enum(categories),
    amount:line(22),currency:z.enum(currencies),due:z.iso.date()}).strict(),
  z.object({action:z.literal('revise'),id:z.uuid(),revision:z.number().int().positive(),purpose:body(800),
    category:z.enum(categories),amount:line(22),currency:z.enum(currencies),due:z.iso.date()}).strict(),
  z.object({action:z.literal('decide'),id:z.uuid(),revision:z.number().int().positive(),
    state:z.enum(['approved','declined','cancelled']),comment:body(500).optional()}).strict(),
  z.object({action:z.literal('unmatch'),id:z.uuid(),revision:z.number().int().positive(),transfer:line(200),reason:body(500)}).strict(),
  z.object({action:z.literal('match'),id:z.uuid(),revision:z.number().int().positive(),transfer:line(200)}).strict(),
]);
type Row={stage:string|null;id:string;requester:string;member:string;department:Department;purpose:string;category:string;
  currency:Currency;amount:string;due:string;state:'pending'|'approved'|'declined'|'cancelled';created:string;revision:number;
  reviewerName:string|null;reviewedAt:string|null;comment:string|null;matchedAt:string|null;transfer:string|null};
export const visibility=(t:Team)=>t.finance?{sql:'1',args:[]}:
  t.approver?{sql:'(member_id=? OR department=?)',args:[t.key,t.department]}:{sql:'member_id=?',args:[t.key]};
export async function requestSummary(t:Team){
  const canSee=visibility(t);
  return t.db.prepare(`SELECT count(CASE WHEN state='pending' THEN 1 END) AS pending,
    count(CASE WHEN state='pending' AND member_id<>? AND (?=1 OR (?=1 AND department=?)) THEN 1 END) AS review,
    count(CASE WHEN state='approved' AND matched_at IS NULL THEN 1 END) AS unmatched,
    count(matched_at) AS matched
    FROM lg_team_requests WHERE workspace_id=? AND ${canSee.sql}`)
    .bind(t.key,+t.full,+t.approver,t.department,t.workspace,...canSee.args).first<{pending:number;review:number;unmatched:number;matched:number}>();
}
export async function requests(req:Request,t:Team){
  const {workspace,db,fence,key}=t;
  const delegated=t.assistantFinance,reviewer=t.approver||delegated,company=t.full||delegated
  if(req.method==='GET'){
    const canSee=delegated?{sql:"1",args:[]}:visibility(t), params=new URL(req.url).searchParams;
    const page=Number(params.get('page')??'1');
    if(!Number.isInteger(page)||page<1||page>10000)throw invalid();
    const focus=params.get('request');
    if(focus!==null&&!z.uuid().safeParse(focus).success)throw invalid();
    const filter=params.get('filter')??'all';
    if(!['all','mine','review','unpaid','matched','pending','approved','cancelled','declined'].includes(filter))throw invalid();
    if(filter==='review'&&!reviewer)throw forbidden();
    const condition=filter==='unpaid'?"state='approved' AND matched_at IS NULL":filter==='matched'?"matched_at IS NOT NULL":filter==='all'?'1':filter==='mine'?'member_id=?':filter==='review'?
      "state='pending' AND member_id<>? AND (?=1 OR department=?)":'state=?';
    const values=['all','unpaid','matched'].includes(filter)?[]:filter==='mine'?[key]:filter==='review'?[key,+company,t.department]:[filter];
    const rows=await db.prepare(`SELECT (SELECT stage FROM lg_ap_cases ac WHERE ac.workspace_id=lg_team_requests.workspace_id AND ac.request_id=lg_team_requests.id) AS stage,
      id,member_id AS member,requester,department,purpose,category,currency,amount,due,state,
      reviewer_name AS reviewerName,reviewed_at AS reviewedAt,comment,created_at AS created,revision,
      matched_at AS matchedAt,CASE WHEN ?=1 THEN transfer END AS transfer
      FROM lg_team_requests WHERE workspace_id=? AND ${canSee.sql} AND ${condition} AND (? IS NULL OR id=?) AND ${fence.sql}
      ORDER BY state='pending' DESC,created_at DESC,id LIMIT 51 OFFSET ?`)
      .bind(+t.finance,workspace,...canSee.args,...values,focus,focus,...fence.values,(page-1)*50).all<Row>();
    return {more:rows.results.length>50,rows:rows.results.slice(0,50).map(r=>{
      const row=readable(t,r)
      return delegated&&row.member!==key?{...row,purpose:row.category+' · № '+row.id.slice(0,8),comment:null}:row
    }).map(({member,...r})=>({...r,mine:member===key,
      review:member!==key&&reviewer&&(company||r.department===t.department)&&r.state==='pending'}))};
  }
  const p=await input(req,action);
  if(p.action==='request'){
    const amount=units(p.amount,p.currency);
    if(!amount||amount==='0') throw invalid();
    const [, ,receipt]=await db.batch([
      db.prepare(`INSERT INTO lg_team_requests(id,workspace_id,member_id,requester,department,purpose,category,currency,amount,due,state,created_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,'pending',? WHERE ${fence.sql} ON CONFLICT(id) DO NOTHING`)
        .bind(p.id,workspace,key,protect(t,p.id,'requester',t.name),t.department,protect(t,p.id,'purpose',p.purpose),p.category,p.currency,amount,p.due,now(),...fence.values),
      audit(t,'requested',p.id),
      db.prepare(`SELECT purpose FROM lg_team_requests WHERE workspace_id=? AND member_id=? AND id=? AND department=?
        AND category=? AND currency=? AND amount=? AND due=?`)
        .bind(workspace,key,p.id,t.department,p.category,p.currency,amount,p.due),
    ]);
    if(!receipt.results.length||reveal(t,p.id,'purpose',(receipt.results[0] as {purpose:string}).purpose)!==p.purpose)throw conflict();
  }else if(p.action==='revise'){
    if(!delegated)throw forbidden()
    const amount=units(p.amount,p.currency)
    if(!amount||amount==='0')throw invalid()
    const [changed]=await db.batch([
      db.prepare(`UPDATE lg_team_requests SET purpose=?,category=?,amount=?,currency=?,due=?,revision=revision+1
        WHERE workspace_id=? AND member_id=? AND id=? AND revision=? AND state='pending' AND ${fence.sql}`)
        .bind(protect(t,p.id,'purpose',p.purpose),p.category,amount,p.currency,p.due,workspace,key,p.id,p.revision,...fence.values),
      audit(t,'revised',p.id)])
    if(!changed.meta.changes)throw conflict()
  }else if(p.action==='decide'){
    const cancel=p.state==='cancelled';
    if(!cancel&&!reviewer) throw forbidden();
    if(p.state==='declined'&&!p.comment)throw invalid();
    const rule=cancel?'member_id=?':'member_id<>? AND (?=1 OR department=?)';
    const [changed]=await db.batch([
      db.prepare(`UPDATE lg_team_requests SET state=?,reviewer=?,reviewer_name=?,comment=?,reviewed_at=?,revision=revision+1
        WHERE workspace_id=? AND id=? AND revision=? AND state='pending' AND ${rule} AND ${fence.sql}`)
        .bind(p.state,key,protect(t,p.id,'reviewer',t.name),p.comment?protect(t,p.id,'comment',p.comment):null,now(),workspace,p.id,p.revision,key,...(cancel?[]:[+company,t.department]),...fence.values),
      audit(t,p.state,p.id),
    ]);
    if(!changed.meta.changes)throw conflict();
  }else{
    if(!t.finance)throw forbidden();
    const clear="NOT EXISTS(SELECT 1 FROM lg_ap_cases WHERE workspace_id=? AND request_id=?)";
    if(p.action==='unmatch'){
      const [changed]=await db.batch([
        db.prepare(`UPDATE lg_team_requests SET transfer=NULL,matched_by=NULL,matched_at=NULL,revision=revision+1
          WHERE workspace_id=? AND id=? AND revision=? AND state='approved' AND transfer=? AND ${clear} AND ${fence.sql}`)
          .bind(workspace,p.id,p.revision,p.transfer,workspace,p.id,...fence.values),
        audit(t,'unmatched',p.id,{transfer:p.transfer,reason:protect(t,p.id,'reason',p.reason)}),
      ]);
      if(!changed.meta.changes)throw conflict();
      return {id:p.id};
    }
    // A match records evidence only. A wallet-to-wallet movement cannot pay an expense.
    try{
      const [changed]=await db.batch([
        db.prepare(`UPDATE lg_team_requests AS r SET transfer=?,matched_by=?,matched_at=?,revision=revision+1
          WHERE workspace_id=? AND id=? AND revision=? AND state='approved' AND transfer IS NULL AND currency='USDT' AND member_id<>? AND ${clear}
          AND EXISTS (SELECT 1 FROM lg_team_transfers x JOIN lg_team_wallets w
            ON w.workspace_id=x.workspace_id AND w.address=x.sender AND w.contract=x.contract WHERE x.id=? AND x.contract=? AND x.workspace_id=r.workspace_id
            AND r.amount=x.amount AND NOT EXISTS(SELECT 1 FROM lg_team_wallets own WHERE own.workspace_id=x.workspace_id AND own.address=x.recipient))
          AND NOT EXISTS(SELECT 1 FROM lg_wallet_orders o JOIN lg_team_transfers v ON v.workspace_id=o.workspace_id AND v.tx=o.tx_id
            WHERE o.workspace_id=r.workspace_id AND o.reserved IS NOT NULL AND v.id=?)
          AND NOT EXISTS(SELECT 1 FROM lg_ap_cases ac WHERE ac.workspace_id=r.workspace_id AND ac.bank_key=?)
          AND ${fence.sql}`).bind(p.transfer,key,now(),workspace,p.id,p.revision,key,workspace,p.id,p.transfer,usdtContract,p.transfer,sign(t,'tron',p.transfer),...fence.values),
        audit(t,'matched',p.id,{transfer:p.transfer}),
      ]);
      if(!changed.meta.changes)throw conflict();
    }catch(error){if(/UNIQUE/.test(String(error)))throw conflict();throw error;}
  }
  return {id:p.id};
}
