import {enrol} from './care.mjs'
import {conversation} from '../funnels.mjs'
import {leadScope,resolveSiteActor,fullWorkspace} from '../core.mjs'
import {requireThat,available,current,permit,digest,isToken,uid,token,isId,time,validates,single,paragraph,stamp,emit,label,rate} from './base.mjs'

const brand=db=>{
  const doc=db.prepare('SELECT content FROM bos_documents ORDER BY revision DESC LIMIT 1').get()
  const {mark='',tone='violet'}=db.prepare('SELECT tone,mark FROM bos_identity WHERE singleton=1').get()||{}
  return {company:JSON.parse(doc.content).company,mark,tone}
}
const origin=ctx=>ctx.env.LEADGEN_SITE_ORIGIN
const cookieName=ctx=>'__Host-bosclient-'+digest(origin(ctx)).slice(0,16)
const life=12*3600
const cookie=(ctx,value,seconds=life)=>cookieName(ctx)+'='+value+'; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Strict; Path=/'
const activeSource=` FROM lg_sources s JOIN lg_teams g ON g.workspace_id=s.workspace_id AND g.id=s.team_id AND g.active=1
  JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id AND p.active=1
  WHERE s.workspace_id=? AND s.active=1`
const office=(db,w)=>db.prepare('SELECT s.id,s.name,p.name project'+activeSource+' ORDER BY p.name,s.name').all(w)
const pref=db=>db.prepare('SELECT * FROM bos_reception WHERE singleton=1').get()
export function publicSettings(ctx,expose=false){
  const {db,workspace:w}=ctx,p=pref(db)
  const enabled=!!(p.enabled&&p.source&&db.prepare('SELECT 1'+activeSource+' AND s.id=?').get(w,p.source))
  if(!enabled&&!expose)return {enabled:false}
  return {...brand(db),enabled,headline:p.headline,intro:p.intro,trading:!!p.trading}
}
export function companyOptions(ctx){
  const p=pref(ctx.db)
  return {...publicSettings(ctx,true),source:p.source,revision:p.rev,
    sources:office(ctx.db,ctx.workspace),url:origin(ctx)+'/visit'}
}
export function configure(ctx,b){
  permit(ctx.staff?.appRole==='owner')
  requireThat(validates(b,['action','requestId','revision','enabled','headline','intro','trading','source'])&&
    single(b.headline,92,0)&&paragraph(b.intro,440,0)&&typeof b.trading==='boolean'&&typeof b.enabled==='boolean'&&
    Number.isSafeInteger(b.revision)&&(b.source===null&&!b.enabled||isId(b.source)&&office(ctx.db,ctx.workspace).some(row=>row.id===b.source)))
  current(ctx.db.prepare(`UPDATE bos_reception SET rev=rev+1,enabled=?,source=?,headline=?,intro=?,trading=?,modified=?
    WHERE singleton=1 AND rev=?`).run(+b.enabled,b.source,b.headline,b.intro,+b.trading,time(),b.revision).changes===1)
  stamp(ctx.db,ctx.staff,'reception.change')
  return companyOptions(ctx)
}

export const joins=` JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id AND p.active=1
  JOIN lg_teams g ON g.workspace_id=l.workspace_id AND g.id=l.team_id AND g.active=1
  JOIN lg_sources s ON s.workspace_id=l.workspace_id AND s.id=l.source_id AND s.active=1`
const caseFields=`r.*,l.created_at registered,l.project_id project,l.operator_id manager,l.revision lead_rev,
    l.confirmation_status status,s.name source,p.name desk`
const sourceRows=` FROM bos_rooms r JOIN lg_leads l ON l.workspace_id=r.workspace AND l.id=r.lead`+joins
const readCase='SELECT '+caseFields+sourceRows
// Room-first order keeps indexed lookups bounded even on a fresh encrypted
// database without planner statistics. Rank the first question after a
// shared reply or closure by time and event sequence across reassignments.
// Names, notes and message text never enter the materialized rows.
const firstQuestion=`(SELECT json_array(i.at,i.seq) FROM bos_events i INDEXED BY bos_wait_open
    WHERE i.room=r.id AND i.visibility='shared' AND i.side='client' AND i.kind='message'
    AND i.seq>coalesce((
      SELECT max(o.seq) FROM bos_events o INDEXED BY bos_wait_end
      WHERE o.room=r.id AND o.visibility='shared' AND o.side='staff'
        AND (o.kind IN ('message','proposed') OR (o.kind='stage' AND json_extract(o.body,'$.stage') IN ('closed','resolved')))
    ),0) ORDER BY i.seq LIMIT 1)`
function waitingRows(ctx,clause,params,offset,asOf){
  const operator=ctx.staff.role==='operator'
  const before=minutes=>new Date(asOf-minutes*60000).toISOString()
  return ctx.db.prepare(`WITH candidates AS MATERIALIZED (
      SELECT r.id room,${firstQuestion} firstUnanswered
      FROM bos_rooms r INDEXED BY bos_wait_rooms CROSS JOIN lg_leads l INDEXED BY bos_wait_leads
        ON l.workspace_id=r.workspace AND l.id=r.lead
      ${joins} ${clause}
        AND r.suspended=0 AND l.is_test=0 AND l.duplicate_of IS NULL AND l.quality_status='valid'
        ${operator?' AND l.operator_id=?':''}
    ), waiting AS MATERIALIZED (
      SELECT room,json_extract(firstUnanswered,'$[1]') position,json_extract(firstUnanswered,'$[0]') waitingSince
        FROM candidates WHERE firstUnanswered IS NOT NULL
    ), slice AS (SELECT * FROM waiting ORDER BY waitingSince,position LIMIT 61 OFFSET ?),
    totals AS (SELECT count(*) totalWaiting,count(*) FILTER(WHERE waitingSince<=?) quarter,
      count(*) FILTER(WHERE waitingSince<=?) hour,count(*) FILTER(WHERE waitingSince<=?) day FROM waiting)
    SELECT ${caseFields},w.waitingSince,totals.*
    FROM slice w JOIN bos_rooms r ON r.id=w.room JOIN lg_leads l ON l.id=r.lead AND l.workspace_id=r.workspace
    ${joins} CROSS JOIN totals ORDER BY w.waitingSince,w.position`).all(...params,...(operator?[ctx.staff.userId]:[]),offset,before(15),before(60),before(1440))
}
export function staffCase(ctx,id){
  requireThat(isId(id))
  return available(ctx.db.prepare(readCase+' WHERE r.id=? AND r.workspace=? AND ('+ctx.scope.sql+')').get(id,ctx.workspace,...ctx.scope.args))
}
export const clientUpdates="('message','care','browse','file','returned','callRequest','timeBooked','timeCancelled','proposed','chosen','changes','signed','accepted','declined')"
export const unreadWhere=`EXISTS(SELECT 1 FROM bos_events incoming WHERE incoming.room=r.id
    AND incoming.visibility='shared' AND incoming.side='client' AND incoming.kind IN `+clientUpdates+`
    AND incoming.seq>coalesce((SELECT rd.seq FROM bos_reads rd WHERE rd.room=r.id AND rd.person=?),0))`
export const followUp="r.stage NOT IN ('resolved','closed') AND r.follow_at IS NOT NULL AND r.follow_at<=?"
// Lookup is fenced by the same lead scope as the conversation itself.
// A manager can claim an unassigned case, never read its messages first.
export function inquiry(ctx,id){
  requireThat(isId(id))
  const {db,workspace:w,scope}=ctx
  const row=db.prepare(`SELECT l.id,l.first_name first,l.last_name last,p.name project,s.name source,l.confirmation_status status,
    l.operator_id manager,l.revision leadRevision,r.id room FROM lg_leads l`+joins+
    ` LEFT JOIN bos_rooms r ON r.lead=l.id AND r.workspace=l.workspace_id
    WHERE l.workspace_id=? AND l.id=? AND l.quality_status='valid' AND l.duplicate_of IS NULL AND l.is_test=0 AND (`+scope.sql+')')
    .get(w,id,...scope.args)
  if(!row)return null
  const {room,manager,leadRevision,...lead}=row
  const take=ctx.staff.role==='operator'&&manager!==ctx.staff.userId
  return {room,take,lead,leadRevision}
}
// Seed the supervisor's list with active advisers even when they have no
// conversations. Grant-derived projects must also pass the viewer's scope.
// No contact details, private mail or non-customer calendars are returned.
export function deskAdvisers(ctx){
  const {db,scope,workspace:w,staff}=ctx
  permit(staff&&!staff.mobileGrant&&['sales_head','admin'].includes(staff.role))
  return db.prepare(`SELECT DISTINCT m.user_id id, m.name
    FROM lg_members m JOIN lg_operator_grants l ON l.workspace_id=m.workspace_id AND l.user_id=m.user_id
      JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id AND p.active=1
    WHERE m.workspace_id=? AND m.status='active' AND l.active=1 AND m.app_role IN ('manager','desk_supervisor')
      AND EXISTS(SELECT 1 FROM json_each(m.project_ids_json) WHERE value=l.project_id)
      AND (`+scope.sql+') ORDER BY m.name COLLATE NOCASE, m.user_id').all(w,...scope.args)
}
export function caseRooms(ctx,b){
  const {db,workspace:w,person,scope}=ctx
  const q=b.q??'',offset=b.offset??0,skipLeads=b.skipLeads??0
  requireThat(single(q,72,0)&&Number.isSafeInteger(offset)&&offset>=0&&offset<1000000&&Number.isSafeInteger(skipLeads)&&skipLeads>=0&&skipLeads<1000000)
  const operator=ctx.staff.role==='operator'
  requireThat(b.includeLeads===undefined||typeof b.includeLeads==='boolean')
  const group=b.group??'all'
  const order=b.order??'activity',state=b.archive??'all'
  requireThat(['activity','registration','follow'].includes(order)&&['open','history','all'].includes(state))
  const history="r.stage IN ('resolved','closed')"
  const where=state==='all'?'':state==='open'?' AND NOT ('+history+')':' AND '+history
  const ordered=order==='registration'?'l.created_at DESC,l.id DESC':order==='follow'?
    "CASE WHEN r.follow_at IS NOT NULL AND NOT ("+history+") THEN 0 ELSE 1 END,r.follow_at IS NULL,r.follow_at,r.updated DESC,r.id":'r.updated DESC,r.id'
  const advisor=b.advisor??null
  requireThat(b.directory===undefined||typeof b.directory==='boolean')
  const canFilter=!ctx.staff.mobileGrant&&['sales_head','admin'].includes(ctx.staff.role)
  const directory=advisor||b.directory&&canFilter?deskAdvisers(ctx):undefined
  if(advisor!==null)available(single(advisor,512)&&directory?.some(candidate=>candidate.id===advisor))
  requireThat(['unread','due','online','all','unclaimed','waiting'].includes(group))
  const filter=group==='unread'?unreadWhere:group==='due'?followUp:group==='online'?'r.seen>?':group==='unclaimed'?'l.operator_id IS NULL':'1'
  const clause=' WHERE r.workspace=? AND ('+scope.sql+') AND ('+filter+')'+where+(advisor?' AND l.operator_id=?':'')+(q?" AND (instr(lower(r.name),lower(?))>0 OR ("+(operator?'l.operator_id IS NOT NULL AND ':'')+"instr(lower(r.title),lower(?))>0))":'')
  const params=[w,...scope.args,...(group==='unread'?[person]:group==='due'?[time()]:group==='online'?[Date.now()-24000]:[]),...(advisor?[advisor]:[]),...(q?[q,q]:[])]
  const waiting=group==='waiting'
  const asOf=Date.now()
  const rows=waiting?waitingRows(ctx,clause,params,offset,asOf):db.prepare(readCase+clause+' ORDER BY '+ordered+' LIMIT 61 OFFSET ?').all(...params,offset)
  const last=db.prepare("SELECT kind,side,seq,at,body FROM bos_events WHERE room=? AND visibility='shared' ORDER BY seq DESC LIMIT 1")
  const unread=db.prepare(`SELECT count(*) n FROM bos_events WHERE room=? AND visibility='shared' AND side='client' AND kind IN ${clientUpdates}
    AND seq>coalesce((SELECT seq FROM bos_reads WHERE room=? AND person=?),0)`)
  const pending=db.prepare("SELECT count(*) n FROM bos_decisions WHERE room=? AND state NOT IN ('accepted','declined','withdrawn')")
  const doc=db.prepare("SELECT count(*) n FROM bos_documents_issued WHERE room=? AND status='pending'")
  const names=new Map()
  const cases=rows.slice(0,60).map(r=>{
    if(operator&&r.manager!==ctx.staff.userId){
      // A queue entry is actionable before acceptance, its content is not.
      return {id:r.id,name:r.name,title:'',stage:r.stage,desk:r.desk,updated:r.updated,
        managerId:null,leadRevision:r.lead_rev,online:false,open:0,unread:0,awaiting:false}
    }
    const evt=last.get(r.id)
    return {...describe(ctx,r,names),canCooperate:!ctx.staff.mobileGrant&&!r.suspended&&
      (ctx.staff.appRole==='owner'||operator&&r.manager===ctx.staff.userId),...(waiting?{waitingSince:r.waitingSince}:{}),unread:unread.get(r.id,r.id,person).n,open:pending.get(r.id).n,awaiting:!!doc.get(r.id).n,
      last:evt&&{side:evt.side,kind:evt.kind,at:evt.at,excerpt:evt.kind==='message'&&(ctx.staff.role!=='operator'||r.manager===ctx.staff.userId)?JSON.parse(evt.body).text.slice(0,98):''}}
  })
  const unlinked=b.includeLeads===false||waiting?[]:db.prepare(`SELECT l.id,l.first_name first,l.last_name last,p.name project,s.name source,l.confirmation_status status
    FROM lg_leads l`+joins+` WHERE l.workspace_id=? AND l.is_test=0 AND l.duplicate_of IS NULL
    AND l.quality_status='valid' AND NOT EXISTS (SELECT 1 FROM bos_rooms r WHERE r.lead=l.id)
    AND (`+scope.sql+')'+(q?" AND instr(lower(l.first_name||' '||l.last_name),lower(?))>0":'')+
    ' ORDER BY l.created_at DESC LIMIT 31 OFFSET ?').all(w,...scope.args,...(q?[q]:[]),skipLeads)
  const origin=b.inquiry?inquiry(ctx,b.inquiry):undefined
  let focused
  if(b.focused&&!cases.some(c=>c.id===b.focused)){
    const row=staffCase(ctx,b.focused)
    if(!operator||row.manager===ctx.staff.userId)focused={id:row.id,lead:row.lead}
  }
  const {totalWaiting=0,quarter=0,hour=0,day=0}=rows[0]??{}
  const buckets=[totalWaiting-quarter,quarter-hour,hour-day,day]
  return {cases,origin,focused,canFilter,directory,...(waiting?{waiting:{count:totalWaiting,asOf,buckets}}:{}),claim:ctx.staff.role==='operator'?ctx.staff.userId:undefined,more:rows.length>60,leads:unlinked.slice(0,30),moreLeads:unlinked.length>30,
    settings:ctx.staff.appRole==='owner'?companyOptions(ctx):undefined,...publicSettings(ctx,true)}
}
export function describe(ctx,r,names){
  const {db,staff,workspace}=ctx
  const owner=r.manager&&(names?.has(r.manager)?names.get(r.manager):db.prepare(`SELECT name FROM lg_members WHERE workspace_id=? AND user_id=? AND status='active'
    UNION ALL SELECT 'Owner' FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND subject=? LIMIT 1`)
    .get(workspace,r.manager,workspace,r.manager)?.name)
  if(r.manager)names?.set(r.manager,owner)
  const common={id:r.id,name:r.name,title:r.title,stage:r.stage,created:r.created,updated:r.updated,manager:owner||null}
  if(!staff)return common
  return {...common,lead:r.lead,status:r.status,managerId:r.manager,mine:r.manager===staff.userId,desk:r.desk,source:r.source,
    registered:r.registered,leadRevision:r.lead_rev,revision:r.revision,followAt:r.follow_at,nextStep:r.next_step,disabled:!!r.suspended,
    online:r.seen>Date.now()-24000,lastSeen:r.seen?new Date(r.seen).toISOString():null}
}
function newCase(ctx,id,lead,name,title){
  const {db,workspace:w}=ctx,at=time()
  db.prepare(`INSERT INTO bos_rooms(id,workspace,lead,name,title,stage,created,updated)
    VALUES(?,?,?,?,?,'new',?,?)`).run(id,w,lead,name,title,at,at)
  return {id,lead,name,title}
}
export function linkLead(ctx,b){
  const {db,workspace:w,scope}=ctx
  requireThat(isId(b.lead)&&single(b.title,116))
  const lead=available(db.prepare(`SELECT l.id,l.first_name,l.last_name FROM lg_leads l`+joins+
    ` WHERE l.workspace_id=? AND l.id=? AND l.quality_status='valid' AND l.duplicate_of IS NULL AND l.is_test=0 AND (`+scope.sql+')').get(w,b.lead,...scope.args))
  current(!db.prepare('SELECT 1 FROM bos_rooms WHERE lead=?').get(b.lead))
  const name=label([lead.first_name,lead.last_name].filter(Boolean).join(' '),95)
  requireThat(name)
  const room=newCase(ctx,uid(),lead.id,name,b.title)
  emit({...ctx,room},'opened',{title:b.title})
  stamp(db,ctx.staff,'case.link')
  return {id:room.id}
}

function setSession(ctx,room){
  const {db}=ctx,raw=token(),now=Date.now()
  db.prepare("INSERT OR IGNORE INTO bos_client_keys VALUES(?,NULL,?)").run(room.id,time())
  db.prepare('INSERT INTO bos_guest_sessions VALUES(?,?,?,?,?)').run(digest(raw),room.id,now+life*1000,room.epoch??1,now)
  db.prepare(`DELETE FROM bos_guest_sessions WHERE room=? AND hash NOT IN
    (SELECT hash FROM bos_guest_sessions WHERE room=? ORDER BY created DESC,rowid DESC LIMIT 5)`).run(room.id,room.id)
  return Response.json({id:room.id},{headers:{'Set-Cookie':cookie(ctx,raw)}})
}
export function visitor(ctx,b){
  const {db,workspace:w}=ctx
  rate(ctx,'register',10,600000)
  requireThat(validates(b,['action','name','intro','allow','cid','requestId','answer','version'])&&isId(b.requestId)&&b.allow===true&&
    single(b.name,88,2)&&paragraph(b.intro,1800,3)&&(!b.cid||isId(b.cid)))
  const cfg=pref(db)
  available(cfg.enabled&&cfg.source)
  // The browser never receives an intake token. A public conversation grants
  // permission to respond in this room only. Never infer telephone consent.
  const incoming=conversation(ctx,b)
  const campaign=b.cid||'',source=incoming.source||cfg.source
  const s=available(db.prepare('SELECT s.id,s.team_id,s.project_id'+activeSource+' AND s.id=?').get(w,source))
  const ext='visit-'+b.requestId
  current(!db.prepare('SELECT 1 FROM lg_leads WHERE workspace_id=? AND external_id=?').get(w,ext))
  const at=time(),lead=uid(),contact=uid(),property=uid(),id=uid()
  const parts=b.name.split(/\s+/u),first=parts.shift(),last=parts.join(' ')
  db.prepare(`INSERT INTO lg_contacts(id,workspace_id,first_name,last_name,phone,email,created_at,updated_at)
    VALUES(?,?,?,?,'',NULL,?,?)`).run(contact,w,first,last,at,at)
  db.prepare(`INSERT INTO lg_properties(id,workspace_id,zip,address,normalized_address,created_at,updated_at)
    VALUES(?,?,'','','',?,?)`).run(property,w,at,at)
  const consent=JSON.stringify({allowed:false,serviceChat:true,capturedAt:at,textVersion:'bos-visit-v1'})
  db.prepare(`INSERT INTO lg_leads(id,workspace_id,project_id,team_id,source_id,contact_id,property_id,external_id,payload_hash,
    first_name,last_name,phone,zip,address,normalized_address,campaign,creative,subid,quality_status,confirmation_status,is_test,
    currency,consent_allowed,consent_json,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,'','','','',?,'','','valid','new',0,'USD',0,?,?,?)`)
    .run(lead,w,s.project_id,s.team_id,s.id,contact,property,ext,digest(ext),first,last,campaign,consent,at,at)
  if(incoming.version){
    current(db.prepare(`UPDATE lg_garage_campaign_leads SET landing_variant=?
      WHERE workspace_id=? AND lead_id=? AND campaign_id=?`).run('v'+incoming.version,w,lead,campaign).changes===1)
  }else if(campaign){
    db.prepare('INSERT OR IGNORE INTO lg_garage_analytics_coverage(workspace_id,started_at) VALUES(?,?)').run(w,at)
    db.prepare(`INSERT INTO lg_garage_campaign_visits(workspace_id,campaign_id,visit_id,visited_at,device)
       VALUES(?,?,?,?,'unknown')`).run(w,campaign,b.requestId,at)
  }
  const title=b.intro.replace(/\s+/g,' ').slice(0,110)
  const room=newCase(ctx,id,lead,b.name,title)
  const client={...ctx,room,person:'guest/'+id,label:b.name,side:'client'}
  db.prepare("INSERT INTO lg_events VALUES(?,?,?,'received',?,?,?)").run(uid(),w,lead,JSON.stringify({channel:'conversation'}),'bos-visitor',at)
  emit(client,'opened',{title})
  emit(client,'message',{text:incoming.text})
  if(cfg.trading)enrol(client)
  return setSession(ctx,room)
}

export async function staffContext(req,env,workspace){
  const a=await resolveSiteActor(req,env)
  await a.validate(env.DB)
  return asStaff(a,env,workspace,digest('staff/'+(req.headers.get('cookie')||'')+'/'+a.userId))
}
export function asStaff(a,env,workspace,session){
  permit(a.workspaceId===workspace&&(fullWorkspace(a)||a.appRole==='manager'&&a.role==='operator'||
    a.appRole==='sales_head'&&a.role==='sales_head'))
  return {env,workspace,db:env.DB.handle,staff:a,person:'seat/'+a.userId,side:'staff',label:a.appRole==='owner'?brand(env.DB.handle).company:(a.label||'Team'),
    session,scope:leadScope(a,'l','assigned')}
}
export function guestContext(req,base){
  const name=cookieName(base)+'=',entries=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name))
  if(entries.length!==1)return
  const raw=entries[0].slice(name.length)
  if(!isToken(raw))return
  const session=digest(raw)
  const room=base.db.prepare(readCase+` JOIN bos_guest_sessions h ON h.room=r.id AND h.epoch=r.epoch
    WHERE r.workspace=? AND r.suspended=0 AND h.hash=? AND h.expires>?`).get(base.workspace,session,Date.now())
  if(!room)return
  return {...base,room,person:'guest/'+room.id,label:room.name,side:'client',session}
}
export function invite(ctx){
  const {db,room}=ctx
  permit(!room.suspended)
  if(ctx.staff)permit(!db.prepare('SELECT 1 FROM bos_client_keys WHERE room=?').get(room.id))
  rate(ctx,'invite',12)
  const raw=token(),expires=Date.now()+15*60000
  db.prepare(`INSERT INTO bos_invitations VALUES(?,?,?,?,?) ON CONFLICT(room) DO UPDATE SET
    hash=excluded.hash,issuer=excluded.issuer,epoch=excluded.epoch,expires=excluded.expires`)
    .run(digest(raw),room.id,ctx.person,room.epoch,expires)
  emit(ctx,'invite',{},ctx.staff?'staff':'shared')
  stamp(db,ctx.staff,'case.invite')
  return {url:origin(ctx)+'/client#join='+raw,expires}
}
export function redeem(ctx,b){
  const {db}=ctx
  rate(ctx,'redeem',24)
  requireThat(isToken(b.code)&&b.confirm===true)
  const hash=digest(b.code)
  const room=available(db.prepare(readCase+` JOIN bos_invitations v ON v.room=r.id AND v.epoch=r.epoch
    WHERE r.workspace=? AND r.suspended=0 AND v.hash=? AND v.expires>?`).get(ctx.workspace,hash,Date.now()))
  db.prepare('DELETE FROM bos_invitations WHERE hash=?').run(hash)
  emit({...ctx,room,side:'client',person:'guest/'+room.id,label:room.name},'device',{})
  return setSession(ctx,room)
}
export function makeRecovery(ctx){
  permit(ctx.side==='client')
  rate(ctx,'recovery',6)
  const value=token()
  current(ctx.db.prepare('UPDATE bos_client_keys SET hash=?,updated=? WHERE room=?').run(digest(value),time(),ctx.room.id).changes===1)
  ctx.db.prepare('DELETE FROM bos_invitations WHERE room=?').run(ctx.room.id)
  ctx.db.prepare('DELETE FROM bos_guest_sessions WHERE room=? AND hash<>?').run(ctx.room.id,ctx.session)
  emit(ctx,'rekey')
  return {value}
}
export function recover(ctx,b){
  const {db}=ctx
  rate(ctx,'recover',10,300000)
  requireThat(isToken(b.code))
  const room=available(db.prepare(readCase+` JOIN bos_client_keys k ON k.room=r.id WHERE r.workspace=? AND r.suspended=0 AND k.hash=?`).get(ctx.workspace,digest(b.code)))
  emit({...ctx,room,side:'client',person:'guest/'+room.id,label:room.name},'device')
  return setSession(ctx,room)
}
export function signOut(ctx){
  if(ctx.session)ctx.db.prepare('DELETE FROM bos_guest_sessions WHERE hash=?').run(ctx.session)
  return Response.json({ok:true},{headers:{'Set-Cookie':cookie(ctx,'',0)}})
}
