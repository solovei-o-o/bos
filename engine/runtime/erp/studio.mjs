import {available,current,one,digest,uid,validates} from '../rooms/base.mjs'
import {staffing} from './staffing.mjs'
import {money,validCurrency} from '../finance/common.mjs'
import {check,permit,strict,fields,optional,text,isId,whole,time,log,graph,memberId,organization,roleSet,
  roster,own,enabled,identity} from './policy.mjs'

const readIds=(ids,valid,max=80)=>{
  check(Array.isArray(ids)&&ids.length<=max&&new Set(ids).size===ids.length&&ids.every(valid))
}
const checkNode=(entry)=>{
  check(graph.stepId(entry.id))
  text(entry.title,84)
  whole(entry.x,0,32000);whole(entry.y,0,32000)
}
export function validateBlueprint(body){
  const organization=body?.cycle==='organization'
  fields(body,organization?['schema','cycle','title','summary','roles']:['schema','cycle','title','summary','start','steps'])
  check(body.schema===1)
  text(body.title,96);optional(body.summary,500)
  if(organization){
    check(Array.isArray(body.roles)&&body.roles.length<=64)
    for(const node of body.roles){
      fields(node,['id','title','x','y','parent','unit','inherits','grants','members'])
      checkNode(node)
      for(const field of ['inherits','parent'])check(!node[field]&&node[field]===''||graph.stepId(node[field]))
      check(node.unit===''||isId(node.unit))
      readIds(node.members,memberId,500)
      readIds(node.grants,v=>one(v,graph.duties))
    }
    readIds(body.roles.map(n=>n.id),graph.stepId)
    return 'organization'
  }
  check(one(body.cycle,graph.cycles)&&(body.start===''||graph.stepId(body.start)))
  check(Array.isArray(body.steps)&&body.steps.length<=64)
  for(const s of body.steps){
    fields(s,['id','title','x','y','op','note','role','next','otherwise','threshold','minutes','rate'])
    checkNode(s)
    optional(s.note,320)
    check(typeof s.op==='string'&&Object.hasOwn(graph.handles,s.op))
    for(const name of ['role','next','otherwise'])check(s[name]===''||graph.stepId(s[name]))
    money(s.threshold,0);whole(s.minutes,0,525600);whole(s.rate,0,10000)
  }
  readIds(body.steps.map(n=>n.id),graph.stepId)
  return body.cycle
}
export function design(ctx,id){
  check(isId(id))
  return available(ctx.db.prepare('SELECT * FROM bos_erp_designs WHERE id=? AND workspace=?').get(id,ctx.workspace))
}
export function version(ctx,row,n){
  whole(n,1)
  const data=available(ctx.db.prepare('SELECT body FROM bos_erp_versions WHERE design=? AND version=?').get(row.id,n))
  return JSON.parse(data.body)
}
function viewable(ctx,row,n){
  if(row.kind==='organization')permit(ctx.owner)
  if(ctx.personal)permit(own(ctx,row))
  permit(!!n&&(ctx.rights.canDesign&&(own(ctx,row)||ctx.owner&&row.submitted===n)||row.live===n))
}
function dependency(ctx,row){
  const {db,workspace:w}=ctx
  // Force another rehearsal if responsibilities, IAM or units have changed.
  const units=db.prepare("SELECT id,state FROM bos_erp_master WHERE workspace=? AND kind='unit' ORDER BY id").all(w)
  const seats=db.prepare('SELECT id,user_id,app_role,status FROM lg_members WHERE workspace_id=? ORDER BY id').all(w)
  const definition=version(ctx,row,row.head)
  const org=row.kind==='organization'
  const people=staffing(ctx,org?definition:ctx.rights.org.body)
  const roles=org?definition.roles.map(r=>r.id):definition.steps.map(s=>s.role).filter(Boolean)
  return digest(JSON.stringify([org?null:ctx.rights.org.version,units,seats,people.stamp(roles)]))
}
export function verifyRoles(ctx,def){
  if(def.steps.some(s=>s.role))
    check(!staffing(ctx).check(def,ctx.key).length,409,'role_unavailable')
}
function simulate(ctx,row,input){
  const spec=version(ctx,row,row.head)
  if(row.kind==='organization'){
    fields(input,[])
    const people=staffing(ctx,spec),report=people.report
    // An edition may not strand a live process, including the version
    // of a run that began before the latest publication.
    const live=ctx.db.prepare(`SELECT v.body FROM bos_erp_versions v JOIN (
      SELECT id design,live version FROM bos_erp_designs WHERE workspace=? AND kind!='organization' AND live IS NOT NULL
      UNION SELECT design,version FROM bos_erp_runs WHERE workspace=? AND state IN ('active','paused')) versions
      ON versions.design=v.design AND versions.version=v.version`).all(ctx.workspace,ctx.workspace)
    for(const item of live){
      const def=JSON.parse(item.body)
      for(const issue of people.check(def)){
        const role=def.steps.find(x=>x.id===issue.step).role
        if(!report.issues.some(x=>x.code==='orphan'&&x.role===role))report.issues.push({code:'orphan',role})
      }
    }
    return {...report,state:report.issues.length?'conflict':'completed'}
  }
  check(validates(input,['amount','currency','volume','decline','seats']))
  money(input.amount,0);validCurrency(input.currency);whole(input.volume,1,1000000000)
  check(input.decline===''||spec.steps.some(s=>s.id===input.decline&&graph.approvals.includes(s.op)))
  if(input.seats!==undefined){
    check(validates(input.seats,spec.steps.map(s=>s.id)))
    for(const v of Object.values(input.seats))check(graph.stepId(v))
  }
  const trial=graph.simulate(spec,input,roleSet(ctx))
  const issues=spec.steps.some(s=>s.role)?staffing(ctx).check(spec):[]
  if(issues.length){trial.issues.push(...issues);trial.state='invalid'}
  return trial
}
export function list(ctx,canStart){
  const {db,workspace:w}=ctx
  const studio=ctx.rights.canDesign
  const rows=db.prepare(`SELECT d.*,v.body,p.body published,p.at publishedAt FROM bos_erp_designs d LEFT JOIN bos_erp_versions p ON p.design=d.id AND p.version=d.live JOIN bos_erp_versions v ON v.design=d.id
    AND v.version=CASE WHEN d.identity=? AND ? THEN d.head WHEN ? AND d.submitted IS NOT NULL THEN d.submitted ELSE d.live END
    WHERE d.workspace=? AND d.archived=0 AND (d.kind!='organization' OR ?)
    ORDER BY d.updated DESC,d.id`).all(identity(ctx),+studio,+(studio&&ctx.owner),w,+(studio&&ctx.owner))
  return rows.filter(r=>!ctx.personal||own(ctx,r)).map(({body,published,publishedAt,...row})=>{
    const mine=own(ctx,row),draft=studio&&mine,submitted=studio&&ctx.owner?row.submitted:null
    const v=draft?row.head:submitted??row.live
    const item=JSON.parse(body),live=published&&JSON.parse(published)
    return {id:row.id,title:item.title,kind:row.kind,version:v,rev:row.rev,mine,live:row.live,
      submitted:mine?row.submitted:submitted,updated:draft||submitted?row.updated:publishedAt,
      liveTitle:live?.title??null,canStart:!!live&&canStart(ctx,live),count:(item.steps??item.roles).length}
  })
}
export function readDesign(ctx,id,n){
  enabled(ctx,'processStudio')
  const row=design(ctx,id),mine=ctx.rights.canDesign&&own(ctx,row),v=n||(mine?row.head:ctx.owner&&row.submitted||row.live)
  viewable(ctx,row,v)
  const body=version(ctx,row,v)
  const versions=mine?ctx.db.prepare('SELECT version,at FROM bos_erp_versions WHERE design=? ORDER BY version DESC LIMIT 200').all(id):[]
  const shared=mine||ctx.owner&&row.submitted===v
  const trials=shared?ctx.db.prepare(`SELECT seq,at,result,request,dependency FROM bos_erp_tests
    WHERE design=? AND version=? ORDER BY seq DESC LIMIT 12`).all(id,v):[]
  const notes=shared?ctx.db.prepare(`SELECT version,kind,member,text,at FROM bos_erp_notes
    WHERE design=? AND (? OR version=?) ORDER BY seq DESC LIMIT 100`).all(id,+mine,v).reverse():[]
  const dep=trials.length?dependency(ctx,row):''
  return {id,version:v,revision:row.rev,live:row.live,submitted:shared?row.submitted:null,mine,body,versions,notes,
    tests:trials.map(t=>({at:t.at,id:t.seq,current:t.dependency===dep,input:JSON.parse(t.request),result:JSON.parse(t.result)}))}
}
export function save(ctx,b){
  strict(b,['id','revision','body'])
  const kind=validateBlueprint(b.body)
  if(kind==='organization')permit(ctx.owner)
  const {db,workspace:w}=ctx,at=time(),id=b.id??uid()
  check(b.id===null||isId(b.id))
  const row=b.id===null?null:design(ctx,id)
  if(row)permit(own(ctx,row)&&!row.archived&&kind===row.kind)
  current(whole(b.revision)===(row?.rev??0))
  const head=(row?.head??0)+1,rev=b.revision+1
  const raw=JSON.stringify(b.body)
  check(Buffer.byteLength(raw)<=96000,413,'diagram_size')
  if(!row){
    check(db.prepare('SELECT count(*) n FROM bos_erp_designs WHERE workspace=? AND archived=0').get(w).n<512,409,'design_limit')
    db.prepare(`INSERT INTO bos_erp_designs(id,workspace,author,identity,kind,head,rev,updated)
      VALUES(?,?,?,?,?,1,1,?)`).run(id,w,ctx.key,identity(ctx),kind,at)
  }else{
    current(db.prepare(`UPDATE bos_erp_designs SET head=?,rev=?,submitted=NULL,updated=?
      WHERE id=? AND rev=?`).run(head,rev,at,id,row.rev).changes===1)
  }
  db.prepare('INSERT INTO bos_erp_versions VALUES(?,?,?,?,?,?)').run(id,head,raw,digest(raw),ctx.key,at)
  log(ctx,'studio.save',id,rev,{head})
  return {ok:true,id,revision:rev,seq:head}
}

export function prepareTrial(ctx,b){
  strict(b,['id','revision','input'])
  const row=design(ctx,b.id)
  permit(own(ctx,row)||ctx.owner&&row.submitted===row.head)
  current(!row.archived&&row.rev===b.revision)
  return {row,spec:version(ctx,row,row.head),roles:[...roleSet(ctx)],dependency:dependency(ctx,row),result:simulate(ctx,row,b.input)}
}
export function change(ctx,b){
  enabled(ctx,'processStudio')
  if(b.action==='save')return save(ctx,b)
  const {db}=ctx,row=design(ctx,b.id),id=row.id,mine=own(ctx,row),v=row.head,now=time()
  permit(mine||ctx.owner&&(row.submitted===v||b.action==='withdraw'&&row.live!==null))
  current(!row.archived&&row.rev===b.revision)
  if(b.action==='note'){
    strict(b,['id','revision','text'])
    const note=text(b.text,700)
    db.prepare('INSERT INTO bos_erp_notes(design,version,kind,member,text,at) VALUES(?,?,?,?,?,?)')
      .run(id,v,'note',ctx.key,note,now)
    log(ctx,'studio.note',id,v)
    return {ok:true,id,revision:row.rev}
  }
  if(b.action==='simulate'){
    const {result,dependency:dep}=prepareTrial(ctx,b)
    if(ctx.computed){
      current(ctx.computed.dependency===dep&&ctx.computed.version===v)
      // Compare only the pure graph. Live-role restrictions are rechecked
      // here, with authoritative IAM data that workers never receive.
      check(JSON.stringify(ctx.computed.result)===JSON.stringify(ctx.computed.expected),409,'simulation_drift')
    }
    const info=db.prepare(`INSERT INTO bos_erp_tests(design,version,dependency,request,result,outcome,author,at)
      VALUES(?,?,?,?,?,?,?,?)`).run(id,v,dep,JSON.stringify(b.input),JSON.stringify(result),result.state,ctx.key,now)
    log(ctx,'studio.test',id,v,{state:result.state})
    return {ok:true,id,revision:row.rev,seq:info.lastInsertRowid,state:result.state}
  }
  strict(b,['id','revision'])
  const revision=row.rev+1
  let {submitted,live,archived}=row
  if(b.action==='archive'){
    permit(mine)
    check(!live&&!submitted,409,'in_use')
    archived=1
  }else if(b.action==='withdraw'){
    if(!submitted){
      permit(ctx.owner);current(!!live)
      check(row.kind!=='organization',409,'in_use')
      live=null
    }
    submitted=null
  }else if(b.action==='return'){
    permit(ctx.owner);current(!!submitted)
    submitted=null
  }else{
    check(one(b.action,['submit','publish']))
    const publish=b.action==='publish'
    if(publish)permit(ctx.owner)
    else permit(mine&&!ctx.owner)
    current(live!==v&&(publish||submitted!==v))
    const trial=db.prepare(`SELECT dependency,request FROM bos_erp_tests WHERE design=? AND version=?
      AND outcome='completed' ORDER BY seq DESC LIMIT 1`).get(id,v)
    check(trial&&trial.dependency===dependency(ctx,row)&&simulate(ctx,row,JSON.parse(trial.request)).state==='completed',
      409,'rehearsal_required')
    if(publish){
      if(row.kind==='organization'){
        const currentOrg=organization(ctx)
        check(!currentOrg.id||currentOrg.id===id,409,'org_exists')
      }
      live=v;submitted=null
    }else submitted=v
  }
  current(db.prepare('UPDATE bos_erp_designs SET submitted=?,live=?,archived=?,rev=?,updated=? WHERE id=? AND rev=?')
    .run(submitted,live,archived,revision,now,id,row.rev).changes===1)
  log(ctx,'studio.'+b.action,id,revision,{version:v,live})
  return {ok:true,id,revision}
}

export function prepareJob(ctx,b){
  const {row,spec,dependency}=prepareTrial(ctx,b)
  const version=row.head,roles=[...roleSet(ctx)]
  if(spec.cycle==='organization'){
    // Replace names and membership IDs with opaque synthetic labels. The
    // worker receives the topology necessary to evaluate union/SoD only.
    const seats=roster(ctx).map((s,i)=>({id:s.id,role:s.role,name:'s'+i}))
    const units=ctx.db.prepare("SELECT id FROM bos_erp_master WHERE workspace=? AND kind='unit' AND state='active'").all(ctx.workspace).map(u=>u.id)
    const roleLabels=new Map(),seatMap=new Map()
    const mask=k=>{if(!seatMap.has(k))seatMap.set(k,'p'+seatMap.size);return seatMap.get(k)}
    const blueprint={...spec,title:'simulation',summary:'',roles:spec.roles.map(r=>{
      const key=r.title.normalize('NFKC').toLowerCase().trim()
      if(!roleLabels.has(key))roleLabels.set(key,'r'+roleLabels.size)
      return {...r,title:roleLabels.get(key),members:r.members.map(mask)}
    })}
    const publicSeats=seats.map(s=>({...s,id:mask(s.id)}))
    return {version,dependency,payload:{spec:blueprint,seats:publicSeats,units}}
  }
  const compact={...spec,title:'simulation',summary:'',steps:spec.steps.map(step=>({...step,title:'step',note:''}))}
  return {version,dependency,payload:{spec:compact,input:b.input,roles}}
}
