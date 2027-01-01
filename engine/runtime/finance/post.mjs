import {isId,uid,requireThat,validates,permit,available,one,command,digest} from '../rooms/base.mjs'
import {append} from '../work/events.mjs'
import {logOperation} from '../suite.mjs'
import {projectCore} from './bridge.mjs'
import {day,today,text,signature,validCurrency,money,safe,sum,notClosed,envelope,
  respectLimit,checkBalance,chooseDimension,dimensions} from './common.mjs'

const dims=['node','source','buyer','geo','peer']
const actions={
  account:['node','amount','peer'],limit:['node','amount','due','version'],
  invoice:[...dims,'amount','due'],bill:[...dims,'amount','due'],payroll:[...dims,'amount','bonus','due'],
  receipt:['target','account','amount'],settle:['target','account','amount','due'],
  reschedule:['target','due'],topup:[...dims,'account','amount','bps','due'],transfer:['account','counter','amount','due'],
  approve:['target'],decline:['target'],cancel:['target'],paid:['target'],credit:['target'],
  spend:['target','amount'],results:[...dims,'qty'],match:['target','account','delta'],
  import:['account','rows']
}
const lines=['id','workspace','actor','member','role','kind','currency','day','due','ref','sig','node','project','source',
  'buyer','geo','peer','account','counter','target','amount','fee','qty','note','at']
export function record(ctx,e,legs){
  const {db,actor}=ctx
  const nonZero=legs.filter(x=>x[1])
  requireThat(!sum(nonZero,x=>x[1]),409,'unbalanced')
  if(e.sig)requireThat(!db.prepare('SELECT 1 FROM bos_fin_events WHERE workspace=? AND sig=?').get(e.workspace,e.sig),409,'duplicate_reference')
  db.prepare(`INSERT INTO bos_fin_events(${lines.join(',')}) VALUES(${lines.map(()=>'?').join(',')})`).run(...lines.map(k=>e[k]??null))
  const add=db.prepare('INSERT INTO bos_fin_legs(event,line,code,pocket,delta) VALUES(?,?,?,?,?)')
  for(const [i,[code,delta,pocket]] of nonZero.entries())add.run(e.id,i,code,pocket??null,delta)
  projectCore(db,e,nonZero)
  logOperation(db,actor,'bos.finance.'+e.kind,e.at)
  append(db,actor,['approve','decline','cancel'].includes(e.kind)?'finance.reviewed':e.kind==='match'?'finance.matched':'finance.posted','server',Date.now(),e.id)
  return {id:e.id,ok:true}
}
function feed(db,e,rows){
  requireThat(Array.isArray(rows)&&rows.length>0&&rows.length<=300)
  const opened=db.prepare("SELECT day FROM bos_fin_events WHERE workspace=? AND id=? AND kind='account'").get(e.workspace,e.account)
  const paired=db.prepare(`SELECT m.day,leg.delta FROM bos_fin_events m
    JOIN bos_fin_legs leg ON leg.event=m.target AND leg.pocket=m.account AND leg.code='cash'
    WHERE m.workspace=? AND m.account=? AND m.kind='match' AND m.sig=?`)
  const put=db.prepare(`INSERT INTO bos_fin_feed(workspace,account,fingerprint,bank_id,day,delta,ref,actor,at)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace,account,fingerprint) DO NOTHING`)
  for(const row of rows){
    requireThat(validates(row,['ref','bankId','delta','day'])&&day(row.day)<=today()&&money(Math.abs(row.delta))&&Number.isSafeInteger(row.delta))
    requireThat(row.day>=opened.day&&row.day<=e.day,422,'invalid_statement_day')
    const bankId=text(row.bankId),ref=text(row.ref)
    const hash=digest(signature(bankId))
    const prior=paired.get(e.workspace,e.account,'statement/'+e.account+'/'+hash)
    requireThat(!prior||prior.delta===row.delta&&prior.day===row.day,409,'statement_conflict')
    if(!put.run(e.workspace,e.account,hash,bankId,row.day,row.delta,ref,e.actor,e.at).changes){
      const old=db.prepare('SELECT * FROM bos_fin_feed WHERE workspace=? AND account=? AND fingerprint=?').get(e.workspace,e.account,hash)
      requireThat(old.ref===ref&&old.delta===row.delta&&old.day===row.day,409,'statement_conflict')
    }else e.qty++
  }
}
// All amounts are integral minor units. The fee is a markup on the media
// amount, so the GROSS payment is divided by (1 + markup), rounded once.
export function splitGross(gross,bps){
  requireThat(Number.isInteger(bps)&&bps>=0&&bps<=10000)
  const d=10000n+BigInt(bps)
  const net=Number((BigInt(money(gross))*10000n+d/2n)/d)
  return {net,fee:gross-net}
}
function apply(ctx,b){
  const {db,actor,workspace:w,owner}=ctx,kind=b.action,c=b.currency,now=today()
  requireThat(Object.hasOwn(actions,kind)&&validates(b,['action','requestId','currency','day','ref','note',...actions[kind]]))
  validCurrency(c)
  requireThat(day(b.day)<=now,422,'future_day')
  notClosed(db,w,b.day)
  const auto=one(kind,['approve','decline','cancel','import','reschedule'])
  const ref=auto?kind+'-'+b.requestId:text(b.ref)
  const e={id:uid(),workspace:w,actor:actor.userId,member:ctx.key,role:actor.appRole,kind,currency:c,day:b.day,
    node:'core',ref,sig:auto?null:signature(ref),note:b.note?text(b.note,280):'',at:new Date().toISOString(),
    amount:0,fee:0,qty:0}
  const legs=[]
  const dateDue=()=>{e.due=day(b.due);requireThat(e.due>=e.day,422,'invalid_due')}
  const get=(id,kinds,view='bos_fin_events')=>{
    requireThat(isId(id))
    if(!ctx.erpRun&&one(kind,['approve','decline','paid','cancel','receipt','settle'])){
      requireThat(!db.prepare("SELECT 1 FROM bos_erp_links WHERE workspace=? AND source='finance' AND ref=?").get(w,id),409,'use_process')
    }
    const r=available(db.prepare(`SELECT * FROM ${view} WHERE workspace=? AND currency=? AND id=?`).get(w,c,id))
    requireThat(one(r.kind,kinds)&&e.day>=r.day,409,'invalid_link')
    return r
  }
  const checkTopup=(order,at)=>{
    requireThat(order.kind==='topup'&&order.state==='approved'&&at>=order.day,409,'invalid_link')
    const review=db.prepare("SELECT day FROM bos_fin_events WHERE workspace=? AND target=? AND kind='approve'").get(w,order.id)
    requireThat(review&&at>=review.day,409,'invalid_link')
    notClosed(db,w,order.due)
  }
  const pendingDate=id=>db.prepare("SELECT id FROM bos_fin_orders WHERE workspace=? AND target=? AND kind='topup' AND state='requested'").get(w,id)
  const pocket=id=>get(id,['account']).id
  const inherit=r=>Object.assign(e,dimensions(r),{target:r.id,account:r.account,counter:r.counter,amount:r.amount,fee:r.fee})
  if(actions[kind].includes('node'))Object.assign(e,chooseDimension(db,w,b))
  // Operations started by an ERP case may hold an existing, verified Core
  // project without a campaign. This value is never taken from a request.
  if(ctx.approvedProject&&['invoice','bill'].includes(kind))e.project=ctx.approvedProject
  if(actions[kind].includes('account'))e.account=pocket(b.account)
  if(actions[kind].includes('amount'))e.amount=money(b.amount,kind==='account'||kind==='limit'?0:1)
  if(one(kind,['invoice','bill','payroll','topup','settle','transfer']))dateDue()
  switch(kind){
    case 'account':{
      permit(owner)
      requireThat(e.peer)
      requireThat(!db.prepare("SELECT id FROM bos_fin_events WHERE workspace=? AND kind='account' AND currency=? AND lower(peer)=lower(?)").get(w,c,e.peer),409,'duplicate_account')
      e.account=e.id
      legs.push(['cash',e.amount,e.id],['capital',-e.amount])
      break
    }
    case 'limit':{
      permit(owner)
      e.due=day(b.due)
      requireThat(e.due.endsWith('-01'))
      notClosed(db,w,e.due)
      const prev=envelope(db,w,c,e.node,e.due.slice(0,7))
      requireThat(prev.version===b.version,409,'stale')
      requireThat(e.amount>=prev.used+prev.reserved,409,'over_budget')
      e.target=b.version
      break
    }
    case 'invoice':
      requireThat(e.peer)
      legs.push(['receivable',e.amount,e.id],['revenue',-e.amount])
      break
    case 'receipt':{
      const r=get(b.target,['invoice'],'bos_fin_open')
      Object.assign(e,dimensions(r),{target:r.id})
      requireThat(e.amount<=r.remaining,409,'over_settlement')
      legs.push(['cash',e.amount,e.account],['receivable',-e.amount,r.id])
      break
    }
    case 'bill':case 'payroll':{
      requireThat(e.peer)
      if(kind==='payroll'){
        e.fee=money(b.bonus,0)
        e.amount=money(e.amount+e.fee)
      }
      respectLimit(db,w,e,e.day)
      legs.push([kind==='bill'?'expense':'payroll',e.amount],['payable',-e.amount,e.id])
      break
    }
    case 'reschedule':{
      const r=get(b.target,['topup'],'bos_fin_orders')
      checkTopup(r,e.day)
      requireThat(!pendingDate(r.id),409,'pending_date')
      dateDue()
      requireThat(e.note&&e.day===now&&e.due!==r.due,422,'invalid_due')
      notClosed(db,w,e.due)
      // A new request describes the proposed date. Money, fee and attribution
      // are inherited from the signed-off order and cannot be edited here.
      inherit(r)
      e.kind='topup';e.qty=r.qty
      e.ref=r.ref.slice(0,62)+' · '+e.due+' · '+e.id.slice(-8)
      e.sig=signature(e.ref)
      break
    }
    case 'topup':{
      requireThat(e.source&&e.peer,422,'invalid_source')
      e.fee=splitGross(e.amount,b.bps).fee
      e.qty=b.bps
      break
    }
    case 'settle':{
      const r=get(b.target,['bill','payroll'],'bos_fin_open')
      Object.assign(e,dimensions(r),{target:r.id})
      const reserved=db.prepare(`SELECT COALESCE(SUM(amount),0) n FROM bos_fin_orders
        WHERE workspace=? AND target=? AND state IN ('requested','approved')`).get(w,r.id).n
      requireThat(e.amount<=r.remaining-reserved,409,'over_settlement')
      break
    }
    case 'transfer':
      e.counter=pocket(b.counter)
      requireThat(e.account!==e.counter)
      break
    case 'approve':case 'decline':case 'paid':case 'credit':case 'cancel':{
      const r=get(b.target,['topup','settle','transfer'],'bos_fin_orders')
      inherit(r)
      e.due=r.due
      const latest=db.prepare('SELECT MAX(day) d FROM bos_fin_events WHERE workspace=? AND target=?').get(w,r.id)
      requireThat(!latest.d||e.day>=latest.d,409,'invalid_link')
      if(kind==='approve'||kind==='decline'){
        permit(r.actor!==actor.userId&&r.member!==ctx.key)
        requireThat(r.state==='requested',409,'already_reviewed')
        if(kind==='approve'&&r.kind==='topup'){
          notClosed(db,w,r.due)
          if(r.target){
            const old=get(r.target,['topup'],'bos_fin_orders')
            checkTopup(old,e.day)
            requireThat(pendingDate(old.id)?.id===r.id,409,'invalid_link')
            // Release the previous reservation in this same transaction.
            // If the new month has no room, both changes are rolled back.
            const id=uid()
            record(ctx,{...e,id,kind:'cancel',ref:'replace-'+id,note:r.ref,target:old.id,due:old.due},[])
          }
          respectLimit(db,w,e,r.due)
        }
        if(kind==='decline')requireThat(e.note)
      }else if(kind==='cancel'){
        if(r.kind==='topup'){
          requireThat(!pendingDate(r.id),409,'pending_date')
          if(r.state==='approved')notClosed(db,w,r.due)
        }
        permit(owner||r.actor===actor.userId||r.reviewer===actor.userId)
        requireThat(e.note&&one(r.state,['requested','approved']),409,'invalid_link')
      }else if(kind==='paid'){
        requireThat(r.state==='approved',409,'approval_required')
        if(r.kind==='topup')requireThat(!pendingDate(r.id),409,'pending_date')
        checkBalance(db,w,e.account,'cash',e.day,e.amount)
        legs.push(['cash',-e.amount,e.account])
        if(r.kind==='topup')legs.push(['transit',e.amount-e.fee,r.id],['fees',e.fee])
        if(r.kind==='settle')legs.push(['payable',e.amount,r.target])
        if(r.kind==='transfer')legs.push(['cash',e.amount,e.counter])
      }else{
        requireThat(r.kind==='topup'&&r.state==='paid',409,'payment_required')
        e.amount=r.amount-r.fee;e.fee=0
        legs.push(['transit',-e.amount,r.id],['prepaid',e.amount,r.id])
      }
      break
    }
    case 'spend':{
      const r=get(b.target,['topup'],'bos_fin_orders')
      requireThat(r.state==='credited',409,'credit_required')
      Object.assign(e,dimensions(r),{target:r.id})
      checkBalance(db,w,r.id,'prepaid',e.day,e.amount)
      legs.push(['media',e.amount],['prepaid',-e.amount,r.id])
      break
    }
    case 'results':{
      requireThat(e.source&&Number.isSafeInteger(b.qty)&&b.qty>=1&&b.qty<=10000000)
      e.qty=b.qty
      break
    }
    case 'import':{
      feed(db,e,b.rows)
      break
    }
    case 'match':{
      const r=get(b.target,['paid','receipt'])
      const l=db.prepare("SELECT * FROM bos_fin_legs WHERE event=? AND pocket=? AND code='cash'").get(r.id,e.account)
      requireThat(l&&l.delta===b.delta,409,'statement_mismatch')
      requireThat(!db.prepare("SELECT id FROM bos_fin_events WHERE workspace=? AND kind='match' AND target=? AND account=?").get(w,r.id,e.account),409,'already_matched')
      const bank=db.prepare('SELECT * FROM bos_fin_feed WHERE workspace=? AND account=? AND fingerprint=?').get(w,e.account,digest(signature(ref)))
      if(bank)requireThat(bank.delta===l.delta&&bank.day===e.day,409,'statement_mismatch')
      Object.assign(e,dimensions(r),{amount:Math.abs(l.delta),target:r.id,ref:bank?.bank_id??ref,sig:'statement/'+e.account+'/'+digest(signature(ref))})
      break
    }
  }
  return record(ctx,e,legs)
}
export function post(ctx,b){
  return command({db:ctx.db,person:'finance/'+ctx.workspace+'/'+ctx.actor.userId},b,'finance',()=>apply(ctx,b))
}
