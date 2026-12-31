import {z} from 'zod'
import {kyivDay,type Currency} from '../../../lib/team.ts'
import {periodActions,type Monthly,type Posting} from '../../../lib/payables.ts'
import {body,conflict,fail,forbidden,input,now,parse,type Team} from '../access.ts'
import {sign} from './private.ts'
import {broken as integrity,atomic,history,replay,token,verifyRecord,writeAudit,type Trail} from './trail.ts'

const monthId=z.string().regex(/^20\d\d-(?:0[1-9]|1[0-2])$/u).refine(s=>s<=kyivDay().slice(0,7))
const query=z.object({month:monthId,page:z.coerce.number().int().min(1).max(10000).default(1)}).strict()
const change=z.object({month:monthId,nonce:z.uuid(),revision:z.int().nonnegative(),hash:z.string().regex(/^[0-9a-f]{96}$/u),
  action:z.enum(periodActions),reason:body(500)}).strict()
type Period={status:Monthly['state'];proposal:string|null;actor:string;fingerprint:string;revision:number;mutation:string}
type Row=Trail&{payload:string}
const pending=`SELECT count(*) FROM lg_ap_cases WHERE workspace_id=? AND stage='verify' AND booked<=?`
// bOS X adds another journal. Keep the immutable AP signature chain intact.
// Read the hold count again in the CAS to cover writes between review and close.
const holds=(db:Team['db'])=>'bosErpPeriods' in db&&db.bosErpPeriods===true
  ? `(${pending})+(SELECT count(*) FROM bos_erp_holds WHERE workspace=?1 AND day<=?2)`
  : `(${pending})`
const count=`SELECT count(*) FROM lg_ap_entries WHERE workspace_id=? AND day<=?`
const later=`SELECT 1 FROM lg_ap_periods WHERE workspace_id=? AND status<>'open' AND month>?`
const waiting=`SELECT 1 FROM lg_ap_periods WHERE workspace_id=? AND status IN ('checking','reopening') AND month<>?`
const end=(month:string)=>month+'-31'
const targetOf=(month:string)=>'period:'+month
const tx=(e:Posting)=>[e.request,e.revision,e.id,e.day,e.debit,e.credit,e.amount,e.currency,e.by,e.at,e.reverses]
async function statement(t:Team,month:string,page:number){
  const {workspace,db}=t,through=end(month),first=month+'-01'
  const [row,unverified,future]=await Promise.all([
    db.prepare('SELECT * FROM lg_ap_periods WHERE workspace_id=? AND month=?').bind(workspace,month).first<Period>(),
    db.prepare('SELECT '+holds(db)+' AS blocked').bind(workspace,through).first<number>('blocked'),
    db.prepare(later).bind(workspace,month).first()
  ])
  const state=row?.status??'open',revision=row?.revision??0
  const log=await history(t,targetOf(month),revision)
  if(row&&JSON.stringify(log[0]?.snapshot)!==JSON.stringify([state,row.proposal,row.actor,row.fingerprint,row.mutation]))throw integrity()
  const sums=new Map<Currency,{opening:bigint;value:bigint;booked:bigint;settled:bigint}>()
  const entries:Posting[]=[]
  let cursor='',fingerprint=sign(t,'period',month),total=0,offset=0
  // Join each posting to the signed snapshot made in the same transaction.
  // Integer minor units stay as strings outside of the accumulator.
  for(let n=0;n<80;n++){
    const lines=await db.prepare(`SELECT a.*,json_object('id',e.id,'request',e.request_id,'revision',e.revision,'day',e.day,
      'currency',e.currency,'amount',e.units,'debit',e.debit,'credit',e.credit,'by',e.actor,'at',e.created_at,'reverses',e.reverses) payload
      FROM lg_ap_entries e LEFT JOIN lg_ap_trail a ON a.workspace_id=e.workspace_id AND a.target=e.request_id AND a.revision=e.revision
      WHERE e.workspace_id=? AND e.day<=? AND (e.day||e.id)>? ORDER BY e.day,e.id LIMIT 160`)
      .bind(workspace,through,cursor).all<Row>()
    for(const line of lines.results){
      if(!line.digest)throw integrity()
      const record=verifyRecord(t,line).entry as Posting|undefined
      const e=JSON.parse(line.payload) as Posting
      if(!record||JSON.stringify(tx(e))!==JSON.stringify(tx(record)))throw integrity()
      cursor=e.day+e.id
      fingerprint=sign(t,'carry',[fingerprint,line.digest])
      offset++
      const b=sums.get(e.currency)??{opening:BigInt(0),value:BigInt(0),booked:BigInt(0),settled:BigInt(0)}
      const amount=BigInt(e.amount)
      if(e.day<first)b.opening+=e.credit==='payable'?amount:-amount
      else{
        b.value+=amount
        if(e.debit==='expense'||e.debit==='media')b.booked+=amount
        else if(e.credit==='expense'||e.credit==='media')b.booked-=amount
        else b.settled+=e.debit==='payable'?amount:-amount
        if(Math.floor(total/60)===page-1)entries.push(e)
        total++
      }
      sums.set(e.currency,b)
    }
    if(lines.results.length<160)break
    if(n===79)throw fail(503,'period_volume','Потрібно розділити звіт на періоди.')
  }
  if(state!=='open'&&fingerprint!==row?.fingerprint)throw integrity()
  const totals=Array.from(sums,([code,b])=>({code,opening:String(b.opening),debit:String(b.value),credit:String(b.value),
    booked:String(b.booked),settled:String(b.settled),balance:String(b.opening+b.booked-b.settled)}))
  const data:Monthly={month,state,totals,revision,pending:unverified??0,hash:fingerprint,page,entries,count:total,more:total>page*60,
    events:log.map(r=>({at:r.at,reason:r.reason,by:r.person,action:r.action as Monthly['events'][number]['action']})),
    proposedBy:row?.proposal?log[0]?.person:null,canEndorse:!!row?.proposal&&t.key!==row.proposal,lockedByLater:!!future}
  return {data,offset}
}
export async function months(req:Request,t:Team){
  if(!t.finance||t.actor.mobileGrant)throw forbidden()
  if(req.method==='GET'){
    const q=parse(query,Object.fromEntries(new URL(req.url).searchParams))
    return (await statement(t,q.month,q.page)).data
  }
  const p=await input(req,change)
  const {db,workspace,fence,key}=t,receipt=token(t,p)
  if(await replay(t,receipt))return {ok:true}
  const {action,month}=p
  const {data,offset}=await statement(t,month,1)
  if(data.hash!==p.hash||data.revision!==p.revision)throw conflict()
  const propose=action==='lock'||action==='reopen'
  const closing=action==='lock'||action==='endorse'&&data.state==='checking'
  let state:Monthly['state']
  if(propose){
    if(data.lockedByLater||data.state!==(action==='lock'?'open':'closed'))throw conflict()
    state=action==='lock'?'checking':'reopening'
  }else{
    if(!data.canEndorse)throw forbidden()
    state=(data.state==='checking')===(action==='endorse')?'closed':'open'
  }
  if(closing&&data.pending)throw fail(409,'unconfirmed','Спочатку звірте незавершені оплати.')
  const revision=data.revision+1,at=now(),stamp=crypto.randomUUID(),through=end(month)
  const fields=[state,propose?key:null,key,data.hash,stamp]
  const extended='bosErpPeriods' in db&&db.bosErpPeriods===true
  const verify=extended?`(${pending})+(SELECT count(*) FROM bos_erp_holds WHERE workspace=? AND day<=?)`:`(${pending})`
  const check=`${fence.sql} AND (${count})=? AND (${verify})=? AND NOT EXISTS(${later}) AND NOT EXISTS(${waiting})`
  const args=[...fence.values,workspace,through,offset,workspace,through,...extended?[workspace,through]:[],data.pending,workspace,month,workspace,month]
  const write=p.revision?
    db.prepare(`UPDATE lg_ap_periods SET status=?,proposal=?,actor=?,fingerprint=?,mutation=?,revision=?,updated_at=?
      WHERE workspace_id=? AND month=? AND revision=? AND ${check}`).bind(...fields,revision,at,workspace,month,p.revision,...args):
    db.prepare(`INSERT INTO lg_ap_periods(workspace_id,month,status,proposal,actor,fingerprint,mutation,revision,updated_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${check}`).bind(workspace,month,...fields,revision,at,...args)
  return atomic(t,[write,...await writeAudit(t,{...receipt,target:targetOf(month),revision,action,at,stamp},
    {snapshot:fields,reason:p.reason})],receipt)
}
