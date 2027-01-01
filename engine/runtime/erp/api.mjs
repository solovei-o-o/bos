import {privateJson as json} from '../private-response.mjs'
import {employee} from '../work/events.mjs'
import {rate,command,validates,one} from '../rooms/base.mjs'
import {canUse} from '../market/policy.mjs'
import {check,permit,enabled,permissions,whole,isId,principal,roster,has} from './policy.mjs'
import {pipeline,detail,runAction,canStart} from './runs.mjs'
import {references,forecast} from './effects.mjs'
import {ledger,ledgerChange} from './ledger.mjs'
import {registry,sources,masterChange} from './master.mjs'
import {list,readDesign,change,prepareJob} from './studio.mjs'

import {current as sameAccess} from '../identity/store.mjs'
const designer=['save','submit','return','publish','withdraw','archive','simulate','note']
const cards=['setup','saveCard','archiveCard']
const money=['draftJournal','reviewJournal','withdrawJournal']
const runs=['begin','advance','pause','resume','cancel']
const allowed=[...designer,...cards,...money,...runs]
const queryKeys={
  ledger:['month','currency','center','entity','project','account','page','scope'],
  run:['id'],pipeline:['filter','page'],references:[],forecast:['month','currency','center','growth'],
  home:[],changes:[],design:['id','version'],registry:['kind','search','page'],sources:['kind'],history:['id','before']
}
const revision=ctx=>ctx.db.prepare('SELECT COALESCE(max(seq),0) n FROM bos_erp_audit WHERE workspace=?').get(ctx.workspace).n
function home(ctx){
  const {owner,db,workspace:w,rights:r}=ctx
  const {duties,canDesign,canMaster,canHire,finance,canReport,canReview,canPost,org}=r
  const coverage=db.prepare(`SELECT kind,count(*) n FROM bos_erp_master WHERE workspace=? AND state='active'
    AND (? OR kind!='employee') GROUP BY kind`).all(w,+canHire)
  const records=ctx.limits&&!ctx.limits.registry?{cards:[],count:0,page:0,limit:1000}:registry(ctx)
  return {
    limits:ctx.limits,owner,member:ctx.key,duties,canMaster,canDesign,canHire,finance,canReview,canPost,canReport,
    hasFinance:canUse(ctx.env,'finance')&&(!ctx.limits||!!ctx.limits.ledger),hasFunnels:canUse(ctx.env,'studio'),
    assignedRoles:r.roles,studioInstalled:canUse(ctx.env,'processStudio'),storage:ctx.cluster?'postgres':'local',organization:canDesign?org.id:'',roles:!canDesign?[]:org.body?.roles.map(({id,title})=>({id,title}))??[],
    seats:owner&&canDesign?roster(ctx):[],coverage:ctx.limits&&!ctx.limits.registry?[]:coverage,records,
    revision:revision(ctx),designs:ctx.limits&&!ctx.limits.studio&&!ctx.limits.processes?[]:list(ctx,canStart)
  }
}
function read(ctx,q){
  const {view='home',id}=q
  check(Object.hasOwn(queryKeys,view)&&validates(q,['view',...queryKeys[view]]))
  if(ctx.limits&&!['home','changes'].includes(view)){
    const lane={registry:'registry',ledger:'ledger',forecast:'ledger',run:'processes',pipeline:'processes',
      references:'processes',design:'studio'}[view]
    permit(lane&&ctx.limits[lane])
  }
  if(view==='ledger'){enabled(ctx,'finance');return ledger(ctx,q)}
  if(view==='pipeline')return pipeline(ctx,q.filter,whole(+(q.page??0),0,100000))
  if(view==='run')return detail(ctx,id)
  if(view==='references'){
    const refs=references(ctx)
    if(ctx.limits&&!ctx.limits.ledger)refs.accounts=[]
    if(ctx.limits&&!ctx.limits.studio)refs.funnels=[]
    return refs
  }
  if(view==='forecast'){
    permit(has(ctx,'prepare')||ctx.rights.canReport)
    return forecast(ctx,q.month,q.currency,q.center,Number(q.growth))
  }
  if(view==='changes')return {revision:revision(ctx)}
  if(view==='home')return home(ctx)
  if(view==='design')return readDesign(ctx,id,q.version===undefined?null:whole(+q.version,1))
  if(view==='registry')return registry(ctx,q.kind,q.search,whole(+(q.page??0),0,10000))
  if(view==='sources')return {sources:sources(ctx,q.kind)}
  if(view==='history'){
    permit(ctx.owner);check(id===undefined||isId(id))
    const offset=q.before===undefined?Number.MAX_SAFE_INTEGER:whole(+q.before,1,Number.MAX_SAFE_INTEGER)
    const rows=ctx.db.prepare(`SELECT seq,event,member,target,revision,at,details FROM bos_erp_audit
      WHERE workspace=? AND (? IS NULL OR target=?) AND seq<? ORDER BY seq DESC LIMIT 100`)
      .all(ctx.workspace,id??null,id??null,offset)
    return {rows:rows.map(r=>({...r,details:JSON.parse(r.details)}))}
  }
  check(false)
}
function execute(ctx,b){
  if(one(b.action,designer))return change(ctx,b)
  if(one(b.action,money)){enabled(ctx,'finance');return ledgerChange(ctx,b)}
  if(one(b.action,runs))return runAction(ctx,b)
  if(one(b.action,cards))return masterChange(ctx,b)
  check(false)
}
export async function enterprise(req,instance,auth){
  const {env,cluster}=instance,db=env.DB.handle,url=new URL(req.url)
  enabled({env},'erp')
  const b=req.method==='POST'?await req.json().catch(()=>null):null
  const ctx={...await employee(req,env),env,db,nonce:b?.requestId,cluster}
  const person=principal(ctx)
  const refresh=()=>{
    permit(db.prepare('SELECT 1 WHERE '+ctx.fence.sql).get(...ctx.fence.values))
    enabled(ctx,'erp')
    if(auth)sameAccess(auth)
    if(auth?.policy.managed){
      const p=auth.policy
      const {registry,ledger,processes,studio}=p.rights
      const canRead=p.fields.includes('details')&&p.fields.includes('amounts')
      ctx.limits={registry,ledger,studio,processes:canRead?processes:0}
      ctx.personal=p.scope==='mine'
      permit(auth.key===ctx.key&&Object.values(ctx.limits).some(Boolean))
      if(b){
        const lane=one(b.action,designer)?'studio':one(b.action,money)?'ledger':one(b.action,runs)?'processes':'registry'
        permit(ctx.limits[lane]===2)
      }
    }
    ctx.rights=permissions(ctx)
  }
  check(!!cluster||!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='bos_cluster_local'").get(),503,'cluster_required')
  if(req.method==='GET'){
    const q=Object.fromEntries(url.searchParams)
    check(Object.keys(q).length===url.searchParams.size)
    rate({db,person},'erp.read',300)
    if(!cluster){refresh();return json(read(ctx,q))}
    return cluster.queue(async()=>{
      refresh()
      let result=read(ctx,q)
      if(q.view==='history')result={rows:await cluster.history(q.id,q.before?Number(q.before):Number.MAX_SAFE_INTEGER)}
      else if(q.view==='design'){
        const snapshot=await cluster.edition(result.id,result.version)
        check(JSON.stringify(snapshot)===JSON.stringify(result.body),503,'cluster_sync_pending')
        result.body=snapshot
      }else if((!q.view||q.view==='home')&&ctx.owner)result.cluster=await cluster.status()
      refresh()
      return json(result)
    })
  }
  check(req.method==='POST'&&!url.search,405,'post_required')
  check(one(b?.action,allowed)&&isId(b.requestId))
  rate({db,person},'erp.'+b.action,b.action==='simulate'?60:100)
  await ctx.validate()
  const commit=token=>db.transaction(()=>{
    refresh()
    if(one(b.action,designer)){enabled(ctx,'processStudio');permit(ctx.rights.canDesign)}
    const result=command({db,person},b,'erp',()=>execute(ctx,b))
    if(cluster)cluster.capture(token,result)
    return result
  }).immediate()
  if(!cluster)return json(commit())
  async function reserve(){
    refresh()
    if(one(b.action,designer)){enabled(ctx,'processStudio');permit(ctx.rights.canDesign)}
    const reservation=await cluster.reserve(person,b)
    refresh()
    return reservation
  }
  async function apply(){
    const {token,receipt}=await reserve()
    if(receipt)return json(receipt)
    await ctx.validate()
    const result=commit(token)
    await cluster.drain()
    refresh()
    return json(result)
  }
  if(b.action!=='simulate')return cluster.queue(apply)
  // Workers can be restarted or busy. Never wait for one while holding the
  // office writer queue. A concurrent retry shares the same reserved job.
  const ticket=await cluster.queue(async()=>{
    const {token,receipt}=await reserve()
    if(receipt)return {receipt}
    return {token,...prepareJob(ctx,b)}
  })
  if(ticket.receipt)return json(ticket.receipt)
  const {token,payload,version,dependency}=ticket
  const {evaluate}=await import('../cluster/jobs.mjs')
  const result=await cluster.trial(token,payload).catch(()=>check(false,503,'cluster_worker_unavailable'))
  ctx.computed={version,dependency,result,expected:evaluate(payload)}
  // Recheck identity, grants, edition, rehearse dependencies and any
  // earlier receipt under the write lock before committing locally.
  return cluster.queue(apply)
}
