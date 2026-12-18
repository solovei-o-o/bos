import {z} from 'zod'
import {periods,type Career,type CareerEvent,type CareerPage,type Highlight} from '../../lib/portrait.ts'
import {kyivDay,dayOffset} from '../../lib/team.ts'
import {personalPlanningScope,planningCatalog} from '../core-planning.ts'
import {correspondence} from '../core-comms.ts'
import {chatSeat} from '../chat-key.ts'
import {audit,body,conflict,forbidden,input,invalid,now,parse,type Team} from './access.ts'
import {who} from './astra.ts'
import {principal} from './connected-agent.ts'
import {recordEnv} from './private-records.ts'
import {seal,unpack} from './sealed.ts'
import {visibleRooms} from './room-access.ts'
import {earned,joinGrade} from './scores.ts'
import {ownsEmblem} from '../../lib/journey.ts'
import {midnight,personalKey,notebook} from './expedition.ts'

type Arg=string|number|null
const highlight='lg_astra_highlights'
const fields='workspace_id=? AND identity=?'
const pin=(t:Team,id:string,day:string,rev:number)=>['highlight',...personalKey(t),id,day,String(rev)]
function open(t:Team,r:Highlight){
  return {...r,note:unpack(recordEnv(t),pin(t,r.id,r.day,r.revision),r.note)}
}
const mutation=z.discriminatedUnion('action',[
  z.object({action:z.literal('highlight'),id:z.uuid(),revision:z.int().nonnegative(),day:z.iso.date(),note:body(600)}).strict(),
  z.object({action:z.literal('remove'),id:z.uuid(),revision:z.int().positive()}).strict()
])
export async function highlightChange(req:Request,t:Team){
  if(t.actor.mobileGrant)throw forbidden()
  const p=await input(req,mutation)
  const {workspace,db,fence}=t,pk=[workspace,who(t),p.id]
  let statement:D1PreparedStatement
  if(p.action==='remove'){
    statement=db.prepare(`DELETE FROM ${highlight} WHERE ${fields} AND id=? AND revision=? AND ${fence.sql}`)
      .bind(...pk,p.revision,...fence.values)
  }else{
    if(p.day<'1900-01-01'||p.day>kyivDay())throw invalid()
    const note=seal(recordEnv(t),pin(t,p.id,p.day,p.revision+1),p.note)
    statement=p.revision===0?
      db.prepare(`INSERT INTO ${highlight}(workspace_id,identity,id,day,note,revision,updated_at)
        SELECT ?,?,?,?,?,1,? WHERE ${fence.sql} ON CONFLICT DO NOTHING`)
        .bind(...pk,p.day,note,now(),...fence.values):
      db.prepare(`UPDATE ${highlight} SET day=?,note=?,revision=revision+1,updated_at=?
        WHERE ${fields} AND id=? AND revision=? AND ${fence.sql}`)
        .bind(p.day,note,now(),...pk,p.revision,...fence.values)
  }
  const [changed]=await db.batch([statement,audit(t,'milestone.'+p.action,p.id)])
  if(!changed.meta.changes)throw conflict()
  return {ok:true}
}

// An activity is a pointer to an authorized object or a typed personal event.
// Do not select message bodies, client fields, financial details, free-form audit
// JSON or names of colleagues. Rebuild permissions with each page.
async function sources(t:Team){
  const {actor,db,workspace:w,key}=t
  const {nodes}=await planningCatalog(db,actor)
  const personal=personalPlanningScope(actor)
  const tasks=`SELECT e.id,e.end_date,e.status,e.created_at,e.updated_at,e.sprint_id,e.title,
    COALESCE(ag.due,e.end_date) due,COALESCE(ag.closed_at,e.updated_at) finished,ag.tier,ag.urgent,${earned} xp
    FROM lg_core_plan_entries e ${joinGrade} WHERE e.workspace_id=? AND e.kind='task'
    AND e.node_id IN (SELECT value FROM json_each(?)) AND (${personal.sql})`
  const args:Arg[]=[w,JSON.stringify(nodes.map(n=>n.id)),...personal.args]
  const auth=actor.userId
  const base=`, mine AS (${tasks}),
    career(k,at,kind,code,title,ref,day,rev) AS (
      SELECT 'h.'||id,day||'T09:00:00.000Z','milestone','highlight',note,id,day,revision
        FROM ${highlight} WHERE ${fields}
      UNION ALL SELECT 'j.'||id,created_at,'access','joined',NULL,NULL,NULL,NULL FROM lg_members
        WHERE workspace_id=? AND id=? AND user_id=? AND status='active'
      UNION ALL SELECT 't.'||id,created_at,'task','assigned',title,id,end_date,NULL FROM mine
      UNION ALL SELECT 'x.'||id,finished,'task','completed',title,id,end_date,NULL FROM mine WHERE xp>0
      UNION ALL SELECT 'e.'||c.id,c.created_at,'task','edited',m.title,m.id,m.end_date,NULL
        FROM lg_core_plan_changes c JOIN mine m ON c.entity_id=m.id
        WHERE c.workspace_id=? AND c.actor_id=? AND c.kind<>'create_entry'
          AND c.created_at<>m.created_at AND (m.xp=0 OR c.created_at<>m.finished)
    ), chats AS (
      SELECT 'r.'||id,created_at,'chat','room',NULL,channel,NULL,NULL FROM lg_team_messages
        WHERE workspace_id=? AND member_id=? AND sender_scope=? AND removed_at IS NULL
        AND channel IN (SELECT value FROM json_each(?))
      UNION ALL SELECT 'd.'||id,created_at,'chat',CASE kind WHEN 'chat' THEN 'direct' ELSE 'mail' END,
        NULL,NULL,NULL,NULL FROM visible WHERE incoming=0 AND removed_at IS NULL
      UNION ALL SELECT 'm.'||id,created_at,'meeting','meeting',title,id,starts,NULL FROM lg_team_meetings
        WHERE workspace_id=? AND member_id=?
    ), finance AS (
      SELECT 'f.'||id,created_at,'finance','request',NULL,id,NULL,NULL FROM lg_team_requests
        WHERE workspace_id=? AND member_id=?
      UNION ALL SELECT 'v.'||id,reviewed_at,'finance',state,NULL,id,NULL,NULL FROM lg_team_requests
        WHERE workspace_id=? AND reviewed_at IS NOT NULL AND (member_id=? OR
          (reviewer=? AND (? OR (? AND department=?))))
      UNION ALL SELECT 'p.'||id,matched_at,'finance','reconciled',NULL,id,NULL,NULL FROM lg_team_requests
        WHERE workspace_id=? AND matched_at IS NOT NULL AND (member_id=? OR (? AND matched_by=?))
      UNION ALL SELECT 'ap.'||id,created_at,'finance',action,
        NULL,target_id,NULL,NULL FROM lg_access_audit WHERE workspace_id=? AND actor_id=? AND action LIKE 'team.ap.%' AND action NOT LIKE 'team.ap.order.%'
        AND (? OR EXISTS(SELECT 1 FROM lg_team_requests r WHERE r.workspace_id=? AND r.id=target_id AND r.member_id=?))
    ), other AS (
      SELECT 'c.'||x.id,x.occurred_at,'crm','call',NULL,NULL,NULL,NULL FROM lg_calls x
        JOIN lg_leads l ON l.workspace_id=x.workspace_id AND x.lead_id=l.id WHERE x.workspace_id=? AND x.operator_id=?
        AND (? OR l.project_id IN (SELECT value FROM json_each(?)))
      UNION ALL SELECT 'a.'||id,created_at,
        CASE WHEN action LIKE 'team.astra.%' OR action LIKE 'team.guide.%' OR action LIKE 'team.model.%'
          OR action LIKE 'team.memory.%' THEN 'agent' ELSE 'access' END,
        CASE WHEN action IN ('team.astra.talk','team.astra.accept','team.astra.pause','team.astra.resume',
          'team.astra.apply','team.astra.claim','team.astra.forget','team.guide.profile','team.guide.start',
          'team.model.complete','team.model.failed','team.model.attach','team.model.disconnect','team.memory.clear',
          'team.memory.save','team.memory.setting','team.memory.remove','team.google.disconnect','team.passkey.add',
          'team.passkey.remove','team.apple.add',
          'team.apple.remove',
          'team.openai.add',
          'team.openai.remove',
          'team.mirror.titles',
          'team.mirror.blocks',
          'team.mirror.paused',
          'team.mirror.clean',
          'team.slack.connected',
          'team.slack.disconnected',
          'team.login.apple',
          'team.login.passkey',
          'team.login.openai',
          'team.login.chatgpt',
          'team.login.google','team.profile','team.device.link','team.device.revoke') THEN action
          WHEN action LIKE 'team.astra.%' THEN 'astra' WHEN action LIKE 'team.guide.%' THEN 'guide'
          ELSE 'security' END,NULL,NULL,NULL,NULL
        FROM lg_access_audit WHERE workspace_id=? AND actor_id=? AND
        (action LIKE 'team.astra.%' OR action LIKE 'team.guide.%' OR action LIKE 'team.memory.%'
          OR action LIKE 'team.passkey.%' OR action LIKE 'team.device.%' OR action LIKE 'team.google.%'
          OR action LIKE 'team.login.%' OR action LIKE 'team.mirror.%' OR action LIKE 'team.openai.%'
          OR action LIKE 'team.apple.%' OR action IN ('team.slack.connected','team.slack.disconnected')
          OR action LIKE 'auth.%' OR action LIKE 'account.%' OR action IN
           ('team.profile','team.model.complete','team.model.failed','team.model.attach','team.model.disconnect'))
    ), history AS (SELECT * FROM career UNION ALL SELECT * FROM chats UNION ALL SELECT * FROM finance UNION ALL SELECT * FROM other)`
  const values:Arg[]=[...args,w,who(t),w,key,auth,w,auth,w,key,chatSeat(actor),JSON.stringify(visibleRooms(t)),
    w,key,w,key,w,key,key,+t.full,+t.approver,t.department,w,key,+t.finance,key,w,auth,+t.finance,w,key,w,auth,+t.full,JSON.stringify(actor.projectIds),w,auth]
  const history=(query:string,...params:Arg[])=>actor.ownerMailboxKey?
    correspondence(db,actor,base+query,...values,...params):
    db.prepare('WITH visible AS (SELECT id,kind,created_at,removed_at,0 incoming FROM lg_core_comms_messages WHERE 0)'+base+query)
      .bind(...values,...params)
  return {history,tasks,args}
}
const params=z.object({kind:z.enum(periods).default('all'),from:z.iso.date().optional(),to:z.iso.date().optional(),
  cursor:z.string().regex(/^[a-zA-Z0-9_-]{1,800}$/).optional()}).strict()
type Row={k:string;kind:CareerEvent['kind'];at:string;code:string;title:string|null;ref:string|null;day:string|null;rev:number}
function event(t:Team,r:Row):CareerEvent{
  const base={key:r.k,at:r.at,kind:r.kind,code:r.code,title:r.title}
  const route=(data:Record<string,string>)=>'/crm?'+new URLSearchParams(data)
  if(r.kind==='milestone'){
    const item=open(t,{id:r.ref!,note:r.title!,day:r.day!,revision:r.rev})
    return {...base,title:item.note,highlight:item}
  }
  if(r.kind==='chat')return {...base,link:route({view:r.code==='mail'?'mail':'chat',...(r.ref?{room:r.ref}:{})})}
  if(r.kind==='task')return {...base,link:route({view:'plan',day:r.day!,entry:r.ref!})}
  if(r.kind==='meeting')return {...base,link:route({view:'calendar',day:kyivDay(new Date(r.day!)),meeting:r.ref!})}
  if(r.kind==='finance'&&r.code.startsWith('team.ap.'))return {...base,link:route({view:'finance',show:'payables',...(r.ref?.startsWith('period:')?{period:'1',month:r.ref.slice(7)}:{item:r.ref!})})}
  if(r.kind==='finance')return {...base,link:route({view:'finance',request:r.ref!})}
  if(r.kind==='agent')return {...base,link:route({view:'chat',mode:'copilot'})}
  return base
}
export async function careerPage(req:Request,t:Team):Promise<CareerPage>{
  if(t.actor.mobileGrant||req.method!=='GET')throw forbidden()
  const p=parse(params,Object.fromEntries(new URL(req.url).searchParams))
  if(p.from&&p.to&&p.from>p.to)throw invalid()
  const where=['1=1'],values:Arg[]=[]
  if(p.kind!=='all'){where.push('kind=?');values.push(p.kind)}
  if(p.from){where.push('at>=?');values.push(midnight(p.from))}
  if(p.to){where.push('at<?');values.push(midnight(dayOffset(p.to,1)))}
  if(p.cursor){
    let cursor
    try{cursor=z.tuple([z.iso.datetime(),z.string().min(1).max(220)]).parse(JSON.parse(Buffer.from(p.cursor,'base64url').toString()))}
    catch{throw invalid()}
    where.push('(at,k)<(?,?)');values.push(...cursor)
  }
  const {history}=await sources(t)
  const {results}=await history(' SELECT * FROM history WHERE '+where.join(' AND ')+' ORDER BY at DESC,k DESC LIMIT 31',...values).all<Row>()
  const last=results[29]
  return {events:results.slice(0,30).map(row=>event(t,row)),next:results.length>30?
    Buffer.from(JSON.stringify([last.at,last.k])).toString('base64url'):null}
}

export async function summary(req:Request,t:Team):Promise<Career>{
  if(t.actor.mobileGrant||req.method!=='GET'||new URL(req.url).search)throw forbidden()
  const {db,workspace}=t,today=kyivDay()
  const [{history,tasks,args},{book,revision}]=await Promise.all([sources(t),notebook(t)])
  const [activity,since,quantities,pins,models,time]=await db.batch([
    history(` SELECT substr(at,1,13)||':00:00Z' hour,count(*) n FROM history WHERE at>=? AND at<? GROUP BY hour`,
      midnight(dayOffset(today,-83)),midnight(dayOffset(today,1))),
    history(` SELECT MIN(CASE WHEN code='joined' THEN at END) since,MIN(at) first,
      COUNT(CASE WHEN kind='chat' THEN 1 END) chats,COUNT(CASE WHEN kind='meeting' THEN 1 END) meetings FROM history`),
    db.prepare(`WITH own AS (${tasks}) SELECT COUNT(CASE WHEN xp>0 THEN 1 END) completion,
        COUNT(CASE WHEN status<>'done' THEN 1 END) active,
        COUNT(CASE WHEN xp>0 AND tier='complex' THEN 1 END) complex,
        COUNT(CASE WHEN xp>0 AND urgent=1 THEN 1 END) urgent,
        COUNT(DISTINCT CASE WHEN xp>0 THEN sprint_id END) sprints,
        COUNT(CASE WHEN xp>0 AND EXISTS (SELECT 1 FROM lg_team_task_steps s WHERE s.workspace_id=?
          AND s.task_id=own.id AND s.removed=0 AND s.done=1) THEN 1 END) steps,COALESCE(SUM(xp),0) xp FROM own`)
      .bind(...args,workspace),
    db.prepare(`SELECT id,day,note,revision FROM ${highlight} WHERE ${fields} ORDER BY day DESC,id DESC LIMIT 3`)
      .bind(workspace,who(t)),
    db.prepare(`SELECT provider engine,sum(requests) requests,sum(requests-failures) completed,sum(metered) measured,
        CASE WHEN sum(metered)>0 THEN sum(input) END input,CASE WHEN sum(metered)>0 THEN sum(output) END output
      FROM lg_astra_usage WHERE workspace_id=? AND member_id=? AND identity=? GROUP BY provider
      UNION ALL SELECT engine,count(*),sum(state='done'),sum(input IS NOT NULL AND output IS NOT NULL),
        sum(CASE WHEN output IS NOT NULL THEN input END),sum(CASE WHEN input IS NOT NULL THEN output END)
        FROM lg_astra_turns WHERE workspace_id=? AND seat=? GROUP BY engine`)
      .bind(...personalKey(t),workspace,principal(t)),
    db.prepare(`WITH own AS (${tasks})
      SELECT CASE WHEN date(finished)<due OR (date(finished)=due AND time(finished)<'20:00:00') THEN 'early'
          WHEN date(finished)=due THEN strftime('%Y-%m-%dT%H:00:00Z',finished) ELSE 'late' END AS bucket,
        COUNT(*) n FROM own WHERE xp>0 GROUP BY bucket`).bind(...args)
  ])
  const byDay=new Map<string,number>()
  const dayOf=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'})
  for(const row of activity.results as {hour:string;n:number}[]){
    const day=dayOf.format(new Date(row.hour))
    byDay.set(day,(byDay.get(day)??0)+row.n)
  }
  let timing=0
  for(const {bucket,n} of time.results as {bucket:string;n:number}[]){
    if(bucket==='early'||(bucket&&bucket!=='late'&&dayOf.format(new Date(bucket))===bucket.slice(0,10)))timing+=n
  }
  const {active,xp,...scores}=quantities.results[0] as {active:number;xp:number}&Omit<Career['qualities'],'timing'>
  const dates=since.results[0] as Pick<Career,'since'|'first'|'chats'|'meetings'>
  const days=Array.from({length:84},(_,i)=>{
    const day=dayOffset(today,i-83)
    return {day,count:byDay.get(day)??0}
  })
  const album=Array.from({length:12},(_,id)=>id).filter(id=>ownsEmblem(book,id))
  return {...dates,today,active,xp,album,badge:book.badge,revision,qualities:{...scores,timing},days,
    pins:(pins.results as Highlight[]).map(r=>open(t,r)),models:models.results as Career['models']}
}
