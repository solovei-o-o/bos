import {z} from 'zod'
import {choices,resources,type Operation,type Overview,type Phase,type Marker,type Summary} from '../../../lib/operations.ts'
import {languages} from '../../../lib/journey.ts'
import {suggestedTemplate} from '../../../lib/studio.ts'
import {businessIn} from '../../../lib/assistant.ts'
import {messageRequest} from '../../../lib/message-request.ts'
import {audit,body,conflict,forbidden,input,invalid,now,sha,unavailable,type Team,type TeamEnv} from '../access.ts'
import {authenticate,seal,unpack} from '../sealed.ts'
import {recordEnv} from '../private-records.ts'
import {principal} from '../connected-agent.ts'
import {buildForTask} from '../studio.ts'
import {businessFor} from '../leads.ts'
import {available,observe,type Input} from './read.ts'

const uuid=z.uuid(),rev=z.number().int().min(1).max(999999)
const fields={id:uuid,revision:rev,nonce:uuid}
const reason=body(600)
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('preview'),id:uuid,nonce:uuid,prompt:body(900),lang:z.enum(languages),source:z.enum(resources),
    business:z.enum(['adu','garage']).optional(),turn:uuid.optional()}).strict(),
  z.object({...fields,action:z.literal('assign'),choice:z.enum(choices),brief:body(900).optional()}).strict(),
  z.object({...fields,action:z.enum(['build','inspect','pause','resume','forget'])}).strict(),
  z.object({...fields,action:z.literal('revise'),prompt:body(900).optional()}).strict(),
  z.object({...fields,action:z.literal('approve'),proof:z.string().regex(/^[a-f0-9]{96}$/)}).strict(),
  z.object({...fields,action:z.literal('rate'),rating:z.number().int().min(1).max(5),comment:reason.optional()}).strict()
])
type Command=z.infer<typeof command>
type Content=Input&{trail:Marker[];fingerprint:string;comment?:string;rating?:number;approved?:string;brief?:string;machine?:string;hash:string}
type RecordRow={id:string;phase:Phase;updated:string;revision:number;mutation:string;content:string}
const cols='id,revision,phase,updated_at updated,mutation,content'
const scope='workspace_id=? AND seat=?'
const pk=scope+' AND id=?'
const base=' FROM lg_bos_operations WHERE '
const seat=(t:Team)=>sha(JSON.stringify(['operation/1',principal(t),t.revision,t.actor.membershipRole,t.actor.appRole]))
const key=(t:Team,id:string)=>[t.workspace,seat(t),id]
function context(t:Team,row:Omit<RecordRow,'content'>){
  return ['operation',...key(t,row.id),String(row.revision),row.phase,row.updated,row.mutation]
}
const read=(t:Team,r:RecordRow)=>JSON.parse(unpack(recordEnv(t),context(t,r),r.content)) as Content
function approval(t:Team,r:RecordRow,p:Content){
  return authenticate(recordEnv(t),context(t,r),JSON.stringify(['human-check',p.fingerprint,p.machine]))
}
const find=(t:Team,id:string)=>t.db.prepare('SELECT '+cols+base+pk).bind(...key(t,id)).first<RecordRow>()
function summary(t:Team,r:RecordRow):Summary{
  const {id,phase,revision,updated}=r
  const {rating,prompt}=read(t,r)
  const title=prompt.replace(/\s+/gu,' ').trim().slice(0,110)
  return {id,phase,revision,updated,rating,title}
}
async function overview(t:Team,offset:number):Promise<Overview>{
  const [page,n]=await t.db.batch([
    t.db.prepare('SELECT '+cols+base+scope+' ORDER BY updated_at DESC,id DESC LIMIT 21 OFFSET ?').bind(t.workspace,seat(t),offset),
    t.db.prepare('SELECT count(*) n'+base+scope).bind(t.workspace,seat(t))
  ])
  const rows=(page.results as RecordRow[]).slice(0,20).map(row=>summary(t,row))
  const rated=rows.filter(r=>!!r.rating)
  return {rows,available:available(t),more:page.results.length===21,count:(n.results[0] as {n:number}).n,rated:rated.length,
    average:rated.length?Math.round(rated.reduce((s,r)=>s+r.rating!,0)*10/rated.length)/10:null}
}
type Check=Awaited<ReturnType<typeof observe>>
function view(t:Team,row:RecordRow,p:Content,r:Check):Operation{
  const current=r.verified&&r.fingerprint===p.fingerprint&&row.phase!=='changed'
  const {prompt,source,business,lang,choice,trail,comment,approved,brief,turn,machine}=p
  // Never substitute a fresh reading for an accepted result.
  const data=current?r.view:{figures:[],choices:[],lines:[],checks:[],conclusion:''}
  if(['choice','assigned','paused'].includes(row.phase)){
    data.checks=[]
    data.conclusion=''
  }else if(!['result','rated'].includes(row.phase))data.conclusion=''
  return {...summary(t,row),current,view:data,prompt,source,business,lang,choice,trail,comment,approved,brief,turn,machine,
    proof:current&&row.phase==='review'?approval(t,row,p):undefined}
}
const hashOf=(env:TeamEnv,t:Team,c:Command)=>authenticate(env,['operation/receipt',t.workspace,seat(t),c.id],JSON.stringify(c))
async function persist(t:Team,env:TeamEnv,c:Command,p:Content,phase:Phase,check:Check){
  const before='revision' in c?c.revision:0
  const row={id:c.id,revision:before+1,phase,updated:now(),mutation:c.nonce}
  p.trail.push({phase,at:row.updated})
  if(p.trail.length>250)p.trail.splice(1,1)
  p.hash=hashOf(env,t,c)
  const content=seal(env,context(t,row),JSON.stringify(p))
  const values=[row.revision,row.phase,row.updated,c.nonce,content]
  const stmt=before?t.db.prepare('UPDATE lg_bos_operations SET revision=?,phase=?,updated_at=?,mutation=?,content=? WHERE '+pk+
    ' AND revision=? AND '+t.fence.sql).bind(...values,...key(t,row.id),before,...t.fence.values):
    t.db.prepare(`INSERT INTO lg_bos_operations(workspace_id,seat,id,revision,phase,updated_at,mutation,content)
      SELECT ?,?,?,?,?,?,?,? WHERE ${t.fence.sql} ON CONFLICT DO NOTHING`).bind(...key(t,row.id),...values,...t.fence.values)
  const [output]=await t.db.batch([stmt,audit(t,'operation.'+c.action,row.id,{revision:row.revision,phase})])
  if(output.meta.changes!==1)throw conflict()
  return view(t,{...row,content},p,check)
}
async function apply(t:Team,env:TeamEnv,c:Command){
  const row=await find(t,c.id)
  if(row?.mutation===c.nonce){
    const p=read(t,row)
    if(hashOf(env,t,c)!==p.hash)throw conflict()
    return view(t,row,p,await observe(t,env,p))
  }
  if(c.action==='preview'){
    if(row)throw conflict()
    if((c.source==='model')!==!!c.turn||c.source!=='intake'&&c.business||messageRequest(c.prompt))throw invalid()
    const business=c.source==='intake'?businessFor(t,c.business??businessIn(c.prompt)):undefined
    const p={prompt:c.prompt,lang:c.lang,source:c.source,business,at:now(),turn:c.turn}
    const check=await observe(t,env,p)
    return persist(t,env,c,{...p,trail:[],fingerprint:check.fingerprint,hash:''},'choice',check)
  }
  if(!row)throw unavailable()
  if(row.revision!==c.revision)throw conflict()
  const p=read(t,row)
  if(c.action==='forget'){
    // The private feedback is removable without changing its source record or audit trail.
    const [deleted]=await t.db.batch([
      t.db.prepare('DELETE FROM lg_bos_operations WHERE '+pk+' AND revision=? AND '+t.fence.sql)
        .bind(...key(t,c.id),c.revision,...t.fence.values),
      audit(t,'operation.forget',c.id)
    ])
    if(!deleted.meta.changes)throw conflict()
    return {removed:true}
  }
  const assert=(...phases:Phase[])=>{if(!phases.includes(row.phase))throw conflict()}
  if(c.action==='revise'){
    assert('choice','assigned','built','paused','review','changed','result')
    if(c.prompt&&messageRequest(c.prompt))throw invalid()
    const revised:Input={prompt:c.prompt??p.prompt,turn:p.turn,lang:p.lang,source:p.source,business:p.business,at:now()}
    const check=await observe(t,env,revised)
    return persist(t,env,c,{...revised,trail:p.trail,fingerprint:check.fingerprint,hash:''},'choice',check)
  }
  const check=await observe(t,env,p)
  const proceed=(phase:Phase,state=check)=>persist(t,env,c,p,phase,state)
  if(c.action==='rate'){
    assert('result')
    p.comment=c.comment;p.rating=c.rating
    return proceed('rated')
  }
  if(c.action==='pause'){assert('assigned','built');return proceed('paused')}
  if(c.action==='resume'){assert('paused');return proceed(p.trail.slice().reverse().find(m=>m.phase!=='paused')?.phase==='built'?'built':'assigned')}
  if(c.action==='assign'){
    assert('choice')
    if(!check.view.choices.includes(c.choice)||c.brief&&c.choice!=='funnel')throw forbidden()
    if(c.brief&&messageRequest(c.brief))throw invalid()
    if(!check.verified||check.fingerprint!==p.fingerprint)return proceed('changed')
    // No client-issued paths, recipients, task identifiers or SQL. For
    // Studio only the approved instruction is copied into a private draft.
    p.choice=c.choice;p.brief=c.brief
    const assigned=await observe(t,env,p)
    p.fingerprint=assigned.fingerprint
    return proceed('assigned',assigned)
  }
  if(c.action==='build'){
    assert('assigned')
    if(!check.verified||check.fingerprint!==p.fingerprint)return proceed('changed')
    if(p.choice==='funnel'&&p.business){
      const text=p.brief??p.prompt
      const protectedTeam={...t,fence:{sql:`(${t.fence.sql}) AND EXISTS(SELECT 1${base}${pk} AND revision=? AND phase='assigned')`,
        values:[...t.fence.values,...key(t,row.id),row.revision]}}
      const draft=await buildForTask(protectedTeam,p.business,suggestedTemplate(p.business,text),text,JSON.stringify(['operation',row.id,row.revision]))
      p.draft=draft.id
      const compiled=await observe(t,env,p)
      p.fingerprint=compiled.fingerprint
      return proceed(compiled.verified?'built':'changed',compiled)
    }
    return proceed('built')
  }
  if(c.action==='inspect'){
    assert('built')
    if(!check.verified||p.fingerprint!==check.fingerprint)return proceed('changed')
    p.machine=now()
    return proceed('review')
  }
  if(c.action==='approve'){
    assert('review')
    if(!p.machine||c.proof!==approval(t,row,p))throw conflict()
    if(!check.verified||p.fingerprint!==check.fingerprint)return proceed('changed')
    p.approved=now()
    return proceed('result')
  }
  throw invalid()
}
export async function operations(req:Request,url:URL,t:Team,env:TeamEnv){
  const args=url.searchParams
  if(t.actor.mobileGrant)throw forbidden()
  if(req.method!=='GET'){
    if(url.search)throw invalid()
    return apply(t,env,await input(req,command))
  }
  if(args.size===0)return overview(t,0)
  if(args.size!==1)throw invalid()
  const skip=args.get('offset')
  if(skip!==null&&/^\d{1,6}$/.test(skip))return overview(t,Number(skip))
  const id=uuid.safeParse(args.get('id'))
  if(!id.success)throw invalid()
  const row=await find(t,id.data)
  if(!row)throw unavailable()
  const p=read(t,row)
  return view(t,row,p,await observe(t,env,p))
}
