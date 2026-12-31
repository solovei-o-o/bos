import {uid,current} from '../rooms/base.mjs'
import {signature} from '../finance/common.mjs'
import {check,permit,strict,keyCode,text,isId,whole,time,log} from './policy.mjs'

const tree={legal:[],unit:['legal'],cost:['unit'],profit:['unit'],employee:['unit'],
  project:['cost','profit'],party:[],service:[]}
const external={
  project:'SELECT id,name FROM lg_projects WHERE workspace_id=? AND active=1',
  party:'SELECT id,name FROM lg_clients WHERE workspace_id=? AND active=1',
  employee:"SELECT id,name FROM lg_members WHERE workspace_id=? AND status='active' AND user_id IS NOT NULL",
  cost:'SELECT id,title name FROM lg_core_nodes WHERE workspace_id=?',
  profit:'SELECT id,title name FROM lg_core_nodes WHERE workspace_id=?'
}
export function lookup(ctx,id,kinds,states=['active']){
  check(isId(id),422,'master_required')
  const row=ctx.db.prepare('SELECT * FROM bos_erp_master WHERE workspace=? AND id=?').get(ctx.workspace,id)
  check(row&&kinds.includes(row.kind)&&states.includes(row.state),409,'master_inactive')
  return row
}
function linked(ctx,kind,anchor){
  const found=ctx.db.prepare('SELECT id,name FROM ('+external[kind]+') WHERE id=?').get(ctx.workspace,anchor)
  check(found,409,'source_inactive')
  return found
}
// Creating a dimension never provisions a login, project, card or bank account.
// A linked source is an immutable reference. Use its current name on reads.
function createOrUpdate(ctx,b,initial=false){
  const {db,workspace:w}=ctx
  const {kind,parent}=b
  let {anchor}=b
  check(typeof kind==='string'&&Object.hasOwn(tree,kind))
  if(kind==='employee')permit(ctx.rights.canHire)
  else if(['legal','unit','cost','profit'].includes(kind))permit(ctx.owner)
  else permit(ctx.rights.canMaster)
  const code=keyCode(b.code),id=b.id||uid(),rev=whole(b.revision)
  check(b.id===null||isId(b.id))
  const prior=b.id?lookup(ctx,b.id,[kind],['active','candidate']):null
  current(rev===(prior?.revision??0))
  if(!ctx.owner&&prior?.anchor&&anchor===null)anchor=prior.anchor
  const parents=tree[kind]
  if(parents.length)lookup(ctx,parent,parents)
  else check(parent===null)
  // Re-parenting would rewrite old rollups. Archive/create instead.
  if(prior)check(prior.parent===parent&&prior.code===code&&(!prior.anchor||prior.anchor===anchor),409,'fixed_dimension')
  check(anchor===null||Object.hasOwn(external,kind)&&typeof anchor==='string'&&anchor.length>0&&anchor.length<=160)
  if(anchor&&!prior?.anchor)permit(ctx.owner)
  if(anchor&&['cost','profit'].includes(kind)){
    check(!db.prepare("SELECT 1 FROM bos_erp_master WHERE workspace=? AND kind IN ('cost','profit') AND anchor=? AND id<>?").get(w,anchor,id),409,'duplicate_master')
  }
  const name=anchor&&!['cost','profit'].includes(kind)?text(linked(ctx,kind,anchor).name,140):text(b.name,140)
  if(anchor&&['cost','profit'].includes(kind))linked(ctx,kind,anchor)
  const canonical=signature(name)
  const duplicate=db.prepare(`SELECT 1 FROM bos_erp_master WHERE workspace=? AND kind=? AND id<>?
    AND (code=? OR anchor=? OR (?<>'employee' AND canonical=? AND parent IS ? AND state<>'archived'))`)
    .get(w,kind,id,code,anchor,kind,canonical,parent)
  check(!duplicate,409,'duplicate_master')
  if(!prior)check(db.prepare('SELECT count(*) n FROM bos_erp_master WHERE workspace=?').get(w).n<20000,409,'registry_limit')
  const state=prior?.state??(kind==='employee'&&!anchor?'candidate':'active')
  if(prior){
    current(db.prepare(`UPDATE bos_erp_master SET name=?,canonical=?,anchor=?,revision=revision+1,updated=?
      WHERE workspace=? AND id=? AND revision=?`).run(name,canonical,anchor,time(),w,id,rev).changes===1)
  }else{
    db.prepare('INSERT INTO bos_erp_master(id,workspace,kind,code,name,canonical,parent,anchor,state,revision,updated) VALUES(?,?,?,?,?,?,?,?,?,1,?)')
      .run(id,w,kind,code,name,canonical,parent,anchor,state,time())
  }
  log(ctx,'master.'+(initial?'setup':prior?'edit':'add'),id,rev+1,{kind,code,name,parent,anchor,state})
  return {ok:true,id,revision:rev+1}
}
export function masterChange(ctx,b){
  const {db,workspace:w}=ctx
  if(b.action==='setup'){
    permit(ctx.owner)
    strict(b,['entity','unit','cost','profit'])
    current(!db.prepare('SELECT 1 FROM bos_erp_master WHERE workspace=? AND kind=?').get(w,'legal'))
    const add=(name,kind,parent)=>createOrUpdate(ctx,{id:null,revision:0,code:kind+'-01',name,kind,parent,anchor:null},true).id
    const id=add(b.entity,'legal',null),unit=add(b.unit,'unit',id)
    add(b.cost,'cost',unit);add(b.profit,'profit',unit)
    return {ok:true,id,revision:1}
  }
  if(b.action==='saveCard'){
    strict(b,['kind','id','revision','code','name','parent','anchor'])
    return createOrUpdate(ctx,b)
  }
  strict(b,['id','revision'])
  permit(ctx.owner)
  const row=lookup(ctx,b.id,Object.keys(tree),['active','candidate','retired'])
  current(row.revision===b.revision)
  check(row.kind!=='employee'||row.state!=='active',409,'retire_first')
  check(!db.prepare(`SELECT 1 FROM bos_erp_master WHERE workspace=? AND parent=? AND state NOT IN ('retired','archived')`).get(w,row.id)&&
    !ctx.rights.org.body?.roles.some(r=>r.unit===row.id)&&
    !db.prepare(`SELECT 1 FROM bos_erp_runs WHERE workspace=? AND state IN ('active','paused') AND instr(inputs,?)>0`).get(w,row.id)&&
    !db.prepare(`SELECT 1 FROM bos_erp_journals WHERE workspace=? AND state='pending' AND instr(dimensions,?)>0`).get(w,row.id),409,'in_use')
  current(db.prepare("UPDATE bos_erp_master SET state='archived',updated=?,revision=revision+1 WHERE workspace=? AND id=? AND revision=?")
    .run(time(),w,row.id,b.revision).changes===1)
  log(ctx,'master.archive',row.id,row.revision+1,{kind:row.kind,code:row.code})
  return {ok:true,id:row.id,revision:row.revision+1}
}
export function registry(ctx,kind='',search='',page=0){
  const {db,workspace:w,rights:r}=ctx
  check(kind===''||Object.hasOwn(tree,kind))
  permit(!kind||kind!=='employee'||r.canHire)
  const filter=search?'%'+signature(text(search,80)).replace(/[\\_%]/g,'\\$&')+'%':'%'
  // Active names and codes only for the employees using forms. CRM source
  // identities are visible solely to the owner. Never copy PII from leads.
  const allowed=Object.keys(tree).filter(k=>k!=='employee'||r.canHire)
  const full=ctx.owner||r.canMaster
  const query=`FROM bos_erp_master WHERE workspace=? AND kind IN (SELECT value FROM json_each(?))
    AND (canonical LIKE ? ESCAPE char(92) OR code LIKE ? ESCAPE char(92)) AND (? OR state IN ('active','candidate'))`
  const params=[w,JSON.stringify(kind?[kind]:allowed),filter,filter,full?1:0]
  const count=db.prepare('SELECT count(*) n '+query).get(...params).n
  const limit=kind?100:1000
  const cards=db.prepare(`SELECT id,kind,name,code,parent,anchor,state,revision,updated ${query}
    ORDER BY state='archived',kind,code LIMIT ? OFFSET ?`).all(...params,limit,page*limit)
  for(const k of ['employee','project','party']){
    const ids=cards.filter(x=>x.kind===k&&x.anchor).map(x=>x.anchor)
    if(!ids.length)continue
    const map=new Map(db.prepare('SELECT id,name FROM ('+external[k]+') WHERE id IN (SELECT value FROM json_each(?))').all(w,JSON.stringify(ids)).map(x=>[x.id,x.name]))
    for(const card of cards)if(card.kind===k&&card.anchor){
      if(map.has(card.anchor))card.name=map.get(card.anchor)
      else card.disconnected=true
    }
  }
  if(!ctx.owner)for(const card of cards)delete card.anchor
  return {cards,count,page,limit}
}
export function sources(ctx,kind){
  permit(ctx.owner)
  check(Object.hasOwn(external,kind))
  return ctx.db.prepare(external[kind]+' ORDER BY 2,1 LIMIT 1000').all(ctx.workspace)
}
export function dimension(ctx,centerId,projectId=null,partyId=null,serviceId=null){
  const center=lookup(ctx,centerId,['cost','profit'])
  const unit=lookup(ctx,center.parent,['unit']),entity=lookup(ctx,unit.parent,['legal'])
  const project=projectId&&lookup(ctx,projectId,['project'])
  if(project)check(project.parent===center.id,409,'wrong_center')
  const party=partyId&&lookup(ctx,partyId,['party'])
  if(serviceId)lookup(ctx,serviceId,['service'])
  for(const item of [center,project,party])if(item?.anchor)linked(ctx,item.kind,item.anchor)
  return {entity:entity.id,unit:unit.id,center:center.id,project:projectId,party:partyId,service:serviceId}
}
export function tag(ctx,event,d,run=null){
  ctx.db.prepare(`INSERT INTO bos_erp_dimensions(event,workspace,run,entity,unit,center,project,party,service)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(event,ctx.workspace,run,d.entity,d.unit,d.center,d.project,d.party,d.service)
}
