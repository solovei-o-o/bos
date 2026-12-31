import {z} from 'zod'
import {usdtContract} from '../../../lib/team.ts'
import type {Order,OrderStage,Orders,Quote,Wallet} from '../../../lib/treasury.ts'
import {feeMax,transfer} from '../../../lib/tron-transfer.ts'
import {body,conflict,fail,forbidden,input,invalid,now,parse,unavailable,type Team,type TeamEnv} from '../access.ts'
import {decrypt,encrypt} from '../payables/private.ts'
import {get,unlock,type Row as RequestRow} from '../payables/read.ts'
import {atomic,history,replay,token,writeAudit} from '../payables/trail.ts'
import {treasury} from './accounts.ts'
import {forTransfer} from './signatures.ts'
import {broadcast,prepare,safeToReview} from './network.ts'

const base={id:z.uuid(),nonce:z.uuid(),revision:z.int().positive()}
const entry=z.discriminatedUnion('action',[
  z.object({action:z.literal('propose'),id:z.uuid(),nonce:z.uuid(),request:z.uuid(),caseRevision:z.int().positive(),
    wallet:z.uuid(),fee:z.int().min(1_000_000).max(feeMax)}).strict(),
  z.object({...base,action:z.literal('approve'),checked:z.literal(true)}).strict(),
  z.object({...base,action:z.literal('cancel'),reason:body(300)}).strict(),
  z.object({...base,action:z.literal('review'),reason:body(300),checked:z.literal(true)}).strict(),
  z.object({...base,action:z.literal('release'),reason:body(300),checked:z.literal(true)}).strict(),
  z.object({...base,action:z.literal('quote')}).strict(),
  z.object({...base,action:z.literal('broadcast'),checked:z.literal(true),tx:z.string().regex(/^[a-f0-9]{64}$/u),
    signature:z.string().regex(/^(?:0x)?[a-f0-9]{130}$/iu)}).strict()
])
const query=z.object({item:z.uuid().optional()}).strict()
type RecordRow={id:string;request_id:string;wallet_id:string;reserved:string|null;revision:number;phase:OrderStage;
  mutation:string;tx_id:string|null;updated_at:string;content:string;observed:number}
type Staff={key:string;user:string;role:string;revision:number;name:string}
type Internal={sender:string;recipient:string;amount:string;fee:number;vendor:string;invoice:string;created:string;caseRevision:number;
  proposed:Staff;reviewer:Staff|null;signedBy:Staff|null;release:Staff|null;quote:Quote|null;reason:string;expires:number}
const ref=(x:RecordRow)=>[x.id,x.request_id,x.wallet_id,x.reserved??'-',String(x.revision),x.phase,x.mutation,x.tx_id??'-',x.updated_at]
const author=(t:Team):Staff=>({key:t.key,user:t.actor.userId,role:t.actor.membershipRole??t.actor.appRole??'',
  revision:t.actor.membershipRevision??0,name:t.name})
const publicPerson=(a:Staff)=>({key:a.key,name:a.name})
const target=(id:string)=>'order/'+id
const same=(t:Team,a:Staff)=>t.key===a.key||t.actor.userId===a.user
const readOrder=(t:Team,x:RecordRow)=>decrypt<Internal>(t,'order',ref(x),x.content)
const select=`SELECT x.*,EXISTS(SELECT 1 FROM lg_team_transfers transfer WHERE transfer.workspace_id=x.workspace_id
  AND transfer.contract=? AND transfer.tx=x.tx_id) observed FROM lg_wallet_orders x WHERE x.workspace_id=?`
const authorized=(t:Team,a:Staff)=>a.key==='@owner'?
  {sql:'EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND subject=?)',args:[t.workspace,a.user]}:
  {sql:`EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND user_id=? AND id=? AND revision=? AND app_role=? AND status='active')`,
    args:[t.workspace,a.user,a.key,a.revision,a.role]}
function access(t:Team,x:RecordRow,b:Internal,requester:string){
  const active=t.key!==requester&&!x.observed&&x.reserved===x.request_id
  const late=b.expires<Date.now()
  const quoted=!!b.quote&&b.quote.expiration+1_800_000<Date.now()
  return {canApprove:active&&!same(t,b.proposed)&&x.phase==='proposed'&&!late,
    canCancel:active&&['proposed','cleared'].includes(x.phase),
    canSign:active&&!late&&(x.phase==='cleared'||x.phase==='quoted'&&!!b.signedBy&&same(t,b.signedBy)&&b.quote!.expiration>Date.now()+6000),
    canReview:active&&t.full&&quoted&&['dispatch','quoted','sent','uncertain'].includes(x.phase),
    canRelease:active&&t.full&&x.phase==='checking'&&!!b.release&&!same(t,b.release)}
}
async function list(t:Team,env:TeamEnv,item?:string):Promise<Orders>{
  const result=await t.db.prepare(select+(item?' AND x.request_id=?':" AND x.reserved IS NOT NULL AND x.phase<>'void'")+
    ' ORDER BY x.updated_at DESC,x.id LIMIT 40').bind(usdtContract,t.workspace,...(item?[item]:[])).all<RecordRow>()
  const data=await treasury(t,env)
  const orders:Order[]=[]
  for(const row of result.results){
    const b=readOrder(t,row)
    const r=await get(t,row.request_id)
    const wallet=data.wallets.find(w=>w.id===row.wallet_id&&w.active&&w.link)
    const auth=access(t,row,b,r.member)
    orders.push({id:row.id,revision:row.revision,wallet:row.wallet_id,request:row.request_id,state:row.phase,
      sender:b.sender,recipient:b.recipient,amount:b.amount,fee:b.fee,vendor:b.vendor,invoice:b.invoice,created:b.created,updated:row.updated_at,
      expires:b.expires,proposed:publicPerson(b.proposed),reviewer:b.reviewer?publicPerson(b.reviewer):null,tx:row.tx_id,
      quote:auth.canSign?b.quote:null,reason:b.reason,onChain:!!row.observed,...auth,canSign:auth.canSign&&!!wallet&&data.transfersEnabled&&r.stage==='approved'})
  }
  return {enabled:data.transfersEnabled,orders}
}
const pending=()=>fail(409,'payout','Перевірте платіжне доручення, стан гаманця та підтверджені перекази.')
function source(wallets:Wallet[],id:string){
  const w=wallets.find(w=>w.id===id&&w.link&&w.active)
  if(!w)throw pending()
  return w
}
const empty=(id:string,r:RequestRow,w:Wallet):RecordRow=>({id,request_id:r.id,wallet_id:w.id,reserved:r.id,revision:0,
  phase:'proposed',mutation:'',updated_at:'',tx_id:null,content:'',observed:0})
// A duplicate signed POST may return the previous receipt. It can never call
// the broadcast endpoint twice, even if the first HTTP request timed out.
export async function orders(req:Request,t:Team,env:TeamEnv){
  if(!t.finance||t.actor.mobileGrant)throw forbidden()
  if(req.method==='GET'){
    const q=parse(query,Object.fromEntries(new URL(req.url).searchParams))
    return list(t,env,q.item)
  }
  const {db,key,workspace,fence}=t
  const p=await input(req,entry)
  const receipt=token(t,p)
  if(await replay(t,receipt))return {ok:true,replayed:true}
  const money=await treasury(t,env)
  const actor=author(t)
  const conditions=[fence.sql]
  const args:(string|number|null)[]=[...fence.values]
  let x:RecordRow,b:Internal,r:RequestRow
  let signature:string|null=null
  if(p.action==='propose'){
    r=await get(t,p.request)
    const file=unlock(t,r)
    if(r.member===key||r.currency!=='USDT'||r.stage!=='approved'||!file?.controller||p.caseRevision!==r.revision)throw forbidden()
    const w=source(money.wallets,p.wallet)
    x=empty(p.id,r,w)
    b={sender:w.address,recipient:file.beneficiary,amount:r.amount,fee:p.fee,invoice:file.invoice,vendor:file.vendor,
      caseRevision:r.revision,created:now(),expires:Date.now()+86400000,proposed:actor,reviewer:null,signedBy:null,release:null,reason:'',quote:null}
  }else{
    const current=await db.prepare(select+' AND x.id=?').bind(usdtContract,workspace,p.id).first<RecordRow>()
    if(!current)throw unavailable()
    if(current.revision!==p.revision||current.phase==='void')throw conflict()
    x=current;b=readOrder(t,x)
    const previous=await history(t,target(x.id),x.revision)
    if(JSON.stringify(previous[0]?.snapshot)!==JSON.stringify([ref(x),b]))throw pending()
    r=await get(t,x.request_id)
    const a=access(t,x,b,r.member)
    if(p.action==='cancel'){
      if(!a.canCancel)throw forbidden()
      x.phase='void';x.reserved=null;b.reason=p.reason
    }else if(p.action==='review'||p.action==='release'){
      if(!(p.action==='review'?a.canReview:a.canRelease)||!b.quote)throw forbidden()
      if(!await safeToReview(env,b.quote))throw pending()
      if(p.action==='review'){x.phase='checking';b.release=actor}
      else{x.phase='void';x.reserved=null}
      b.reason=p.reason
    }else if(p.action==='approve'){
      if(!a.canApprove)throw forbidden()
      x.phase='cleared';b.reviewer=actor
    }else{
      if(!money.transfersEnabled||!a.canSign||!b.reviewer||same(t,b.reviewer)&&same(t,b.proposed))throw forbidden()
      if(p.action==='quote'){
        if(x.phase!=='cleared'||b.quote)throw conflict()
        const {sender,recipient,amount,fee}=b
        b.quote=await prepare(env,{sender,recipient,amount,fee})
        b.signedBy=actor;x.tx_id=b.quote.tx;x.phase='quoted'
      }else{
        if(!b.quote||x.phase!=='quoted'||b.quote.tx!==p.tx||transfer(b.quote).txID!==p.tx||!b.signedBy||!same(t,b.signedBy))throw invalid()
        signature=forTransfer(b.sender,p.tx,p.signature)
        if(!signature)throw forbidden()
        x.phase='dispatch'
      }
    }
  }
  if(r.currency!=='USDT'||r.revision!==b.caseRevision||r.stage!=='approved'||r.amount!==b.amount||
     unlock(t,r)?.beneficiary!==b.recipient||key===r.member)throw conflict()
  conditions.push(`EXISTS(SELECT 1 FROM lg_ap_cases c JOIN lg_team_requests r ON r.workspace_id=c.workspace_id AND r.id=c.request_id
    WHERE c.workspace_id=? AND c.request_id=? AND c.stage='approved' AND c.revision=? AND r.revision=?
    AND r.state='approved' AND r.matched_at IS NULL AND r.currency='USDT' AND r.amount=?)`)
  args.push(workspace,r.id,b.caseRevision,r.askRevision,b.amount)
  if(x.phase!=='void'&&x.phase!=='checking'){
    const w=source(money.wallets,x.wallet_id)
    if(w.address!==b.sender)throw pending()
    // A departed invoice controller cannot be used to authorize a fresh
    // transfer, even when both order sign-offs predate their departure.
    const controller=unlock(t,r)?.controller
    if(!controller)throw pending()
    if(controller.key!=='@owner'){
      conditions.push("EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND status='active' AND app_role IN ('finance','founder_assistant','devops'))")
      args.push(workspace,controller.key)
    }
    for(const person of [b.proposed,b.reviewer]){
      if(!person)continue
      const rule=authorized(t,person)
      conditions.push(rule.sql);args.push(...rule.args)
    }
    conditions.push(`EXISTS(SELECT 1 FROM lg_team_wallets WHERE workspace_id=? AND id=? AND address=? AND contract=? AND active=1)
      AND NOT EXISTS(SELECT 1 FROM lg_team_wallets WHERE workspace_id=? AND address=?)
      AND NOT EXISTS(SELECT 1 FROM lg_team_transfers v WHERE v.workspace_id=? AND v.sender=? AND v.recipient=? AND v.amount=? AND v.contract=?
        AND v.block_time>=? AND NOT EXISTS(SELECT 1 FROM lg_team_requests r WHERE r.workspace_id=v.workspace_id AND r.transfer=v.id))`)
    args.push(workspace,w.id,b.sender,usdtContract,workspace,b.recipient,workspace,b.sender,b.recipient,b.amount,usdtContract,
      Date.parse(unlock(t,r)!.issued))
  }
  if(x.tx_id){
    conditions.push('NOT EXISTS(SELECT 1 FROM lg_team_transfers WHERE workspace_id=? AND tx=?)')
    args.push(workspace,x.tx_id)
  }
  const save=async(action:string,proof:ReturnType<typeof token>,guards:string[],params:(string|number|null)[])=>{
    x.mutation=crypto.randomUUID();x.updated_at=now();x.revision++
    x.content=encrypt(t,'order',ref(x),b)
    const condition=guards.map(sql=>'('+sql+')').join(' AND ')
    const values=[x.reserved,x.phase,x.revision,x.mutation,x.tx_id,x.updated_at,x.content]
    const write=x.revision===1?
      db.prepare(`INSERT INTO lg_wallet_orders(workspace_id,id,request_id,wallet_id,reserved,phase,revision,mutation,tx_id,updated_at,content)
        SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${condition}`).bind(workspace,x.id,x.request_id,x.wallet_id,...values,...params):
      db.prepare(`UPDATE lg_wallet_orders SET reserved=?,phase=?,revision=?,mutation=?,tx_id=?,updated_at=?,content=?
        WHERE workspace_id=? AND id=? AND revision=? AND ${condition}`).bind(...values,workspace,x.id,x.revision-1,...params)
    const events=await writeAudit(t,{...proof,stamp:x.mutation,target:target(x.id),revision:x.revision,at:x.updated_at,action:'order.'+action},
      {reason:b.reason,snapshot:[ref(x),b]})
    const result=await atomic(t,[write,...events],proof)
    if(signature){
      // A concurrent replay sees its own token, but not our unique mutation.
      const saved=await db.prepare('SELECT mutation FROM lg_wallet_orders WHERE workspace_id=? AND id=?')
        .bind(workspace,x.id).first<string>('mutation')
      return saved===x.mutation
    }
    return result.ok
  }
  const saved=await save(p.action,receipt,conditions,args)
  if(signature&&saved&&b.quote){
    await t.validate()
    x.phase=await broadcast(env,b.quote,signature)
    signature=null
    await save(x.phase,token(t,{nonce:crypto.randomUUID()}),['1'],[])
  }
  return {ok:true,id:x.id}
}
