import type {LineProgress} from '../lib/telnyx-holds.ts'
import {civilCalendar} from '../lib/civil-calendar.ts'
import {clientZone} from '../lib/callback-time.ts'

const earliest=[0,2,5,8,11,14]
const calendar=civilCalendar(clientZone)
const lookback=28
export type TrafficDay={
  day:number;attempts:number;distinctCalls:number;connections:number;errors:number
}

// A daily snapshot describes the start of the LA day. Keep only the meter
// needed to advance it, with no contact, employee or line identifiers.
type Meter={
  version:2;step:number;age:number;idle:number;light:number;sinceRaise:number;credit:number;weak:number
  reason:LineProgress['reason'];qualified:number[]
}
type Resume={meter:Meter;from:number}

// On first use, replay up to 28 complete days. Afterwards apply only the
// days since the last snapshot. Replaying a moving window from step 30 every
// morning could reward a line on a day it was idle when an old bad day expired.
export function evaluateProgress(rows:TrafficDay[],prior?:Resume) {
  const meter:Meter=prior?{...prior.meter,qualified:[...prior.meter.qualified]}:
    {version:2,step:30,age:0,idle:0,light:0,sinceRaise:2,credit:0,weak:0,reason:'new',qualified:[]}
  const byDay=new Map<number,TrafficDay>()
  let attempts=0,connections=0,errors=0
  for(const row of rows){
    if(!row.attempts||!Number.isInteger(row.day)||row.day<0||row.day>=lookback||byDay.has(row.day))continue
    byDay.set(row.day,row)
    attempts+=row.attempts
    connections+=row.connections
    errors+=row.errors
  }
  for(let day=prior?.from??0;day<lookback;day++){
    const traffic=byDay.get(day)
    // Ages of qualifying days are counted from the current LA date.
    meter.qualified=meter.qualified.map(n=>n+1).filter(n=>n<=lookback)
    meter.credit=Math.min(meter.credit,meter.qualified.length)
    meter.sinceRaise=Math.min(2,meter.sinceRaise+1)
    if(!traffic&&!meter.age)continue
    meter.age=Math.min(14,meter.age+1)
    // Maintenance has a lower threshold than advancement. A quiet weekend
    // is normal. A single call per day cannot retain a heavy-use allowance.
    // Use recipients, not raw attempts, so repeated dials never prop it up.
    const recipients=traffic?.distinctCalls??0
    meter.light=recipients*4<meter.step?meter.light+1:0
    meter.idle=recipients*4<30?Math.min(14,meter.idle+1):0
    const reset=meter.idle===14
    const reduce=reset||meter.light===7
    if(reduce){
      meter.step=reset?30:Math.max(30,meter.step-10)
      if(reset)meter.age=0
      meter.credit=meter.weak=meter.light=0
      meter.reason='inactive'
    }
    if(!traffic)continue
    const trouble=traffic.attempts>=10&&traffic.errors*5>=traffic.attempts
    const quiet=traffic.attempts>=15&&!traffic.connections
    if(trouble||quiet){
      meter.reason=trouble?'errors':'quality'
      meter.credit=0
      if(!reduce&&++meter.weak===2){meter.step=Math.max(30,meter.step-10);meter.weak=meter.light=0}
      continue
    }
    if(reduce)continue
    const weakReplies=traffic.connections*10<traffic.distinctCalls
    if(traffic.distinctCalls<meter.step/2||weakReplies){
      meter.reason=weakReplies?'quality':'volume'
      continue
    }
    meter.qualified.push(1)
    meter.weak=0
    meter.credit=Math.min(2,meter.credit+1)
    const next=earliest[(meter.step-30)/10+1]
    if(next!==undefined&&meter.credit===2&&meter.age>=next&&meter.sinceRaise>=2){
      meter.step+=10
      meter.credit=meter.sinceRaise=0
    }
    meter.reason=meter.step===80?'steady':'pace'
  }
  const {step,reason,credit,age,sinceRaise}=meter
  const report:LineProgress={step,activeDays:byDay.size,qualifiedDays:meter.qualified.length,attempts,connections,errors,reason}
  const next=earliest[(step-30)/10+1]
  if(next!==undefined){
    // This is a lower bound. The line needs eligible activity to advance.
    report.next={step:step+10,credit,days:Math.max(1,2-credit,2-sinceRaise,next-age)}
  }
  return {report,meter}
}

export function progress(rows:TrafficDay[]):LineProgress {
  return evaluateProgress(rows).report
}

type Basis={number:string;firstUse:string|null;restart:string|null;cached:string|null}
type DailyResult=TrafficDay & {number:string}
const empty=()=>progress([])
function summary(raw:string){
  const {meter,...report}=JSON.parse(raw) as LineProgress & {meter?:Meter}
  return {meter,report}
}
// Only the manager's 12 s display poll can reuse an estimate before today's
// first claim. Scope by DB binding, workspace, line, LA day and reset. Routing,
// authorizations and the actual debit always skip this memo. No contacts in it.
type Memo={until:number;report:LineProgress}
const estimates=new WeakMap<D1Database,Map<string,Memo>>()

// Windows are bound as JSON so LA's 23/25-hour dates remain exact. The range
// probes use the existing workspace/number/time index. Only aggregates leave D1.
export const progressSql=`SELECT n.value number,d.key day,count(*) attempts,
   count(DISTINCT CASE WHEN c.ended_at IS NOT NULL AND c.outcome IN ('completed','busy','declined','missed','no_answer')
      THEN a.destination END) AS distinctCalls,
   count(DISTINCT CASE WHEN c.outcome='completed' AND c.ended_at IS NOT NULL AND c.voicemail=0 AND c.answered_at IS NOT NULL AND
       (c.human_confirmed=1 OR round((julianday(c.ended_at)-julianday(c.answered_at))*86400000)>=30000) THEN a.destination END) connections,
   sum(c.outcome IN ('failed','unavailable') OR c.ended_at IS NULL) errors
  FROM json_each(?) n CROSS JOIN json_each(?) d
  CROSS JOIN lg_telnyx_consumed a INDEXED BY lg_telnyx_usage_by_number
  JOIN lg_telnyx_calls c ON c.workspace_id=a.workspace_id AND c.id=a.call_id AND c.direction='outbound'
  WHERE a.workspace_id=? AND a.number=n.value AND a.started_at>=json_extract(d.value,'$[0]')
    AND a.started_at<json_extract(d.value,'$[1]') AND c.line_number=a.number
    AND NOT EXISTS (SELECT 1 FROM lg_leads l WHERE l.workspace_id=a.workspace_id AND l.id=c.lead_id AND l.is_test=1)
  GROUP BY n.value,d.key ORDER BY n.value,d.key`

// A manual spam hold resets history before the next increase. A reduction to
// low volume also restarts progress when the low-volume ceiling is lifted.
export type ProgressRead='read'|'poll'|'claim'
export async function lineProgress(db:D1Database,w:string,items:Basis[],since:string,mode:ProgressRead) {
  const result=new Map<string,LineProgress>()
  const pending:(Basis & {previous?:{day:string;meter:Meter}})[]=[]
  const cacheKey=({number,restart}:Basis)=>JSON.stringify([w,since,number,restart])
  const now=Date.now()
  const memo=mode==='poll' ? estimates.get(db)??new Map<string,Memo>() : null
  if(memo)estimates.set(db,memo)
  for(const item of items){
    if(!item.firstUse||item.firstUse>=since){result.set(item.number,empty());continue}
    const snapshot=item.cached?JSON.parse(item.cached) as {day:string;basis:string;summary:string}:null
    const saved=snapshot&&snapshot.basis===(item.restart??'')?summary(snapshot.summary):null
    if(saved&&snapshot?.day===since){
      result.set(item.number,saved.report)
      continue
    }
    const cached=memo?.get(cacheKey(item))
    if(cached&&cached.until>now)result.set(item.number,cached.report)
    else pending.push({...item,previous:saved?.meter?.version===2&&snapshot?
      {day:snapshot.day,meter:saved.meter}:undefined})
  }
  if(!pending.length)return result
  const laDay=calendar.date(Date.parse(since))
  const bounds=Array.from({length:lookback+1},(_,i)=>calendar.boundary(laDay,i-lookback))
  const days=bounds.slice(0,lookback).map((from,i)=>[from,bounds[i+1]])
  const stats=await db.prepare(progressSql).bind(JSON.stringify(pending.map(x=>x.number)),JSON.stringify(days),w)
    .all<DailyResult>()
  const save:D1PreparedStatement[]=[]
  for(const line of pending){
    const {number,restart,previous}=line
    const history=stats.results.filter(r=>r.number===number&&(!restart||days[r.day][0]>=restart))
    const from=previous?bounds.indexOf(previous.day):-1
    const {report:value,meter}=evaluateProgress(history,previous&&from>=0?{from,meter:previous.meter}:undefined)
    // Include a small, anonymous trail from the same calculation, without
    // fetching call detail or looking up any contacts when an admin expands it.
    const recent=history.filter(r=>r.day>=lookback-14)
    if(recent.length)value.recent=recent.map(({day,attempts,distinctCalls,connections,errors})=>({
      date:calendar.date(Date.parse(days[day][0])),attempts,recipients:distinctCalls,connections,errors,
    }))
    result.set(number,value)
    if(memo){
      if(memo.size>=128)memo.clear()
      memo.set(cacheKey(line),{until:now+60_000,report:value})
    }
    // Only a gateway claim freezes a summary. Reads, admin previews, shift
    // reports and pre-work checks never write anything.
    if(mode==='claim')save.push(db.prepare(`INSERT INTO lg_telnyx_line_days(workspace_id,number,day,basis,summary)
      VALUES(?,?,?,?,?) ON CONFLICT(workspace_id,number,day) DO UPDATE SET basis=excluded.basis,summary=excluded.summary
      WHERE excluded.basis>lg_telnyx_line_days.basis`).bind(w,number,since,restart??'',JSON.stringify({...value,meter})))
  }
  if(save.length){
    const written=await db.batch(save)
    // Two tabs may reach the first claim at once. Both must honor the same
    // persisted policy, even if a late carrier result arrived between them.
    const raced=pending.filter((_,i)=>!written[i].meta.changes).map(item=>item.number)
    if(raced.length){
      const actual=await db.prepare(`SELECT number,summary FROM lg_telnyx_line_days
        WHERE workspace_id=? AND day=? AND number IN (SELECT value FROM json_each(?))`)
        .bind(w,since,JSON.stringify(raced)).all<{number:string;summary:string}>()
      if(actual.results.length!==raced.length)throw Error('Missing daily outbound limits')
      for(const row of actual.results)result.set(row.number,summary(row.summary).report)
    }
  }
  return result
}
