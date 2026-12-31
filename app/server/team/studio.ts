import {z} from 'zod'
import {crmProjects} from '../../lib/team-roles.ts'
import {collections,projectFor} from '../../lib/funnel-templates.ts'
import type {GarageVariant} from '../../lib/garage-campaigns.ts'
import {changeSet,compose,fields,fixedFields,formats,isVariant,looks,photos,sampleForm,studioVersion,template,
  demoId,testForm,validDesign,type Design,type Market} from '../../lib/studio.ts'
import {audit,body,conflict,forbidden,input,invalid,now,parse,sha,unavailable,type Team} from './access.ts'
import {who} from './astra.ts'
import {advertisingChannels} from './navigation.ts'
import {buyingProjects,grantedSources} from './outcomes.ts'

const clean=(max:number)=>z.string().trim().min(1).max(max).regex(/^[^\p{Cc}<>\u202a-\u202e\u2066-\u2069]+$/u)
const market=z.enum(['garage','adu'])
const design=z.object({
  brand:clean(45),headline:clean(95),intro:clean(320),cta:clean(50),thanks:clean(150),look:z.enum(looks),
  format:z.enum(formats),image:z.enum(photos),fields:z.array(z.enum(fields)).min(fixedFields.length).max(fields.length),
}).strict()
const page=z.object({id:z.guid(),revision:z.number().int().positive()}).strict()
const here={id:z.guid(),revision:z.number().int().positive(),nonce:z.guid()}
const brief=body(900),nonce=z.guid()
const change=z.discriminatedUnion('action',[
  z.object({action:z.literal('build'),source:z.custom<GarageVariant>(isVariant),page:page.optional(),brief,nonce}).strict(),
  z.object({...here,action:z.literal('revise'),brief}).strict(),
  z.object({...here,action:z.literal('edit'),design}).strict(),
  z.object({...here,action:z.literal('clone'),brief}).strict(),
  z.object({...here,action:z.literal('restore'),from:z.number().int().positive()}).strict(),
  z.object({...here,action:z.literal('test'),cid:z.string().max(40)}).strict(),
  z.object({...here,action:z.literal('submit')}).strict(),
  z.object({...here,action:z.literal('check')}).strict(),
  z.object({...here,action:z.literal('return'),note:body(480)}).strict(),
])
const get=z.object({
  id:z.guid().optional(),revision:z.coerce.number().int().positive().optional(),project:market.optional(),
  page:z.coerce.number().int().positive().max(500).default(1),
}).strict()
type Change=z.infer<typeof change>
type Status='draft'|'tested'|'review'|'checked'|'returned'
type Document={source:GarageVariant;spec:Design;seed:Design;brief:string;page?:z.infer<typeof page>;from?:{id:string;revision:number}}
type Row={id:string;revision:number;author:string;version:string;project:string;stage:Status;kind:Change['action']
  signature:string;at:string;note:string;data:string;title:string}
const rowFields='draft_id AS id,revision,author,version,project_id AS project,stage,kind,signature,created_at AS at,note,document_json AS data,title'
const idFor=(p:Market)=>crmProjects[p]
const newest=' AND revision=(SELECT MAX(v.revision) FROM lg_astra_studio v WHERE v.workspace_id=a.workspace_id AND v.draft_id=a.draft_id)'
const keyOf=(row:Pick<Row,'project'>):Market=>row.project===crmProjects.adu?'adu':'garage'
const parseDocument=(row:Row)=>JSON.parse(row.data) as Document
type Access=Awaited<ReturnType<typeof grants>>
async function grants(t:Team){
  if(!t.buyer)throw forbidden()
  const [ids,channels]=await Promise.all([buyingProjects(t),advertisingChannels(t)])
  const projects=(['garage','adu'] as const).filter(k=>ids.includes(idFor(k)))
  if(!projects.length)throw forbidden()
  const sources=collections.filter(c=>projects.includes(c.offer)).flatMap(c=>c.funnels)
    .map(f=>f.variant).filter(v=>v!=='consultation'||channels.includes('google'))
  return {projects,sources,identity:who(t),owner:t.owner,full:t.full,canPublish:false as const}
}
function summary(row:Row,a:Access){
  return {id:row.id,title:row.title,at:row.at,revision:row.revision,stage:row.stage,kind:row.kind,
    business:keyOf(row),mine:row.author===a.identity,signature:row.signature.slice(0,12)}
}
function scope(a:Access){
  const sql=' AND project_id IN (SELECT value FROM json_each(?)) AND json_extract(document_json,\'$.source\') IN (SELECT value FROM json_each(?))'
  // Website source copy must never travel from an administrator to a buyer.
  return {sql:sql+(a.full?'':' AND author=? AND json_extract(document_json,\'$.page\') IS NULL'),
    values:[JSON.stringify(a.projects.map(idFor)),JSON.stringify(a.sources),...a.full?[]:[a.identity]]}
}
async function revision(t:Team,a:Access,id:string,number?:number){
  const filter=scope(a)
  const row=await t.db.prepare('SELECT '+rowFields+' FROM lg_astra_studio a WHERE workspace_id=? AND draft_id=?'+filter.sql+
    (number?' AND revision=?':newest)).bind(t.workspace,id,...filter.values,...number?[number]:[]).first<Row>()
  if(!row||!a.projects.includes(keyOf(row)))throw unavailable()
  return row
}
async function pageSource(t:Team,project:Market,id:string){
  if(!t.full)throw forbidden()
  return t.db.prepare(`SELECT id,revision,slug,draft FROM lg_core_pages
    WHERE workspace_id=? AND project_id=? AND id=?`).bind(t.workspace,idFor(project),id)
    .first<{id:string;revision:number;slug:string;draft:string}>()
}
function signature(doc:Document,version=studioVersion){
  // Human comments and queue transitions do not change the build identity.
  return sha(JSON.stringify([version,doc.source,doc.page??null,doc.seed,doc.spec]))
}
export function checks(doc:Document,version:string,hash:string,changed:boolean){
  const project=projectFor(doc.source),spec=doc.spec
  const cid=demoId(hash)
  const good=sampleForm(spec,project,cid)
  const run=(s:typeof good)=>testForm(spec,project,s)
  return {
    version:version===studioVersion&&!changed&&hash===signature(doc,version),
    routing:validDesign(spec,project)&&isVariant(doc.source)&&!!idFor(project),
    attribution:run(good)&&!run({...good,cid:''})&&!run({...good,cid:'production'}),
    contact:!run({...good,fields:{...good.fields,phone:'0'}})&&!run({...good,fields:{...good.fields,zip:'--'}}),
    consent:!run({...good,consent:false}),isolation:cid.startsWith('ym-preview-'),
  }
}
async function validateBuild(t:Team,doc:Document,row:Row){
  const page=doc.page&&await pageSource(t,projectFor(doc.source),doc.page.id)
  return checks(doc,row.version,row.signature,!!doc.page&&page?.revision!==doc.page.revision)
}
async function detail(t:Team,a:Access,row:Row){
  const doc=parseDocument(row)
  const history=await t.db.prepare(`SELECT draft_id AS id,revision,author,project_id AS project,stage,kind,signature,
    created_at AS at,title FROM lg_astra_studio WHERE workspace_id=? AND draft_id=? ORDER BY revision DESC LIMIT 50`)
    .bind(t.workspace,row.id).all<Row>()
  const list=history.results.map(r=>summary(r,a))
  const check=await validateBuild(t,doc,row)
  return {...summary(row,a),...doc,version:row.version,history:list,latest:list[0].revision,comment:row.note,
    changes:changeSet(doc.seed,doc.spec),checks:check,ready:Object.values(check).every(Boolean),cid:demoId(row.signature),
    canPublish:false as const}
}
export type StudioDetail=Awaited<ReturnType<typeof detail>>
async function index(t:Team,a:Access,page:number,project?:Market){
  if(project&&!a.projects.includes(project))throw forbidden()
  const filter=scope(a)
  const rows=await t.db.prepare(`SELECT draft_id AS id,revision,author,project_id AS project,stage,kind,signature,
    created_at AS at,title FROM lg_astra_studio a WHERE workspace_id=?`+filter.sql+newest+(project?' AND project_id=?':'')+
    " ORDER BY stage='review' DESC,created_at DESC,draft_id LIMIT 21 OFFSET ?")
    .bind(t.workspace,...filter.values,...project?[idFor(project)]:[],(page-1)*20).all<Row>()
  const pages=t.full?(await t.db.prepare(`SELECT id,revision,slug,project_id AS project FROM lg_core_pages
    WHERE workspace_id=? AND project_id IN (SELECT value FROM json_each(?)) ORDER BY updated_at DESC LIMIT 80`)
    .bind(t.workspace,JSON.stringify(a.projects.map(idFor))).all<{id:string;revision:number;slug:string;project:string}>()).results:[]
  return {rows:rows.results.slice(0,20).map(r=>summary(r,a)),page,more:rows.results.length>20,projects:a.projects,sources:a.sources,
    owner:t.owner,full:t.full,pages:pages.map(({id,revision,slug,project})=>({id,revision,slug,business:keyOf({project})})),
    version:studioVersion,canPublish:false as const}
}
export type StudioIndex=Awaited<ReturnType<typeof index>>
async function sourceGate(t:Team,doc:Document){
  const args:(number|string|null)[]=[]
  const filters=[t.fence.sql]
  args.push(...t.fence.values)
  const project=idFor(projectFor(doc.source))
  if(!t.full){
    const {sources}=await grantedSources(t)
    filters.push('EXISTS (SELECT 1 FROM ('+sources.sql+') WHERE projectId=?)')
    args.push(...sources.values,project)
    if(doc.source==='consultation'){
      filters.push("EXISTS (SELECT 1 FROM lg_buyer_channel_members WHERE workspace_id=? AND member_id=? AND channel_id='google')")
      args.push(t.workspace,t.key)
    }
  }
  if(doc.page){
    filters.push('EXISTS (SELECT 1 FROM lg_core_pages WHERE workspace_id=? AND project_id=? AND id=? AND revision=?)')
    args.push(t.workspace,project,doc.page.id,doc.page.revision)
  }
  return {sql:filters.map(x=>'('+x+')').join(' AND '),args}
}
async function first(t:Team,a:Access,c:Extract<Change,{action:'build'}>):Promise<Document>{
  if(!a.sources.includes(c.source))throw forbidden()
  const seed=template(c.source)
  if(c.page){
    const entry=await pageSource(t,projectFor(c.source),c.page.id)
    if(!entry)throw unavailable()
    if(entry.revision!==c.page.revision)throw conflict()
    const copy=JSON.parse(entry.draft)
    const excerpt=(s:string,n:number)=>s.replace(/[\p{Cc}<>]+/gu,' ').trim().slice(0,n)
    seed.headline=excerpt(copy.title,95)||seed.headline
    seed.intro=excerpt(copy.body,320)||seed.intro
  }
  return {source:c.source,brief:c.brief,page:c.page,seed,spec:compose(c.source,c.brief,seed)}
}
async function write(t:Team,a:Access,c:Change){
  const checksum=sha(JSON.stringify(c))
  const replay=async()=>{
    const found=await t.db.prepare('SELECT draft_id AS id,checksum FROM lg_astra_studio WHERE workspace_id=? AND editor=? AND nonce=?')
      .bind(t.workspace,a.identity,c.nonce).first<{id:string;checksum:string}>()
    if(!found)return
    if(found.checksum!==checksum)throw conflict()
    return detail(t,a,await revision(t,a,found.id))
  }
  const old=await replay()
  if(old)return old
  let id:string=crypto.randomUUID(),prior=0,author=a.identity,stage:Status='draft',note='',doc:Document
  if(c.action==='build')doc=await first(t,a,c)
  else{
    const head=await revision(t,a,c.id)
    if(c.revision!==head.revision)throw conflict()
    const last=parseDocument(head)
    doc=last
    if(c.action==='clone'){
      doc={...last,brief:c.brief,seed:last.spec,spec:compose(last.source,c.brief,last.spec),from:{id:c.id,revision:c.revision}}
    }else{
      prior=head.revision;id=c.id;author=head.author
      const reviewer=c.action==='return'||c.action==='check'
      if(reviewer?!t.owner:author!==a.identity&&!t.full)throw forbidden()
      if(reviewer!==(head.stage==='review'))throw conflict()
      if(c.action!=='return'&&c.action!=='restore'&&!Object.values(await validateBuild(t,last,head)).every(Boolean))throw conflict()
      switch(c.action){
        case 'edit':doc={...last,spec:c.design};break
        case 'revise':doc={...last,brief:c.brief,spec:compose(last.source,c.brief,last.spec)};break
        case 'restore':{
          if(c.from>=prior)throw invalid()
          const saved=await revision(t,a,c.id,c.from)
          const earlier=parseDocument(saved)
          doc={...last,spec:earlier.spec,brief:earlier.brief}
          break
        }
        case 'test':
          if(c.cid!==demoId(head.signature)||head.stage==='checked')throw invalid()
          stage='tested';break
        case 'submit':
          if(head.stage!=='tested')throw conflict()
          stage='review';break
        case 'return':stage='returned';note=c.note;break
        case 'check':stage='checked';break
      }
    }
  }
  const project=projectFor(doc.source)
  if(!a.sources.includes(doc.source)||!validDesign(doc.spec,project))throw invalid()
  parse(design,doc.spec)
  const gate=await sourceGate(t,c.action==='return'?{...doc,page:undefined}:doc)
  const signatureId=signature(doc),next=prior+1
  const result=await t.db.batch([t.db.prepare(`INSERT INTO lg_astra_studio
    (workspace_id,draft_id,revision,version,project_id,author,editor,title,kind,stage,document_json,note,signature,nonce,checksum,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE `+gate.sql+
    ' AND COALESCE((SELECT MAX(revision) FROM lg_astra_studio WHERE workspace_id=? AND draft_id=?),0)=? ON CONFLICT DO NOTHING')
    .bind(t.workspace,id,next,studioVersion,idFor(project),author,a.identity,doc.spec.headline,c.action,stage,JSON.stringify(doc),note,
      signatureId,c.nonce,checksum,now(),...gate.args,t.workspace,id,prior),
    audit(t,'studio.'+c.action,id,{revision:next,stage,signature:signatureId})])
  if(!result[0].meta.changes){
    const same=await replay()
    if(same)return same
    throw conflict()
  }
  return detail(t,a,await revision(t,a,id,next))
}
export async function studio(req:Request,url:URL,t:Team){
  const a=await grants(t)
  const q=parse(get,Object.fromEntries(url.searchParams))
  if(req.method==='GET'){
    if(q.id){if(q.project||q.page!==1)throw invalid();return detail(t,a,await revision(t,a,q.id,q.revision))}
    if(q.revision)throw invalid()
    return index(t,a,q.page,q.project)
  }
  if(url.search)throw invalid()
  return write(t,a,await input(req,change))
}

// Only the task executor can issue this private draft. Conditional grant and
// task checks join the same INSERT as the first version to handle races.
export async function buildForTask(t:Team,business:Market,source:GarageVariant,brief:string,identity:string){
  const a=await grants(t)
  if(!a.projects.includes(business)||!a.sources.includes(source)||projectFor(source)!==business)throw forbidden()
  const code=sha('pilot/studio/'+a.identity+'/'+identity)
  const nonce=code.slice(0,8)+'-'+code.slice(8,12)+'-4'+code.slice(13,16)+'-b'+code.slice(17,20)+'-'+code.slice(20,32)
  return write(t,a,{action:'build',source,nonce,brief:brief.slice(0,900)})
}

export async function inspectOperationDraft(t:Team,id:string){
  const a=await grants(t)
  const current=await revision(t,a,id)
  if(current.author!==a.identity)throw forbidden()
  return detail(t,a,current)
}
