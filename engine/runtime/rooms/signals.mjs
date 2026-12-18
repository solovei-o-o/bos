import {incomingCalls} from './live.mjs'
import {joins,unreadWhere,followUp} from './reception.mjs'
import {digest,requireThat} from './base.mjs'
import {counters} from './signal-cache.mjs'

// Same CRM predicate as the conversation. The global messenger only needs
// counts and the opaque ID of an incoming call, never a customer's identity.
export function signals(ctx){
  const {db,workspace,scope,person}=ctx
  const from=' FROM bos_rooms r JOIN lg_leads l ON l.workspace_id=r.workspace AND l.id=r.lead'+joins+
    ' WHERE r.workspace=? AND ('+scope.sql+')'
  const args=[workspace,...scope.args]
  const call=queueCall(ctx,from,args)
  const now=Date.now(),stamp=new Date(now).toISOString()
  const key=digest(JSON.stringify([workspace,person,ctx.staff.role,ctx.staff.appRole,scope.sql,scope.args]))
  const cache=counters(db)
  const previous=cache.get(key)
  if(previous&&now>=previous.at&&now<previous.until)return {...previous.counts,call}
  const {next,...counts}=db.prepare(`SELECT count(*) rooms,count(*) FILTER(WHERE ${unreadWhere}) unread,
    count(*) FILTER(WHERE ${followUp}) due,count(*) FILTER(WHERE l.operator_id IS NULL) unclaimed,
    min(r.follow_at) FILTER(WHERE r.follow_at>? AND r.stage NOT IN ('resolved','closed')) next,
    count(*) FILTER(WHERE EXISTS(SELECT 1 FROM bos_documents_issued d WHERE d.room=r.id AND d.status='pending')) signing`+from)
      .get(person,stamp,stamp,...args)
  if(cache.size>=128)cache.clear()
  cache.set(key,{counts,at:now,until:Math.min(now+12000,next?Date.parse(next):Infinity)})
  return {...counts,call}
}
function queueCall(ctx,from,args){
  for(const c of incomingCalls(ctx)){
    const ok=ctx.db.prepare('SELECT l.operator_id id'+from+' AND r.id=? AND r.suspended=0').get(...args,c.room)
    if(!ok)continue
    if(!ok.id&&ctx.staff.role==='operator')return {id:c.id,unassigned:true}
    return {id:c.id,room:c.room}
  }
  return null
}
export function quality(ctx,b){
  const {db,workspace,scope}=ctx
  const days=b.days??7
  requireThat([7,30,90].includes(days))
  const stamp=Date.now(),since=new Date(stamp-86400000*days).toISOString()
  // Cohort of inquiries opened in this window. A response is a shared text
  // or a delivered proposal, never a read marker or an internal note.
  // Resolve the authorized cohort once. The two time-ordered indexes
  // let each case stop at the first qualifying question and reply.
  const metrics=db.prepare(`WITH cases AS MATERIALIZED (
    SELECT r.id,r.stage,(SELECT at FROM bos_events e WHERE e.room=r.id AND e.visibility='shared'
      AND e.side='client' AND e.kind='message' ORDER BY e.at LIMIT 1) asked
    FROM bos_rooms r JOIN lg_leads l ON l.workspace_id=r.workspace AND l.id=r.lead ${joins}
    WHERE r.workspace=? AND (${scope.sql}) AND r.created>=? AND r.created<=?
    AND l.is_test=0 AND l.duplicate_of IS NULL AND l.quality_status='valid'
    ${ctx.staff.role==='operator'?' AND l.operator_id IS NOT NULL':''}
  ), delays AS MATERIALIZED (
    SELECT cast(round((julianday((SELECT at FROM bos_events e WHERE e.room=c.id AND e.visibility='shared'
      AND e.side='staff' AND e.kind IN ('message','proposed') AND e.at>=c.asked ORDER BY e.at LIMIT 1))
      -julianday(c.asked))*86400) AS INTEGER) seconds FROM cases c WHERE c.asked IS NOT NULL
  ), ranked AS (
    SELECT seconds,row_number() OVER(ORDER BY seconds) rn,count(*) OVER() n FROM delays WHERE seconds IS NOT NULL
  ), totals AS (
    SELECT count(*) opened,count(*) FILTER(WHERE stage IN ('resolved','closed')) resolved,count(asked) asked,
      (SELECT count(seconds) FROM delays) answered,
      (SELECT round(avg(seconds)) FROM ranked WHERE rn IN ((n+1)/2,(n+2)/2)) medianSeconds
    FROM cases
  ), reviews AS (
    SELECT count(*) FILTER(WHERE state='accepted') accepted,count(rate) ratings,round(avg(rate),2) stars
    FROM bos_decisions d JOIN cases c ON c.id=d.room
  ) SELECT * FROM totals CROSS JOIN reviews`).get(workspace,...scope.args,since,new Date(stamp).toISOString())
  return {days,since,asOf:stamp,...metrics}
}


// Agenda is a current view of the canonical follow-up. Never create a shadow
// meeting, send invitations or copy names to external feeds or task history.
export function agenda(ctx,b){
  const {db,workspace,scope,staff}=ctx
  const instant=s=>typeof s==='string'&&s.length===24&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s
  requireThat(instant(b.from)&&instant(b.end)&&b.end>b.from&&Date.parse(b.end)-Date.parse(b.from)<=10*86400000)
  const operator=staff.role==='operator'
  const rows=db.prepare(`SELECT r.id,r.follow_at AS starts,r.name,p.name AS desk,l.operator_id AS manager
    FROM bos_rooms r JOIN lg_leads l ON l.workspace_id=r.workspace AND l.id=r.lead`+joins+`
    WHERE r.workspace=? AND r.follow_at>=? AND r.follow_at<? AND r.stage NOT IN ('resolved','closed') AND r.suspended=0
      AND (`+scope.sql+')'+(operator?' AND l.operator_id=?':'')+
    ' ORDER BY r.follow_at,r.id LIMIT 501').all(workspace,b.from,b.end,...scope.args,...(operator?[staff.userId]:[]))
  // Confirmed customer appointments live alongside personal follow-ups.
  // Reapply today's CRM access to every entry, including shared calendars.
  const booked=db.prepare(`SELECT r.id,v.starts,r.name,p.name desk,v.host manager
    FROM bos_appointments v JOIN bos_rooms r ON r.id=v.room JOIN lg_leads l ON l.workspace_id=r.workspace AND l.id=r.lead`+joins+`
    WHERE r.workspace=? AND v.starts>=? AND v.starts<? AND r.suspended=0
      AND (`+scope.sql+')'+(operator?' AND l.operator_id=?':'')+
    ' ORDER BY v.starts,r.id LIMIT 501').all(workspace,b.from,b.end,...scope.args,...(operator?[staff.userId]:[]))
  const items=rows.slice(0,500).map(({id,starts,name,desk,manager})=>({id,starts,name,desk,mine:manager===staff.userId}))
  for(const {id,starts,name,desk,manager} of booked)items.push({id,starts,name,desk,mine:manager===staff.userId,booking:true})
  if(booked.length)items.sort((a,b)=>a.starts.localeCompare(b.starts)||a.id.localeCompare(b.id))
  return {items:items.slice(0,500),more:rows.length+booked.length>500}
}
