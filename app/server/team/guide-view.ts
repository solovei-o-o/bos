import {chatSeat} from '../chat-key.ts'
import {readPrivate} from './private-records.ts'
import {visibleRooms} from './messages.ts'
import {kyivDay,dayOffset} from '../../lib/team.ts'
import {companionFor} from '../../lib/astra.ts'
import {currentRhythm} from '../../lib/rhythm.ts'
import {defaultJournal,stepMinutes,type Preferences,type GuidedTask,type GuideNews,type Contribution,type DailyJournal,type GuideSignal,type Guide} from '../../lib/guide.ts'
import {currentDirectionGoal} from '../company-direction.ts'
import {personalPlanningScope,planningCatalog} from '../core-planning.ts'
import {league} from './astra.ts'
import {conflict,sha,type Team} from './access.ts'
import {personalKey,privateRow,midnight} from './expedition.ts'
import {joinGrade,scoreColumns,readHours} from './scores.ts'
import {defaults} from './rhythm.ts'
import {focusToday,meetingId} from './slots.ts'

type Stored={prefs:string;settings:number;day:string;journal:string;cursor:string|null;revision:number}
type Timer={name:string;revision:number;focus:string|null;started:number|null;minutes:number}
type Entry=GuideNews['items'][number]
type Signal={signal:GuideSignal;job:GuidedTask|null;done:number}

export const taskFields=`e.id,e.title,e.status,e.start_date start,e.end_date day,e.revision,e.sprint_id sprint,
  (e.goal_id IS NOT NULL) report,((e.goal_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM lg_core_goals g WHERE g.workspace_id=e.workspace_id AND g.id=e.goal_id AND g.stage='active')) OR EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id
    AND c.kind IN ('onboarding','budget_draft','budget_review'))) protected,
  (SELECT s.label FROM lg_team_task_steps s WHERE s.workspace_id=e.workspace_id AND s.task_id=e.id
     AND s.removed=0 AND s.done=0 ORDER BY s.created_at,s.id LIMIT 1) step,${scoreColumns}`

// The same sprint and membership rules apply to the card and to the arena.
// Return only the three visible totals. No employee names or task titles.
async function standing(t:Team){
  const {period,standings,weekly}=await league(new Request('https://astra.invalid/league'),t)
  if(weekly)return null
  const done=standings.reduce((n,v)=>n+v.done,0),mine=standings.find(v=>v.mine)?.done??0
  return {title:period.title,total:standings.reduce((n,v)=>n+v.total,0),done,mine,share:done?Math.round(1000*mine/done)/10:0}
}

function navigation(j:DailyJournal,all:GuidedTask[],timer:Timer|null,clock:number):Signal{
  const done=j.order.filter(p=>all.some(a=>a.id===p.id&&a.status==='done')).length
  const signal=(signal:GuideSignal,job:GuidedTask|null=null)=>({signal,job,done})
  if(!['live','preview'].includes(j.stage))return signal('idle')
  if(j.approach==='nothing')return signal('rest')
  // A handoff must not silently accept a different task on a later line,
  // even if the first line still matches the draft. A completed task is
  // expected to change revision only after the person has accepted the day.
  if(j.stage==='preview'&&j.order.some(p=>!all.some(a=>a.id===p.id&&a.revision===p.revision&&a.status!=='done')))return signal('stale')
  const pending=j.order.find(p=>!all.some(a=>a.id===p.id&&a.status==='done'))
  if(!pending){
    if(j.wish&&!j.wishDone)return signal('personal')
    return signal(j.order.length||j.wishDone?'complete':'idle')
  }
  const job=all.find(a=>a.id===pending.id)
  if(!job||j.order.some(p=>!all.some(a=>a.id===p.id)))return signal('stale')
  if(job.status==='blocked')return signal('blocked',job)
  if(job.revision!==pending.revision)return signal('stale',job)
  if(j.stage==='preview')return signal('review',job)
  if(j.mode==='paused')return signal('paused',job)
  if(j.mode!=='on')return signal('press',job)
  if(job.protected)return signal('press',job)
  const running=timer?.focus&&timer.started&&timer.started+timer.minutes*60000>clock
  const ours=timer?.focus&&timer.focus===j.driving&&timer.started===j.started
  if(running&&!ours)return signal('busy',job)
  if(j.driving===job.id)return signal(ours&&running?'focus':'break',job)
  return signal(j.driving?'follow':'ready',job)
}
export async function guideView(t:Team,recap=false,returnSince?:string){
  const {db,workspace,key,actor}=t,pk=personalKey(t)
  const at=new Date(),through=at.toISOString(),day=kyivDay(at)
  const [record,roster,{nodes},direction,timer]=await Promise.all([
    db.prepare('SELECT prefs_json prefs,settings_revision settings,day,journal_json journal,seen_at cursor,revision FROM lg_astra_guides WHERE '+privateRow).bind(...pk).first<Stored>(),
    readHours(t),planningCatalog(db,actor),
    db.prepare(`SELECT g.id,g.title,g.outcome,g.revision,g.updated_at edited,
        (SELECT selected_at FROM lg_core_directions WHERE workspace_id=g.workspace_id ORDER BY revision DESC LIMIT 1) selected
      FROM lg_core_goals g WHERE g.workspace_id=? AND ${currentDirectionGoal}`).bind(workspace).first<{
      id:string;title:string;outcome:string;revision:number;edited:string;selected:string|null}>(),
    db.prepare('SELECT name,revision,focus,started,minutes FROM lg_astra_companions WHERE '+privateRow).bind(...pk).first<Timer>(),
  ])
  const preferences=record?readPrivate<Preferences>(t,'preferences',record.settings,record.prefs):defaults()
  const journal:DailyJournal=record?.day===day?readPrivate<DailyJournal>(t,'journal',record.revision,record.journal):defaultJournal()
  if(!record?.settings)journal.stage='welcome'
  const rhythm=currentRhythm(preferences.rhythm,roster.week,day,at)
  const settings=record?.settings??0,revision=record?.revision??0
  const weekStart=midnight(dayOffset(day,-6))
  const since=returnSince??(recap?journal.recapSince:undefined)??record?.cursor??weekStart
  const personal=personalPlanningScope(actor)
  const scope=`e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?)) AND (${personal.sql})`
  const args=[workspace,JSON.stringify(nodes.map(n=>n.id)),...personal.args]
  const ids=JSON.stringify(journal.order.map(j=>j.id))
  const company=direction?.id??null
  const localDays=Array.from({length:7},(_,i)=>dayOffset(day,i-6)).map(d=>[d,midnight(d),midnight(dayOffset(d,1))])
  const [inbox,changed,meetings,jobs,stats,recent,busy]=await db.batch([
    db.prepare(`WITH latest AS (
      SELECT id,channel room,author source,substr(body,1,156) label,created_at at,
         count(*) OVER(PARTITION BY channel) n,row_number() OVER(PARTITION BY channel ORDER BY seq DESC) r
      FROM lg_team_messages WHERE workspace_id=? AND removed_at IS NULL AND channel IN (SELECT value FROM json_each(?)) AND member_id<>?
        AND created_at>? AND created_at<=?
        AND (? IS NULL OR NOT EXISTS(SELECT 1 FROM lg_chat_state st
          WHERE st.workspace_id=lg_team_messages.workspace_id AND st.seat=? AND st.target=json_array('room',lg_team_messages.channel)
          AND (st.muted=1 OR st.archived_through>=lg_team_messages.seq))))
      SELECT id,room,source,label,at,n FROM latest WHERE r=1 ORDER BY at DESC`)
      .bind(workspace,JSON.stringify(visibleRooms(t)),key,since,through,returnSince??null,chatSeat(t.actor)),
    db.prepare(`SELECT e.id,e.title label,e.updated_at at,e.end_date day,count(*) OVER() n FROM lg_core_plan_entries e
      WHERE ${scope} AND e.status<>'done' AND e.updated_at>? AND e.updated_at<=? AND NOT EXISTS(
        SELECT 1 FROM lg_core_plan_changes c WHERE c.workspace_id=e.workspace_id AND c.id=e.mutation_id AND c.actor_id=?)
      ORDER BY e.updated_at DESC,e.id LIMIT 2`).bind(...args,since,through,actor.userId),
    db.prepare(`SELECT id,title label,updated_at at,starts,count(*) OVER() n FROM lg_team_meetings
      WHERE workspace_id=? AND updated_at>? AND updated_at<=? AND member_id<>?
        AND EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?) ORDER BY updated_at DESC,id LIMIT 2`)
      .bind(workspace,since,through,key,key),
    db.prepare(`SELECT ${taskFields},coalesce(e.goal_id=?,0) company,
        CASE WHEN e.end_date<? THEN 0 WHEN e.end_date=? THEN 1 ELSE 2 END time
      FROM lg_core_plan_entries e ${joinGrade} WHERE ${scope} AND
        ((e.status<>'done' AND (e.start_date<=? OR e.status='active')) OR e.id IN (SELECT value FROM json_each(?)))
      ORDER BY (e.id IN (SELECT value FROM json_each(?))) DESC,e.status='blocked',urgent DESC,time,company DESC,
        (e.status='active') DESC,e.end_date,e.id LIMIT 20`).bind(company,day,day,...args,day,ids,ids),
    db.prepare(`WITH jobs AS (SELECT ${scoreColumns},e.status,e.end_date day,e.start_date start,e.goal_id goal
      FROM lg_core_plan_entries e ${joinGrade} WHERE ${scope})
      SELECT count(CASE WHEN goal=? AND status='done' AND points>0 THEN 1 END) linked,
      count(CASE WHEN goal=? THEN 1 END) target,count(CASE WHEN status<>'done' AND (day<=? OR (urgent=1 AND (start<=? OR status='active'))) THEN 1 END) risk
      FROM jobs`).bind(...args,company,company,day,day),
    db.prepare(`WITH last AS (SELECT e.id,e.title,e.end_date day,substr(e.progress,1,240) evidence,coalesce(e.goal_id=?,0) linked,
        ag.closed_at at,ag.due due,${scoreColumns}
      FROM lg_core_plan_entries e ${joinGrade} WHERE ${scope} AND e.status='done' AND ag.closed_at>=? AND ag.closed_at<=?)
      SELECT l.id,title,day,evidence,linked,at,points,count(*) OVER() completed,sum(points) OVER() xp,sum(linked) OVER() weeklyLinked,
        sum(due>=json_extract(d.value,'$[0]')) OVER() onTime FROM last l CROSS JOIN json_each(?) d WHERE points>0
        AND julianday(at)>=julianday(json_extract(d.value,'$[1]')) AND julianday(at)<julianday(json_extract(d.value,'$[2]'))
        ORDER BY at DESC,l.id LIMIT 4`)
      .bind(company,...args,weekStart,through,JSON.stringify(localDays)),
    db.prepare(`SELECT id,starts,ends FROM lg_team_meetings WHERE workspace_id=? AND ends>? AND starts<?
      AND (member_id=? OR EXISTS (SELECT 1 FROM json_each(guests) WHERE value=?)) ORDER BY starts LIMIT 1001`)
      .bind(workspace,through,midnight(dayOffset(day,1)),key,key),
  ])
  const chat=inbox.results as (Entry&{n:number})[],assigned=changed.results as (Entry&{n:number})[]
  const invites=meetings.results as (Entry&{starts:string;n:number})[]
  const items:Entry[]=[
    ...chat.map(({id,room,source,label,at})=>({kind:'chat' as const,id,room,source,label,at})),
    ...assigned.map(({label,id,day,at})=>({kind:'task' as const,label,id,day,at})),
    ...invites.map(({id,label,at,starts})=>({kind:'meeting' as const,id,label,at,day:kyivDay(new Date(starts))})),
  ]
  const published=direction?[direction.selected??'',direction.edited].sort().at(-1)!:''
  const change=!!direction&&published>since&&published<=through
  if(change)items.push({kind:'direction',label:direction.title,at:published})
  items.sort((a,b)=>b.at.localeCompare(a.at))
  const summary:GuideNews={since,through,first:!record?.cursor||recap&&since===weekStart,items,direction:change,messages:chat.reduce((n,m)=>n+m.n,0),
    jobs:assigned[0]?.n??0,meetings:invites[0]?.n??0}
  const {linked,target,risk}=stats.results[0] as {linked:number;target:number;risk:number}
  type Last=Contribution['results'][number]&Pick<Contribution,'xp'|'completed'|'onTime'|'weeklyLinked'>
  const last=recent.results as Last[]
  const current=jobs.results as GuidedTask[]
  const choices=current.filter(x=>x.status!=='done'&&(x.start<=day||x.status==='active')&&x.status!=='blocked').slice(0,14)
  const impact:Contribution={goal:direction?{title:direction.title,outcome:direction.outcome}:null,
    linked,target,weeklyLinked:last[0]?.weeklyLinked??0,nextId:choices.find(j=>j.company&&!j.protected)?.id??null,
    completed:last[0]?.completed??0,onTime:last[0]?.onTime??0,xp:last[0]?.xp??0,
    results:last.map(({id,title,day,evidence,linked,at,points})=>({id,title,day,evidence,linked,at,points})),
    sprint:journal.stage==='impact'||recap?await standing(t):null}
  const route=journal.order.flatMap(p=>current.filter(j=>j.id===p.id))
  const {signal,job:next,done}=navigation(journal,current,timer,at.getTime())
  const {mood,approach,stage,wish,wishDone,mode}=journal
  const first=choices.some(c=>c.id===journal.first)?journal.first:null
  const minutes=next?stepMinutes(next,journal):0
  const meetingsToday=busy.results as {id:string;starts:string;ends:string}[]
  const slot=next&&['review','press','paused','ready','follow'].includes(signal)&&
    !meetingsToday.some(m=>m.id===meetingId(t,next.id))?
    focusToday(day,rhythm.week,meetingsToday,minutes,at.getTime(),preferences.rhythm.custom?preferences.rhythm.pause:undefined):null
  const proof=sha(JSON.stringify([pk[2],day,revision,settings,roster.revision,company,direction?.revision,
    current.map(j=>[j.id,j.revision,j.status,j.protected,j.step]),risk]))
  const view:Guide={day,revision,settings,officialRevision:roster.revision,official:roster.week,rhythm,
    preferences,setup:settings>0,summary,impact,state:{mood,approach,stage,wish,wishDone,mode,first},choices,route,next,signal,done,
    total:journal.order.length,minutes,slot,risk,proof,remaining:journal.order.length-done,gentle:mood==='blue'||mood==='weary'||approach==='nothing',
    pilotName:timer?.name??companionFor(pk[2]).name}
  // A role or task reassignment while assembling this response must not
  // leave stale private details on the next screen.
  const shown=new Set([...current,...last,...assigned].map(j=>j.id))
  if(shown.size)t.endChecks.add(async()=>{
    const visible=await db.prepare(`SELECT count(*) n FROM lg_core_plan_entries e WHERE ${scope}
       AND e.id IN (SELECT value FROM json_each(?))`).bind(...args,JSON.stringify([...shown])).first<number>('n')
    if(visible!==shown.size)throw conflict()
  })
  if(invites.length)t.endChecks.add(async()=>{
    const visible=await db.prepare(`SELECT count(*) n FROM lg_team_meetings WHERE workspace_id=? AND id IN
      (SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?)`)
      .bind(workspace,JSON.stringify(invites.map(e=>e.id)),key).first<number>('n')
    if(visible!==invites.length)throw conflict()
  })
  return {view,record,roster,timer,journal,pk,scope,args,company,goalRevision:direction?.revision??null}
}
export type Snapshot=Awaited<ReturnType<typeof guideView>>
