import {z} from 'zod'
import {languages,type Language} from '../../lib/journey.ts'
import type {Daily,DailyFacts,Review,AgendaItem,Receipt,WorkCounts,WorkLog} from '../../lib/daily.ts'
import {dayOffset,kyivDay} from '../../lib/team.ts'
import {workingParts} from '../../lib/rhythm.ts'
import {planningHours} from './rhythm.ts'
import {weekdayIndex} from '../../lib/workday.ts'
import {personalPlanningScope,planningCatalog} from '../core-planning.ts'
import {audit,conflict,forbidden,input,line,now,parse,sha,type Team,type TeamEnv} from './access.ts'
import {midnight,personalKey,privateRow} from './expedition.ts'
import {joinGrade,scoreColumns} from './scores.ts'
import {focusToday,meetingId} from './slots.ts'
import {suggest,weeklyReview} from './day-note.ts'

const lang=z.enum(languages)
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('enable'),language:lang,enabled:z.boolean(),revision:z.number().int().nonnegative()}).strict(),
  z.object({action:z.literal('analyze'),language:lang,digest:z.string().regex(/^[a-f0-9]{64}$/),automatic:z.boolean()}).strict(),
])
const sentence=line(320).refine(s=>!/[<>\u202a-\u202e\u2066-\u2069]|https?:\/\/|www\.|[\w.]@[\w.]/i.test(s))
const noteSchema=z.object({summary:sentence,plan:sentence,tip:sentence}).strict()
const reviewRow=privateRow+' AND day=? AND language=?'
const lockMs=65_000,maxAttempts=4
type Setting={revision:number;language:Language|null}
type Run={day:string;digest:string;updated:string;result:string|null;attempts:number}
function readNote(row?:Run){
  if(!row?.result)return null
  try{return noteSchema.parse(JSON.parse(row.result))}
  catch{return null}
}
function reviewState(available:boolean,setting:Setting,language:Language,digest:string,previous?:Run):Review{
  const seconds=previous?Math.max(0,Math.ceil((Date.parse(previous.updated)+lockMs-Date.now())/1000)):0
  const busy=!!previous&&previous.result===null&&seconds>0
  const ready=readNote(previous)
  const state=!previous?'none':busy?'busy':!ready?'failed':previous.digest===digest?'ready':'changed'
  const retry=busy?seconds:previous&&previous.attempts>=maxAttempts?-1:seconds
  return {...setting,available,digest,state,retry,at:previous?.updated??null,auto:available&&setting.language===language&&!previous,
    note:state==='ready'?ready:null}
}

async function snapshot(t:Team,language:Language,available:boolean){
  const {db,actor,workspace}=t,date=kyivDay(),pk=personalKey(t)
  const [{nodes},schedule]=await Promise.all([planningCatalog(db,actor),planningHours(t)])
  const personal=personalPlanningScope(actor)
  const scope=`e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?)) AND (${personal.sql})`
  const args=[workspace,JSON.stringify(nodes.map(n=>n.id)),...personal.args]
  const days=Array.from({length:7},(_,i)=>dayOffset(date,i-6))
  const hours=workingParts(schedule.week,weekdayIndex(date),schedule.pause)
  const ranges=days.map(day=>[day,midnight(day),midnight(dayOffset(day,1))])
  const fields=`e.id,e.title,e.start_date start,e.end_date day,e.status,e.revision,${scoreColumns}`
  const from=`FROM lg_core_plan_entries e ${joinGrade}`
  const ranked=(blocked:boolean)=>db.prepare(`SELECT ${fields} ${from} WHERE ${scope}
    AND ${blocked?"e.status='blocked'":"e.status IN ('active','planned')"} AND (e.start_date<=? OR e.status='active')
    ORDER BY COALESCE(ag.urgent,0) DESC,(e.end_date<?) DESC,(e.end_date=?) DESC,
       (e.status='active') DESC,e.end_date,e.id LIMIT ${blocked?1:3}`).bind(...args,date,date,date)
  // Bound data returned to clients even on a high-volume day. Rank by due date,
  // never by the XP on offer. A single task (e.g. overdue and urgent) counts once.
  const [stats,picks,stuck,ledger,settings,run,meetings,timer]=await db.batch([
    db.prepare(`SELECT count(*) AS open,count(CASE WHEN e.end_date<? THEN 1 END) late,
      count(CASE WHEN e.end_date=? THEN 1 END) due,count(CASE WHEN e.status='active' THEN 1 END) active,
      count(CASE WHEN ag.urgent=1 AND (e.start_date<=? OR e.status='active') THEN 1 END) urgent,
      count(CASE WHEN e.status='blocked' AND e.start_date<=? THEN 1 END) blocked,
      count(CASE WHEN e.end_date<=? OR (ag.urgent=1 AND (e.start_date<=? OR e.status='active')) THEN 1 END) needed
      ${from} WHERE ${scope} AND e.status<>'done'`).bind(date,date,date,date,date,date,...args),
    ranked(false),ranked(true),
    db.prepare(`WITH days AS (SELECT json_extract(value,'$[0]') date,json_extract(value,'$[1]') a,
      json_extract(value,'$[2]') b FROM json_each(?)), work AS (
      SELECT ${fields},ag.closed_at closed,ag.due due ${from} WHERE ${scope} AND e.status='done'
      AND ag.member_id=? AND ag.closed_at>=? AND ag.closed_at<?), ranked AS (
        SELECT date,work.*,count(*) OVER (PARTITION BY date) completed,
          sum(points) OVER (PARTITION BY date) xp,sum(due>=date) OVER (PARTITION BY date) onTime,
          row_number() OVER (PARTITION BY date ORDER BY closed DESC,id) seq
        FROM work JOIN days ON julianday(closed)>=julianday(a) AND julianday(closed)<julianday(b) WHERE points>0)
      SELECT * FROM ranked WHERE seq<=8 ORDER BY date,seq`)
      .bind(JSON.stringify(ranges),...args,t.key,ranges[0][1].slice(0,10),dayOffset(date,1)),
    db.prepare('SELECT revision,language FROM lg_astra_digest_settings WHERE '+privateRow).bind(...pk),
    db.prepare('SELECT day,digest,attempts,result_json result,updated_at updated FROM lg_astra_reviews WHERE '+privateRow+
      ' AND day BETWEEN ? AND ? AND language=?').bind(...pk,days[0],date,language),
    db.prepare(`SELECT id,starts,ends FROM lg_team_meetings WHERE workspace_id=? AND ends>? AND starts<?
      AND (member_id=? OR EXISTS (SELECT 1 FROM json_each(guests) WHERE value=?)) ORDER BY starts LIMIT 1001`)
      .bind(workspace,now(),midnight(dayOffset(date,1)),t.key,t.key),
    db.prepare('SELECT started+minutes*60000 until FROM lg_astra_companions WHERE '+privateRow+' AND focus IS NOT NULL').bind(...pk),
  ])
  const counts=stats.results[0] as WorkCounts,focus=picks.results as AgendaItem[],blocker=(stuck.results[0] as AgendaItem|undefined)??null
  const history:WorkLog[]=days.map(date=>({date,completed:0,points:0,onTime:0,items:[]}))
  for(const row of ledger.results as (Receipt&{date:string;completed:number;xp:number;onTime:number;seq:number})[]){
    const {date:day,completed,xp,onTime,seq,...item}=row
    const bucket=history[days.indexOf(day)]
    if(seq===1)Object.assign(bucket,{completed,points:xp,onTime})
    bucket.items.push(item)
  }
  const facts:DailyFacts={date,language,counts,workday:hours.length>0,
    week:history.map(({completed,points,onTime})=>({completed,points,onTime})),
    queue:focus.map(j=>({tier:j.tier,urgent:!!j.urgent,active:j.status==='active',
      deadline:j.day<date?'overdue':j.day===date?'today':'later'}))}
  const digest=sha(JSON.stringify([pk[2],facts,focus.map(j=>j.id),blocker?.id,schedule.revision,schedule.settings]))
  const setting=settings.results[0] as Setting|undefined
  const runs=run.results as Run[]
  // Prior advice is a snapshot. Recompute the actual outcome above and never
  // feed yesterday's generated language into a new model request.
  for(const d of history){
    if(d.date===date)continue
    const note=readNote(runs.find(r=>r.day===d.date))
    if(note)d.advice=note
  }
  const review=reviewState(available,setting??{language:null,revision:0},language,digest,runs.find(r=>r.day===date))
  const first=focus[0],busy=meetings.results as {id:string;starts:string;ends:string}[]
  const until=(timer.results[0] as {until:number}|undefined)?.until??0
  const slot=!first||busy.some(b=>b.id===meetingId(t,first.id))||until>Date.now()?null:
    focusToday(date,schedule.week,busy,first.tier==='complex'?45:first.tier==='routine'?15:25,Date.now(),schedule.pause)
  const view:Daily={date,hours,slot,counts,history,focus,blocker,recommendation:suggest(facts,t.department),review}
  return {view,facts}
}

export async function daily(req:Request,t:Team,env:TeamEnv):Promise<Daily>{
  const body=req.method==='GET'?null:await input(req,action)
  const language=body?.language??parse(lang,new URL(req.url).searchParams.get('lang')??'uk')
  const internal=env.ASTRA_INTERNAL_REVIEW==='1'
  const provider=internal?undefined:env.ASTRA_DAILY,{db,fence}=t,pk=personalKey(t)
  const load=()=>snapshot(t,language,internal||!!provider)
  if(!body)return (await load()).view
  if(body.action==='enable'){
    if(body.enabled&&!internal&&!provider)throw forbidden()
    const [saved]=await db.batch([
      db.prepare(`INSERT INTO lg_astra_digest_settings(workspace_id,member_id,identity,language,revision)
        SELECT ?,?,?,?,? WHERE ${fence.sql} AND COALESCE((SELECT revision FROM lg_astra_digest_settings WHERE ${privateRow}),0)=?
        ON CONFLICT(workspace_id,member_id,identity) DO UPDATE SET language=excluded.language,revision=excluded.revision`)
        .bind(...pk,body.enabled?language:null,body.revision+1,...fence.values,...pk,body.revision),
      audit(t,'day.preference',t.key,{enabled:body.enabled}),
    ])
    if(!saved.meta.changes)throw conflict()
    return (await load()).view
  }
  if(!internal&&!provider)throw forbidden()
  const {view,facts}=await load(),{date,review}=view
  if(body.digest!==review.digest)throw conflict()
  if(review.state==='ready'||review.retry!==0||(body.automatic&&!review.auto))return view
  // An atomic claim across tabs and devices. No scheduled work: an automatic
  // request is possible only on a dashboard visit by an opted-in account.
  const stamp=crypto.randomUUID(),key=[...pk,date,language]
  const claim=await db.prepare(`INSERT INTO lg_astra_reviews(workspace_id,member_id,identity,day,language,digest,stamp,updated_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${fence.sql} ${body.automatic?
      `AND EXISTS(SELECT 1 FROM lg_astra_digest_settings WHERE ${privateRow} AND language=?) ON CONFLICT DO NOTHING`:
      `ON CONFLICT(workspace_id,member_id,identity,day,language) DO UPDATE SET
        digest=excluded.digest,stamp=excluded.stamp,result_json=NULL,updated_at=excluded.updated_at,attempts=attempts+1
        WHERE attempts<? AND updated_at<=? AND (result_json IS NULL OR result_json='{}' OR digest<>excluded.digest)`}`)
    .bind(...key,review.digest,stamp,now(),...fence.values,...(body.automatic?[...pk,language]:
      [maxAttempts,new Date(Date.now()-lockMs).toISOString()])).run()
  if(!claim.meta.changes)return (await load()).view
  await t.validate()
  let result='{}'
  if(internal)result=JSON.stringify(noteSchema.parse(weeklyReview(facts,t.department)))
  else if(provider)try{
    const response=await provider.fetch('https://astra.internal/day',{method:'POST',signal:AbortSignal.timeout(55_000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({channel:sha('daily/'+pk[2]),facts})})
    if(response.ok){
      const text=await response.text()
      if(text.length<=4096)result=JSON.stringify(noteSchema.parse(JSON.parse(text)))
    }
  }catch{/* Preserve the local plan even when the optional advisor is unavailable. */}
  const fresh=await load()
  if(fresh.view.date!==date||fresh.view.review.digest!==review.digest)result='{}'
  const [saved]=await db.batch([
    db.prepare(`UPDATE lg_astra_reviews SET result_json=?,updated_at=? WHERE ${reviewRow} AND stamp=? AND ${fence.sql}`)
      .bind(result,now(),...key,stamp,...fence.values),
    audit(t,'day.analysis',t.key,{date,language,received:result!=='{}'}),
    db.prepare(`DELETE FROM lg_astra_reviews WHERE ${privateRow} AND day<?`).bind(...pk,dayOffset(date,-30)),
  ])
  if(!saved.meta.changes)throw conflict()
  return (await load()).view
}

// Resolve today's advice on each private chat read. Never put underlying
// task details, changing totals, or conversation text into a model prompt.
export async function privateSummary(t:Team,language:Language){
  const {view,facts}=await snapshot(t,language,false)
  const note=view.review.note??weeklyReview(facts,t.department)
  return [note.summary,note.plan,note.tip]
}
