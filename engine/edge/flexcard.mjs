import {resolveSiteActor} from '../runtime/core.mjs'
import {logOperation} from '../runtime/suite.mjs'
import {permit,requireThat,rate} from '../runtime/rooms/base.mjs'
import {seatRoles} from '../managed/seats.mjs'

import {names,rowsPerPage} from './flexcard-provider.mjs'
import {Buffer} from 'node:buffer'
import {readBinding,writeBinding} from './settings.mjs'
const code=v=>typeof v==='string'&&/^[A-Z][A-Z_ -]{1,39}$/i.test(v)?v.toUpperCase():null
const amount=n=>n!=null&&/^-?(?:\d{1,15}(?:\.\d{1,8})?|\.\d{1,8})$/.test(String(n))?String(n):null
const currency=n=>typeof n==='string'&&/^[A-Z]{3,5}$/.test(n)?n:null
const stamp=n=>typeof n==='string'&&Number.isFinite(Date.parse(n))?new Date(n).toISOString():null
const last=n=>typeof n==='string'?n.match(/(\d{4})$/)?.[1]??null:null
const response=data=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}})
const roleRef=/^[a-f0-9]{48}$/
const safeRef=(key,id)=>key('flexcard/card/'+id).slice(0,48)
function metadata(db,key){
  const roster=JSON.parse(db.prepare('SELECT roster FROM bos_edge_grants WHERE singleton=1').get().roster)
  const seat=roster.find(r=>r[1]==='finance')?.[0]
  const scope=seat?key('flexcard/finance/'+seat):null
  const item=db.prepare("SELECT rev,box FROM bos_edge_keys WHERE purpose='flexcard/view'").get()
  const material=Buffer.from(key('flexcard/policy'),'hex')
  // An old digest-only grant cannot identify the upstream card safely.
  // Read only explicitly granted IDs with the current encrypted format.
  const data=item&&!item.box.startsWith('{')?readBinding(material,'flexcard/2/'+item.rev,item.box):null
  const grants=new Map()
  if(scope&&data?.scope===scope)for(const id of data.ids){
    if(Number.isSafeInteger(id)&&id>0)grants.set(safeRef(key,id),id)
  }
  const policy=()=>writeBinding(material,'flexcard/2/'+((item?.rev??0)+1),{scope,ids:[...grants.values()]})
  const revision=key('flexcard/view/'+scope+'/'+(item?.rev??0)).slice(0,48)
  return {grants,scope,revision,policy,rev:item?.rev??0}
}
function display(key,row,shared){
  return {ref:safeRef(key,row.id),last4:last(row.masked_number),status:code(row.status_code??row.status),
    activeAt:stamp(row.activated_at),system:code(row.payment_system),daily:amount(row.daily_limit),
    used:amount(row.daily_limit_used),lifetime:amount(row.lifetime_limit_used),shared}
}
export function normalized(category,data){
  if(category==='transactions'){
    const seen=new Set()
    return data.filter(r=>!seen.has(r.id)&&seen.add(r.id)).map(r=>({
      at:stamp(r.transaction_date),amount:amount(r.amount),currency:currency(r.account_currency),
      status:code(r.status),kind:code(r.kind),reversal:r.is_reversal===true,
      local:amount(r.transaction_amount),localCurrency:currency(r.transaction_currency)}))
  }
  const seen=new Set()
  return data.filter(r=>!r.closed_at&&!seen.has(r.id)&&seen.add(r.id)).map(r=>({
    kind:code(r.kind_code),currency:currency(r.currency),balance:amount(r.balance),
    available:category==='wallets'?amount(r.available_amount):null}))
}
export async function flexcard(req,{env,context:{p,key},flex}){
  const path=new URL(req.url)
  permit(p.role==='owner'||p.role==='finance')
  const actor=await resolveSiteActor(req,env)
  permit(actor.appRole===seatRoles[p.role])
  await actor.validate(env.DB)
  const owner=p.role==='owner',db=env.DB.handle
  requireThat(flex,404,'not_available')
  const sharing=req.method==='POST'
  permit(!sharing||owner)
  requireThat(sharing||req.method==='GET',405)
  const params=path.searchParams
  const category=params.get('view')??'cards'
  const card=params.get('card')
  const page=params.get('page')??'0',batch=params.get('batch')??'0'
  requireThat(Object.hasOwn(names,category)&&/^([1-9]\d{0,2}|0)$/.test(page)&&/^([1-9]\d{0,2}|0)$/.test(batch)&&
    (category==='transactions'?roleRef.test(card):!params.has('card')&&!params.has('batch'))&&
    [...params.keys()].every(k=>['view','page','card','batch'].includes(k)&&params.getAll(k).length===1)&&
    (!sharing||category==='cards'))
  permit(owner||category==='cards'||category==='transactions')
  const {grants,scope,revision,rev,policy}=metadata(db,key)
  const check=async()=>{
    await actor.validate(env.DB)
    requireThat(metadata(db,key).revision===revision,409,'scope_changed')
  }
  const asOf=new Date().toISOString()
  const base={asOf,owner,category,page:Number(page),...(owner?{route:flex.route,revision,canShare:!!scope}:{})}
  if(!owner&&!grants.size&&category==='cards')return response({...base,rows:[],more:false})
  if(!owner&&card)permit(grants.has(card))
  // Share one bucket across the two roles. A card drill-down costs two calls.
  const call=(...args)=>{rate({db,person:'office'},'flexcard',48);return flex.list(...args)}
  const offset=Number(page)*rowsPerPage
  const ids=owner?null:card?[grants.get(card)]:[...grants.values()].slice(offset,offset+rowsPerPage)
  if(ids&&!ids.length)return response({...base,rows:[],more:false})
  const pack=owner?await call(category==='transactions'?'cards':category,Number(category==='transactions'?batch:page)):
    await call('cards',0,undefined,ids)
  if(!pack.ok)return response({...base,error:pack.error})
  if(category==='cards'){
    const cards=pack.data.map(r=>display(key,r,grants.has(safeRef(key,r.id))))
    if(sharing){
      const info=await req.json()
      requireThat(info&&Object.keys(info).sort().join(',')==='ref,revision,share'&&typeof info.share==='boolean'&&roleRef.test(info.ref))
      requireThat(scope&&info.revision===revision&&cards.some(c=>c.ref===info.ref),409,'scope_changed')
      await actor.validate(env.DB)
      if(info.share)grants.set(info.ref,pack.data.find(c=>safeRef(key,c.id)===info.ref).id)
      else grants.delete(info.ref)
      requireThat(grants.size<=500)
      db.transaction(()=>{
        requireThat(metadata(db,key).revision===revision,409,'scope_changed')
        db.prepare("INSERT OR REPLACE INTO bos_edge_keys(purpose,rev,box) VALUES('flexcard/view',?,?)")
          .run(rev+1,policy())
        logOperation(db,actor,info.share?'flexcard.share':'flexcard.revoke')
      })()
      return response({shared:info.share})
    }
    await check()
    // Never reveal unshared pages or trust the upstream filtering alone.
    const visible=owner?cards:cards.filter(c=>c.shared&&ids.includes(grants.get(c.ref)))
    return response({...base,rows:visible,more:owner?pack.more:offset+rowsPerPage<grants.size})
  }
  if(category==='transactions'){
    const found=pack.data.find(c=>safeRef(key,c.id)===card)
    requireThat(found,404,'card_unavailable')
    const result=await call(category,Number(page),found.id)
    if(!result.ok)return response({...base,error:result.error})
    await check()
    return response({...base,last4:last(found.masked_number),rows:normalized(category,result.data.filter(t=>t.card===found.id)),more:result.more})
  }
  await check()
  return response({...base,rows:normalized(category,pack.data),more:pack.more})
}

// Same encrypted, seat-bound grant set as Finance. No card references,
// identifiers, provider-wide balances or transaction capabilities leave here.
export async function sharedCardOverview(db,key,reader,page){
  const {grants,revision}=metadata(db,key)
  const offset=page*rowsPerPage
  const ids=[...grants.values()].slice(offset,offset+rowsPerPage)
  if(!ids.length)return {rows:[]}
  if(!reader)return {unavailable:true,rows:[]}
  rate({db,person:'office'},'flexcard',48)
  const pack=await reader.list('cards',0,undefined,ids)
  requireThat(metadata(db,key).revision===revision,409,'scope_changed')
  if(!pack.ok)return {unavailable:true,rows:[]}
  const byId=new Map(pack.data.map(row=>[row.id,row]))
  const rows=[]
  for(const id of ids){
    const row=byId.get(id)
    if(!row)continue
    const status=code(row.status_code??row.status)
    rows.push({labelKey:safeRef(key,id),state:['ACTIVE','BLOCKED','CLOSED','FROZEN','PENDING'].includes(status)?status:null,
      daily:amount(row.daily_limit),dailyUsed:amount(row.daily_limit_used),lifetime:amount(row.lifetime_limit_used)})
  }
  return {rows,more:offset+rowsPerPage<grants.size}
}
export function authorizedCard(db,key,ref){
  return typeof ref==='string'&&roleRef.test(ref)&&metadata(db,key).grants.has(ref)
}
