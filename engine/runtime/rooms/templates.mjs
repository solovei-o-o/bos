import {uid,time,isId,single,paragraph,validates,requireThat,available,permit,current,rate,stamp} from './base.mjs'
import {publicSettings} from './reception.mjs'

// Literal text replacement only. User-authored values are never executed,
// parsed as HTML, or interpreted as a second round of field substitutions.
const inputs=['date','reference','due','result']
const names=['company','client','agent','subject',...inputs]
const marker=/\{\{([a-z]+)\}\}/gu
const braces=/[{}]{2}/u
function tokens(title,body){
  const all=[]
  for(const text of [title,body]){
    const plain=text.replace(marker,(_m,name)=>{all.push(name);return ''})
    requireThat(!braces.test(plain)&&all.length<=32&&all.every(name=>names.includes(name)),422,'template_fields')
  }
  return [...new Set(all)]
}
const day=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
  new Date(s).toISOString().slice(0,10)===s
const access="workspace=? AND (scope='staff' OR (scope='mine' AND author=?))"
function load(ctx,id){
  requireThat(isId(id))
  const row=available(ctx.db.prepare('SELECT id,scope,revision,title,body,updated FROM bos_doc_templates WHERE id=? AND '+access)
    .get(id,ctx.workspace,ctx.person))
  return {...row,editable:row.scope==='mine'||ctx.staff.appRole==='owner',fields:tokens(row.title,row.body).filter(n=>inputs.includes(n))}
}
export function templateView(ctx,b){
  permit(ctx.staff)
  rate(ctx,'templates.read',150)
  if(b.action==='templates'){
    const items=ctx.db.prepare('SELECT id,scope,revision,title,updated FROM bos_doc_templates WHERE '+access+' ORDER BY updated DESC,id')
      .all(ctx.workspace,ctx.person)
    return {items,publish:ctx.staff.appRole==='owner'&&!ctx.staff.mobileGrant}
  }
  const row=load(ctx,b.id)
  if(b.action==='getTemplate')return {...row,editable:row.editable&&!ctx.staff.mobileGrant}
  current(row.revision===b.revision)
  const extra=b.fields
  requireThat(validates(extra,row.fields))
  for(const key of row.fields){
    const val=extra[key]
    requireThat((key==='date'||key==='due'?day(val):
      key==='result'?paragraph(val,1600):single(val,74))&&!braces.test(val),422,'template_fields')
  }
  const values={company:publicSettings(ctx,true).company,agent:ctx.label,client:ctx.room.name,subject:ctx.room.title,...extra}
  const fill=t=>t.replace(marker,(_marker,name)=>values[name])
  const title=fill(row.title),body=fill(row.body)
  requireThat(single(title,142)&&paragraph(body,24000,8),422,'template_length')
  return {title,body}
}
export function templateChange(ctx,b){
  const {db,staff,person,workspace}=ctx
  permit(staff&&!staff.mobileGrant)
  rate(ctx,'templates.write',35)
  const fresh=b.action==='saveTemplate'&&b.id===undefined
  const row=fresh?undefined:load(ctx,b.id)
  if(row){permit(row.editable);current(row.revision===b.revision)}
  if(b.action==='retireTemplate'){
    requireThat(b.confirm===true)
    current(db.prepare('DELETE FROM bos_doc_templates WHERE workspace=? AND id=? AND revision=?')
      .run(workspace,row.id,row.revision).changes===1)
    stamp(db,staff,'template.retire')
    return {id:row.id,ok:true}
  }
  const {scope,title,body}=b
  requireThat(scope==='staff'||scope==='mine')
  if(scope==='staff'){
    permit(staff.appRole==='owner')
    requireThat(b.acknowledge===true)
  }
  requireThat(single(title,142)&&paragraph(body,12000,8))
  tokens(title,body)
  const id=row?.id??uid(),revision=(row?.revision??0)+1
  if(fresh){
    current(b.revision===0)
    const used=db.prepare("SELECT count(*) n FROM bos_doc_templates WHERE workspace=? AND scope=? AND (scope='staff' OR author=?)")
      .get(workspace,scope,person)
    requireThat(used.n<36,409,'template_limit')
    db.prepare('INSERT INTO bos_doc_templates(id,workspace,author,scope,revision,title,body,updated) VALUES(?,?,?,?,?,?,?,?)')
      .run(id,workspace,person,scope,revision,title,body,time())
  }else{
    // A per-seat layout cannot become shared as an accidental side effect of editing.
    requireThat(row.scope===scope)
    current(db.prepare('UPDATE bos_doc_templates SET title=?,body=?,revision=?,updated=? WHERE workspace=? AND id=? AND revision=?')
      .run(title,body,revision,time(),workspace,id,row.revision).changes===1)
  }
  stamp(db,staff,scope==='staff'?'template.publish':'template.save')
  return {id,revision}
}
