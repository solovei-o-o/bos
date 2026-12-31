import {agentCatalog as kit} from '../core.mjs'
import {uid,requireThat as check,current,permit,isId,one,time} from '../rooms/base.mjs'
import {listGroups} from '../identity/store.mjs'
import {fields,strict,whole,text} from '../erp/policy.mjs'
import {stamp,roster,binding,event} from './context.mjs'
import {secretBox,recover,credential,validate} from './providers.mjs'

const sql=`SELECT id,label name,provider,kind,member,binding,module,skill,days,enabled,created,updated,revision FROM bos_ai_agents WHERE workspace=?`
const day=()=>time().slice(0,10)
export const host=(ctx,id)=>ctx.db.prepare('SELECT * FROM bos_ai_providers WHERE workspace=? AND id=?').get(ctx.w,id)
// Kubernetes defaults to no external provider. The operator can enable
// individual destinations. A user or model cannot supply an HTTP endpoint.
const network=ctx=>ctx.instance.cluster?.providers??(ctx.instance.cluster?[]:kit.hosted)
export const outbound=ctx=>ctx.remoteAI?kit.hosted.filter(kind=>network(ctx).includes(kind)):[]
export const transport=ctx=>(url,params)=>{
  const origin=new URL(url).origin
  check(outbound(ctx).some(k=>'https://'+kit.domain[k]===origin),403,'ai_network')
  if(ctx.instance.cluster)return ctx.instance.cluster.transport(url,params)
  return (ctx.instance.aiTransport??fetch)(url,params)
}
const defaults=ctx=>ctx.db.prepare('SELECT agent FROM bos_ai_group WHERE workspace=? ORDER BY priority').all(ctx.w).map(r=>r.agent)
const providers=ctx=>ctx.db.prepare(`SELECT id,label name,kind,model,cap AS 'limit',enabled,revision,(credential='') missing
  FROM bos_ai_providers WHERE workspace=? ORDER BY label,id`).all(ctx.w)
export function rows(ctx){
  const nodes=ctx.db.prepare(sql+' ORDER BY created,id').all(ctx.w)
  if(!nodes.some(a=>a.kind==='core'))nodes.unshift({id:'core',kind:'core',name:'Core',provider:'metrics',
    member:'',binding:'',module:'core',skill:'brief',days:7,enabled:1,created:'',updated:'',revision:0})
  return nodes
}
// Include the actual processor in consent, even across a restart or if two
// leased hosts use the same model alias. The opaque route never leaves here.
const workers=new WeakMap()
export function local(ctx){
  const host=ctx.instance.agent
  if(host?.available&&!workers.has(host))workers.set(host,uid())
  const vast=host?.processor?.type==='vast'
  const model=host?.processor?.model?'Qwen · '+host.processor.model.toUpperCase():'Local'
  return {id:'local',name:'bOS X',kind:'local',enabled:1,revision:host?.available?workers.get(host):0,limit:0,
    compute:vast?'vast':'server',ready:!!host?.available&&(!vast||ctx.remoteAI),model:vast?model+' · Vast.ai':model}
}
const meteringKey=p=>p.compute==='vast'?'vast':p.id
const usesCloud=(ctx,id)=>id==='local'?local(ctx).compute==='vast':id!=='metrics'
const builtIn={id:'metrics',kind:'metrics',name:'bOS',model:'Metrics',enabled:1,ready:true,revision:0,limit:0}
const tags=ctx=>ctx.owner?listGroups(ctx.db,ctx.w):[]
export function revision(ctx,seats=roster(ctx),categories=tags(ctx)){
  // An ID can be retained when a seat changes hands. A pending batch must
  // be reviewed again if the intended identities or their groups changed.
  return stamp('catalog/v2',ctx.w,ctx.scope,rows(ctx),providers(ctx),local(ctx),defaults(ctx),outbound(ctx),seats,categories)
}
export function inventory(ctx){
  const seats=roster(ctx),categories=tags(ctx)
  const stats=new Map(ctx.db.prepare(`SELECT provider,used,tokens,reported,priced,nanos FROM bos_ai_usage
    LEFT JOIN bos_ai_costs USING(workspace,provider,day) WHERE workspace=? AND day=?`)
    .all(ctx.w,day()).map(s=>[s.provider,s]))
  const history=new Map(ctx.db.prepare(`SELECT agent,count(*) n,max(at) newest FROM bos_ai_memory
    WHERE workspace=? AND person=? AND scope=? AND expires>? GROUP BY agent`)
    .all(ctx.w,ctx.subject,ctx.scope,time()).map(s=>[s.agent,s]))
  const watches=new Map(ctx.db.prepare(`SELECT agent,id,checked_at checked,s.expires until FROM bos_ai_watches LEFT JOIN bos_ai_sampling s ON s.watch=id
    WHERE workspace=? AND person=? AND scope=?`).all(ctx.w,ctx.subject,ctx.scope)
    .map(({agent,...state})=>[agent,state]))
  const remote=outbound(ctx)
  const services=[builtIn,local(ctx),...providers(ctx).map(p=>({...p,ready:!!p.enabled&&!p.missing&&remote.includes(p.kind)}))]
  const nodes=rows(ctx).filter(n=>ctx.owner||(!n.member||n.member===ctx.key&&n.binding===ctx.binding)&&
    (n.kind==='core'||ctx.areas.includes(n.module)))
  const agents=nodes.map(({binding:key,revision,...n})=>{
    const mine=!n.member||n.member===ctx.key&&key===ctx.binding
    const target=seats.find(s=>s.id===n.member)
    const valid=!n.member||mine||!!target&&key===binding(ctx,target)
    const allowed=n.kind==='core'||(mine?ctx.areas:target?.modules??[]).includes(n.module)
    const allowedModel=mine||target?.cloud.includes(n.module)||!usesCloud(ctx,n.provider)
    const link=!valid?'stale':!allowed||!allowedModel?'restricted':!mine&&target?.pending?'device':'current'
    return {...n,mine,link,enabled:!!n.enabled,memory:mine?history.get(n.id)?.n??0:0,
      last:mine?history.get(n.id)?.newest??'':'',watch:mine?watches.get(n.id):undefined,
      available:link==='current'&&!!n.enabled&&services.some(p=>p.id===n.provider&&p.ready)}
  })
  const accessible=services.flatMap(({revision,missing,...p})=>{
    const linked=nodes.filter(n=>n.provider===p.id).length
    if(!ctx.owner&&!linked)return []
    const stat=ctx.owner?stats.get(meteringKey(p)):null
    return [{...p,...(ctx.owner&&missing?{needsKey:true}:{}),enabled:!!p.enabled,canEdit:ctx.owner&&kit.isCloud(p.kind),linked,limit:ctx.owner?p.limit:0,
      used:stat?.used??0,tokens:stat?.tokens??0,reported:stat?.reported??0,priced:stat?.priced??0,costNano:stat?.nanos??null}]
  })
  const team=defaults(ctx).filter(id=>agents.some(a=>a.id===id&&a.available))
  return {team,remoteAI:ctx.remoteAI,outbound:remote,agents,providers:accessible,people:seats.map(({user,...s})=>s),categories,revision:revision(ctx,seats,categories)}
}
export function tokenFor(ctx,b){
  check(one(b.kind,kit.hosted))
  const row=b.id===null?null:host(ctx,b.id)
  check(b.id===null||isId(b.id)&&row?.kind===b.kind)
  return credential(b.kind,b.token===''&&row?.credential?recover(ctx,row):b.token)
}
export async function inspectProvider(ctx,b){
  permit(ctx.owner)
  strict(b,['revision','id','kind','name','model','token','limit'])
  const key=tokenFor(ctx,b),name=text(b.name,66)
  check(!name.includes(key),422,'ai_key')
  whole(b.limit,1,kit.limits.daily)
  await validate(transport(ctx),b.kind,key,b.model)
}
function provision(ctx,b){
  const {db,w}=ctx
  const token=tokenFor(ctx,b)
  const id=b.id??uid(),at=time(),box=secretBox(ctx,id,b.kind,token)
  check(!db.prepare('SELECT 1 FROM bos_ai_providers WHERE workspace=? AND kind=? AND model=? AND id!=?')
    .get(w,b.kind,b.model,id),409,'ai_duplicate')
  const name=text(b.name,66)
  if(!b.id){
    check(providers(ctx).length<30,409,'ai_limit')
    db.prepare('INSERT INTO bos_ai_providers VALUES(?,?,?,?,?,?,?,1,?,?,1)')
      .run(w,id,b.kind,name,b.model,box,b.limit,at,at)
  }else{
    current(db.prepare(`UPDATE bos_ai_providers SET label=?,model=?,credential=?,cap=?,revision=revision+1,updated=?
      WHERE workspace=? AND id=? AND kind=?`).run(name,b.model,box,b.limit,at,w,id,b.kind).changes)
  }
  return id
}
function install(ctx,b,seats){
  strict(b,['revision','id','kind','module','name','provider','member','skill','days'])
  const {db,w}=ctx
  check(one(b.kind,kit.agents)&&one(b.skill,kit.specialties)&&kit.memories.includes(b.days))
  const nodes=rows(ctx),old=nodes.find(a=>a.id===b.id)
  if(b.id===null)check(b.kind!=='core'&&nodes.length<180,409,'ai_limit')
  else current(old?.kind===b.kind)
  const root=b.kind==='core',personal=b.kind==='employee'
  check(root?b.module==='core':one(b.module,kit.modules))
  check(personal||b.member==='')
  check(b.provider==='metrics'||b.provider==='local'&&local(ctx).ready||isId(b.provider)&&host(ctx,b.provider)?.enabled,409,'ai_provider')
  const name=text(b.name,58),p=personal?(seats??roster(ctx)).find(s=>s.id===b.member):null
  check(root||ctx.areas.includes(b.module))
  if(personal)permit(p?.modules.includes(b.module)&&(p.cloud.includes(b.module)||!usesCloud(ctx,b.provider)))
  if(b.provider!=='metrics'&&b.provider!=='local')check(outbound(ctx).includes(host(ctx,b.provider)?.kind),403,'ai_network')
  const key=personal?binding(ctx,p):''
  // A role or a provider may change. A personal history can never be
  // reassigned to another identity or reinterpreted as a different module.
  if(old)current(old.module===b.module&&old.member===b.member&&old.binding===key)
  check(!nodes.some(n=>n.id!==b.id&&n.kind===b.kind&&n.member===b.member&&
    n.name.toLowerCase()===name.toLowerCase()),409,'ai_duplicate')
  const save=b.id??uid(),at=time()
  db.prepare(`INSERT INTO bos_ai_agents VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(workspace,id) DO UPDATE SET provider=excluded.provider,skill=excluded.skill,
    label=excluded.label,days=excluded.days,updated=excluded.updated,revision=excluded.revision`)
    .run(w,save,b.kind,b.module,b.member,key,b.provider,b.skill,name,b.days,old?.enabled??1,old?.created||at,at,(old?.revision??0)+1)
  if(b.days===0){
    db.prepare('DELETE FROM bos_ai_memory WHERE workspace=? AND agent=?').run(w,save)
    db.prepare('DELETE FROM bos_ai_watches WHERE workspace=? AND agent=?').run(w,save)
  }
  else if(old&&b.days<old.days){
    db.prepare(`UPDATE bos_ai_memory SET expires=min(expires,strftime('%Y-%m-%dT%H:%M:%fZ',at,'+'||?||' days'))
      WHERE workspace=? AND agent=?`).run(b.days,w,save)
    db.prepare('DELETE FROM bos_ai_memory WHERE workspace=? AND agent=? AND expires<=?').run(w,save,at)
  }
  return save
}
function change(ctx,b){
  const {db,w}=ctx
  const toggle=b.action==='switch'
  strict(b,['revision','id','what',...(toggle?['enabled']:[])])
  check(one(b.what,['agent','provider'])&&isId(b.id)&&(!toggle||typeof b.enabled==='boolean'))
  const provider=b.what==='provider',table=provider?'bos_ai_providers':'bos_ai_agents'
  if(toggle){
    if(provider&&b.enabled)check(host(ctx,b.id)?.credential,422,'ai_key')
    if(!provider&&!b.enabled)db.prepare('DELETE FROM bos_ai_watches WHERE workspace=? AND agent=?').run(w,b.id)
    current(db.prepare('UPDATE '+table+' SET enabled=?,updated=?,revision=revision+1 WHERE workspace=? AND id=?')
      .run(+b.enabled,time(),w,b.id).changes)
  }else{
    if(provider)check(!rows(ctx).some(a=>a.provider===b.id),409,'ai_linked')
    else{
      check(!db.prepare(`SELECT 1 FROM bos_ai_assignments WHERE workspace=? AND agent=?
        AND state IN ('waiting','running','review')`).get(w,b.id),409,'ai_linked')
      db.prepare('DELETE FROM bos_ai_memory WHERE workspace=? AND agent=?').run(w,b.id)
    }
    current(db.prepare('DELETE FROM '+table+' WHERE workspace=? AND id=?').run(w,b.id).changes)
  }
  return b.id
}
// Default fan-out stores only references to shared agents. The actual run
// always submits an explicit selection evaluated against the current actor.
function group(ctx,b){
  strict(b,['revision','members'])
  const ids=b.members
  check(Array.isArray(ids)&&ids.length<=kit.maxChildren&&new Set(ids).size===ids.length&&ids.every(isId))
  const {agents}=inventory(ctx)
  const members=ids.map(id=>agents.find(n=>n.id===id))
  permit(members.every(n=>n?.available&&n.kind==='module'))
  ctx.db.prepare('DELETE FROM bos_ai_group WHERE workspace=?').run(ctx.w)
  const put=ctx.db.prepare('INSERT INTO bos_ai_group(workspace,agent,priority) VALUES(?,?,?)')
  ids.forEach((v,i)=>put.run(ctx.w,v,i))
  return 'core'
}
// Install either a set of specialists for Core or one assistant per
// selected employee. No paid calls, employee prompts or inferences here.
// This runs in the same transaction as the idempotent command receipt.
function bundle(ctx,b){
  strict(b,['revision','provider','days','items','useByDefault'])
  check(Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=kit.maxInstall&&typeof b.useByDefault==='boolean')
  for(const item of b.items)fields(item,['module','member','name','skill'])
  const personal=b.items[0].member!==''
  check(b.items.every(x=>typeof x.member==='string'&&(x.member!=='')===personal))
  check(new Set(b.items.map(i=>personal?i.member:i.module)).size===b.items.length)
  const prior=defaults(ctx)
  if(b.useByDefault)check(!personal&&prior.length+b.items.length<=kit.maxChildren,409,'ai_limit')
  const seats=personal?roster(ctx):[]
  const ids=b.items.map(item=>install(ctx,{
    action:'install',requestId:b.requestId,revision:b.revision,id:null,kind:personal?'employee':'module',
    provider:b.provider,days:b.days,...item
  },seats))
  if(b.useByDefault){
    const insert=ctx.db.prepare('INSERT INTO bos_ai_group(workspace,agent,priority) VALUES(?,?,?)')
    const last=ctx.db.prepare('SELECT coalesce(max(priority),-1) n FROM bos_ai_group WHERE workspace=?').get(ctx.w).n
    ids.forEach((v,i)=>insert.run(ctx.w,v,last+i+1))
  }
  return personal?ids[0]:'core'
}
export function configure(ctx,b){
  permit(ctx.owner)
  current(revision(ctx)===b.revision)
  const id=b.action==='provider'?provision(ctx,b):b.action==='install'?install(ctx,b):
    b.action==='group'?group(ctx,b):b.action==='bundle'?bundle(ctx,b):change(ctx,b)
  event(ctx,b.action)
  return {ok:true,id}
}
export function plan(ctx,b){
  const agents=rows(ctx),providersList=[builtIn,local(ctx),...providers(ctx)]
  check((b.agent==='core'||isId(b.agent))&&Array.isArray(b.children)&&b.children.length<=kit.maxChildren&&
    (b.agent==='core'||b.children.length===0)&&new Set(b.children).size===b.children.length&&b.children.every(isId))
  return [...b.children,b.agent].map(id=>{
    const row=agents.find(a=>a.id===id)
    permit(row?.enabled&&(!row.member||row.member===ctx.key&&row.binding===ctx.binding)&&
      (row.kind==='core'||ctx.areas.includes(row.module)))
    const p=providersList.find(f=>f.id===row.provider)
    if(p?.compute==='vast')check(ctx.remoteAI,403,'ai_network')
    check(p?.enabled&&p.ready!==false,409,'ai_provider')
    if(kit.isCloud(p.kind))check(outbound(ctx).includes(p.kind),403,'ai_network')
    return {...row,service:p}
  })
}
export function countUsage(ctx,service){
  const {w,db}=ctx
  const date=day()
  if(service.limit){
    const hits=db.prepare('SELECT used FROM bos_ai_usage WHERE workspace=? AND provider=? AND day=?')
      .get(w,service.id,date)?.used??0
    check(hits<service.limit,429,'ai_quota')
  }
  db.prepare(`INSERT INTO bos_ai_usage(workspace,provider,day,used) VALUES(?,?,?,1)
    ON CONFLICT(workspace,provider,day) DO UPDATE SET used=used+1`).run(w,meteringKey(service),date)
  return date
}
export function credit(ctx,service,date,v){
  if(v.input===null||v.output===null)return
  ctx.db.prepare(`UPDATE bos_ai_usage SET reported=reported+1,tokens=tokens+? WHERE workspace=? AND provider=? AND day=?`)
    .run(v.input+v.output,ctx.w,meteringKey(service),date)
}
