import {compile,derived,formulaKey,operands} from '../../lib/work-formula.ts'
import {buyingLead} from '../../lib/team-roles.ts'
import {z} from 'zod'
import {departments} from '../../lib/team.ts'
import {builtins,chartKinds,customId,days,fieldTypes,groups,layouts,metrics,operators,palettes,ranges,realDay,sizes,
  type Library,type SavedView,type Settings} from '../../lib/work-views.ts'
import {fields} from '../work-cards.ts'
import {audit,conflict,forbidden,invalid,input,line,now,unavailable,sha,type Team} from './access.ts'

const version=z.number().int().min(0).max(2147483646)
const distinct=<T>(v:T[])=>new Set(v).size===v.length
const custom=z.string().refine(key=>key.startsWith('f:')&&z.uuid().safeParse(customId(key)).success)
const amount=z.union([custom,z.string().refine(k=>derived(k)&&z.uuid().safeParse(k.slice(7)).success)])
const field=z.union([z.enum(builtins),amount])
const group=z.union([z.enum(groups),custom])
const text=(n:number)=>z.string().trim().max(n).regex(/^[^\p{Cc}]*$/u)
const rule=z.object({key:field,op:z.enum(operators),value:text(512)}).strict()
const card=z.object({
  id:line(64),label:text(72),kind:z.enum(chartKinds),metric:z.union([z.enum(metrics),amount]),
  group:z.union([group,z.enum(['due','start','created','updated'])]),color:z.enum(palettes),rules:z.array(rule).max(8),
  calc:z.enum(['sum','mean','min','max']),size:z.union([z.literal(1),z.literal(2),z.literal(3)]),
  goal:z.number().min(0).max(1e12),
}).strict()
export const settings=z.object({
  formulas:z.array(z.object({id:z.uuid(),name:line(64),unit:text(12),expr:line(180),
    args:z.array(z.union([z.enum(operands),custom])).min(1).max(8)}).strict().refine(f=>!!compile(f.expr,f.args.length)))
    .max(12).refine(list=>distinct(list.map(f=>f.id))&&distinct(list.map(f=>f.name.toLowerCase()))).optional(),
  layout:z.enum(layouts),group,lane:group,sort:z.array(z.object({key:field,desc:z.boolean()}).strict()).max(5).refine(l=>distinct(l.map(v=>v.key))),
  rules:z.array(rule).max(16),logic:z.enum(['all','any']),columns:z.array(field).min(1).max(64).refine(v=>distinct(v)&&v.includes('title')),
  widths:z.record(field,z.number().int().min(72).max(620)),density:z.enum(sizes),hideDone:z.boolean(),showEmpty:z.boolean(),wrap:z.boolean(),
  range:z.enum(ranges),from:text(10),to:text(10),capacity:z.number().min(0.25).max(24),weekStart:z.union([z.literal(0),z.literal(1)]),
  zoom:z.enum(['day','week','month']),cards:z.array(card).max(24).refine(l=>distinct(l.map(v=>v.id))),
  colors:z.record(line(200),z.string().regex(/^#[A-Fa-f0-9]{6}$/)).refine(l=>Object.keys(l).length<=96),
  folded:z.array(text(240)).max(120),rollup:z.enum(['none','sum','mean','max','min']),wip:z.number().int().min(0).max(1000),
}).strict().refine(o=>o.range!=='custom'||realDay(o.from)&&realDay(o.to)&&days(o.from,o.to)>=0&&days(o.from,o.to)<=366)
  .refine(o=>o.lane==='none'||o.group!==o.lane)
  .refine(o=>JSON.stringify(o).length<=32000)
  .refine(o=>{
    const refs=[...o.columns,...Object.keys(o.widths),...o.rules.map(r=>r.key),...o.sort.map(s=>s.key),
      ...o.cards.flatMap(c=>[c.metric,...c.rules.map(r=>r.key)])]
    return refs.every(k=>!derived(k)||o.formulas?.some(f=>formulaKey(f.id)===k))
  })
const base={id:z.uuid(),revision:version}
const visibility=z.enum(['private','workspace',...departments])
const commands=z.discriminatedUnion('action',[
  z.object({action:z.literal('view'),...base,name:line(72),visibility,options:settings}).strict(),
  z.object({action:z.literal('archive'),...base,archived:z.boolean()}).strict(),
  z.object({action:z.literal('selection'),view:z.uuid().nullable(),pinned:z.array(z.uuid()).max(20).refine(distinct),revision:version}).strict(),
  z.object({action:z.literal('field'),...base,name:line(45),kind:z.enum(fieldTypes),unit:text(12),
    choices:z.array(line(40)).max(36).refine(v=>distinct(v.map(x=>x.toLowerCase()))),archived:z.boolean()}).strict(),
])
type Stored=Omit<SavedView,'options'|'mine'|'archived'>&{author:string;options:string;archived:number}
const seat=(t:Team)=>sha(JSON.stringify([t.key,t.actor.userId]))
const select=(t:Team)=>`(author=? OR (visibility<>'private' AND archived=0 AND ${t.full?'1':"visibility IN ('workspace',?)"}))`
const values=(t:Team)=>[seat(t),...t.full?[]:[t.department]]
// A saved dashboard never carries task rows or expands the current reader's scope.
export async function visibleViews(t:Team){
  return (await t.db.prepare("SELECT id,name,json_extract(options,'$.layout') AS layout FROM lg_work_views WHERE workspace_id=? AND archived=0 AND "+select(t)+" ORDER BY updated_at DESC,id")
    .bind(t.workspace,...values(t)).all<{id:string;name:string;layout:Settings['layout']}>()).results
}
async function library(t:Team):Promise<Library>{
  const {db,workspace}=t,author=seat(t)
  const [rows,chosen,defs]=await Promise.all([
    db.prepare('SELECT id,name,author,visibility,revision,options,archived FROM lg_work_views WHERE workspace_id=? AND '+select(t)+' ORDER BY updated_at DESC,id')
      .bind(workspace,...values(t)).all<Stored>(),
    db.prepare('SELECT view_id AS view,pinned,revision FROM lg_work_selection WHERE workspace_id=? AND member_id=?').bind(workspace,author)
      .first<{view:string|null;pinned:string;revision:number}>(),
    fields(db,workspace,t.full)
  ])
  const views=rows.results.map(({author:who,archived,options,...entry})=>({...entry,archived:!!archived,mine:who===author,options:JSON.parse(options) as Settings}))
  const live=new Set(views.filter(v=>!v.archived).map(v=>v.id))
  const pinned=chosen?(JSON.parse(chosen.pinned) as string[]).filter(x=>live.has(x)):[]
  return {views,fields:defs,selection:{view:chosen?.view&&live.has(chosen.view)?chosen.view:null,pinned,revision:chosen?.revision??0},
    full:t.full,department:t.department,manager:t.full||t.monitor||buyingLead(t.actor),me:t.key}
}
const write=async(t:Team,stmt:D1PreparedStatement,action:string,id:string,data:Record<string,unknown>={})=>{
  const [res]=await t.db.batch([stmt,audit(t,'work.'+action,id,data)])
  if(res.meta.changes!==1){await t.validate();throw conflict()}
}
export async function workViews(req:Request,t:Team){
  if(req.method==='GET')return library(t)
  const p=await input(req,commands)
  const {db,workspace:w,fence:f}=t,author=seat(t),time=now()
  if(p.action==='selection'){
    const list=[...new Set([...p.pinned,...p.view?[p.view]:[]])]
    await write(t,db.prepare(`INSERT INTO lg_work_selection(workspace_id,member_id,view_id,pinned,revision,updated_at)
      SELECT ?,?,?,?,?,? WHERE ${f.sql} AND (SELECT count(*) FROM lg_work_views WHERE workspace_id=? AND archived=0
        AND id IN (SELECT value FROM json_each(?)) AND ${select(t)})=?
        AND coalesce((SELECT revision FROM lg_work_selection WHERE workspace_id=? AND member_id=?),0)=?
      ON CONFLICT(workspace_id,member_id) DO UPDATE SET view_id=excluded.view_id,pinned=excluded.pinned,
        revision=excluded.revision,updated_at=excluded.updated_at`)
      .bind(w,author,p.view,JSON.stringify(p.pinned),p.revision+1,time,...f.values,w,JSON.stringify(list),...values(t),list.length,w,author,p.revision),p.action,t.key)
  }else if(p.action==='field'){
    if(!t.full)throw forbidden()
    if(p.kind==='choice'?!p.choices.length:!!p.choices.length)throw invalid()
    if(p.kind==='money'&&!/^[A-Z]{3,5}$/.test(p.unit)||!['money','number'].includes(p.kind)&&p.unit)throw invalid()
    const before=(await fields(db,w,true)).find(x=>x.id===p.id)
    if(before&&(before.kind!==p.kind||p.kind==='money'&&before.unit!==p.unit||before.choices.some(v=>!p.choices.includes(v))))throw invalid()
    if(!p.revision&&p.archived)throw invalid()
    await write(t,db.prepare(`INSERT INTO lg_work_fields(workspace_id,id,author,revision,updated_at,name,kind,choices,unit,archived)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${f.sql} AND coalesce((SELECT revision FROM lg_work_fields WHERE workspace_id=? AND id=?),0)=?
      AND NOT EXISTS(SELECT 1 FROM lg_work_fields WHERE workspace_id=? AND id<>? AND lower(name)=lower(?) AND archived=0)
      AND (? OR (SELECT count(*) FROM lg_work_fields WHERE workspace_id=? AND archived=0 AND id<>?)<48)
      ON CONFLICT(workspace_id,id) DO UPDATE SET name=excluded.name,revision=excluded.revision,updated_at=excluded.updated_at,
        choices=excluded.choices,unit=excluded.unit,archived=excluded.archived`)
      .bind(w,p.id,author,p.revision+1,time,p.name,p.kind,JSON.stringify(p.choices),p.unit,Number(p.archived),...f.values,w,p.id,p.revision,
        w,p.id,p.name,Number(p.archived),w,p.id),p.action,p.id,{kind:p.kind,revision:p.revision+1})
  }else{
    const own='(author=? OR (visibility<>\'private\' AND ?=1))'
    const ownerArgs=[author,Number(t.full)]
    if(p.action==='archive'){
      await write(t,db.prepare(`UPDATE lg_work_views SET archived=?,updated_at=?,revision=revision+1 WHERE workspace_id=? AND id=? AND revision=?
        AND ${own} AND ${f.sql}`).bind(Number(p.archived),time,w,p.id,p.revision,...ownerArgs,...f.values),p.action,p.id,{archived:p.archived})
    }else{
      if(!t.full&&p.visibility!=='private'&&p.visibility!==t.department)throw forbidden()
      const user=await db.prepare('SELECT author,visibility FROM lg_work_views WHERE workspace_id=? AND id=? AND '+own)
        .bind(w,p.id,...ownerArgs).first<{author:string;visibility:string}>()
      if(p.revision&&(!user||user.author!==author&&user.visibility!==p.visibility))throw unavailable()
      const stmt=db.prepare(`INSERT INTO lg_work_views(workspace_id,id,author,revision,updated_at,name,visibility,options)
        SELECT ?,?,?,?,?,?,?,? WHERE ${f.sql} AND (SELECT count(*) FROM lg_work_views WHERE workspace_id=? AND author=? AND archived=0 AND id<>?)<80
        AND ((?=0 AND NOT EXISTS(SELECT 1 FROM lg_work_views WHERE workspace_id=? AND id=?))
          OR EXISTS(SELECT 1 FROM lg_work_views WHERE workspace_id=? AND id=? AND revision=? AND archived=0 AND ${own}))
        ON CONFLICT(workspace_id,id) DO UPDATE SET name=excluded.name,visibility=excluded.visibility,revision=excluded.revision,
          options=excluded.options,updated_at=excluded.updated_at`)
        .bind(w,p.id,author,p.revision+1,time,p.name,p.visibility,JSON.stringify(p.options),...f.values,w,author,p.id,
          p.revision,w,p.id,w,p.id,p.revision,...ownerArgs)
      await write(t,stmt,p.action,p.id,{visibility:p.visibility,revision:p.revision+1})
    }
  }
  return library(t)
}
