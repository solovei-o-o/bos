import {reveal} from './payables/private.ts'
import {hasKey} from './sealed.ts'
import {recordEnv} from './private-records.ts'
import {mentionInbox} from './mentions.ts'
import {chatSeat} from '../chat-key.ts'
import {memberSpaces,visibleRooms} from './room-access.ts'
import {z} from 'zod'
import {dayOffset,kyivDay,type Room} from '../../lib/team.ts'
import type {AlertFeed,WorkAlert} from '../../lib/team-alerts.ts'
import {unreadConversations} from '../core-comms.ts'
import {planningCatalog,personalPlanningScope} from '../core-planning.ts'
import {leadScope} from '../leadgen.ts'
import {manualContactSql} from '../manual-contact.ts'
import {input,now,sha,type Team} from './access.ts'

export type Audience=Pick<Team,'workspace'|'key'|'department'|'approver'|'owner'|'full'|'finance'|'revision'>&{
  actor:Pick<Team['actor'],'workspaceId'|'userId'|'role'|'membershipId'|'membershipRole'|'membershipRevision'|'appRole'|'projectIds'|'ownerMailboxKey'>
}

// An ID is valid for one principal in one workspace. It is never a capability.
export const alertIdentity=(a:Audience)=>sha(JSON.stringify([a.workspace,a.key,a.actor.userId,a.owner?a.actor.ownerMailboxKey:null]))
const minute=60_000
const day=1440*minute
const url=(view:string,extra:Record<string,string>)=>'/crm?'+new URLSearchParams({view,...extra})
const mark=z.object({ids:z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1).max(80)}).strict()

// Project a small, current inbox from the original records. Removed tasks,
// decisions and access changes never leave a second copy in an event log.
export async function alertRows(db:D1Database,a:Audience,instant=Date.now()){
  const {workspace:w,key:k,actor}=a
  const at=new Date(instant).toISOString(),today=kyivDay(new Date(instant))
  const recent=new Date(instant-7*day).toISOString()
  const identity=alertIdentity(a)
  const events:WorkAlert[]=[]
  function add(source:string,row:Omit<WorkAlert,'id'|'read'>){
    events.push({...row,read:false,id:sha(JSON.stringify([identity,row.kind,source]))})
  }
  const personal=personalPlanningScope(actor)
  const [{nodes},spaces]=await Promise.all([planningCatalog(db,actor),memberSpaces(db,a)])
  const checks=[
    db.prepare(`SELECT m.channel,count(*) AS total,max(m.seq) AS latest,max(m.created_at) AS at,
        max(CASE WHEN instr(m.mentions,?)>0 OR EXISTS(SELECT 1 FROM lg_team_messages parent
          WHERE parent.id=m.reply AND parent.workspace_id=m.workspace_id AND parent.channel=m.channel
            AND parent.removed_at IS NULL AND parent.sender_scope=?) THEN printf('%020d',m.seq)||m.id END) AS personal
      FROM lg_team_messages m LEFT JOIN lg_team_read r ON r.workspace_id=m.workspace_id
      AND r.member_id=? AND r.channel=m.channel
      WHERE m.workspace_id=? AND m.removed_at IS NULL AND NOT EXISTS(
        SELECT 1 FROM lg_chat_state st WHERE st.workspace_id=m.workspace_id AND st.seat=?
        AND st.target=json_array('room',m.channel) AND st.muted=1)
        AND m.channel IN (SELECT value FROM json_each(?)) AND m.member_id<>? AND m.seq>coalesce(r.seq,0)
      GROUP BY m.channel`).bind(mentionInbox(actor),chatSeat(actor),k,w,chatSeat(actor),JSON.stringify(visibleRooms({...a,spaces})),k),
    unreadConversations(db,actor),
    db.prepare(`SELECT e.id,e.title,e.end_date AS deadline,e.updated_at AS at FROM lg_core_plan_entries e
      WHERE e.workspace_id=? AND e.kind='task' AND e.assignee_id=? AND e.status<>'done'
      AND e.node_id IN (SELECT value FROM json_each(?)) AND ${personal.sql}
      AND (e.end_date BETWEEN ? AND ? OR e.updated_at>=?)
      ORDER BY e.end_date=? DESC,e.updated_at DESC,e.id LIMIT 16`)
      .bind(w,k,JSON.stringify(nodes.map(n=>n.id)),...personal.args,dayOffset(today,-30),dayOffset(today,1),recent,today),
    db.prepare(`SELECT id,starts,ends,title,member_id AS host,created_at AS at FROM lg_team_meetings
      WHERE workspace_id=? AND ends>? AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))
      AND (starts<=? OR (member_id<>? AND created_at>=?)) ORDER BY starts,id LIMIT 10`)
      .bind(w,at,k,k,new Date(instant+15*minute).toISOString(),k,recent),
    db.prepare(`SELECT id,member_id AS member,requester,state,purpose,revision,
      coalesce(matched_at,reviewed_at,created_at) AS at,matched_at AS matched
      FROM lg_team_requests WHERE workspace_id=? AND (
        (state='pending' AND member_id<>? AND ?=1 AND (?=1 OR department=?))
        OR (member_id=? AND state IN ('approved','declined') AND coalesce(matched_at,reviewed_at)>=?)
        OR (state='approved' AND ?=1 AND matched_at IS NULL AND reviewed_at>=?))
      ORDER BY state='pending' DESC,at DESC,id LIMIT 16`).bind(w,k,+a.approver,+a.full,a.department,k,recent,+a.finance,recent),
    db.prepare(`SELECT r.id,r.purpose,c.stage,c.revision,c.updated_at AS at FROM lg_ap_cases c
      JOIN lg_team_requests r ON r.workspace_id=c.workspace_id AND r.id=c.request_id AND r.state='approved'
      JOIN lg_ap_trail a ON a.workspace_id=c.workspace_id AND a.target=c.request_id AND a.revision=c.revision
      WHERE c.workspace_id=? AND c.updated_at>=? AND a.actor<>? AND (
        (r.member_id=? AND c.stage='hold') OR (r.member_id<>? AND ? AND c.stage IN ('review','verify','approved','hold')))
      ORDER BY c.updated_at DESC,r.id LIMIT 16`).bind(w,recent,actor.userId,k,k,+a.finance),
  ]
  if(actor.appRole==='manager'&&actor.role==='operator'){
    const scope=leadScope(actor,'l','assigned')
    checks.push(db.prepare(`SELECT l.id,l.callback_at AS at FROM lg_leads l
      WHERE l.workspace_id=? AND l.operator_id=? AND l.confirmation_status='callback' AND l.is_test=0
      AND l.callback_at IS NOT NULL AND julianday(l.callback_at) BETWEEN julianday(?) AND julianday(?)
      AND ${manualContactSql('l')} AND ${scope.sql}
      ORDER BY julianday(l.callback_at) DESC,l.id LIMIT 8`)
      .bind(w,actor.userId,new Date(instant-day).toISOString(),new Date(instant+5*minute).toISOString(),...scope.args))
  }
  const [rooms,privateItems,plans,meetings,expenses,finance,calls]=await db.batch(checks)
  for(const r of rooms.results as {channel:Room;total:number;latest:number;at:string;personal?:string}[]){
    add(r.channel+':'+r.latest,{kind:'room',topic:'chat',room:r.channel,title:spaces.get(r.channel)?.title,count:r.total,at:r.at,...(r.personal?{attention:true}:{}),
      href:url('chat',{room:r.channel,...(r.personal?{at:r.personal.slice(20)}:{})})})
  }
  for(const m of privateItems.results as {kind:'mail'|'chat';at:string;thread:string;name:string;id:string;unread:number}[]){
    add(m.id,{kind:m.kind==='mail'?'mail':'message',topic:m.kind,at:m.at,count:m.unread,title:m.name,
      href:url(m.kind,{mode:'personal',thread:m.thread})})
  }
  for(const p of plans.results as {id:string;title:string;deadline:string;at:string}[]){
    const kind=p.deadline<today?'late':p.deadline===today?'due':'task'
    add(JSON.stringify([p.id,p.deadline]),{topic:'tasks',kind,day:p.deadline,title:p.title,at:p.at,
      href:url('plan',{entry:p.id,day:p.deadline})})
  }
  for(const m of meetings.results as {id:string;starts:string;ends:string;title:string;host:string;at:string}[]){
    const soon=Date.parse(m.starts)<=instant+15*minute
    add(JSON.stringify([m.id,m.starts]),{topic:'calendar',kind:soon?'meeting':'invite',at:m.starts,title:m.title,
      href:url('calendar',{day:kyivDay(new Date(m.starts)),meeting:m.id})})
  }
  const touched=new Set<string>()
  for(const f of finance.results as {id:string;purpose:string;stage:string;revision:number;at:string}[]){
    const title=hasKey(recordEnv(a))?reveal(a,f.id,'purpose',f.purpose).slice(0,120):undefined
    touched.add(f.id)
    add('ap.'+f.id+':'+f.revision,{kind:f.stage==='hold'?'clarify':'settle',topic:'finance',at:f.at,title,href:url('finance',{show:'payables',item:f.id})})
  }
  for(const f of expenses.results as {id:string;member:string;state:'pending'|'approved'|'declined';purpose:string;at:string;revision:number;matched:string|null}[]){
    if(touched.has(f.id))continue
    const kind=f.state==='pending'?'review':f.member!==k?'settle':f.matched?'matched':f.state
    const title=hasKey(recordEnv(a))?reveal(a,f.id,'purpose',f.purpose).slice(0,120):undefined
    add(f.id+':'+f.revision,{kind,topic:'finance',at:f.at,title,href:url('finance',{request:f.id})})
  }
  for(const c of (calls?.results??[]) as {id:string;at:string}[]){
    add(c.id+':'+c.at,{kind:'callback',topic:'calls',at:c.at,href:'/manager?'+new URLSearchParams({tab:'leads',lead:c.id})})
  }
  if(!events.length)return events
  const receipts=await db.prepare(`SELECT event FROM lg_team_alert_reads WHERE workspace_id=? AND member_id=?
    AND event IN (SELECT value FROM json_each(?))`).bind(w,k,JSON.stringify(events.map(r=>r.id))).all<{event:string}>()
  const read=new Set(receipts.results.map(r=>r.event))
  for(const row of events)row.read=read.has(row.id)
  const urgent=new Set(['meeting','callback','due','late','review'])
  return events.sort((x,y)=>Number(x.read)-Number(y.read)||Number(urgent.has(y.kind))-Number(urgent.has(x.kind))
    || Date.parse(y.at)-Date.parse(x.at)||x.id.localeCompare(y.id))
}

export async function alerts(req:Request,t:Team,publicKey:string|null):Promise<AlertFeed>{
  const markIds=req.method==='GET'?null:new Set((await input(req,mark)).ids)
  const rows=await alertRows(t.db,t)
  if(markIds){
    const visible=rows.filter(r=>!r.read&&markIds.has(r.id))
    if(visible.length){
      const {workspace,key,db,fence}=t
      await db.prepare(`INSERT OR IGNORE INTO lg_team_alert_reads(workspace_id,member_id,event,seen_at)
        SELECT ?,?,value,? FROM json_each(?) WHERE ${fence.sql}`)
        .bind(workspace,key,now(),JSON.stringify(visible.map(r=>r.id)),...fence.values).run()
      for(const row of visible)row.read=true
    }
  }
  return {rows,publicKey,identity:alertIdentity(t)}
}
