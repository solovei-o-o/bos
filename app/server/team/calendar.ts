import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { kyivDay,dayOffset } from '../../lib/team.ts';
import { crmWorkspaceId,type ResolvedSiteActor } from '../accounts.ts';
import { planningCatalog } from '../core-planning.ts';
import { privateHeaders } from '../identity.ts';
import { conflict,forbidden,input,invalid,line,now,parse,sha,type Team,type TeamEnv } from './access.ts';
import { grant } from './google.ts';
import { once } from './workspace.ts';

const period=z.object({from:z.iso.date(),to:z.iso.date()}).strict();
function dates(req:Request) {
  const q=parse(period,Object.fromEntries(new URL(req.url).searchParams));
  if(q.from>q.to||Date.parse(q.to)-Date.parse(q.from)>366*86400000)throw invalid();
  return [q.from+'T00:00:00.000Z',dayOffset(q.to,1)+'T00:00:00.000Z'];
}
const time=z.iso.datetime({precision:3});
const eventFields={id:z.uuid(),title:line(180),starts:time,ends:time};
const validDuration=(e:{starts:string;ends:string})=>e.starts<e.ends&&Date.parse(e.ends)-Date.parse(e.starts)<=31*86400000;
const event=z.object({...eventFields,guests:z.array(line(160)).max(40),link:z.url({protocol:/^https$/}).max(1024).nullable()}).strict().refine(validDuration);
const agendaInput=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),event}).strict(),
  z.object({action:z.literal('delete'),id:z.uuid()}).strict(),
  z.object({action:z.literal('import'),items:z.array(z.object(eventFields).strict().refine(validDuration)).min(1).max(100)}).strict(),
  z.object({action:z.literal('subscribe')}).strict(),
  z.object({action:z.literal('revoke')}).strict(),
]);
type Meeting={id:string;title:string;starts:string;ends:string;link:string|null;provider:string;mine:number;guests:string;updated:string};
const meetingList=(feed=false)=>`SELECT id,title,starts,ends,link,provider,member_id=? AS mine,guests,updated_at AS updated
  FROM lg_team_meetings WHERE workspace_id=? AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))
    AND ends>? AND starts<? ${feed?'':"AND provider<>'customer'"} ORDER BY starts,id`;
export async function calendar(req:Request,t:Team){
  const {db,workspace,key,fence,actor}=t;
  if(req.method==='GET'){
    const [start,end]=dates(req);
    // The CRM agenda resolves names and navigation under the current room
    // grant. Do not display its private time block a second time.
    const rows=await db.prepare(meetingList()+' LIMIT 1001').bind(key,workspace,key,key,start,end).all<Meeting>();
    const people=await db.prepare(`SELECT id,name FROM lg_members WHERE workspace_id=? AND status='active'
      AND app_role NOT IN ('supervisor','shift_lead') ORDER BY name`).bind(workspace).all<{id:string;name:string}>();
    const subscribed=await db.prepare('SELECT 1 FROM lg_team_calendars WHERE workspace_id=? AND member_id=? AND revision=? AND user_id=?')
      .bind(workspace,key,actor.membershipRevision??0,actor.userId).first();
    return {rows:rows.results.slice(0,1000).map(({guests,...e})=>({...e,guestCount:(JSON.parse(guests) as string[]).length})),
      more:rows.results.length>1000,people:[{id:'@owner',name:'Власник'},...people.results].filter(p=>p.id!==key),subscribed:!!subscribed};
  }
  const p=await input(req,agendaInput);
  if(p.action==='subscribe'){
    const secret=randomBytes(32).toString('base64url');
    const changed=await db.prepare(`INSERT INTO lg_team_calendars(workspace_id,member_id,hash,user_id,role,revision,created_at)
      SELECT ?,?,?,?,?,?,? WHERE ${fence.sql} ON CONFLICT(workspace_id,member_id) DO UPDATE SET hash=excluded.hash,
      user_id=excluded.user_id,role=excluded.role,revision=excluded.revision,created_at=excluded.created_at`)
      .bind(workspace,key,sha(secret),actor.userId,actor.membershipRole??actor.appRole,actor.membershipRevision??0,now(),...fence.values).run();
    if(!changed.meta.changes)throw conflict();
    return {url:new URL('/team-calendar/'+secret+'.ics',req.url).href};
  }
  if(p.action==='revoke'){
    await db.prepare('DELETE FROM lg_team_calendars WHERE workspace_id=? AND member_id=?').bind(workspace,key).run();
    return {ok:true};
  }
  if(p.action==='delete'){
    const r=await db.prepare(`DELETE FROM lg_team_meetings WHERE workspace_id=? AND id=? AND member_id=? AND provider<>'customer' AND ${fence.sql}`)
      .bind(workspace,p.id,key,...fence.values).run();
    if(!r.meta.changes)throw forbidden();
    return {ok:true};
  }
  const at=now();
  const entries=p.action==='import'?p.items.map(item=>({...item,guests:[] as string[],link:null})): [p.event];
  const batch=entries.map(e=>{
    const guests=[...new Set(e.guests)].filter(g=>g!==key);
    return db.prepare(`INSERT INTO lg_team_meetings(workspace_id,id,member_id,title,starts,ends,link,guests,provider,created_at,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql}
      AND (?='import' OR NOT EXISTS(SELECT 1 FROM lg_team_meetings slot WHERE slot.workspace_id=? AND slot.member_id=?
        AND slot.provider='customer' AND slot.starts<? AND slot.ends>?))
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value<>'@owner' AND
      NOT EXISTS(SELECT 1 FROM lg_members m WHERE m.workspace_id=? AND m.id=j.value AND m.status='active'
      AND m.app_role NOT IN ('supervisor','shift_lead'))) ON CONFLICT DO NOTHING`)
      .bind(workspace,e.id,key,e.title,e.starts,e.ends,e.link,JSON.stringify(guests),p.action==='import'?'apple':'team',
        at,at,...fence.values,p.action,workspace,key,e.ends,e.starts,JSON.stringify(guests),workspace);
  });
  const results=await db.batch(batch);
  const added=results.reduce((s,r)=>s+r.meta.changes,0);
  if(!added&&p.action==='create')throw conflict();
  return {added};
}
const googleDate=z.object({dateTime:z.iso.datetime({offset:true}).optional(),date:z.iso.date().optional()})
  .refine(x=>!!x.dateTime!==!!x.date);
const eventTime=(date:z.infer<typeof googleDate>)=>date.dateTime?new Date(date.dateTime).toISOString():date.date!;
const ref=z.string().regex(/^[a-zA-Z0-9_-]{4,512}$/);
const tag=z.string().regex(/^"[^"\r\n]{1,140}"$/);
const googleEvent=z.object({id:z.string(),etag:z.string().optional(),organizer:z.object({self:z.boolean().optional()}).optional(),
  attendees:z.array(z.object({self:z.boolean().optional(),responseStatus:z.string().optional()})).optional(),
  attendeesOmitted:z.boolean().optional(),recurringEventId:z.string().optional(),recurrence:z.array(z.unknown()).optional(),
  eventType:z.string().optional(),locked:z.boolean().optional(),transparency:z.string().optional(),summary:z.string().optional(),start:googleDate,end:googleDate,
  hangoutLink:z.string().optional(),htmlLink:z.string().optional(),status:z.string().optional(),
  conferenceData:z.object({entryPoints:z.array(z.object({entryPointType:z.string().optional(),uri:z.string().optional()})).optional(),createRequest:z.object({status:z.object({statusCode:z.string()}).optional()}).optional()}).optional()});
const googleInput=z.object({...eventFields,attendees:z.array(z.email().max(254)).max(30),meet:z.boolean()}).strict().refine(validDuration);
const change=z.union([googleInput,
  z.object({action:z.literal('delete'),id:z.uuid(),ref,tag}).strict(),
  z.object({action:z.literal('edit'),...eventFields,ref,tag}).strict().refine(validDuration)]);
const fields='id,etag,summary,start,end,hangoutLink,htmlLink,conferenceData(entryPoints(entryPointType,uri),createRequest/status/statusCode),status,organizer/self,attendees(self,responseStatus),attendeesOmitted,recurringEventId,recurrence,eventType,locked,transparency';
const videoLink=(v:z.infer<typeof googleEvent>)=>[v.hangoutLink,...(v.conferenceData?.entryPoints??[])
  .filter(x=>x.entryPointType==='video').map(x=>x.uri)].find(url=>url&&/^https:\/\/meet\.google\.com\/[A-Za-z0-9_-]+(?:\?[^\s]*)?$/.test(url));
const personal=(v:z.infer<typeof googleEvent>)=>v.status!=='cancelled'&&v.organizer?.self&&!v.locked&&(!v.eventType||v.eventType==='default')
  &&ref.safeParse(v.id).success&&tag.safeParse(v.etag).success&&v.start.dateTime&&v.end.dateTime&&!v.recurrence&&!v.recurringEventId
  &&!v.attendeesOmitted&&!v.attendees?.some(a=>!a.self);
export async function googleRange(t:Team,env:TeamEnv,timeMin:string,timeMax:string){
  return events(await grant(t,env,'calendar'),timeMin,timeMax);
}
async function events(google:Awaited<ReturnType<typeof grant>>,timeMin:string,timeMax:string){
  const params=new URLSearchParams({timeMin,timeMax,singleEvents:'true',orderBy:'startTime',maxResults:'500',
    fields:'items('+fields+'),nextPageToken'});
  const all=new Map<string,z.infer<typeof googleEvent>>();
  let more=false;
  for(let i=0;i<8;i++){
    const list=parse(z.object({items:z.array(googleEvent).default([]),nextPageToken:z.string().optional()}),await google.call('/events?'+params));
    for(const v of list.items)all.set(v.id,v);
    more=!!list.nextPageToken;
    if(!list.nextPageToken)break;
    params.set('pageToken',list.nextPageToken);
  }
  return {more,rows:[...all.values()].filter(e=>e.status!=='cancelled').map(e=>({
    id:e.id,provider:'google' as const,title:e.summary??'Подія Google',starts:eventTime(e.start),
    ends:eventTime(e.end),tag:personal(e)?e.etag:null,
    free:e.transparency==='transparent'||e.attendees?.some(a=>a.self&&a.responseStatus==='declined')===true,
    link:videoLink(e)??(
      /^https:\/\/(?:www\.google\.com\/calendar|calendar\.google\.com)\//.test(e.htmlLink??'')?e.htmlLink!:null),
    pending:e.conferenceData?.createRequest?.status?.statusCode==='pending',
    failed:e.conferenceData?.createRequest?.status?.statusCode==='failure'}))};
}
export async function googleCalendar(req:Request,t:Team,env:TeamEnv){
  const google=await grant(t,env,'calendar');
  if(req.method==='GET'){
    const [a,b]=dates(req);
    return events(google,a,b);
  }
  const p=await input(req,change);
  if('action' in p){
    const path='/events/'+encodeURIComponent(p.ref);
    const existing=parse(googleEvent,await google.call(path+'?'+new URLSearchParams({fields})));
    if(existing.id!==p.ref||existing.etag!==p.tag)throw conflict();
    if(!personal(existing))throw forbidden();
    return once(t,p.id,'calendar.'+p.action,p,async()=>{
      if(p.action==='delete')await google.call(path+'?sendUpdates=none','DELETE',undefined,p.tag);
      else await google.call(path+'?sendUpdates=none&conferenceDataVersion=1','PATCH',{
        summary:p.title,start:{dateTime:p.starts},end:{dateTime:p.ends}
      },p.tag);
    });
  }
  return once(t,p.id,'calendar.create',p,async()=>{
    const params=new URLSearchParams({conferenceDataVersion:'1',sendUpdates:p.attendees.length?'all':'none'});
    const made=parse(googleEvent,await google.call('/events?'+params,'POST',{
      id:p.id.replaceAll('-',''),summary:p.title,start:{dateTime:p.starts},end:{dateTime:p.ends},
      attendees:[...new Set(p.attendees)].map(email=>({email})),
      ...(p.meet?{conferenceData:{createRequest:{requestId:p.id,conferenceSolutionKey:{type:'hangoutsMeet'}}}}:{}),
    }));
    if(made.status==='cancelled')throw conflict();
  });
}

export const escapeIcs=(v:string)=>v.replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[;,]/g,c=>'\\'+c);
export const compact=(date:string)=>date.replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
export function fold(line:string){
  let size=0, result='';
  for(const char of line){
    const width=Buffer.byteLength(char,'utf8');
    if(size+width>75){result+='\r\n ';size=1;}
    result+=char;size+=width;
  }
  return result;
}
export async function calendarFeed(req:Request,env:TeamEnv){
  const url=new URL(req.url);
  if(!url.pathname.startsWith('/team-calendar/'))return null;
  const token=/^\/team-calendar\/([\w-]{43})\.ics$/.exec(url.pathname)?.[1];
  const missing=()=>new Response(null,{status:404,headers:privateHeaders});
  const db=env.DB;
  if(!token||!db||req.method!=='GET'||![env.LEADGEN_SITE_ORIGIN,env.LEADGEN_CUSTOM_ORIGIN].includes(url.origin))return missing();
  const authorized=()=>db.prepare(`SELECT c.member_id AS id,c.role,m.project_ids_json AS projects FROM lg_team_calendars c LEFT JOIN lg_members m
    ON m.workspace_id=c.workspace_id AND m.id=c.member_id WHERE c.hash=? AND c.workspace_id=? AND (
      (c.member_id='@owner' AND EXISTS(SELECT 1 FROM lg_owner_chatgpt_identity pin WHERE pin.workspace_id=c.workspace_id
        AND pin.email=? AND pin.subject=c.user_id))
      OR (m.status='active' AND m.revision=c.revision AND m.user_id=c.user_id AND m.app_role=c.role))`)
    .bind(sha(token),crmWorkspaceId,env.LEADGEN_OWNER_EMAIL?.toLowerCase()??'').first<{id:string;role:ResolvedSiteActor['appRole'];projects:string|null}>();
  const reader=await authorized();
  if(!reader||env.BOS_UNBOUNDED?.(reader.id)===false)return missing();
  const key=reader.id;
  const {nodes}=await planningCatalog(db,{workspaceId:crmWorkspaceId,membershipId:key,appRole:reader.role,
    projectIds:reader.projects?JSON.parse(reader.projects) as string[]:[]});
  const from=dayOffset(kyivDay(),-31),until=dayOffset(kyivDay(),366);
  const meetings=await db.prepare(meetingList(true)+' LIMIT 1000').bind(key,crmWorkspaceId,key,key,from,until).all<Meeting>();
  // Only personal assignments are exported, even for an executive.
  const tasks=await db.prepare(`SELECT e.id,e.title,e.kind,e.end_date AS due,e.updated_at AS updated,e.status
    FROM lg_core_plan_entries e WHERE e.workspace_id=? AND e.assignee_id=? AND e.kind IN ('sprint','task')
    AND e.node_id IN (SELECT value FROM json_each(?)) AND e.end_date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM lg_symbiotic_cases c
      WHERE c.workspace_id=e.workspace_id AND c.id=e.id AND c.kind IN ('budget_draft','budget_review'))
    ORDER BY e.end_date LIMIT 1000`).bind(crmWorkspaceId,key,JSON.stringify(nodes.map(n=>n.id)),from,until).all<{id:string;title:string;kind:string;due:string;updated:string;status:string}>();
  const latest=await authorized();
  if(env.BOS_UNBOUNDED?.(key)===false||latest?.id!==key||latest.projects!==reader.projects||latest.role!==reader.role)return missing();
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//bOS//Team//UK','CALSCALE:GREGORIAN','X-WR-CALNAME:bOS'];
  for(const m of meetings.results){
    lines.push('BEGIN:VEVENT','UID:'+sha('meet:'+m.id)+'@workspace.invalid','DTSTAMP:'+compact(m.updated),
      'DTSTART:'+compact(m.starts),'DTEND:'+compact(m.ends),'SUMMARY:'+escapeIcs(m.title),
      ...(m.link?['URL:'+escapeIcs(m.link)]:[]),'END:VEVENT');
  }
  for(const entry of tasks.results){
    lines.push('BEGIN:VEVENT','UID:'+sha('deadline:'+entry.id)+'@workspace.invalid','DTSTAMP:'+compact(entry.updated),
      'DTSTART;VALUE=DATE:'+compact(entry.due),'DTEND;VALUE=DATE:'+compact(dayOffset(entry.due,1)),
      'TRANSP:TRANSPARENT','SUMMARY:'+escapeIcs((entry.status==='done'?'✓ ':entry.kind==='sprint'?'Спринт · ':'Дедлайн · ')+entry.title),'END:VEVENT');
  }
  lines.push('END:VCALENDAR','');
  return new Response(lines.map(fold).join('\r\n'),{headers:{...privateHeaders,
    'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="bOS.ics"','Referrer-Policy':'no-referrer'}});
}
