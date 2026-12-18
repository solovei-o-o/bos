import { utcDateTime } from './date-time.ts';
import {z} from 'zod';
import {membershipFence,type ResolvedSiteActor} from './accounts.ts';
import {beginCommand,endCommand} from './core-audit.ts';
import {RequestDenied} from './identity.ts';
import {accessFor,callbackPath,disconnectSharedMail,finishOauth,folderUrl,getBinding,oauthSetup,sameBinding,startOauth,type SharedMailEnvironment} from './ms-mail-oauth.ts';
import {graphRead,graphMessage,graphReconcile,graphSend,GraphFault} from './ms-shared-graph.ts';

export type {SharedMailEnvironment} from './ms-mail-oauth.ts';
type Actor=ResolvedSiteActor;
type Connection=NonNullable<Awaited<ReturnType<typeof getBinding>>>;
const endpoint='/api/core/shared-mail';
const uuid=z.guid(), email=z.string().trim().email().max(254).transform(s=>s.toLowerCase());
const messageId=z.string().regex(/^[A-Za-z0-9_+=/-]{1,1024}$/);
const revision=z.number().int().min(1).max(2147483646);
const edit=z.object({action:z.literal('save_draft'),id:uuid,binding:uuid,revision:revision.or(z.literal(0)),to:email,
  subject:z.string().trim().min(1).max(240).regex(/^[^\u0000-\u001f\u007f]+$/),body:z.string().trim().min(1).max(8000),replyId:messageId.optional()}).strict();
const mutation=z.discriminatedUnion('action',[
  z.object({action:z.literal('connect'),mailbox:email}).strict(),z.object({action:z.literal('disconnect'),binding:uuid}).strict(),edit,
  z.object({action:z.literal('send'),id:uuid,binding:uuid,revision,confirm:z.literal(true)}).strict(),z.object({action:z.literal('check'),id:uuid,binding:uuid}).strict(),
]);
export type SharedDraft={id:string;to:string;subject:string;body:string;replyId:string|null;status:'draft'|'sending'|'accepted'|'rejected'|'uncertain';revision:number;updatedAt:string;createdAt:string;sentAt:string|null;providerId:string|null};
const draftCols='id,recipient AS "to",subject,body,reply_id AS replyId,status,revision,updated_at AS updatedAt,created_at AS createdAt,sent_at AS sentAt,provider_id AS providerId';
const draftKey='workspace_id=? AND binding=? AND id=?';
const active='EXISTS(SELECT 1 FROM lg_core_shared_mail_connections c WHERE c.workspace_id=? AND c.binding=?)';
function fail(status:number,code:string){return new RequestDenied(status,code,'Shared Microsoft 365 mailbox request could not be completed.');}
function providerError(e:GraphFault){
  if(e.status===401)return fail(409,'shared_mail_reconnect');
  if(e.status===403)return fail(403,'shared_mail_permissions');
  if(e.status===404)return fail(404,'shared_mail_missing');
  if(e.status===422)return fail(422,'shared_mail_input');
  return fail(503,'shared_mail_provider_unavailable');
}
async function current(db:D1Database,a:Actor,binding:string){
  const c=await getBinding(db,a.workspaceId);if(!c||c.binding!==binding)throw fail(409,'shared_mail_changed');return c;
}
async function draft(db:D1Database,a:Actor,binding:string,id:string){
  const row=await db.prepare('SELECT '+draftCols+' FROM lg_core_shared_mail_drafts WHERE '+draftKey).bind(a.workspaceId,binding,id).first<SharedDraft>();
  if(!row)throw fail(404,'shared_mail_missing');return row;
}
async function drafts(db:D1Database,a:Actor,binding:string,cursor?:string){
  const parsed=cursor?z.tuple([utcDateTime,uuid]).parse(cursor.split('~')):null;
  const rows=await db.prepare('SELECT '+draftCols+' FROM lg_core_shared_mail_drafts WHERE workspace_id=? AND binding=?'+(parsed?' AND (created_at,id)<(?,?)':'')+
    ' ORDER BY created_at DESC,id DESC LIMIT 21').bind(a.workspaceId,binding,...(parsed??[])).all<SharedDraft>();
  const items=rows.results.slice(0,20),last=items.at(-1);
  return {items,next:rows.results.length>20&&last?last.createdAt+'~'+last.id:null};
}
async function requireReply(db:D1Database,a:Actor,c:Connection,env:SharedMailEnvironment,id:string,to:string){
  const original=await graphMessage(await accessFor(db,a.workspaceId,env,c),c.mailbox,id);
  if(!(original.replyTo?.length?original.replyTo:[original.from]).some(s=>s.toLowerCase()===to))throw fail(422,'shared_mail_reply_recipient');
}
async function save(db:D1Database,a:Actor,c:Connection,env:SharedMailEnvironment,p:z.infer<typeof edit>){
  if(p.replyId)await requireReply(db,a,c,env,p.replyId,p.to);
  const fence=membershipFence(a),now=new Date().toISOString(),ws=a.workspaceId,reply=p.replyId??null;
  const permitted=active+' AND '+fence.sql,params=[ws,p.binding,...fence.values];
  if(p.revision===0){
    await db.prepare('INSERT INTO lg_core_shared_mail_drafts(workspace_id,binding,id,created_by,recipient,subject,body,reply_id,status,revision,created_at,updated_at) '+
      "SELECT ?,?,?,?,?,?,?,?,'draft',1,?,? WHERE "+permitted+' ON CONFLICT DO NOTHING')
      .bind(ws,p.binding,p.id,a.userId,p.to,p.subject,p.body,reply,now,now,...params).run();
  }else{
    await db.prepare("UPDATE lg_core_shared_mail_drafts SET recipient=?,subject=?,body=?,reply_id=?,status='draft',revision=revision+1,updated_at=? WHERE "+draftKey+
      " AND revision=? AND status IN ('draft','rejected') AND "+permitted).bind(p.to,p.subject,p.body,reply,now,ws,p.binding,p.id,p.revision,...params).run();
  }
  const row=await draft(db,a,p.binding,p.id);
  if(row.status!=='draft'||row.revision!==p.revision+1||row.to!==p.to||row.subject!==p.subject||row.body!==p.body||row.replyId!==reply)throw fail(409,'shared_mail_draft_changed');
  return {draft:row};
}
async function send(db:D1Database,a:Actor,c:Connection,env:SharedMailEnvironment,id:string,version:number){
  const ws=a.workspaceId,keys=[ws,c.binding,id];
  const first=await draft(db,a,c.binding,id);
  if(first.revision!==version)throw fail(409,'shared_mail_draft_changed');
  if(first.status!=='draft')return {draft:first};
  const access=await accessFor(db,ws,env,c),fence=membershipFence(a);
  const lock=await db.prepare("UPDATE lg_core_shared_mail_drafts SET status='sending',updated_at=? WHERE "+draftKey+" AND revision=? AND status='draft' AND "+active+' AND '+fence.sql)
    .bind(new Date().toISOString(),...keys,version,ws,c.binding,...fence.values).run();
  if(lock.meta.changes===1){
    let status:SharedDraft['status']='accepted',fault:unknown;
    try{await graphSend(access,c.mailbox,{to:first.to,subject:first.subject,body:first.body,replyId:first.replyId??undefined,marker:id});}
    catch(e){status=e instanceof GraphFault&&!e.uncertain?'rejected':'uncertain';fault=e;}
    const now=new Date().toISOString();
    await db.prepare('UPDATE lg_core_shared_mail_drafts SET status=?,sent_at=?,updated_at=? WHERE '+draftKey+" AND status='sending'")
      .bind(status,status==='accepted'?now:null,now,...keys).run();
    if(fault&&status==='rejected')throw fault;
  }
  return {draft:await draft(db,a,c.binding,id)};
}
async function check(db:D1Database,a:Actor,c:Connection,env:SharedMailEnvironment,id:string){
  const row=await draft(db,a,c.binding,id);
  if(!['uncertain','sending','accepted'].includes(row.status)||row.providerId)return {draft:row};
  const match=await graphReconcile(await accessFor(db,a.workspaceId,env,c),c.mailbox,id);
  if(match){
    const now=new Date().toISOString();
    await db.prepare("UPDATE lg_core_shared_mail_drafts SET provider_id=?,status='accepted',sent_at=coalesce(sent_at,?),updated_at=? WHERE "+draftKey+" AND status IN ('uncertain','sending','accepted')")
      .bind(match,now,now,a.workspaceId,c.binding,id).run();
  }
  return {draft:await draft(db,a,c.binding,id)};
}
const getQuery=z.union([
  z.object({binding:uuid,folder:z.enum(['inbox','sentitems','drafts']),cursor:z.string().min(1).max(10000).optional()}).strict(),
  z.object({binding:uuid,message:messageId}).strict(),z.object({binding:uuid,draft:uuid}).strict(),
]);
function publicSetup(env:SharedMailEnvironment,a:Actor,c:Connection|null){
  const setup=oauthSetup(env);
  return {setup:a.appRole==='owner'?setup:{ready:setup.ready,missing:[],redirectUri:null},canConfigure:a.appRole==='owner',
    connection:c?{binding:c.binding,mailbox:c.mailbox,delegate:c.delegate,connectedAt:c.connectedAt}:null};
}
export async function handleSharedMail(request:Request,db:D1Database,a:Actor,env:SharedMailEnvironment){
  const url=new URL(request.url);if(url.pathname!==endpoint&&url.pathname!==callbackPath)return null;
  if(a.appRole!=='owner'&&a.appRole!=='admin')throw fail(403,'shared_mail_access_denied');
  await a.validate(db);
  try{
    if(url.pathname===callbackPath){
      if(request.method!=='GET'||a.appRole!=='owner')throw fail(403,'shared_mail_owner_required');
      const audit=await beginCommand(db,a,'get.core.shared-mail.oauth','site');
      let result='connected',status=200;
      try{await finishOauth(db,a,env,url);}catch(e){result=e instanceof RequestDenied?e.code:'shared_mail_provider_unavailable';status=e instanceof RequestDenied?e.status:503;}
      await endCommand(db,audit,status);
      return new Response(null,{status:303,headers:{Location:folderUrl+'&mailResult='+encodeURIComponent(result),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
    }
    let value:unknown,binding:string|undefined;
    if(request.method==='GET'){
      if(!url.search)value=publicSetup(env,a,await getBinding(db,a.workspaceId));
      else{
        const q=getQuery.parse(Object.fromEntries(url.searchParams)),c=await current(db,a,q.binding);binding=c.binding;
        if('draft' in q)value={draft:await draft(db,a,c.binding,q.draft)};
        else if('message' in q)value={message:await graphMessage(await accessFor(db,a.workspaceId,env,c),c.mailbox,q.message)};
        else if(q.folder==='drafts')value=await drafts(db,a,c.binding,q.cursor);
        else value=await graphRead(await accessFor(db,a.workspaceId,env,c),c.mailbox,q.folder,q.cursor);
      }
    }else if(request.method==='POST'){
      const p=mutation.parse(await request.json());
      if(p.action==='connect')value=await startOauth(db,a,env,p.mailbox);
      else if(p.action==='disconnect')value=await disconnectSharedMail(db,a,p.binding);
      else{
        const c=await current(db,a,p.binding);binding=c.binding;
        if(p.action==='save_draft')value=await save(db,a,c,env,p);
        else if(p.action==='send')value=await send(db,a,c,env,p.id,p.revision);
        else value=await check(db,a,c,env,p.id);
      }
    }else throw fail(405,'shared_mail_method');
    await a.validate(db);if(binding)await sameBinding(db,a.workspaceId,binding);
    return Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
  }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)throw fail(422,'shared_mail_input');if(e instanceof GraphFault)throw providerError(e);throw e;}
}
