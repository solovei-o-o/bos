import {version} from '../managed/seats.mjs'
import {resolveSiteActor,teamContext,planningCatalog,visibleEntries,personalProgress,personalResults,appearance,
  requestVisibility,requestText,correspondence,cardJoin,advertisingChannels} from '../runtime/core.mjs'

// A projection over the office, never a graph database or a second set of
// grants. Both endpoints of a relation must be visible to this seat now.
const defaultSize=45,detailSize=5
const states=['planned','active','blocked']
const taskKinds=['tasks','mine','assigned','blocks','parent',...states]
const costKinds=['expenses','requested','submitted']
const kinds=[...taskKinds,...costKinds]
const bad=()=>new Response(null,{status:400})
function taskStatements(t,nodes,peers,entry){
  const filter=visibleEntries(t.actor)
  const base=`WITH cards AS MATERIALIZED (
    SELECT e.id,e.title,e.status,e.end_date due,ag.urgent,ag.tier,
      CASE WHEN e.assignee_id=? THEN 'me' WHEN e.assignee_id IN (SELECT value FROM json_each(?))
        THEN e.assignee_id END AS person, wc.parent, wc.blockers
    FROM lg_core_plan_entries e ${cardJoin}
    LEFT JOIN lg_astra_grades ag ON ag.workspace_id=e.workspace_id AND ag.task_id=e.id
    WHERE e.workspace_id=? AND e.kind='task' AND e.status<>'done'${entry?' AND e.id=? AND e.assignee_id=?':''}
      AND e.node_id IN (SELECT value FROM json_each(?)) AND (${filter.sql})
      AND NOT EXISTS (SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id
        AND c.id=e.id AND c.kind IN ('onboarding','budget_draft','budget_review'))
    )`
  const links=`, edges AS (
    SELECT a.id, b.id target, 'blocks' kind FROM cards a, json_each(a.blockers) rel JOIN cards b ON b.id=rel.value WHERE a.id<>b.id
    UNION SELECT a.id, b.id, 'parent' FROM cards a JOIN cards b ON a.parent=b.id WHERE a.id<>b.id
  )`
  const args=[t.key,peers,t.workspace,...(entry?[entry,t.key]:[]),JSON.stringify(nodes),...filter.args]
  const read=(sql,...more)=>t.db.prepare(base+sql).bind(...args,...more)
  return {
    mine:()=>read(" SELECT id,title,due,status,person,urgent,tier FROM cards WHERE person='me' LIMIT 1").first(),
    counts:(graph)=>read((graph?links:'')+` SELECT count(*) tasks,
      count(CASE WHEN status='planned' THEN 1 END) planned,
      count(CASE WHEN status='active' THEN 1 END) active,
      count(CASE WHEN status='blocked' THEN 1 END) blocked,
      count(CASE WHEN person='me' THEN 1 END) mine,
      count(CASE WHEN person<>'me' THEN 1 END) assigned
      ${graph?",(SELECT count(*) FROM edges WHERE kind='blocks') blocks,(SELECT count(*) FROM edges WHERE kind='parent') parent":''}
      FROM cards`),
    page:(kind,offset,limit)=>{
      const dependency=kind==='blocks'||kind==='parent'
      const join=dependency?' JOIN edges x ON x.id=a.id JOIN cards b ON b.id=x.target':''
      const condition=dependency?'x.kind=?':states.includes(kind)?'a.status=?':kind==='mine'?"a.person='me'":kind==='assigned'?"a.person<>'me'":'1'
      return read((dependency?links:'')+` SELECT a.id,a.title,a.person,a.status,a.due,a.urgent,a.tier
        ${dependency?',b.id target,b.title other':''} FROM cards a${join} WHERE ${condition}
        ORDER BY a.person='me' DESC,a.due ASC,a.urgent DESC,a.id${dependency?',b.id':''} LIMIT ? OFFSET ?`,
        ...(dependency||states.includes(kind)?[kind]:[]),limit,offset)
    }
  }
}
function costStatements(t,peers){
  const filter=requestVisibility(t)
  const read=(sql,...more)=>t.db.prepare(`WITH costs AS (
    SELECT id,purpose,amount,due,currency,state,department,created_at,
      CASE WHEN member_id=? THEN 'me' WHEN member_id IN (SELECT value FROM json_each(?)) THEN member_id END person
    FROM lg_team_requests WHERE workspace_id=? AND (${filter.sql})
      AND (state='pending' OR (state='approved' AND matched_at IS NULL))) `+sql)
    .bind(t.key,peers,t.workspace,...filter.args,...more)
  return {
    counts:()=>read(`SELECT count(*) expenses,count(CASE WHEN person='me' THEN 1 END) requested,
      count(CASE WHEN person<>'me' THEN 1 END) submitted FROM costs`),
    page:(kind,offset,limit)=>read(`SELECT * FROM costs WHERE ${kind==='requested'?"person='me'":kind==='submitted'?"person<>'me'":'1'}
       ORDER BY state='pending' DESC,created_at DESC,id LIMIT ? OFFSET ?`,limit,offset)
  }
}
function task(x,graph){
  return {id:x.id,title:x.title,due:x.due,status:x.status,assignedToMe:x.person==='me',
    priority:x.urgent?'urgent':x.tier==='complex'?'focus':'normal',
    ...(graph?{person:x.person,target:x.target,other:x.other}:{})}
}
function cost(x,t,graph){
  return {id:x.id,title:requestText(t,x.id,'purpose',x.purpose).split('\n')[0].slice(0,155),
    minorUnits:String(x.amount),decimals:x.currency==='USDT'?6:2,currency:x.currency,status:x.state,due:x.due,
    requestedByMe:x.person==='me',needsReview:x.person!=='me'&&t.approver&&(t.full||x.department===t.department)&&x.state==='pending',
    ...(graph?{person:x.person}:{})}
}
export async function priorities(req,env){
  if(req.method!=='GET')return new Response(null,{status:405})
  const q=new URL(req.url).searchParams,graph=q.get('view')==='space'
  const part=q.get('part'),index=q.get('page')
  // Search reads larger pages of the same visible task projection. The query
  // itself stays in the browser. No client-controlled limits or SQL filters.
  const scan=q.get('batch')==='index'&&part==='tasks'
  // A proposal can refer to an older task beyond the first page. Only resolve
  // a single self-assigned open task. Never accept names or any extra filter.
  const entry=q.get('entry')
  if(entry!==null&&(q.size!==2||!graph||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(entry)))return bad()
  if((q.has('batch')&&!scan)||[...q.keys()].some(k=>!['view','part','page','batch','entry'].includes(k)||q.getAll(k).length!==1)||
    (q.size&&!graph)||(part!==null&&(!kinds.includes(part)||!/^(0|[1-9]\d{0,6})$/.test(index)))||
    (part===null&&index!==null))return bad()
  const a=await resolveSiteActor(req,env),db=env.DB,t=await teamContext(db,a,env)
  const enabled=env.BOS_INSTALLED?.(),active=id=>!enabled||enabled.includes(id)
  const plan=active('plan'),money=active('finance')
  const [{nodes},roster]=await Promise.all([
    planningCatalog(db,a),graph&&!entry?correspondence(db,a,' SELECT id FROM peers').all():undefined])
  const allowed=nodes.map(n=>n.id),peers=JSON.stringify(roster?.results.map(p=>p.id)??[])
  const tasks=taskStatements(t,allowed,peers,entry)
  if(entry){
    const row=plan?await tasks.mine():null
    await t.validate()
    return Response.json({source:'workspace',task:row?task(row,false):null})
  }
  const costs=costStatements(t,peers)
  if(part){
    const isTask=taskKinds.includes(part)
    if(isTask?!plan:!money){
      await t.validate()
      return Response.json({source:'workspace',part,page:Number(index),total:0,rows:[]})
    }
    const source=isTask?tasks:costs
    const size=scan?90:detailSize
    const [stats,data]=await db.batch([source.counts(!scan),source.page(part,Number(index)*size,size)])
    await t.validate()
    return Response.json({source:'workspace',part,page:Number(index),total:stats.results[0][part],
      rows:data.results.map(x=>isTask?task(x,true):cost(x,t,true))})
  }
  const [[taskStats,costStats,work,expenses],progress,look,channels]=await Promise.all([
    db.batch([tasks.counts(graph),costs.counts(),tasks.page('tasks',0,defaultSize),costs.page('expenses',0,defaultSize)]),
    graph?personalResults(t,allowed):personalProgress(t,allowed).count.first(),appearance(t),graph?advertisingChannels(t):undefined])
  await t.validate()
  const zero=values=>Object.fromEntries(Object.keys(values).map(k=>[k,0]))
  const {planned,active:inProgress,blocked,...taskCounts}=plan?taskStats.results[0]:zero(taskStats.results[0])
  const counts={...taskCounts,...money?costStats.results[0]:zero(costStats.results[0])}
  return Response.json({version,source:'workspace',progress:{xp:progress.xp,done:progress.done,look,...graph?{week:progress.week}:{}},
    work:{planned,active:inProgress,blocked},
    tasks:plan?work.results.map(x=>task(x,graph)):[],expenses:money?expenses.results.map(x=>cost(x,t,graph)):[],
    totals:{tasks:counts.tasks,expenses:counts.expenses},...(graph?{relations:counts,channels}:{}),
    truncated:counts.tasks>defaultSize||counts.expenses>defaultSize})
}
