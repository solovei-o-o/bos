import {z} from 'zod'
import {currencies,kyivDay,units} from '../../../lib/team.ts'
import type {Approval,Issue,Phase,Posting} from '../../../lib/payables.ts'
import {body,conflict,fail,forbidden,input,invalid,line,now,type Team} from '../access.ts'
import {validTron} from '../tron.ts'
import {hasDocument} from './files.ts'
import {atomic,history,replay,token,writeAudit} from './trail.ts'
import {sign,normal,encrypt} from './private.ts'
import {eligible,entryColumns,filterFor,get,permissions,unlock,type Row} from './read.ts'

const common={id:z.uuid(),revision:z.int().nonnegative(),askRevision:z.int().positive(),nonce:z.uuid()}
const when=z.iso.date().refine(d=>d>='2000-01-01'&&d<=kyivDay())
const ref=line(100).refine(s=>normal(s).length>0)
const value=line(28)
const bill=z.object({
  vendor:ref,invoice:ref,order:ref,issued:when,received:when,receipt:ref,invoiceAmount:value,receivedAmount:value,currency:z.enum(currencies),
  beneficiary:line(120),costCenter:line(80),invoiceFile:z.uuid().nullable(),receiptFile:z.uuid().nullable(),
  memo:z.union([z.literal(''),body(480)])
}).strict()
const reason=body(500)
const action=z.discriminatedUnion('action',[
  z.object({...common,action:z.literal('submit'),bill}).strict(),
  z.object({...common,action:z.literal('accept'),booked:when,confirmed:z.literal(true)}).strict(),
  z.object({...common,action:z.literal('clarify'),reason}).strict(),
  z.object({...common,action:z.literal('return'),reason}).strict(),
  z.object({...common,action:z.literal('attach'),proof:z.discriminatedUnion('method',[
    z.object({method:z.literal('tron'),transfer:line(200)}).strict(),
    z.object({method:z.literal('bank'),day:when,amount:value,currency:z.enum(currencies),reference:ref,beneficiary:line(120),file:z.uuid()}).strict()
  ])}).strict(),
  z.object({...common,action:z.literal('confirm'),confirmed:z.literal(true)}).strict(),
  z.object({...common,action:z.literal('reverse'),reason,day:when}).strict(),
  z.object({...common,action:z.literal('cancel'),reason,day:when}).strict()
])
const status=()=>fail(409,'wrong_state','Перевірте стан запиту й оновіть картку.')
export const frozen=()=>fail(409,'period_closed','Період закритий або на перевірці. Оберіть відкритий період.')
const wrong=()=>fail(409,'receipt','Сума, валюта, документ, дата або реквізити не відповідають запиту.')
const person=(t:Team)=>({name:t.name,key:t.key})
const asNumber=(val:string,code:Approval['currency'])=>{
  const n=units(val,code)
  if(!n||n==='0')throw invalid()
  return n
}
const fromUnits=(v:string,code:Approval['currency'])=>{
  const n=code==='USDT'?6:2,s=v.padStart(n+1,'0')
  return s.slice(0,-n)+'.'+s.slice(-n)
}
async function examine(t:Team,r:Row,b:z.infer<typeof bill>){
  const issues:Issue[]=[]
  const amount=asNumber(b.invoiceAmount,b.currency),received=asNumber(b.receivedAmount,b.currency)
  if(amount!==r.amount)issues.push('amount')
  if(b.currency!==r.currency)issues.push('currency')
  if(received!==amount||received!==r.amount)issues.push('receipt')
  if(b.currency==='USDT'){
    if(!validTron(b.beneficiary)||await t.db.prepare('SELECT 1 FROM lg_team_wallets WHERE workspace_id=? AND address=?')
      .bind(t.workspace,b.beneficiary).first())issues.push('beneficiary')
  }
  if(!b.invoiceFile)issues.push('invoiceFile')
  else{
    if(!await hasDocument(t,r.id,b.invoiceFile,'invoice'))throw invalid()
    const used=await t.db.prepare(`SELECT 1 FROM lg_ap_proof d JOIN lg_ap_proof dup
      ON d.workspace_id=dup.workspace_id AND dup.digest=d.digest AND d.request_id<>dup.request_id
      WHERE d.workspace_id=? AND d.request_id=? AND d.id=? AND dup.kind='invoice' AND (dup.created_at<d.created_at OR dup.created_at=d.created_at AND dup.id<d.id)`)
      .bind(t.workspace,r.id,b.invoiceFile).first()
    if(used)issues.push('sharedInvoice')
  }
  if(!b.receiptFile)issues.push('receiptFile')
  else if(!await hasDocument(t,r.id,b.receiptFile,'receipt'))throw invalid()
  return issues
}
async function payment(t:Team,r:Row,f:Approval,id:string){
  const tx=await t.db.prepare('SELECT block_time at '+eligible+' AND x.id=?')
    .bind(...filterFor(t,r,f),id).first<{at:number}>()
  if(!tx||tx.at<Date.parse(f.issued)||tx.at>Date.now())throw wrong()
  return new Date(tx.at).toISOString().slice(0,10)
}
const guardOpen=`NOT EXISTS (SELECT 1 FROM lg_ap_periods WHERE workspace_id=? AND month>=? AND status<>'open')`
export async function processCase(req:Request,t:Team){
  if(t.actor.mobileGrant)throw forbidden()
  const p=await input(req,action)
  const {db,workspace,fence,key}=t,actor=person(t)
  const receipt=token(t,p)
  const r=await get(t,p.id)
  if(await replay(t,receipt))return {ok:true}
  if(r.revision!==p.revision||p.askRevision!==r.askRevision)throw conflict()
  const previous=unlock(t,r)
  const allow=permissions(t,r,previous)
  const at=now(),rev=p.revision+1,stamp=crypto.randomUUID()
  let invoice=r.invoice,bank=r.bank,booked=r.booked,stage:Phase=r.stage,f=previous
  let entry:Posting|undefined
  const note='reason' in p?p.reason:''
  const post=(day:string,debit:Posting['debit'],credit:Posting['credit'],reverses:string|null=null):Posting=>({
    id:crypto.randomUUID(),request:r.id,revision:rev,day,debit,credit,reverses,amount:r.amount,currency:r.currency,by:t.key,at
  })
  const guards:string[]=[fence.sql,`EXISTS(SELECT 1 FROM lg_team_requests WHERE workspace_id=? AND id=? AND revision=?
    AND state='approved' AND amount=? AND currency=? AND (matched_at IS NOT NULL)=?)`]
  const values:(string|number|null)[]=[...fence.values,workspace,r.id,r.askRevision,r.amount,r.currency,+(r.stage==='settled')]
  if(p.action==='submit'){
    if(!allow.canFile)throw forbidden()
    const b=p.bill
    invoice=sign(t,'invoice',[normal(b.vendor),normal(b.invoice)])
    const issues=await examine(t,r,b)
    f={...b,issues,maker:actor,reason:'',controller:null,proof:null,submittedBy:null,verifier:null,booked:null,settled:null}
    stage=issues.length?'hold':'review'
    booked=b.received
  }else{
    if(!f)throw status()
    const trail=await history(t,r.id,r.revision)
    if(JSON.stringify(trail[0]?.snapshot)!==JSON.stringify(f))throw status()
    if(p.action==='accept'){
      if(!allow.canDecide)throw forbidden()
      if(p.booked<((trail.find(v=>v.entry)?.entry as Posting|undefined)?.day??'')||p.booked<f.received||p.booked<f.issued||f.issues.length||(await examine(t,r,f)).length)throw wrong()
      f.controller=actor;stage='approved';booked=p.booked;f.booked=booked
      entry=post(booked,r.category==='Реклама'?'media':'expense','payable')
    }else if(p.action==='clarify'){
      if(!allow.canDecide)throw forbidden()
      f.reason=note;stage='hold'
    }else if(p.action==='attach'){
      if(!allow.canPay||!f.booked)throw forbidden()
      const x=p.proof
      if(x.method==='tron'){
        if(r.currency!=='USDT')throw invalid()
        const day=await payment(t,r,f,x.transfer)
        f.proof={day,reference:x.transfer,transfer:x.transfer,amount:fromUnits(r.amount,r.currency),currency:r.currency,file:null}
        bank=sign(t,'tron',x.transfer)
        guards.push('EXISTS(SELECT 1 '+eligible+' AND x.id=?)')
        values.push(...filterFor(t,r,f),x.transfer)
      }else{
        if(r.currency==='USDT'||x.currency!==r.currency||x.beneficiary.replace(/\s/gu,'')!==f.beneficiary.replace(/\s/gu,'')||asNumber(x.amount,x.currency)!==r.amount||
          !await hasDocument(t,r.id,x.file,'payment'))throw wrong()
        f.proof={day:x.day,reference:x.reference,amount:x.amount,currency:x.currency,file:x.file,transfer:null}
        bank=sign(t,'bank',normal(x.reference))
      }
      if(f.proof.day<f.booked||f.proof.day<((trail.find(v=>v.entry)?.entry as Posting|undefined)?.day??''))throw wrong()
      booked=f.proof.day;f.submittedBy=actor;f.reason='';stage='verify'
    }else if(p.action==='return'){
      if(!allow.canVerify)throw forbidden()
      booked=f.booked;f.submittedBy=null;f.proof=null;f.reason=note;bank=null;stage='approved'
    }else if(p.action==='confirm'){
      if(!allow.canVerify||!f.proof)throw forbidden()
      const tx=f.proof.transfer
      if(tx){
        if(await payment(t,r,f,tx)!==f.proof.day)throw wrong()
        guards.push('EXISTS(SELECT 1 '+eligible+' AND x.id=?)')
        values.push(...filterFor(t,r,f),tx)
      }
      f.verifier=actor;f.settled=f.proof.day;stage='settled'
      entry=post(f.proof.day,'payable',tx?'wallet':'bank')
    }else{
      const cancel=p.action==='cancel'
      if(cancel?!allow.canCancel:!allow.canReverse)throw forbidden()
      const row=await db.prepare(entryColumns+' AND request_id=? ORDER BY revision DESC LIMIT 1').bind(workspace,r.id).first<Posting>()
      const last=trail.find(v=>v.entry)?.entry as Posting|undefined
      if(!last||!row||Object.entries(row).some(([k,v])=>last[k as keyof Posting]!==v)||p.day<last.day)throw status()
      const original=trail.find(v=>{
        const e=v.entry as Posting|undefined
        return e&&!e.reverses&&(cancel?e.credit==='payable':e.debit==='payable')
      })?.entry as Posting|undefined
      if(!original||original.amount!==r.amount||original.currency!==r.currency)throw status()
      entry=post(p.day,original.credit,original.debit,original.id)
      f.reason=note;f.submittedBy=null;f.proof=null;f.verifier=null;f.settled=null;bank=null
      if(cancel){stage='hold';f.controller=null;f.booked=null}
      else {stage='approved';booked=f.booked}
    }
  }
  if(!invoice||!booked||!f)throw invalid()
  const date=entry?.day??(p.action==='attach'?f.proof?.day:null)
  if(date){
    const month=date.slice(0,7)
    if(!await db.prepare('SELECT 1 WHERE '+guardOpen).bind(workspace,month).first())throw frozen()
    guards.push(guardOpen);values.push(workspace,month)
  }
  if(p.action==='attach'||p.action==='confirm'||p.action==='cancel'){
    const transferId=f.proof?.transfer??''
    guards.push(`NOT EXISTS(SELECT 1 FROM lg_wallet_orders o WHERE o.workspace_id=? AND o.reserved IS NOT NULL
      AND ((o.request_id=? AND NOT EXISTS(SELECT 1 FROM lg_team_transfers v WHERE v.workspace_id=o.workspace_id AND v.id=? AND v.tx=o.tx_id))
      OR (o.request_id<>? AND EXISTS(SELECT 1 FROM lg_team_transfers v WHERE v.workspace_id=o.workspace_id AND v.id=? AND v.tx=o.tx_id))))`)
    values.push(workspace,r.id,transferId,r.id,transferId)
  }
  const data=encrypt(t,'case',[r.id,r.member,r.currency,r.amount,stamp,String(rev),stage,booked,invoice,bank??'-'],f)
  const condition=guards.map(g=>'('+g+')').join(' AND ')
  const fields=[rev,stamp,stage,invoice,bank,booked,data,at]
  const write=p.revision?
    db.prepare(`UPDATE lg_ap_cases SET revision=?,mutation=?,stage=?,invoice_key=?,bank_key=?,booked=?,content=?,updated_at=?
      WHERE workspace_id=? AND request_id=? AND revision=? AND ${condition}`)
      .bind(...fields,workspace,r.id,p.revision,...values):
    db.prepare(`INSERT INTO lg_ap_cases(workspace_id,request_id,revision,mutation,stage,invoice_key,bank_key,booked,content,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${condition}`).bind(workspace,r.id,...fields,...values)
  const statements=[write,...await writeAudit(t,{...receipt,target:r.id,action:p.action,at,revision:rev,stamp},
    {reason:note,snapshot:f,entry})]
  const ready=`EXISTS(SELECT 1 FROM lg_ap_cases WHERE workspace_id=? AND request_id=? AND mutation=?)`
  const args=[workspace,r.id,stamp]
  if(entry){
    const e=entry
    statements.push(db.prepare(`INSERT INTO lg_ap_entries(workspace_id,id,request_id,revision,day,currency,units,debit,credit,reverses,actor,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${ready}`)
      .bind(workspace,e.id,r.id,rev,e.day,e.currency,e.amount,e.debit,e.credit,e.reverses,e.by,e.at,...args))
  }
  if(p.action==='confirm'||p.action==='reverse'){
    statements.push(db.prepare(`UPDATE lg_team_requests SET matched_by=?,matched_at=?,transfer=?,revision=revision+1
      WHERE workspace_id=? AND id=? AND revision=? AND ${ready}`)
      .bind(f.settled?key:null,f.settled?at:null,f.proof?.transfer??null,workspace,r.id,r.askRevision,...args))
  }
  return atomic(t,statements,receipt)
}
