import {z} from 'zod'
import {words,languages,type Language} from '../../lib/journey.ts'
import {jobFor,type PilotJob} from '../../lib/pilot-work.ts'
import {suggestedTemplate} from '../../lib/studio.ts'
import {canMonitor} from '../../lib/team-navigation.ts'
import {catalog,homeLayout} from './catalog.ts'
import {conflict,forbidden,input,invalid,line,type Team,type TeamEnv} from './access.ts'
import {guideView,type Snapshot} from './guide-view.ts'
import {buildForTask} from './studio.ts'
import {department} from './department.ts'
import {workbench} from './expedition.ts'

const ticket=z.object({proof:z.string().regex(/^[a-f0-9]{64}$/),job:line(160),revision:z.number().int().positive(),lang:z.enum(languages)}).strict()
type Plan=Awaited<ReturnType<typeof resolve>>
export type PilotResult={
  job:string;kind:PilotJob;revision:number;day:string;lines:string[];href?:string;title?:string
  business?:'garage'|'adu';source?:string;draft?:string;awaitingUser:true
}
async function resolve(s:Snapshot,t:Team,env:TeamEnv){
  const v=s.view,job=v.next
  const live=!!job&&v.signal==='focus'&&v.state.stage==='live'&&v.state.mode==='on'&&job.status==='active'&&
    !job.protected&&s.journal.driving===job.id&&s.timer?.focus===job.id
  const empty={mode:v.state.mode,stage:v.state.stage,signal:v.signal,day:v.day,active:false,tool:'manual' as PilotJob}
  if(!job||!live)return empty
  const [layout,tools]=await Promise.all([homeLayout(t,{},env),catalog(t,env)])
  const parsed=jobFor(job)
  let tool=parsed.kind
  const business=parsed.explicit?parsed.business:!layout.available.includes('leads')&&layout.available.includes('adu')?'adu' as const:'garage' as const
  const leads=layout.available.includes(business==='garage'?'leads':'adu')
  const allowed:Record<PilotJob,boolean>={
    manual:true,leads,sales:business==='garage'&&layout.available.includes('garage'),calls:t.actor.appRole==='manager',
    studio:t.buyer&&leads&&parsed.explicit&&tools.pages.some(p=>p.id==='studio'),
    library:t.buyer&&leads&&tools.pages.some(p=>p.id==='library'),ads:t.buyer&&layout.available.includes('garage')&&business==='garage',
    invoices:t.finance,delivery:canMonitor(t.actor),calendar:true,
  }
  if(!allowed[tool])tool='manual'
  return {...empty,tool,business,active:true,job:job.id,revision:job.revision,proof:v.proof}
}
// No task body, selector, user ID, recipients or action name from the client.
// Guide acceptance, focused timer, member and revision are re-checked both
// before preparing results and within a conditional write for any draft.
function guarded(t:Team,s:Snapshot,job:NonNullable<Snapshot['view']['next']>){
  const sql=`(`+t.fence.sql+`)
    AND EXISTS(SELECT 1 FROM lg_astra_guides g JOIN lg_astra_companions c
      ON c.workspace_id=g.workspace_id AND c.member_id=g.member_id AND c.identity=g.identity
      WHERE g.workspace_id=? AND g.member_id=? AND g.identity=? AND g.day=? AND g.revision=?
      AND json_extract(g.journal_json,'$.mode')='on' AND json_extract(g.journal_json,'$.driving')=?
      AND c.focus=? AND c.started=? AND c.started+c.minutes*60000>?)
    AND EXISTS(SELECT 1 FROM lg_core_plan_entries e WHERE e.workspace_id=? AND e.id=? AND
      e.assignee_id=? AND e.status='active' AND e.revision=? AND e.kind='task')`
  const values=[...t.fence.values,...s.pk,s.view.day,s.view.revision,job.id,job.id,s.journal.started,Date.now(),t.workspace,job.id,t.key,job.revision]
  const valid=async()=>{
    if(!await t.db.prepare('SELECT 1 WHERE '+sql).bind(...values).first())throw conflict()
  }
  t.endChecks.add(valid)
  return {...t,fence:{sql,values}}
}
async function execute(t:Team,env:TeamEnv,job:NonNullable<Snapshot['view']['next']>,plan:Plan,lang:Language):Promise<PilotResult>{
  const w=words(lang)
  const result={job:job.id,day:plan.day,revision:job.revision,kind:plan.tool,awaitingUser:true as const}
  const business='business' in plan?plan.business:undefined
  if(plan.tool==='manual'||!business)return {...result,kind:'manual',lines:[
    w('Для цього кроку потрібне твоє рішення. Перевір завдання та запиши результат.',
      'Для этого шага нужно твоё решение. Проверь задачу и запиши результат.',
      'This step needs your decision. Check the task and record the result.',
      'הצעד הזה דורש החלטה שלך. יש לבדוק את המשימה ולתעד את התוצאה.'),
  ]}
  if(plan.tool==='studio'){
    const brief=[job.title,job.step].filter(Boolean).join('. ')
    const source=suggestedTemplate(business,brief)
    const draft=await buildForTask(t,business,source,brief,JSON.stringify([job.id,job.revision,brief]))
    return {...result,draft:draft.id,source,business,href:'/crm?view=studio&project='+business+'&draft='+draft.id,
      title:w('Перевірити воронку','Проверить воронку','Review funnel','בדיקת המשפך'),
      lines:[w('Підготував чернетку. Перед передачею перевір форму.','Подготовил черновик. Проверь форму перед передачей.',
        'Your draft is ready. Test the form before review.','הטיוטה מוכנה. יש לבדוק את הטופס לפני ההעברה.'),draft.title]}
  }
  if(plan.tool==='calendar'){
    const count=await t.db.prepare(`SELECT count(*) n FROM lg_team_meetings WHERE workspace_id=? AND starts>?
      AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))`)
      .bind(t.workspace,new Date().toISOString(),t.key,t.key).first<number>('n')
    return {...result,href:'/crm?view=calendar',title:w('Календар','Календарь','Calendar','יומן'),
      lines:[w('Майбутні зустрічі','Будущие встречи','Upcoming meetings','פגישות קרובות')+' · '+count]}
  }
  if(plan.tool==='library')return {...result,href:'/buyer?view=library',title:w('Воронки','Воронки','Funnels','משפכים'),
    lines:[w('Перевір відмінності між зразками, перш ніж збирати власний варіант.',
      'Сравни образцы перед созданием своего варианта.','Compare references before building a new version.','השוואת הדוגמאות לפני יצירת גרסה משלך.')]}
  const info=await department(t,await workbench(t,[]),lang,{kind:'department',topic:plan.tool,business},env)
  const lines=info.lines
  return {...result,lines,business:info.report?.business,title:info.label,href:info.href}
}
export async function autopilot(req:Request,url:URL,t:Team,env:TeamEnv){
  if(url.search)throw invalid()
  const cmd=req.method==='GET'?null:await input(req,ticket)
  const s=await guideView(t),plan=await resolve(s,t,env)
  if(!cmd)return plan
  const job=s.view.next
  if(!plan.active||!job)throw forbidden()
  if(job.id!==cmd.job||cmd.revision!==job.revision||cmd.proof!==s.view.proof)throw conflict()
  return execute(guarded(t,s,job),env,job,plan,cmd.lang)
}
