import {createHmac} from 'node:crypto'
import {z} from 'zod'
import {planningCatalog} from '../../core-planning.ts'
import {dayOffset,kyivDay} from '../../../lib/team.ts'
import {conflict,parse,type Team} from '../access.ts'
import type {grant} from '../google.ts'

export type Google=Awaited<ReturnType<typeof grant>>
export type Mode='titles'|'blocks'|'paused'|'clean'
const calendarId=z.string().min(1).max(512).regex(/^[\w.%+@-]+$/).refine(x=>x.includes('@')&&!x.includes('..'))
export const config=z.object({id:calendarId,signer:z.hex().length(64)})
export type Link=z.infer<typeof config>
const date=z.object({dateTime:z.iso.datetime({offset:true}).optional(),date:z.iso.date().optional()})
const event=z.object({id:z.string().regex(/^[\w-]{2,1024}$/),etag:z.string().min(1).max(160).regex(/^"[^"\r\n]+"$/),
  summary:z.string().optional(),start:date,end:date,attendees:z.array(z.unknown()).optional(),attendeesOmitted:z.boolean().optional(),
  recurringEventId:z.string().optional(),recurrence:z.array(z.unknown()).optional(),description:z.string().optional(),
  location:z.string().optional(),attachments:z.array(z.unknown()).optional(),conferenceData:z.unknown().optional(),
  visibility:z.string().optional(),transparency:z.string().optional(),
  extendedProperties:z.object({private:z.record(z.string(),z.string()).optional()}).optional()})
type Event=z.infer<typeof event>
const page=z.object({items:z.array(event).default([]),nextPageToken:z.string().optional()})
const sign=(link:Link,parts:unknown)=>createHmac('sha256',Buffer.from(link.signer,'hex')).update(JSON.stringify(parts)).digest('hex')
const marker=(link:Link)=>sign(link,['mirror',link.id])
const instant=(v:Event['start'])=>v.dateTime?new Date(v.dateTime).toISOString():v.date
type Wanted=Required<Pick<Event,'summary'|'start'|'end'|'visibility'|'transparency'>>
const proof=(link:Link,slot:string,v:Event|Wanted)=>sign(link,[link.id,slot,instant(v.start),instant(v.end),
  v.summary,v.visibility,v.transparency||'opaque'])
export async function createCalendar(api:Google){
  const result=await api.call('','POST',{summary:'Workspace · bOS',timeZone:'Europe/Kyiv'})
  return parse(z.object({id:calendarId}),result).id
}
async function collect(t:Team,mode:Mode,link:Link){
  const wanted=new Map<string,Wanted>()
  if(mode==='clean')return wanted
  const {db,key,actor,workspace}=t
  const {nodes}=await planningCatalog(db,actor)
  const from=dayOffset(kyivDay(),-31),until=dayOffset(kyivDay(),366)
  const [meetings,tasks]=await Promise.all([
    db.prepare(`SELECT id,title,starts,ends FROM lg_team_meetings WHERE workspace_id=? AND
      (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))
      AND ends>? AND starts<? ORDER BY starts,id LIMIT 1001`)
      .bind(workspace,key,key,from,until).all<{id:string;title:string;starts:string;ends:string}>(),
    db.prepare(`SELECT e.id,e.title,e.end_date AS due,e.status FROM lg_core_plan_entries e
      WHERE e.workspace_id=? AND e.assignee_id=? AND e.kind IN ('sprint','task')
      AND e.node_id IN (SELECT value FROM json_each(?)) AND e.end_date BETWEEN ? AND ?
      AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c WHERE c.workspace_id=e.workspace_id AND c.id=e.id
        AND c.kind IN ('budget_draft','budget_review')) ORDER BY e.end_date,e.id LIMIT 1001`)
      .bind(workspace,key,JSON.stringify(nodes.map(n=>n.id)),from,until)
      .all<{id:string;title:string;due:string;status:string}>()
  ])
  // Fail closed on a partial local list. Never mistake overflow for deletion.
  if(meetings.results.length>1000||tasks.results.length>1000)throw conflict()
  for(const m of meetings.results){
    wanted.set(sign(link,['meeting',m.id]),{summary:mode==='titles'?m.title:'Workspace',
      start:{dateTime:m.starts},end:{dateTime:m.ends},visibility:'private',transparency:'opaque'})
  }
  for(const d of tasks.results){
    wanted.set(sign(link,['due',d.id]),{summary:(d.status==='done'?'✓ ':'')+(mode==='titles'?d.title:'Workspace · ⏱'),
      start:{date:d.due},end:{date:dayOffset(d.due,1)},visibility:'private',transparency:'transparent'})
  }
  return wanted
}

// Only touch an event previously written by this connector. If someone edited
// it or added guests in Calendar, leave it intact until the user resolves it.
function unchanged(v:Event,link:Link,slot:string){
  const tag=v.extendedProperties?.private
  return tag?.bos===marker(link)&&tag.proof===proof(link,slot,v)&&
    !v.recurringEventId&&!v.recurrence&&!v.attendees?.length&&!v.attendeesOmitted&&
    !v.location&&!v.description&&!v.attachments?.length&&!v.conferenceData
}
export async function reconcile(t:Team,api:Google,mode:Mode,link:Link,budget=8){
  const wanted=await collect(t,mode,link)
  const path='/'+encodeURIComponent(link.id)+'/events'
  const params=new URLSearchParams({privateExtendedProperty:'bos='+marker(link),maxResults:'1000',showDeleted:'false',
    fields:'items(id,etag,summary,start,end,visibility,transparency,recurringEventId,recurrence,location,description,attachments,conferenceData,attendees(email),attendeesOmitted,extendedProperties/private),nextPageToken'})
  let pages=0,skipped=0,remaining=0,synced=0
  const found=new Map<string,Event[]>()
  for(;;){
    if(++pages>8)throw conflict()
    const data=parse(page,await api.call(path+'?'+params))
    for(const v of data.items){
      const slot=v.extendedProperties?.private?.slot
      if(!slot||!/^[a-f0-9]{64}$/.test(slot)||v.extendedProperties?.private?.bos!==marker(link)){skipped++;continue}
      const existing=found.get(slot)??[]
      existing.push(v)
      found.set(slot,existing)
    }
    if(!data.nextPageToken)break
    params.set('pageToken',data.nextPageToken)
  }
  const put=(slot:string,next:Wanted)=>({...next,reminders:{useDefault:false},
    extendedProperties:{private:{bos:marker(link),slot,proof:proof(link,slot,next)}}})
  for(const [slot,rows] of found){
    const current=rows[0],next=wanted.get(slot)
    wanted.delete(slot)
    if(rows.length!==1||!unchanged(current,link,slot)){skipped+=rows.length;continue}
    if(next&&proof(link,slot,next)===proof(link,slot,current)){synced++;continue}
    if(budget--<=0){remaining++;continue}
    const url=path+'/'+encodeURIComponent(current.id)+'?sendUpdates=none'
    if(next){
      await api.call(url,'PATCH',put(slot,next),current.etag)
      synced++
    }else await api.call(url,'DELETE',undefined,current.etag)
  }
  for(const [slot,next] of wanted){
    if(budget--<=0){remaining++;continue}
    await api.call(path+'?sendUpdates=none','POST',put(slot,next))
    synced++
  }
  return {synced,skipped,remaining}
}
