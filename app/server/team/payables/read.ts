import {z} from 'zod'
import {currencies,kyivDay,usdtContract,type Currency} from '../../../lib/team.ts'
import {stages,type Approval,type Dossier,type EventRow,type Payable,type Phase,type Posting,type Queue,type Transaction} from '../../../lib/payables.ts'
import {fail,forbidden,invalid,parse,unavailable,type Team} from '../access.ts'
import {documents} from './files.ts'
import {history} from './trail.ts'
import {decrypt,reveal} from './private.ts'

export type Row={id:string;member:string;requester:string;purpose:string;amount:string;currency:Currency;category:string;department:string;
  due:string;created:string;askRevision:number;reviewed:string;reviewer:string;matched:string|null;transfer:string|null;
  stage:Phase;revision:number;content:string|null;stamp:string|null;updated:string;booked:string|null;bank:string|null;invoice:string|null}
const projection=`SELECT r.id,r.member_id member,r.requester,r.purpose,r.amount,r.currency,r.category,r.department,r.due,r.created_at created,
  r.revision askRevision,r.reviewed_at reviewed,r.reviewer,r.matched_at matched,r.transfer,
  coalesce(f.stage,'missing') stage,coalesce(f.revision,0) revision,f.content,f.mutation stamp,
  coalesce(f.updated_at,r.reviewed_at,r.created_at) updated,f.booked,f.bank_key bank,f.invoice_key invoice
  FROM lg_team_requests r LEFT JOIN lg_ap_cases f ON f.workspace_id=r.workspace_id AND f.request_id=r.id
  WHERE r.workspace_id=? AND r.state='approved' AND (r.matched_at IS NULL OR f.request_id IS NOT NULL)`
export async function get(t:Team,id:string){
  if(t.actor.mobileGrant)throw forbidden()
  const r=await t.db.prepare(projection+' AND r.id=? AND (? OR r.member_id=?)')
    .bind(t.workspace,id,+t.finance,t.key).first<Row>()
  if(!r)throw unavailable()
  return r
}
export const unlock=(t:Team,r:Row)=>r.content?decrypt<Approval>(t,'case',
  [r.id,r.member,r.currency,r.amount,r.stamp!,String(r.revision),r.stage,r.booked!,r.invoice!,r.bank??'-'],r.content):null
export function permissions(t:Team,r:Row,file:Approval|null){
  const reviewer=t.finance&&t.key!==r.member
  const same=file?.maker.key===t.key
  const checker=reviewer&&!same
  return {
    mine:t.key===r.member,
    canFile:(t.finance||t.key===r.member)&&['missing','hold'].includes(r.stage),
    canDecide:checker&&r.stage==='review',canPay:reviewer&&(!t.assistantFinance||r.currency!=='USDT')&&r.stage==='approved',
    canVerify:reviewer&&file?.submittedBy?.key!==t.key&&r.stage==='verify',
    canReverse:!t.assistantFinance&&reviewer&&r.stage==='settled'&&file?.verifier?.key!==t.key,
    canCancel:!t.assistantFinance&&reviewer&&r.stage==='approved'&&file?.controller?.key!==t.key
  }
}
function digest(t:Team,r:Row,file:Approval|null,today=kyivDay()):Payable{
  return {id:r.id,askRevision:r.askRevision,purpose:t.assistantFinance&&t.key!==r.member?r.category+' · № '+r.id.slice(0,8):reveal(t,r.id,'purpose',r.purpose),name:reveal(t,r.id,'requester',r.requester),
    category:r.category,currency:r.currency,department:r.department,amount:r.amount,due:r.due,stage:r.stage,revision:r.revision,
    updated:r.updated,late:r.stage!=='settled'&&r.due<today,maker:file?.maker.name??null,
    issues:file?.issues??[],reason:t.assistantFinance?'':file?.reason??'',reference:t.assistantFinance?null:file?.invoice??null,account:t.assistantFinance?null:file?.vendor??null,
    ...permissions(t,r,file)}
}
export const entryColumns=`SELECT id,request_id request,revision,day,debit,credit,units amount,currency,reverses,actor AS "by",created_at AS "at"
  FROM lg_ap_entries WHERE workspace_id=?`
export const eligible=`FROM lg_team_transfers x WHERE x.workspace_id=? AND x.contract=? AND x.amount=? AND x.recipient=?
  AND EXISTS(SELECT 1 FROM lg_team_wallets src WHERE src.workspace_id=x.workspace_id AND src.address=x.sender AND src.contract=x.contract)
  AND NOT EXISTS(SELECT 1 FROM lg_team_wallets dst WHERE dst.workspace_id=x.workspace_id AND dst.address=x.recipient)
  AND NOT EXISTS(SELECT 1 FROM lg_team_requests paid WHERE paid.workspace_id=x.workspace_id AND paid.transfer=x.id)`
export const filterFor=(t:Team,r:Row,f:Approval)=>[t.workspace,usdtContract,r.amount,f.beneficiary]
export async function dossier(t:Team,id:string):Promise<Dossier>{
  const r=await get(t,id),file=unlock(t,r),grants=permissions(t,r,file)
  const [trail,attachments,register,transfers]=await Promise.all([
    history(t,id,r.revision),documents(t,id),t.db.prepare(entryColumns+' AND request_id=? ORDER BY revision').bind(t.workspace,id).all<Posting>(),
    !t.assistantFinance&&t.finance&&file&&r.currency==='USDT'&&['approved','verify'].includes(r.stage)?
      t.db.prepare('SELECT id,tx,block_time time,sender,recipient,amount '+eligible+
        ' AND block_time>=? ORDER BY (id=?) DESC,block_time DESC,id LIMIT 50')
        .bind(...filterFor(t,r,file),Date.parse(file.issued),file.proof?.transfer??'').all<Transaction>():null])
  const snapshots=trail.filter(v=>v.entry).reverse().map(v=>v.entry)
  if(snapshots.length!==register.results.length||!register.results.every((entry,i)=>
    Object.entries(entry).every(([key,value])=>(snapshots[i] as Record<string,unknown>)[key]===value)))
    throw fail(409,'evidence','Не вдалося підтвердити цілісність журналу.')
  const delegated=t.assistantFinance
  const mine=file?.maker.key===t.key
  const publicFile=delegated&&file?{...file,costCenter:mine?file.costCenter:'',beneficiary:'',proof:file.proof?{day:file.proof.day,currency:file.proof.currency,
    amount:file.proof.amount,reference:'',file:null,transfer:null}:null,reason:'',memo:mine?file.memo:'',
    invoice:mine?file.invoice:'',receipt:mine?file.receipt:'',order:mine?file.order:'',vendor:mine?file.vendor:'',
    invoiceFile:mine?file.invoiceFile:null,receiptFile:mine?file.receiptFile:null}:t.finance?file:file?{...file,proof:null,submittedBy:null}:null
  const brief=digest(t,r,file)
  return {...brief,...grants,full:t.finance&&!delegated,invoice:publicFile,documents:attachments.filter(d=>d.kind!=='payment'||t.finance),
    transactions:transfers?.results??[],entries:t.finance?register.results:[],trail:trail.map(v=>({
      at:v.at,revision:v.revision,action:v.action,person:v.person,reason:!delegated&&(t.finance||['clarify','cancel'].includes(v.action))?v.reason:'',
      digest:v.digest,previous:v.previous
    })) as EventRow[]}
}
const filters=z.object({stage:z.enum([...stages,'all','open','late','mine']).default('open'),
  currency:z.enum(currencies).optional(),q:z.string().trim().max(80).optional(),page:z.coerce.number().int().min(1).max(50000).default(1)}).strict()
export async function payables(req:Request,t:Team):Promise<Queue|Dossier>{
  const params=new URL(req.url).searchParams
  if(req.method!=='GET'||t.actor.mobileGrant)throw forbidden()
  if(params.has('item')){
    const {item}=parse(z.object({item:z.uuid()}).strict(),Object.fromEntries(params))
    return dossier(t,item)
  }
  if(!t.finance)throw forbidden()
  const f=parse(filters,Object.fromEntries(params))
  const q=f.q?.toLowerCase(),today=kyivDay()
  const rows:Payable[]=[],counts=Object.fromEntries(stages.map(k=>[k,0])) as Queue['counts']
  const summary=new Map<Currency,{code:Currency;outstanding:bigint;late:bigint;ready:bigint;count:number}>()
  const mine=(p:Payable)=>p.canFile||p.canDecide||p.canPay||p.canVerify
  let late=0,next=0,cursor=''
  // Ciphertext is never copied to a plaintext search column. Process bounded
  // batches, grouping balances as integers. Do not return partial totals.
  for(let i=0;i<45;i++){
    const batch=await t.db.prepare(projection+' AND r.id>? AND (? IS NULL OR r.currency=?) ORDER BY r.id LIMIT 250')
      .bind(t.workspace,cursor,f.currency??null,f.currency??null).all<Row>()
    for(const r of batch.results){
      cursor=r.id
      const p=digest(t,r,unlock(t,r),today)
      if(q&&![p.purpose,p.name,p.account,p.reference,p.id,p.category].some(s=>s?.toLowerCase().includes(q)))continue
      counts[p.stage]++
      if(mine(p))next++
      if(p.stage!=='settled'){
        const v=summary.get(p.currency)??{code:p.currency,outstanding:BigInt(0),late:BigInt(0),ready:BigInt(0),count:0}
        const value=BigInt(p.amount)
        v.outstanding+=value;v.count++
        if(p.late){v.late+=value;late++}
        if(p.stage==='approved')v.ready+=value
        summary.set(p.currency,v)
      }
      if(f.stage==='all'||f.stage==='open'&&p.stage!=='settled'||p.stage===f.stage||
          f.stage==='late'&&p.late||f.stage==='mine'&&mine(p))rows.push(p)
    }
    if(batch.results.length<250)break
    if(i===44)throw invalid()
  }
  rows.sort((a,b)=>+b.late-+a.late||+mine(b)-+mine(a)||a.due.localeCompare(b.due)||a.id.localeCompare(b.id))
  const totals=Array.from(summary.values(),v=>({...v,outstanding:String(v.outstanding),late:String(v.late),ready:String(v.ready)}))
  return {totals,counts,late,next,today,rows:rows.slice((f.page-1)*40,f.page*40),page:f.page,total:rows.length,more:rows.length>f.page*40}
}
