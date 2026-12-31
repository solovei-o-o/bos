import {savePrivate} from './private-records.ts'
import {z} from 'zod'
import {approaches,defaultJournal,moods,proposal,stepMinutes,voices,type Guide,type DailyJournal,type GuidedTask} from '../../lib/guide.ts'
import {validRhythm} from '../../lib/rhythm.ts'
import {companionFor} from '../../lib/astra.ts'
import {taskTarget} from '../core-planning.ts'
import {appliesToTaskNode} from '../core-goal-scope.ts'
import {currentDirectionGoal} from '../company-direction.ts'
import {audit,conflict,forbidden,input,invalid,line,now,sha,type Team} from './access.ts'
import {privateRow} from './expedition.ts'
import {guideView,type Snapshot} from './guide-view.ts'

const small=(n:number)=>z.string().trim().max(n).regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]*$/u)
const minute=z.number().int().min(0).max(1439)
const rhythm=z.object({custom:z.boolean(),days:z.array(z.boolean()).length(7),start:minute,end:minute,pause:minute}).strict().refine(validRhythm)
const preferences=z.object({alias:small(32),context:small(160),voice:z.enum(voices),rhythm}).strict()
const revision=z.number().int().nonnegative()
const base={revision,day:line(10)},proof=z.string().regex(/^[0-9a-f]{64}$/)
const command=z.discriminatedUnion('action',[
  z.object({...base,action:z.literal('hello'),alias:small(32)}).strict(),
  z.object({...base,action:z.literal('profile'),preferences,officialRevision:revision}).strict(),
  z.object({...base,action:z.literal('seen'),through:z.iso.datetime()}).strict(),
  z.object({...base,action:z.literal('continue'),first:line(160).optional(),proof:proof.optional()}).strict(),
  z.object({...base,action:z.literal('draft'),proof,mood:z.enum(moods),approach:z.enum(approaches),
    wish:small(160),first:line(160).nullable()}).strict(),
  z.object({...base,action:z.literal('accept'),proof,auto:z.boolean()}).strict(),
  z.object({...base,action:z.literal('drive'),proof}).strict(),
  z.object({...base,action:z.literal('pause')}).strict(),
  z.object({...base,action:z.literal('resume'),proof}).strict(),
  z.object({...base,action:z.literal('adjust')}).strict(),
  z.object({...base,action:z.literal('wish'),done:z.boolean()}).strict(),
  z.object({...base,action:z.literal('clear')}).strict(),
])

// All changes are tied to this login, its current grants, the displayed day
// and the specific approval. A failed conditional write cannot start a timer
// or activate a task. No client can submit a task list, score or target user.
type Param=string|number|null
class Change{
  at=now()
  token=crypto.randomUUID()
  actions:D1PreparedStatement[]=[]
  constraints:string[]=[]
  params:Param[]=[]
  private j:DailyJournal
  private needsTimer=false
  constructor(private t:Team,private s:Snapshot){
    this.j=s.journal
  }
  require(sql:string,...args:Param[]){this.constraints.push(sql);this.params.push(...args)}
  get allowed(){return `EXISTS(SELECT 1 FROM lg_astra_guides WHERE ${privateRow} AND stamp=?)`}
  get stamp(){return [...this.s.pk,this.token]}
  checkChoice(jobs:GuidedTask[]){
    const {s}=this
    if(jobs.length){
      const check=jobs.map(j=>[j.id,j.revision,j.status])
      this.require(`(SELECT count(*) FROM lg_core_plan_entries e JOIN json_each(?) q ON e.id=json_extract(q.value,'$[0]')
        AND e.revision=json_extract(q.value,'$[1]') AND e.status=json_extract(q.value,'$[2]') WHERE ${s.scope})=?`,
        JSON.stringify(check),...s.args,jobs.length)
    }
    this.require(`(SELECT g.id FROM lg_core_goals g WHERE g.workspace_id=? AND ${currentDirectionGoal}) IS ?`,this.t.workspace,s.company)
    this.require(`(SELECT g.revision FROM lg_core_goals g WHERE g.workspace_id=? AND ${currentDirectionGoal}) IS ?`,this.t.workspace,s.goalRevision)
    this.require('COALESCE((SELECT revision FROM lg_astra_hours WHERE workspace_id=? AND member_id=? AND subject=?),0)=?',
      this.t.workspace,this.t.key,this.t.actor.userId,s.roster.revision)
  }
  checkTimer(){
    if(!this.needsTimer)this.require(`COALESCE((SELECT revision FROM lg_astra_companions WHERE ${privateRow}),0)=?`,...this.s.pk,this.s.timer?.revision??0)
    this.needsTimer=true
  }
  release(){
    const {timer}=this.s
    if(this.j.driving&&timer?.focus===this.j.driving&&timer.started===this.j.started){
      this.checkTimer()
      this.actions.push(this.t.db.prepare(`UPDATE lg_astra_companions SET focus=NULL,started=NULL,revision=revision+1,updated_at=?
          WHERE ${privateRow} AND focus=? AND started=? AND ${this.allowed}`)
        .bind(this.at,...this.s.pk,timer.focus,timer.started,...this.stamp))
    }
    this.j.driving=null
    this.j.started=null
  }
  async drive(job:GuidedTask){
    const {db,key,workspace,actor}=this.t
    const {timer,pk}=this.s
    if(job.protected||!['active','planned'].includes(job.status))throw forbidden()
    this.require(`NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases WHERE workspace_id=? AND id=?
      AND kind IN ('onboarding','budget_draft','budget_review'))`,workspace,job.id)
    const entry=await db.prepare('SELECT node_id node,goal_id goal FROM lg_core_plan_entries WHERE workspace_id=? AND id=? AND revision=? AND assignee_id=?')
      .bind(workspace,job.id,job.revision,key).first<{node:string;goal:string|null}>()
    if(!entry)throw conflict()
    const target=taskTarget(actor,entry.node,key,job.sprint,job.start,job.day)
    this.require(target.sql,...target.values)
    if(entry.goal)this.require(`EXISTS(SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=? AND g.id=? AND g.stage='active' AND ${appliesToTaskNode})`,
      workspace,entry.goal,entry.node)
    this.checkTimer()
    const started=Date.parse(this.at)
    const ours=timer?.focus&&timer.focus===this.j.driving&&timer.started===this.j.started
    if(timer?.focus&&timer.started&&timer.started+timer.minutes*60000>started&&!ours)throw conflict()
    const pick=this.j.order.find(p=>p.id===job.id)
    if(!pick||pick.revision!==job.revision)throw conflict()
    if(job.status==='planned'){
      // A planning action on the accepted task only. Never approve, close,
      // send a message, change a deadline or touch a financial record here.
      const mid=crypto.randomUUID()
      this.actions.push(db.prepare(`UPDATE lg_core_plan_entries SET status='active',revision=revision+1,updated_at=?,mutation_id=?
        WHERE workspace_id=? AND id=? AND assignee_id=? AND status='planned' AND revision=? AND ${this.allowed}`)
        .bind(this.at,mid,workspace,job.id,key,job.revision,...this.stamp))
      this.actions.push(db.prepare(`INSERT INTO lg_core_plan_changes
          (id,workspace_id,actor_id,request_id,payload_hash,node_id,entity_id,kind,title,created_at)
          SELECT ?,workspace_id,?,?,?,node_id,id,'update_task',title,? FROM lg_core_plan_entries
          WHERE workspace_id=? AND id=? AND mutation_id=? AND ${this.allowed}`)
        .bind(mid,actor.userId,'guide/'+mid,sha(mid),this.at,workspace,job.id,mid,...this.stamp))
      pick.revision++
    }
    const style=companionFor(pk[2]),minutes=stepMinutes(job,this.j)
    this.actions.push(db.prepare(`INSERT INTO lg_astra_companions(workspace_id,member_id,identity,name,skin,color,focus,started,minutes,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${this.allowed}
      ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET focus=excluded.focus,started=excluded.started,
        minutes=excluded.minutes,revision=revision+1,updated_at=excluded.updated_at`)
      .bind(...pk,style.name,style.skin,style.color,job.id,started,minutes,this.at,...this.stamp))
    this.j.driving=job.id
    this.j.started=started
    this.j.mode='on'
  }
  async commit(action:z.infer<typeof command>['action'],cursor:string|null){
    const {s,t}=this
    const {db,fence}=t
    const {preferences,settings,revision}=s.view
    const more=this.constraints.map(x=>' AND ('+x+')').join('')
    const [saved]=await db.batch([
      db.prepare(`INSERT INTO lg_astra_guides
        (workspace_id,member_id,identity,prefs_json,settings_revision,day,journal_json,seen_at,revision,stamp,updated_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND COALESCE((SELECT revision FROM lg_astra_guides WHERE ${privateRow}),0)=? ${more}
        ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET prefs_json=excluded.prefs_json,settings_revision=excluded.settings_revision,
          day=excluded.day,journal_json=excluded.journal_json,seen_at=excluded.seen_at,revision=excluded.revision,stamp=excluded.stamp,
          updated_at=excluded.updated_at`).bind(...s.pk,savePrivate(t,'preferences',settings,preferences),settings,s.view.day,
          savePrivate(t,'journal',revision+1,this.j,{mode:this.j.mode,driving:this.j.driving??null}),cursor,
        revision+1,this.token,this.at,...fence.values,...s.pk,revision,...this.params),
      audit(t,'guide.'+action,t.key,{revision:revision+1}),
      ...this.actions,
    ])
    if(!saved.meta.changes)throw conflict()
  }
}

export async function guide(req:Request,t:Team):Promise<Guide>{
  const c=req.method==='GET'?null:await input(req,command)
  const snapshot=await guideView(t,!c&&new URL(req.url).searchParams.get('recap')==='1')
  const {record,view:v,journal:j}=snapshot
  if(!c)return v
  if(c.day!==v.day||c.revision!==v.revision||('proof' in c&&c.proof!==v.proof))throw conflict()
  if(!v.setup&&c.action!=='profile'&&c.action!=='hello')throw conflict()
  const tx=new Change(t,snapshot)
  let cursor=record?.cursor??null
  const live=j.stage==='live'
  function editable(){
    if(!live&&j.stage!=='preview')throw conflict()
    tx.release()
    j.order=[]
    j.stage='plan'
    j.mode='manual'
  }
  switch(c.action){
    case 'hello':
      // A first reply (or “later”) is private. Zero settings revisions means
      // no schedule was accepted. Other devices can resume at the same point.
      if(v.setup||v.revision>0)throw conflict()
      v.preferences.alias=c.alias
      break
    case 'profile':
      if(c.officialRevision!==v.officialRevision)throw conflict()
      tx.checkChoice([])
      v.preferences=c.preferences
      v.settings++
      if(!v.setup)j.stage='updates'
      else if(live||j.stage==='preview')editable()
      break
    case 'seen':
      if(c.through<v.summary.since||c.through>v.summary.through)throw conflict()
      // Only keep the start of the overview, never snapshots of messages.
      // A later look always rechecks membership and task visibility.
      j.recapSince??=v.summary.since
      cursor=c.through
      if(j.stage==='updates')j.stage='impact'
      break
    case 'continue':
      if(j.stage!=='impact')throw conflict()
      if(c.first){
        const linked=v.choices.find(choice=>choice.id===c.first&&choice.company&&!choice.protected)
        if(!c.proof||!linked||v.impact.nextId!==linked.id)throw conflict()
        tx.checkChoice([linked])
        j.first=linked.id
      }
      j.stage='plan'
      break
    case 'draft':{
      if(j.stage!=='plan'||(c.first&&!v.choices.some(p=>p.id===c.first)))throw conflict()
      const quiet=c.approach==='nothing',wish=quiet?'':c.wish
      Object.assign(j,{stage:'preview',mood:c.mood,approach:c.approach,first:quiet?null:c.first,
        wish,wishDone:wish===j.wish&&j.wishDone})
      const selected=proposal(v.choices,j,v.preferences.context)
      j.order=selected.map(({id,revision})=>({id,revision}))
      tx.checkChoice(selected)
      break
    }
    case 'accept':
      if(j.stage!=='preview'||j.order.length!==v.route.length||v.signal==='stale'||v.signal==='blocked'||
        v.route.some(job=>!j.order.some(p=>p.id===job.id&&p.revision===job.revision)))throw conflict()
      tx.checkChoice(v.route)
      if(c.auto){
        if(!v.next||v.signal!=='review')throw invalid()
        await tx.drive(v.next)
      }
      j.stage='live'
      break
    case 'drive':
    case 'resume':
      if(!live||!v.next||!(c.action==='drive'?['ready','follow']:['paused','break','press']).includes(v.signal))throw conflict()
      if(v.route.length!==j.order.length)throw conflict()
      tx.checkChoice(v.route)
      await tx.drive(v.next)
      break
    case 'pause':
      if(!live||j.mode!=='on')throw conflict()
      tx.release()
      j.mode='paused'
      break
    case 'wish':
      if(!live||!j.wish)throw invalid()
      j.wishDone=c.done
      break
    case 'adjust':
      editable()
      break
    case 'clear':
      tx.release()
      Object.assign(j,defaultJournal(),{stage:'plan'})
      break
  }
  await tx.commit(c.action,cursor)
  return (await guideView(t)).view
}
