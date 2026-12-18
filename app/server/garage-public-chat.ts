import {campaignDimension,markCampaignCoverage} from './campaign-performance.ts';
import type {ResolvedSiteActor} from './accounts.ts';
import {RequestDenied, boundMutationBody, privateHeaders} from './identity.ts';
import {garageChatMeasurement, garageChatRoute, garageChatStaffFence, syncGarageChatHandoff, type GarageChatRoute} from './garage-chat-access.ts';
import {garageServiceSlug} from './garage-campaigns.ts';
import {addMessage, bad, checkIce, controlCall, deny, detail, expire, newThread, serviceContact, signal, summary, tags, type ChatState, type Input, type Role} from './garage-public-chat-state.ts';

export type GaragePublicChatEnv={DB?:D1Database,BUCKET?:R2Bucket,GARAGE_CONVERSION_ROUTES?:string,GARAGE_TURN_URLS?:string,GARAGE_TURN_SECRET?:string,GARAGE_CF_TURN_KEY_ID?:string,GARAGE_CF_TURN_API_TOKEN?:string};
export type GaragePublicChatScope={role:Role,workspaceId:string,projectIds?:string[],isTest:boolean,origin?:string,actor?:ResolvedSiteActor,reviewRoom?:string};
type Scope=GaragePublicChatScope;
type Row={id:string,state:string,revision:number};
type Fence={sql:string,values:(string|number|null)[]};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:privateHeaders});
const missing=()=>deny(404,'not_found','Conversation or resource not found.');
const conflict=()=>deny(409,'conversation_changed','The conversation changed. Please try again.');
const encoder=new TextEncoder();
const photoLimit=4*1024*1024;
const uuid=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const reviewProject='garage-private-review';
const tokenPattern=/^[\w-]{43}$/;
const token=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function digest(value:string){const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(value));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
async function input(req:Request,mayAttach=false):Promise<Input>{
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return deny(415,'json_required','Send a JSON request.');
  const max=mayAttach?Math.ceil(photoLimit/3)*4+16384:80000;
  if(Number(req.headers.get('content-length'))>max)return deny(413,'too_large','Request is too large.');
  const bounded=await boundMutationBody(req,max);
  const data=await bounded.json().catch(()=>bad('Invalid JSON.'));
  if(!data||typeof data!=='object'||Array.isArray(data))return bad('A JSON object is required.');
  return data as Input;
}
function authorize(scope:Scope) {
  if(!scope.workspaceId||typeof scope.isTest!=='boolean'||!['visitor','manager'].includes(scope.role))missing();
  if(scope.reviewRoom!==undefined&&(!scope.isTest||!/^[a-z\d_:-]{1,160}$/i.test(scope.reviewRoom)))missing();
  if(scope.role==='manager'&&!scope.reviewRoom&&(!scope.actor||scope.actor.workspaceId!==scope.workspaceId))deny(403,'staff_required','Garage staff access is required.');
  if(scope.role==='visitor'&&!scope.origin)missing();
}
function fence(scope:Scope,alias:string):Fence {
  const sql=[alias+'.workspace_id=?',alias+'.is_test=?',alias+'.room=?'];
  const values:(string|number|null)[]=[scope.workspaceId,Number(scope.isTest),scope.reviewRoom||''];
  if(scope.role==='visitor'){sql.push(alias+'.origin=?');values.push(scope.origin!);}
  if(scope.reviewRoom){sql.push(alias+'.project_id=?');values.push(reviewProject);}
  if(scope.role==='manager'&&!scope.reviewRoom){
    const grant=garageChatStaffFence(scope.actor!,alias+'.project_id');
    sql.push('('+grant.sql+')');values.push(...grant.values);
  }
  if(scope.projectIds){
    sql.push(alias+'.project_id IN (SELECT value FROM json_each(?))');values.push(JSON.stringify(scope.projectIds));
  }
  return {sql:sql.join(' AND '),values};
}
async function route(db:D1Database,scope:Scope,attribution:Record<string,string>):Promise<GarageChatRoute> {
  if(scope.reviewRoom)return {projectId:reviewProject,sourceId:'garage-private-review',pageId:'garage-private-review',edition:0,campaignId:null,hostname:new URL(scope.origin!).hostname,isTest:true};
  const result=await garageChatRoute(db,scope.workspaceId,scope.origin!,attribution,scope.isTest);
  if(scope.projectIds&&!scope.projectIds.includes(result.projectId))missing();
  return result;
}
async function budget(db:D1Database,req:Request,scope:Scope,kind:string,ceiling:number){
  const ip=req.headers.get('cf-connecting-ip')||'unavailable';
  const now=Math.floor(Date.now()/1000),key=await digest([scope.workspaceId,scope.origin,scope.reviewRoom,scope.isTest,ip,kind].join('|'));
  const row=await db.prepare(`INSERT INTO lg_garage_chat_limits(key,count,expires) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,
    expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END WHERE expires<=? OR count<?
    RETURNING count`).bind(key,now+60,now,now,now,ip==='unavailable'?ceiling*10:ceiling).first<{count:number}>();
  if(!row)deny(429,'slow_down','Too many requests. Please wait a minute.');
  if(row?.count===1)await db.prepare('DELETE FROM lg_garage_chat_limits WHERE key IN (SELECT key FROM lg_garage_chat_limits WHERE expires<? LIMIT 100)').bind(now).run();
}
function visitId(input:unknown){if(typeof input!=='string'||!/^[a-f\d]{32}$/i.test(input))return bad('Invalid visit reference.');return input;}
function visitInsert(db:D1Database,scope:Scope,project:string,id:string,attr:Record<string,string>){
  return db.prepare(`INSERT OR IGNORE INTO lg_garage_chat_visits(id,workspace_id,project_id,origin,is_test,room,started_at,attribution) VALUES(?,?,?,?,?,?,?,?)`).bind(id,scope.workspaceId,project,scope.origin!,Number(scope.isTest),scope.reviewRoom||'',new Date().toISOString(),JSON.stringify(attr));
}
async function openVisit(db:D1Database,scope:Scope,b:Input,session:boolean){
  const incoming=tags(b.attribution), visit=b.visitId===undefined&&session?null:visitId(b.visitId);
  let t:string|null=null,hash='';
  const where=fence(scope,'t');
  if(session){
    if(b.resumeToken!==undefined&&(typeof b.resumeToken!=='string'||!tokenPattern.test(b.resumeToken)))bad('Invalid chat session.');
    t=typeof b.resumeToken==='string'?b.resumeToken:token();hash=await digest(t);
    const existing=await db.prepare('SELECT t.id FROM lg_garage_chat_threads t WHERE '+where.sql+' AND t.token_hash=?').bind(...where.values,hash).first<{id:string}>();
    if(existing)return {id:existing.id,token:t};
  }
  let resolved=await route(db,scope,incoming), attr=incoming;
  if(visit){
    const saveVisit=visitInsert(db,scope,resolved.projectId,visit,incoming);
    if (resolved.campaignId && !scope.isTest) {
      // Use the saved chat visit ID so /visit, /session and their retries share one landing visit.
      await db.batch([saveVisit,markCampaignCoverage(db,scope.workspaceId,new Date().toISOString()),db.prepare(`INSERT INTO lg_garage_campaign_visits
        (workspace_id,campaign_id,visit_id,visited_at,utm_source,utm_medium,utm_content,device,landing_variant)
        SELECT v.workspace_id,?,v.id,v.started_at,?,?,?,'unknown','chat'
        FROM lg_garage_chat_visits v WHERE v.workspace_id=? AND v.id=? AND v.is_test=0 AND v.origin=? AND v.project_id=?
          AND json_extract(v.attribution,'$.cid')=?
        ON CONFLICT(workspace_id,campaign_id,visit_id) DO NOTHING`)
        .bind(resolved.campaignId,campaignDimension(incoming.utm_source),campaignDimension(incoming.utm_medium),campaignDimension(incoming.utm_content),
          scope.workspaceId,visit,scope.origin!,resolved.projectId,incoming.cid)]);
    } else await saveVisit.run();
    if(!session)return {recorded:true};
    const where=fence(scope,'v');
    const saved=await db.prepare('SELECT v.attribution FROM lg_garage_chat_visits v WHERE '+where.sql+' AND v.id=? AND v.project_id=?')
      .bind(...where.values,visit,resolved.projectId).first<{attribution:string}>();
    if(!saved)return missing();
    attr=JSON.parse(saved.attribution);
    if(attr.cid!==incoming.cid)resolved=await route(db,scope,attr);
  }
  const id=crypto.randomUUID(),state=newThread(id,resolved,attr,!scope.reviewRoom);
  const insert=db.prepare(`INSERT OR IGNORE INTO lg_garage_chat_threads(id,workspace_id,project_id,origin,is_test,room,token_hash,revision,created_at,updated_at,visible,state,summary)
    VALUES(?,?,?,?,?,?,?,1,?,?,0,?,?)`).bind(id,scope.workspaceId,resolved.projectId,scope.origin!,Number(scope.isTest),scope.reviewRoom||'',hash,state.createdAt,state.updatedAt,JSON.stringify(state),JSON.stringify(summary(state)));
  const statements=[insert];
  if(visit)statements.push(db.prepare(`UPDATE lg_garage_chat_visits SET thread=? WHERE id=? AND workspace_id=? AND project_id=? AND origin=? AND is_test=? AND room=? AND thread IS NULL AND EXISTS(SELECT 1 FROM lg_garage_chat_threads WHERE id=?)`).bind(id,visit,scope.workspaceId,resolved.projectId,scope.origin!,Number(scope.isTest),scope.reviewRoom||'',id));
  await db.batch(statements);
  const saved=await db.prepare('SELECT t.id FROM lg_garage_chat_threads t WHERE '+where.sql+' AND t.token_hash=?').bind(...where.values,hash).first<{id:string}>();
  if(!saved)return missing();return {id:saved.id,token:t};
}
function photoData(value:unknown) {
  if(value==null)return null;
  const p=value as Input;
  if(typeof p.data!=='string'||!p.data.length||p.data.length>Math.ceil(photoLimit/3)*4)return bad('Choose a photo up to 4 MB.');
  let binary:string;try{binary=atob(p.data);}catch{return bad('Invalid photo.');}
  if(binary.length>photoLimit||btoa(binary)!==p.data)return bad('Invalid photo data.');
  const type=String(p.type);
  const valid=(type==='image/jpeg'&&binary.startsWith('\xff\xd8\xff'))||(type==='image/png'&&binary.startsWith('\x89PNG\r\n\x1a\n')&&binary.slice(12,16)==='IHDR')||(type==='image/webp'&&binary.startsWith('RIFF')&&binary.slice(8,12)==='WEBP');
  if(!valid)return bad('Choose a JPEG, PNG or WebP photo.');
  return {photo:{id:crypto.randomUUID(),type,size:binary.length},bytes:Uint8Array.from(binary,x=>x.charCodeAt(0))};
}
const photoKey=(id:string,photoId:string)=>'private/garage-chat/'+id+'/'+photoId;
async function ice(env:GaragePublicChatEnv){
  const stun={urls:['stun:stun.cloudflare.com:3478']};
  const cfKey=env.GARAGE_CF_TURN_KEY_ID,cfToken=env.GARAGE_CF_TURN_API_TOKEN;
  if(cfKey&&cfToken&&/^[a-zA-Z0-9_-]{1,128}$/.test(cfKey)){
    try{
      const response=await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/'+cfKey+'/credentials/generate-ice-servers',{
        method:'POST',headers:{'Content-Type':'application/json','User-Agent':'GarageServiceDesk/1.0',Authorization:'Bearer '+cfToken},
        body:JSON.stringify({ttl:600}),redirect:'manual',signal:AbortSignal.timeout(5000),
      });
      if(response.ok){
        const payload=await response.json() as {iceServers?:RTCIceServer[]};
        const servers=(payload.iceServers||[]).flatMap(item=>{
          const urls=(Array.isArray(item.urls)?item.urls:[item.urls]).filter(u=>typeof u==='string'&&/^(?:stun|turns?):(?:stun|turn)\.cloudflare\.com:\d+(?:\?transport=(?:tcp|udp))?$/.test(u));
          if(!urls.length)return [];
          const relay=urls.some(u=>u.startsWith('turn'));
          if(relay&&(typeof item.username!=='string'||typeof item.credential!=='string'))return [];
          return [{urls,...(relay?{username:item.username,credential:item.credential}:{})}];
        });
        if(servers.some(server=>server.credential))return {iceServers:servers};
      }
    }catch{ /* Use the configured secondary relay or public STUN on a provider outage. */ }
  }
  const urls=(env.GARAGE_TURN_URLS||'').split(',').map(s=>s.trim()).filter(Boolean),secret=env.GARAGE_TURN_SECRET;
  if(!urls.length&&!secret)return {iceServers:[stun]};
  if(!urls.length||!secret||urls.some(u=>!/^turns?:(?:[a-z\d.-]+|\[[a-f\d:]+\])(?::\d{1,5})?(?:\?transport=(?:udp|tcp))?$/i.test(u)))return deny(503,'ice_unavailable','Call relay configuration is unavailable.');
  const username=Math.floor(Date.now()/1000+3600)+':'+crypto.randomUUID();
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-1'},false,['sign']);
  const credential=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(username)))));
  return {iceServers:[stun,{urls,username,credential}]};
}
function readRow(db:D1Database,filter:Fence) {
  return db.prepare('SELECT id,state,revision FROM lg_garage_chat_threads AS t WHERE '+filter.sql).bind(...filter.values).first<Row>();
}
async function update(db:D1Database,filter:Fence,initial:Row,change:(s:ChatState)=>boolean) {
  let row:Row|null=initial;
  for(let attempt=0;attempt<8;attempt++){
    if(!row)return missing();
    const state:ChatState=JSON.parse(row.state);
    const previousMetaPixel=state.metaMeasurement?.metaPixelId;
    const previousGoogleAction=state.googleMeasurement?.destination;
    const expired=expire(state);
    const changed=change(state);
    if(!changed&&!expired)return state;
    const value=JSON.stringify(state);
    const preview=JSON.stringify(summary(state));
    // D1 limits the entire SQLite record to 2,000,000 bytes. Leave room for
    // its remaining columns, header and scope keys.
    if(encoder.encode(value).length+encoder.encode(preview).length>1900000)
      return deny(409,'conversation_full','This conversation reached its storage limit.');
    const save=db.prepare(`UPDATE lg_garage_chat_threads AS t SET state=?,summary=?,visible=?,updated_at=?,revision=revision+1
      WHERE t.id=? AND t.revision=? AND ${filter.sql}`).bind(value,preview,Number(state.messages.length>1),state.updatedAt,row.id,row.revision,...filter.values);
    // A withdrawn measurement grant also closes any not-yet-dispatched jobs for this chat.
    const withdrawn=previousMetaPixel && !state.metaMeasurement ? ['meta',previousMetaPixel]
      : previousGoogleAction && !state.googleMeasurement ? ['google',previousGoogleAction] : null;
    const result=withdrawn ? (await db.batch([save,db.prepare(`
      UPDATE lg_garage_lead_conversions AS r SET state='cancelled',next_attempt_at=NULL
      WHERE changes()=1 AND provider=? AND destination=? AND campaign_id=?
        AND state IN ('pending','awaiting_confirmation') AND lease_token IS NULL
        AND EXISTS (SELECT 1 FROM lg_leads l JOIN lg_garage_chat_threads t ON l.workspace_id=t.workspace_id
          WHERE t.id=? AND l.external_id='garage-chat-'||t.id AND l.workspace_id=r.workspace_id AND l.id=r.lead_id)`)
      .bind(...withdrawn,state.route.campaignId,row.id)]))[0] : await save.run();
    if(result.meta.changes)return state;
    row=await readRow(db,filter);
  }
  return conflict();
}
async function queue(db:D1Database,scope:Scope,params:URLSearchParams){
  const f=fence(scope,'t'), cursor=params.get('cursor');
  if(cursor){
    const [date,id]=cursor.split('|');
    if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(date)||!uuid.test(id||''))bad('Invalid inbox cursor.');
    f.sql+=' AND (t.updated_at,t.id)<(?,?)';f.values.push(date,id);
  }
  const rows=(await db.prepare('SELECT t.id,t.updated_at,t.summary FROM lg_garage_chat_threads t WHERE '+f.sql+' AND t.visible=1 ORDER BY t.updated_at DESC,t.id DESC LIMIT 101')
    .bind(...f.values).all<{id:string,updated_at:string,summary:string}>()).results;
  const page=rows.slice(0,100),last=page.at(-1);
  return {threads:page.map(row=>{
    const s=JSON.parse(row.summary);
    if(s.call&&((s.call.state==='requested'&&Date.now()-Date.parse(s.call.updatedAt)>300000)||(s.call.state==='ringing'&&Date.now()-Date.parse(s.call.updatedAt)>45000))){
      const reason=s.call.state==='requested'?'request_timeout':'ring_timeout';s.call={...s.call,state:'missed',reason};
    }return s;
  }),nextCursor:rows.length>100&&last?last.updated_at+'|'+last.id:null};
}
export async function inboxStatus(db:D1Database,scope:Scope) {
  if(!scope.actor||scope.isTest||scope.reviewRoom)return missing();
  const desk=garageChatStaffFence(scope.actor,'q.project_id');
  const live=await db.prepare(`SELECT 1 FROM lg_core_pages q WHERE q.workspace_id=? AND q.slug=? AND q.live IS NOT NULL AND ${desk.sql}`)
    .bind(scope.workspaceId,garageServiceSlug,...desk.values).first();
  if(!live)return {available:false,waiting:0,unanswered:0};
  const f=fence(scope,'t'),requestCutoff=new Date(Date.now()-300000).toISOString();
  const counts=await db.prepare(`SELECT
    COALESCE(SUM(json_extract(t.summary,'$.call.state')='requested' AND json_extract(t.summary,'$.call.updatedAt')>=?),0) AS waiting,
    COALESCE(SUM(json_extract(t.summary,'$.lastMessage.role')='visitor'),0) AS unanswered
    FROM lg_garage_chat_threads t WHERE ${f.sql} AND t.visible=1`)
    .bind(requestCutoff,...f.values).first<{waiting:number,unanswered:number}>();
  return {available:true,waiting:counts?.waiting??0,unanswered:counts?.unanswered??0};
}
const kyiv='Europe/Kyiv';
function midnight(day:number) {
  const fmt=new Intl.DateTimeFormat('en',{timeZone:kyiv,timeZoneName:'longOffset'});
  let guess=day;
  for(let i=0;i<2;i++){const offset=fmt.formatToParts(guess).find(p=>p.type==='timeZoneName')!.value;const match=/^GMT\+(\d\d):(\d\d)$/.exec(offset)!;guess=day-(+match[1]*60+Number(match[2]))*60000;}
  return new Date(guess).toISOString();
}
async function report(db:D1Database,scope:Scope,params:URLSearchParams){
  const date=params.get('date')??new Intl.DateTimeFormat('en-CA',{timeZone:kyiv,year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now());
  const day=Date.parse(date+'T00:00:00Z');
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date||date<'1970-01-01'||date>'9998-12-31')return bad('Choose a valid date.');
  const start=midnight(day),end=midnight(day+86400000),vf=fence(scope,'v'),tf=fence(scope,'t');
  const fields:Record<string,string>={visits:'COUNT(*)',chats:'COUNT(t.id)',issues:"COUNT(NULLIF(json_extract(t.summary,'$.issue'),''))",managerReplies:"SUM(COALESCE(json_extract(t.summary,'$.hadManagerReply'),0))",callRequests:"SUM(COALESCE(json_extract(t.summary,'$.hadRequest'),0))",callsAnswered:"SUM(COALESCE(json_extract(t.summary,'$.hadAnswer'),0))",callsConnected:"SUM(COALESCE(json_extract(t.summary,'$.hadConnection'),0))",serviceContacts:"COUNT(json_extract(t.summary,'$.serviceContact'))",handoffs:"SUM(CASE WHEN json_extract(t.summary,'$.handoff.state')='received' THEN 1 ELSE 0 END)",feedback:"COUNT(json_extract(t.summary,'$.feedback'))",helpful:"SUM(COALESCE(json_extract(t.summary,'$.feedback.helpful'),0))"};
  const rows=(await db.prepare(`SELECT json_extract(v.attribution,'$.utm_source') AS source,${Object.entries(fields).map(([k,v])=>v+' AS '+k).join(',')}
    FROM lg_garage_chat_visits v LEFT JOIN lg_garage_chat_threads t ON t.id=v.thread AND ${tf.sql} WHERE ${vf.sql} AND v.started_at>=? AND v.started_at<?
    GROUP BY source ORDER BY visits DESC,source`).bind(...tf.values,...vf.values,start,end).all<Record<string,string|number|null>>()).results;
  const totals:Record<string,number>={};for(const key of Object.keys(fields))totals[key]=rows.reduce((n,r)=>n+Number(r[key]),0);
  const untracked=await db.prepare('SELECT COUNT(*) AS n FROM lg_garage_chat_threads t WHERE '+tf.sql+' AND t.created_at>=? AND t.created_at<? AND NOT EXISTS(SELECT 1 FROM lg_garage_chat_visits v WHERE v.thread=t.id)').bind(...tf.values,start,end).first<{n:number}>();
  return {date,timezone:kyiv,rows,totals,untrackedChats:untracked?.n||0};
}

async function serve(req:Request,env:GaragePublicChatEnv,scope:Scope,path:string){
  const db=env.DB;if(!db)return deny(503,'database_unavailable','Garage service storage is unavailable.');
  authorize(scope);
  if(scope.actor&&scope.role==='manager'&&!scope.reviewRoom)await scope.actor.validate(db);
  const url=new URL(req.url);
  const method=req.method;
  if(scope.role==='visitor'&&method==='POST'&&(path==='/api/session'||path==='/api/visit')){
    const body=await input(req);
    await budget(db,req,scope,path,45);
    return json(await openVisit(db,scope,body,path==='/api/session'),path==='/api/session'?201:200);
  }
  if(scope.role==='manager'&&method==='GET'&&path==='/api/threads')return json(await queue(db,scope,url.searchParams));
  if(scope.role==='manager'&&method==='GET'&&path==='/api/inbox-status')return json(await inboxStatus(db,scope));
  if(scope.role==='manager'&&method==='GET'&&path==='/api/funnel-report')return json(await report(db,scope,url.searchParams));
  const f=fence(scope,'t');
  let endpoint:string;
  if(scope.role==='manager'){
    const match=/^\/api\/threads\/([a-f\d-]{36})(?:\/(.*))?$/.exec(path);
    if(!match||!uuid.test(match[1]))return missing();
    f.sql+=' AND t.id=?';f.values.push(match[1]);endpoint=match[2]||'';
  }else{
    const match=/^\/api\/thread(?:\/(.*))?$/.exec(path);
    if(!match)return missing();
    const auth=/^Bearer ([A-Za-z\d_-]{43})$/.exec(req.headers.get('authorization')||'');
    if(!auth)return deny(401,'session_required','Reopen your chat to continue.');
    f.sql+=' AND t.token_hash=?';f.values.push(await digest(auth[1]));endpoint=match[1]||'';
  }
  let activeRow=await readRow(db,f);
  const gpc=scope.role==='visitor' && req.headers.get('sec-gpc')==='1';
  if(activeRow && gpc){
    await update(db,f,activeRow,s=>{
      if(!s.metaMeasurement && !s.googleMeasurement && !s.measurement)return false;
      s.metaMeasurement=null;s.googleMeasurement=null;s.measurement=null;s.updatedAt=new Date().toISOString();return true;
    });
    activeRow=await readRow(db,f);
  }
  const row=activeRow;
  if(!row){if(scope.role==='visitor')return deny(401,'session_required','Reopen your chat to continue.');return missing();}
  const change=(fn:(s:ChatState)=>boolean)=>update(db,f,row,fn);
  if(!endpoint&&method==='GET'){
    const state=await change(s=>{
      if(s.call?.state!=='accepted'||s.call.id!==req.headers.get('x-garage-call'))return false;
      const key=scope.role==='visitor'?'visitorSeen':'managerSeen',now=Date.now();
      if(now-s[key]<15000)return false;
      s[key]=now;return true;
    });
    return json(detail(state,scope.role,req.headers.get('x-garage-call')));
  }
  if(scope.role==='visitor' && method==='GET' && endpoint==='measurement'){
    if(scope.isTest || req.headers.get('sec-gpc')==='1')return json(null);
    const state:ChatState=JSON.parse(row.state);
    return json(await garageChatMeasurement(db,scope.workspaceId,state,state.measurement));
  }
  const photo=/^photos\/([\da-f-]{36})$/.exec(endpoint);
  if(photo&&method==='GET'){
    const s:ChatState=JSON.parse(row.state),file=s.messages.find(m=>m.photo?.id===photo[1])?.photo;
    if(!file||!env.BUCKET)return missing();
    const obj=await env.BUCKET.get(photoKey(row.id,file.id));
    if(!obj)return missing();
    return new Response(obj.body as ReadableStream,{headers:{...privateHeaders,'Content-Type':file.type,'Content-Length':String(obj.size),'Cross-Origin-Resource-Policy':'same-origin'}});
  }
  if(scope.role==='manager'&&((endpoint==='crm'&&method==='GET')||(method==='POST'&&['qualify','crm-qualify','crm-outcome'].includes(endpoint)))){
    if(scope.reviewRoom||!scope.actor)return deny(403,'review_only','This review room cannot send or change Workspace bOS records.');
    const b=method==='POST'?await input(req):{};
    const pinned=await change(s=>{
      if(!s.serviceContact||!s.issue)return deny(409,'service_contact_required','The visitor must share service contact details first.');
      if(endpoint!=='qualify'&&!s.handoff.receipt)return deny(409,'crm_receipt_required','Complete the verified Workspace bOS handoff first.');
      if(endpoint!=='qualify'||s.handoff.state==='received')return false;
      s.handoff={...s.handoff,state:'pending',error:null,qualifiedAt:s.handoff.qualifiedAt||new Date().toISOString(),externalId:'garage-chat-'+s.id};s.updatedAt=new Date().toISOString();return true;
    });
    try{
      const native=await syncGarageChatHandoff(db,scope.actor,pinned,endpoint as 'qualify'|'crm'|'crm-qualify'|'crm-outcome',b,env.GARAGE_CONVERSION_ROUTES);
      const saved=await change(s=>{
        // CRM detail is actor-scoped. Keep the shared cache free of customer,
        // assignment and financial data. Each fresh CRM read enforces native scope.
        const outcome=native.outcome as Record<string,unknown>|null;
        const safe=outcome?{...outcome,delivery:null,service:null}:null;
        s.handoff={...native,outcome:safe};
        if(!pinned.handoff.receipt)s.updatedAt=new Date().toISOString();return true;
      });
      return json(detail({...saved,handoff:native},scope.role));
    }catch(error){
      if(endpoint==='qualify')await change(s=>{
        if(s.handoff.state==='received')return false;
        s.handoff={...s.handoff,state:'failed',error:'Workspace bOS has not verified delivery. Retry this conversation.'};return true;
      });
      throw error;
    }
  }
  if(method!=='POST'||!['messages','call','signals','media-connected','service-contact','feedback','ice'].includes(endpoint))return missing();
  if(['service-contact','feedback'].includes(endpoint)&&scope.role!=='visitor')return missing();
  const b=await input(req,endpoint==='messages');
  if(endpoint==='ice'){
    const s=await change(()=>false);checkIce(s,scope.role,b.callId);await budget(db,req,scope,'ice',20);return json(await ice(env));
  }
  if(endpoint==='messages'){
    const upload=photoData(b.photo);
    if(upload){
      const candidate:ChatState=JSON.parse(row.state);
      if(!addMessage(candidate,scope.role,b,upload.photo))return json(detail(candidate,scope.role));
      if(!env.BUCKET)return deny(503,'photo_unavailable','Photo storage is unavailable.');
      await budget(db,req,scope,'photos',12);
      const key=photoKey(row.id,upload.photo.id);
      await env.BUCKET.put(key,upload.bytes,{httpMetadata:{contentType:upload.photo.type}});
      try{
        const s=await change(state=>addMessage(state,scope.role,b,upload.photo));
        if(!s.messages.some(m=>m.photo?.id===upload.photo.id))await env.BUCKET.delete(key);
        return json(detail(s,scope.role));
      }catch(error){
        const latest=await readRow(db,f);
        if(latest&&!((JSON.parse(latest.state) as ChatState).messages.some(m=>m.photo?.id===upload.photo.id)))await env.BUCKET.delete(key);
        throw error;
      }
    }
    return json(detail(await change(s=>addMessage(s,scope.role,b,null)),scope.role));
  }
  const state=await change(s=>{
    if(endpoint==='call')return controlCall(s,scope.role,b);
    if(endpoint==='signals')return signal(s,scope.role,b);
    if(endpoint==='service-contact')return serviceContact(s,gpc?{...b,measurementConsent:false,googleConsent:false,metaPhoneConsentVersion:null}:b);
    if(endpoint==='media-connected'){
      if(s.call?.state!=='accepted'||s.call.id!==b.callId)return deny(409,'call_state','The call has ended.');
      const key=scope.role==='visitor'?'visitorConnected':'managerConnected';
      if(s[key])return false;
      s[key]=true;
      if(s.managerConnected&&s.visitorConnected){s.hadConnection=true;s.signals=[];}
      return true;
    }
    if(typeof b.helpful!=='boolean')return bad('Choose Yes or No.');
    if(!s.hadConnection&&!s.hadManagerReply)return deny(409,'no_reply','Feedback opens after a manager replies or connects on a call.');
    if(s.feedback?.helpful===b.helpful)return false;
    s.updatedAt=new Date().toISOString();s.feedback={helpful:b.helpful,createdAt:s.updatedAt};return true;
  });
  return json(endpoint==='media-connected'?{recorded:true}:detail(state,scope.role,b.callId));
}

export async function handleGaragePublicChat(request:Request,env:GaragePublicChatEnv,scope:Scope,path:string):Promise<Response>{
  try{return await serve(request,env,scope,path.split('?')[0]);}
  catch(error){
    if(error instanceof RequestDenied)return json({error:error.code,message:error.message},error.status);
    return json({error:'garage_unavailable',message:'Garage service is temporarily unavailable. Please try again.'},503);
  }
}
