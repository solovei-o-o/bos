import {nativeRooms,pinnedRoom} from '../../lib/orbit-rooms.ts'
import {savePrivate} from './private-records.ts'
import {commandName,createRequest} from '../../lib/prepared.ts'
import {assistantLog} from './assistant-log.ts'
import {widgets} from '../../lib/workspace-agent.ts'
import {homeLayout} from './catalog.ts'
import {department} from './department.ts'
import {z} from 'zod'
import {dayOffset,kyivDay} from '../../lib/team.ts'
import {daysFor,expedition,focusLength,languages,earnEmblem,ownsEmblem,talentCards,talents,words,
  type Job,type Language,type Moment,type Notebook,type Talent,type Proposal} from '../../lib/journey.ts'
import {audit,body,conflict,forbidden,invalid,line,now,sha,unavailable,type Team,type TeamEnv} from './access.ts'
import {companion,who,type CompanionState} from './astra.ts'
import {describeSlot,freeAtCommit,meetingId} from './slots.ts'
import {privateSummary} from './daily.ts'
import {briefing} from './briefing.ts'
import {current,direct,pending,shifted,showDirection} from './directions.ts'
import {converse,guideSteps,modelFor,validDay} from './coach.ts'
import {notebook,personalKey,privateRow,workbench,milestones} from './expedition.ts'

const common={nonce:z.uuid(),revision:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),lang:z.enum(languages)}
export const command=z.discriminatedUnion('action',[
  z.object({...common,action:z.literal('talk'),intent:z.enum(['talk','plan','today','skills','revise']),
    text:body(900),share:z.boolean().default(false)}).strict(),
  z.object({...common,action:z.literal('accept'),title:line(150),items:z.array(line(150)).min(1).max(6),
    deadline:line(10),automatic:z.boolean()}).strict(),
  z.object({...common,action:z.literal('toggle'),talent:z.enum(talents),enabled:z.boolean()}).strict(),
  z.object({...common,action:z.literal('dashboard'),widgets:z.array(z.enum(widgets)).max(widgets.length).nullable(),homeView:z.uuid().nullable().optional()}).strict(),
  z.object({...common,action:z.literal('claim'),day:line(10),mission:z.number().int().min(0).max(4)}).strict(),
  z.object({...common,action:z.literal('equip'),badge:z.number().int().min(0).max(11).nullable()}).strict(),
  z.object({...common,action:z.enum(['dismiss','forget','pause','resume','release','sync','apply'])}).strict(),
])
export type JourneyCommand=z.input<typeof command>
export type JourneyAction=JourneyCommand extends infer C ? C extends JourneyCommand ? Omit<C,'nonce'|'revision'|'lang'> : never :never

type Snapshot=Awaited<ReturnType<typeof snapshot>>
async function snapshot(t:Team){
  const {book,revision}=await notebook(t)
  const [work,pet]=await Promise.all([workbench(t,book.goal?.ids??[]),companion(new Request('https://astra.invalid'),t)])
  return {book,revision,work,pet}
}
function growth(t:Team,book:Notebook,work:Pick<Snapshot['work'],'day'|'evidence'>,lang:Language){
  return {
    member:t.key,skills:talentCards(lang,work.evidence,book.talents),
    quest:expedition(lang,who(t),work.day,work.evidence,book)
  }
}
async function response(t:Team,env:TeamEnv,s:Snapshot,lang:Language){
  const {book,revision,work,pet}=s
  const {missing,done,next,finished,blocked,needsSync}=current(book,work)
  const goal=book.goal
  const progress=growth(t,book,work,lang),cards=progress.skills
  const openSlots=missing?[]:work.bookings.filter(row=>work.tasks.some(j=>j.id===row.job&&j.status!=='done'))
  const slot=openSlots.find(row=>row.ends>now())??openSlots[0]
  const booking=slot?{id:slot.id,day:kyivDay(new Date(slot.starts)),label:describeSlot(slot)}:null
  const canSchedule=!booking&&!!goal&&!missing&&!finished&&!blocked&&!goal.paused&&['pace','focus'].every(id=>cards.some(a=>a.id===id&&a.active))
  const [history,board]=await Promise.all([assistantLog(t,book,lang),homeLayout(t,book,env)])
  const latest=history.messages.findLast(item=>item.who==='me')
  const currentRequest=book.thread.findLast(item=>item.who==='me')
  const request=latest&&currentRequest&&latest.time===currentRequest.time&&latest.text===currentRequest.text?pending(s):undefined,kind=request?.kind
  const instruction=request?.kind==='department'?await department(t,work,lang,request,env):kind==='briefing'?await briefing(t,work,lang):
    kind==='review'?{kind:'locate' as const,spot:'next' as const,job:null,lines:await privateSummary(t,lang),
      label:words(lang)('Покажи наступний крок','Покажи следующий шаг','Show my next step','הראה לי את הצעד הבא')}:request?showDirection(s,lang):null
  return {revision,board,language:lang,position:t.position,name:t.name,department:t.department,role:t.actor.appRole,
    engine:modelFor(env),pet,day:work.day,evidence:work.evidence,total:work.total,tasks:work.tasks,
    ...progress,...history,log:book.log,
    instruction,draft:book.proposal,goal:goal?{...goal,canSchedule,booking,missing,done,next:next?.id??null,finished,blocked}:null,
    needsSync,canPlan:work.hasRoot}
}
export type Journey=Awaited<ReturnType<typeof response>>&{historyUnavailable?:boolean}
const event=(b:Notebook,kind:Moment['kind'],value?:string)=>{
  b.log=[{kind,time:now(),value},...b.log].slice(0,36)
}

// Everything after the first statement is fenced by a fresh, *server-only*
// random stamp. A competing phone, a revoked role or a stale draft writes
// neither planner entries nor activity records when losing the CAS.
class Transaction{
  readonly stamp=crypto.randomUUID()
  readonly at=now()
  readonly actions:D1PreparedStatement[]=[]
  readonly guard:string[]=[]
  readonly params:(string|number)[]=[]
  readonly allowed=`EXISTS(SELECT 1 FROM lg_astra_journeys WHERE ${privateRow} AND stamp=?)`
  readonly token:string[]
  constructor(readonly t:Team,readonly state:Snapshot){
    this.token=[...personalKey(t),this.stamp]
  }
  require(sql:string,...values:(string|number)[]){
    this.guard.push('('+sql+')')
    this.params.push(...values)
  }
  ensureJobs(ids:string[]){
    const versions=ids.map(id=>this.state.work.tasks.find(j=>j.id===id)).map(j=>[j?.id,j?.revision])
    this.require(`(SELECT COUNT(*) FROM lg_core_plan_entries e JOIN json_each(?) x
      ON json_extract(x.value,'$[0]')=e.id AND json_extract(x.value,'$[1]')=e.revision
      WHERE e.workspace_id=? AND e.assignee_id=? AND e.kind='task' AND e.node_id='core'
      AND e.sprint_id IS NULL AND e.goal_id IS NULL
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id)
      AND NOT EXISTS(SELECT 1 FROM lg_team_task_links r WHERE r.workspace_id=e.workspace_id AND r.task_id=e.id))=?`,
      JSON.stringify(versions),this.t.workspace,this.t.key,ids.length)
  }
  change(mutation:string,id:string,title:string,kind:'create_entry'|'update_task'){
    const {db,workspace,actor}=this.t
    this.actions.push(db.prepare(`INSERT INTO lg_core_plan_changes
      (id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at)
      SELECT ?,?,?,?,?,'core',?,?,?,? WHERE ${this.allowed} AND EXISTS
      (SELECT 1 FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND mutation_id=?)`)
      .bind(mutation,workspace,actor.userId,'astra/'+mutation,sha(mutation),id,kind,title,this.at,...this.token,workspace,id,mutation))
  }
  create(job:Job,report?:string){
    const {db,workspace,key}=this.t
    const mid=crypto.randomUUID()
    this.actions.push(db.prepare(`INSERT INTO lg_core_plan_entries
      (id,workspace_id,node_id,kind,title,body,start_date,end_date,assignee_id,status,progress,revision,mutation_id,created_at,updated_at)
      SELECT ?,?,'core',?,?,?,?,?,?,?,'',1,?,?,? WHERE ${this.allowed}`)
      .bind(job.id,workspace,report?'report':'task',job.title,report||'',job.start,job.day,key,job.status,mid,this.at,this.at,...this.token))
    this.change(mid,job.id,job.title,'create_entry')
    if(job.steps.length)this.actions.push(db.prepare(`INSERT INTO lg_team_task_steps
      (workspace_id,task_id,id,member_id,label,created_at,updated_at)
      SELECT ?,?,json_extract(x.value,'$.id'),?,json_extract(x.value,'$.label'),
        strftime('%Y-%m-%dT%H:%M:%fZ',?,printf('+%d seconds',x.key)),? FROM json_each(?) x WHERE ${this.allowed}`)
      .bind(workspace,job.id,key,this.at,this.at,JSON.stringify(job.steps),...this.token))
  }
  begin(job:Job){
    const {db,workspace,key}=this.t
    const mutation=crypto.randomUUID()
    this.actions.push(db.prepare(`UPDATE lg_core_plan_entries SET status='active',revision=revision+1,updated_at=?,mutation_id=?
      WHERE workspace_id=? AND id=? AND assignee_id=? AND revision=? AND status='planned' AND ${this.allowed}`)
      .bind(this.at,mutation,workspace,job.id,key,job.revision,...this.token))
    this.change(mutation,job.id,job.title,'update_task')
  }
  defer(job:Job,day:string){
    const {db,workspace,key}=this.t
    if(job.day===day)return
    const mutation=crypto.randomUUID()
    this.actions.push(db.prepare(`UPDATE lg_core_plan_entries SET end_date=?,revision=revision+1,updated_at=?,mutation_id=?
      WHERE workspace_id=? AND id=? AND assignee_id=? AND revision=? AND status<>'done' AND ${this.allowed}`)
      .bind(day,this.at,mutation,workspace,job.id,key,job.revision,...this.token))
    this.change(mutation,job.id,job.title,'update_task')
  }
  startTimer(job:Job,minutes:number,pet:CompanionState){
    const {db}=this.t
    const pk=personalKey(this.t)
    this.require(`COALESCE((SELECT revision FROM lg_astra_companions WHERE ${privateRow}),0)=?`,...pk,pet.revision)
    this.actions.push(db.prepare(`INSERT INTO lg_astra_companions
      (workspace_id,member_id,identity,name,skin,color,focus,started,minutes,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${this.allowed}
      ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET focus=excluded.focus,started=excluded.started,
      minutes=excluded.minutes,revision=revision+1,updated_at=excluded.updated_at`)
      .bind(...pk,pet.pilot.name,pet.pilot.skin,pet.pilot.color,job.id,Date.now(),minutes,this.at,...this.token))
  }
  stopTimer(){
    const goal=this.state.book.goal,pet=this.state.pet
    if(!pet.focus||!goal?.ids.includes(pet.focus.task))return
    this.actions.push(this.t.db.prepare(`UPDATE lg_astra_companions SET focus=NULL,started=NULL,revision=revision+1,updated_at=?
      WHERE ${privateRow} AND revision=? AND focus=? AND ${this.allowed}`)
      .bind(this.at,...personalKey(this.t),pet.revision,pet.focus.task,...this.token))
  }
  async save(c:JourneyCommand|OrbitStep,hash:string){
    const {workspace,db,fence}=this.t
    const {book,revision}=this.state
    const key=personalKey(this.t)
    const write=db.prepare(`INSERT INTO lg_astra_journeys(workspace_id,member_id,identity,revision,stamp,state_json,updated_at)
      SELECT ?,?,?,?,?,?,? WHERE ${fence.sql} AND COALESCE((SELECT revision FROM lg_astra_journeys WHERE ${privateRow}),0)=?
      ${this.guard.length?'AND '+this.guard.join(' AND '):''}
      ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET revision=excluded.revision,stamp=excluded.stamp,
        state_json=excluded.state_json,updated_at=excluded.updated_at`)
      .bind(...key,revision+1,this.stamp,savePrivate(this.t,'journey',revision+1,book,{badge:book.badge??null}),this.at,...fence.values,...key,revision,...this.params)
    const receipt=db.prepare(`INSERT INTO lg_astra_actions(workspace_id,identity,nonce,digest,created_at)
      SELECT ?,?,?,?,? WHERE ${this.allowed}`).bind(workspace,who(this.t),c.nonce,hash,this.at,...this.token)
    const [result]=await db.batch([write,receipt,
      audit(this.t,'astra.'+c.action,this.t.key,{revision:revision+1}),...this.actions])
    return !!result.meta.changes
  }
}

function activeAbilities(s:Snapshot){
  return new Set(talentCards('uk',s.work.evidence,s.book.talents).filter(a=>a.active).map(a=>a.id))
}
function approvedJob(title:string,day:string,start:string,lang:Language,guide=false):Job{
  return {id:crypto.randomUUID(),title,day,start,status:'planned',revision:1,node:'core',sprint:null,
    protected:false,needsReport:false,linked:false,progress:'',
    steps:(guide?guideSteps(title,lang):[]).map(label=>({id:crypto.randomUUID(),done:false,revision:1,label}))}
}
function launch(tx:Transaction,job:Job,active:Set<Talent>,creating=false){
  const {book,work,pet}=tx.state
  if(!book.goal)return
  book.goal.last=job.id
  if(active.has('relay')&&job.status==='planned'){
    if(creating)job.status='active'
    else tx.begin(job)
    event(book,'relay')
  }
  if(active.has('focus')&&!pet.focus){
    const adapt=active.has('adaptive')
    const minutes=adapt?focusLength(job,work.day):pet.minutes
    tx.startTimer(job,minutes,pet)
    event(book,adapt?'adaptive':'focus',String(minutes))
  }
}
function createPlan(tx:Transaction,proposal:Proposal,automatic:boolean,lang:Language){
  const s=tx.state,{book,work}=s
  if(!book.proposal||book.goal&&!current(book,work).finished)throw conflict()
  if(!work.hasRoot)throw forbidden()
  const {title,items,deadline}=proposal
  if(!validDay(deadline)||deadline<work.day||deadline>dayOffset(work.day,365)||
    new Set(items.map(i=>i.toLowerCase())).size!==items.length)throw invalid()
  const skills=automatic?activeAbilities(s):new Set<Talent>()
  const days=daysFor(proposal,work.day,skills.has('pace'),skills.has('buffer'))
  const jobs=items.map((item,i)=>approvedJob(item,days[i],work.day,lang,skills.has('guide')))
  tx.require("EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id='core')",tx.t.workspace)
  book.goal={language:lang,title,deadline,start:work.day,ids:jobs.map(j=>j.id),paused:!automatic,last:null,ended:null,report:false}
  book.proposal=null
  book.asking=false
  event(book,'approved',String(items.length))
  if(skills.has('pace'))event(book,'pace')
  if(skills.has('buffer')&&days.at(-1)!==deadline)event(book,'buffer')
  if(skills.has('guide'))event(book,'guide',String(items.length*2))
  if(automatic)launch(tx,jobs[0],skills,true)
  for(const job of jobs)tx.create(job)
}
function advance(tx:Transaction){
  const {book,work}=tx.state,g=book.goal
  if(!g)return false
  const {missing,finished,blocked,next,needsSync}=current(book,work)
  if(missing||blocked||!needsSync)return false
  tx.ensureJobs(g.ids)
  const active=activeAbilities(tx.state)
  if(finished){
    g.ended=tx.at
    event(book,'finished')
    if(active.has('brief')&&!g.report){
      const t=words(g.language)
      const detailed=active.has('handoff')
      const summary=g.ids.map((id,i)=>{
        const job=work.tasks.find(job=>job.id===id)!
        const count=job.steps.filter(s=>s.done).length
        const review=detailed?' · '+job.day+' · '+t('Звірено кроків','Проверено шагов','Steps checked','שלבים שנבדקו')+' '+count+'/'+job.steps.length:''
        return (i+1)+'. '+job.title+review
      }).join('\n')
      const note=t('Завершені завдання','Выполненные задачи','Finished tasks','משימות שהושלמו')+' · '+g.start+' → '+work.day+'\n'+summary
      const report=approvedJob((t('Підсумок','Итог','Summary','סיכום')+' · '+g.title).slice(0,160),work.day,work.day,g.language)
      report.status='done'
      tx.create(report,note)
      g.report=true
      event(book,'brief')
      if(detailed)event(book,'handoff')
    }
  }else if(next){
    g.ended=null
    launch(tx,next,active)
  }else return false
  return true
}
function setTalent(tx:Transaction,id:Talent,enabled:boolean){
  const {book,work}=tx.state
  const cards=talentCards('uk',work.evidence,book.talents)
  const talent=cards.find(a=>a.id===id)!
  if(enabled){
    if(!talent.eligible||talent.requires&&!activeAbilities(tx.state).has(talent.requires))throw forbidden()
    if(!book.talents.includes(id))book.talents.push(id)
  }else{
    const affected=cards.filter(a=>a.root===talent.root&&a.tier>=talent.tier)
    book.talents=book.talents.filter(value=>!affected.some(a=>a.id===value))
  }
  event(book,enabled?'enabled':'disabled',id)
}
function automation(tx:Transaction,paused:boolean){
  const {book,work}=tx.state,g=book.goal
  if(!g)throw unavailable()
  if(paused){
    g.paused=true
    tx.stopTimer()
    event(book,'paused')
  }else{
    if(current(book,work).missing)throw unavailable()
    g.paused=false
    if(!current(book,work).finished)g.last=null
    event(book,'resumed')
    advance(tx)
  }
}
function perform(tx:Transaction){
  const d=pending(tx.state)
  if(!d)throw conflict()
  const {work,book,pet}=tx.state
  switch(d.kind){
    case 'pause':case 'resume':{
      if(!book.goal||current(book,work).finished||current(book,work).missing)throw conflict()
      if(d.kind==='pause')tx.ensureJobs(book.goal.ids)
      automation(tx,d.kind==='pause')
      return
    }
    case 'enable':case 'disable':
      if(!d.talent)throw invalid()
      setTalent(tx,d.talent,d.kind==='enable')
      return
    case 'timer':{
      const j=work.tasks.find(task=>task.id===d.job)
      if(!j||pet.focus||!d.minutes||![15,25,45].includes(d.minutes)||!['active','planned'].includes(j.status))throw conflict()
      tx.require(`EXISTS(SELECT 1 FROM lg_core_plan_entries
        WHERE workspace_id=? AND assignee_id=? AND id=? AND kind='task' AND revision=? AND status IN ('planned','active'))`,
        tx.t.workspace,tx.t.key,j.id,j.revision)
      tx.startTimer(j,d.minutes,pet)
      event(book,'focus',String(d.minutes))
      return
    }
    case 'reserve':{
      const goal=book.goal
      const skills=activeAbilities(tx.state)
      if(!goal||goal.paused||!d.slots?.length||!skills.has('pace')||!skills.has('focus')||current(book,work).missing)throw conflict()
      const {workspace,key,db}=tx.t
      tx.ensureJobs(goal.ids)
      const rows=d.slots.map(slot=>{
        const job=work.tasks.find(j=>j.id===slot.job)
        if(!job||!goal.ids.includes(job.id)||!['active','planned'].includes(job.status)||slot.starts<=tx.at)throw conflict()
        return {...slot,id:meetingId(tx.t,job.id),title:'Astra · '+job.title}
      })
      tx.require('COALESCE((SELECT revision FROM lg_astra_hours WHERE workspace_id=? AND member_id=? AND subject=?),0)=?',
        workspace,key,tx.t.actor.userId,work.hours.revision)
      tx.require('COALESCE((SELECT settings_revision FROM lg_astra_guides WHERE '+privateRow+'),0)=?',
        ...personalKey(tx.t),work.hours.settings)
      tx.require(freeAtCommit,JSON.stringify(rows),workspace,key,key)
      tx.actions.push(db.prepare(`INSERT INTO lg_team_meetings(workspace_id,id,member_id,title,starts,ends,link,guests,provider,created_at,updated_at)
        SELECT ?,json_extract(value,'$.id'),?,json_extract(value,'$.title'),json_extract(value,'$.starts'),json_extract(value,'$.ends'),
          NULL,'[]','team',?,? FROM json_each(?) WHERE ${tx.allowed}`)
        .bind(workspace,key,tx.at,tx.at,JSON.stringify(rows),...tx.token))
      event(book,'booked',String(rows.length))
      return
    }
    case 'pace':{
      const rows=shifted(tx.state,d)
      if(!book.goal||!rows.length||!d.deadline)throw conflict()
      tx.ensureJobs(book.goal.ids)
      for(const row of rows)tx.defer(row.job,row.day)
      book.goal.deadline=d.deadline
      event(book,'pace',d.deadline)
      return
    }
    case 'department':case 'powers':case 'view':case 'briefing':case 'review':case 'locate':throw invalid()
  }
}
async function prior(t:Team,nonce:string,hash:string){
  const hit=await t.db.prepare('SELECT digest FROM lg_astra_actions WHERE workspace_id=? AND identity=? AND nonce=?')
    .bind(t.workspace,who(t),nonce).first<{digest:string}>()
  if(hit&&hit.digest!==hash)throw conflict()
  return !!hit
}
// Orientation is a private bookmark, not an accepted work policy or a
// completed task. Reuse the per-member fence, encrypted notebook and nonce
// ledger without going through the conversational planner or awarding XP.
const landing={nonce:common.nonce,revision:common.revision}
export const orbitCommand=z.discriminatedUnion('action',[
  z.object({...landing,action:z.literal('orbit'),step:z.number().int().min(0).max(5),quiet:z.boolean()}).strict(),
  z.object({...landing,action:z.literal('orbit-link'),fingerprint:z.string().regex(/^[0-9a-f]{64}$/),
    room:z.enum(nativeRooms).nullable()}).strict()
])
type OrbitStep=z.output<typeof orbitCommand>
export async function orientation(t:Team,c?:OrbitStep){
  if(c?.action==='orbit-link'&&!t.owner)throw forbidden()
  const seat=t.actor.appRole+'/'+t.position
  async function position(){
    const {book,revision}=await notebook(t)
    const guide=book.orbit?.seat===seat?book.orbit:undefined
    return {revision,step:guide?.step??0,quiet:guide?.quiet??false,...(t.owner?{anchors:guide?.anchors??{}}:{})}
  }
  if(!c)return position()
  const hash=sha(JSON.stringify(c))
  if(await prior(t,c.nonce,hash))return position()
  const state=await snapshot(t)
  if(state.revision!==c.revision){
    if(await prior(t,c.nonce,hash))return position()
    throw conflict()
  }
  const guide=state.book.orbit?.seat===seat?state.book.orbit:{seat,step:0,quiet:false}
  if(c.action==='orbit'){
    guide.step=Math.max(guide.step,c.step)
    guide.quiet=c.quiet||guide.step===5
  }else{
    // At most one native thread per room and one room per thread.
    // The fingerprint is distinct from the key used to read phase events.
    const links={...guide.anchors}
    const old=pinnedRoom(links,c.fingerprint)
    if(old)delete links[old]
    if(c.room)links[c.room]=c.fingerprint
    guide.anchors=links
  }
  state.book.orbit=guide
  if(!await new Transaction(t,state).save(c,hash)&&!await prior(t,c.nonce,hash))throw conflict()
  return position()
}

type Command=z.output<typeof command>
const forMastery=(c:Command)=>c.action==='toggle'||c.action==='claim'||c.action==='equip'

export async function mastery(t:Team,env:TeamEnv,c:Command|Language){
  if(typeof c!=='string'&&!forMastery(c))throw invalid()
  const lang=typeof c==='string'?c:c.lang
  const read=async()=>{
    const [{book,revision},work]=await Promise.all([notebook(t),milestones(t)])
    return {...growth(t,book,work,lang),revision,pet:work.pet}
  }
  return typeof c==='string'?read():changeJourney(t,env,c,read)
}
export type MasteryView=Awaited<ReturnType<typeof mastery>>

export async function journey(t:Team,env:TeamEnv,c:Command|Language){
  if(typeof c==='string')return response(t,env,await snapshot(t),c)
  return changeJourney(t,env,c,async state=>response(t,env,state??await snapshot(t),c.lang))
}

// The response projection does not change validation, task credit, nonce
// replay or membership checks. Both screens use the same command transaction.
async function changeJourney<R>(t:Team,env:TeamEnv,c:Command,read:(state?:Snapshot)=>Promise<R>){
  const hash=sha(JSON.stringify(c))
  if(await prior(t,c.nonce,hash))return read()
  const state=await snapshot(t)
  if(c.revision!==state.revision){
    if(await prior(t,c.nonce,hash))return read()
    throw conflict()
  }
  const {book,work,pet}=state
  const tx=new Transaction(t,state)
  const goal=book.goal
  switch(c.action){
    case 'talk':{
      if(c.intent==='revise'&&!book.proposal)throw conflict()
      const guide=await direct(t,state,c.lang,c.text,c.intent,env)
      const next=guide??await converse(env,book,c.lang,work.day,pet.pilot.name,work.evidence,c.text,c.intent,c.share,work.total-work.evidence.done,t)
      book.instruction=guide?.instruction
      book.awaitingDate=guide?.awaitingDate
      book.datePrompt='datePrompt' in next?next.datePrompt:undefined
      const form=c.intent==='talk'?createRequest(c.text):undefined
      book.thread.push({who:'me',text:form?commandName(form,c.lang):c.text,time:tx.at},{who:'pilot',text:next.reply,time:now(),engine:next.engine})
      book.thread=book.thread.slice(-24)
      if('draft' in next&&next.draft)book.proposal=next.draft
      book.asking='ask' in next&&!!next.ask
      break
    }
    case 'dashboard':{
      if(c.homeView===null)delete book.homeView
      else if(c.homeView)book.homeView=c.homeView
      const layout=await homeLayout(t,book,env)
      if(c.homeView&&!layout.work)throw forbidden()
      if(c.widgets){
        if(c.widgets.length!==new Set(c.widgets).size)throw invalid()
        if(c.widgets.some(k=>!layout.available.includes(k)))throw forbidden()
        book.home=c.widgets
      }else delete book.home
      break
    }
    case 'forget':book.clearedAt=tx.at;book.proposal=null;book.thread=[];book.asking=false;break
    case 'dismiss':book.proposal=null;book.asking=false;break
    case 'accept':createPlan(tx,c,c.automatic,c.lang);break
    case 'sync':if(!advance(tx))return read(state);break
    case 'toggle':setTalent(tx,c.talent,c.enabled);break
    case 'apply':{
      perform(tx)
      const t=words(c.lang)
      const effect=book.log[0]
      const reply=effect.kind==='booked'?t('Додав час для фокусу в особистий календар Workspace bOS.',
        'Добавил время для фокуса в личный календарь Workspace bOS.','I added focus time to your Workspace bOS calendar.',
        'הוספתי זמני מיקוד ליומן האישי ב־Workspace bOS.'):
        effect.kind==='pace'?t('Розподілив дедлайни до ','Распределил сроки до ','Rescheduled open tasks through ','עדכנתי את מועדי היעד עד ')+effect.value:
        effect.kind==='paused'?t('Автоматизація на паузі.','Автоматизация на паузе.','Automation is paused.','האוטומציה הושהתה.'):
        effect.kind==='enabled'||effect.kind==='disabled'?
          t('Налаштування здібностей збережено.','Настройки навыков сохранены.','Skill settings saved.','הגדרות המיומנויות נשמרו.'):
        book.instruction?.request.kind==='resume'?t('Автоматизацію відновлено.','Автоматизация возобновлена.','Automation resumed.','האוטומציה חודשה.'):
          t('Таймер запущено.','Таймер запущен.','Timer started.','הטיימר הופעל.')
      book.thread.push({who:'pilot',text:reply,time:tx.at,engine:'guided'})
      book.thread=book.thread.slice(-24)
      break
    }
    case 'claim':{
      if(c.day!==work.day||book.claimed===work.day)throw conflict()
      const choice=expedition(c.lang,who(t),work.day,work.evidence,book).choices.find(q=>q.id===c.mission)
      if(!choice||choice.value<choice.threshold)throw forbidden()
      const emblem=earnEmblem(who(t),book)
      book.claimed=work.day
      book.mission=c.mission
      event(book,'reward',String(emblem))
      break
    }
    case 'equip':
      if(c.badge!==null&&!ownsEmblem(book,c.badge))throw forbidden()
      book.badge=c.badge
      book.pinnedBadge=true
      break
    case 'pause':case 'resume':automation(tx,c.action==='pause');break
    case 'release':
      if(!goal)throw unavailable()
      tx.stopTimer()
      book.goal=null
      event(book,'released')
      break
  }
  if(!forMastery(c)&&c.action!=='talk'&&c.action!=='sync'&&c.action!=='dashboard'){delete book.instruction;delete book.awaitingDate;delete book.datePrompt}
  if(kyivDay()!==work.day)throw conflict()
  if(!await tx.save(c,hash)&&!await prior(t,c.nonce,hash))throw conflict()
  return read()
}

// Run after a human's own planner mutation. Do not run a background job
// with elevated privileges on behalf of another member. A pending turn
// is retried by the logged-in client if a concurrent phone changes state.
export async function onPlannerSaved(t:Team,id:string){
  const {book}=await notebook(t)
  if(!book.goal||book.goal.paused||!book.goal.ids.includes(id))return
  const state=await snapshot(t)
  if(!state.book.goal?.ids.includes(id))return
  const tx=new Transaction(t,state)
  if(!advance(tx))return
  const command={action:'sync',lang:state.book.goal.language,nonce:crypto.randomUUID(),revision:state.revision} as const
  await tx.save(command,sha(JSON.stringify(command)))
  await t.validate()
}
