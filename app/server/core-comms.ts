import {signalChat} from './team/chat-events.ts'
import {chatSeat,consumeDraft,fileTag,searchable,type StoredFile} from './chat-key.ts'
import {z} from 'zod';
import {membershipFence,type AppRole,type ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';

type Actor=ResolvedSiteActor;
type Param=string|number|null;
export type CommsKind='chat'|'mail';
const kind=z.enum(['chat','mail']), uuid=z.guid(), member=z.string().min(1).max(160);
const page=z.coerce.number().int().min(1).max(10000).default(1);
const version=z.number().int().nonnegative().max(2147483646);
const body=z.string().max(8000), subject=z.string().max(160);
const send=z.object({action:z.literal('send'),kind,requestId:uuid,recipientId:member,recipientRevision:version.optional(),body:body.trim().min(1),
  subject:subject.trim().min(1).optional(),threadId:uuid.optional(),draftRevision:version.optional(),reply:uuid.optional(),draftVersion:version.optional()}).strict();
const mark=z.object({action:z.literal('read'),kind,threadId:uuid,throughId:uuid}).strict();
const save=z.object({action:z.literal('save_draft'),revision:version,recipientId:member.optional(),threadId:uuid.optional(),subject,body}).strict();
const discard=z.object({action:z.literal('discard_draft'),revision:version}).strict();
const action=z.discriminatedUnion('action',[send,mark,save,discard]);
const options=z.object({kind,peer:member.optional(),folder:z.enum(['inbox','sent']).default('inbox'),threadId:uuid.optional(),
  page,messagePage:page,contactPage:page,q:z.string().trim().max(120).default('')}).strict();
const bad=()=>new RequestDenied(422,'comms_input','Check the message and recipient.');
const inaccessible=()=>new RequestDenied(404,'comms_unavailable','Conversation or recipient unavailable.');
const stale=()=>new RequestDenied(409,'comms_conflict','The message or draft changed. Refresh and retry.');
const parse=<T>(p:z.ZodSafeParseResult<T>):T=>{if(!p.success)throw bad();return p.data;};
type Reader=Pick<Actor,'appRole'|'membershipId'|'membershipRevision'|'ownerMailboxKey'|'userId'|'workspaceId'>;
const self=(a:Reader)=>a.appRole==='owner'?'@owner':a.membershipId!;
const scope=(a:Actor)=>JSON.stringify([self(a),a.membershipRevision??0]);

// Both directions of a conversation share this policy. A directory entry grants only the
// ability to correspond; the list contains display names and CRM roles, with no contacts or clients.
const directory=`WITH ctx(w,me,rev,native,owner_key) AS (VALUES(?,?,?,?,?)),
people(id,label,role,grants,rev,native,storage_id) AS (
  SELECT '@owner','@owner','owner','[]',0,NULL,ctx.owner_key FROM ctx UNION ALL
  SELECT m.id,m.name,m.app_role,m.project_ids_json,m.revision,m.user_id,m.id
  FROM lg_members m,ctx WHERE m.workspace_id=ctx.w AND m.status='active' AND m.user_id IS NOT NULL
), me AS (
  SELECT p.* FROM people p,ctx WHERE p.id=ctx.me AND p.rev=ctx.rev AND (p.id='@owner' OR p.native=ctx.native)
), peers AS (
  SELECT p.* FROM people p,me,ctx WHERE p.id<>me.id AND
    (p.role IN ('owner','admin','founder_assistant','devops','project_manager') OR me.role IN ('owner','admin','founder_assistant','devops','project_manager')
     OR (p.role<>'affiliate' AND me.role<>'affiliate' AND (p.role IN ('finance','tech') OR me.role IN ('finance','tech')))
     OR (EXISTS (
       SELECT 1 FROM json_each(me.grants) ga JOIN json_each(p.grants) gb ON ga.value=gb.value
       JOIN lg_projects project ON project.workspace_id=ctx.w AND project.id=ga.value AND project.active=1
       WHERE (p.role<>'affiliate' AND me.role<>'affiliate') OR
         ((me.role='affiliate' AND p.role='affiliate_manager') OR (me.role='affiliate_manager' AND p.role='affiliate'))
         AND EXISTS (SELECT 1 FROM lg_ops_partners link WHERE link.workspace_id=ctx.w AND link.project_id=ga.value
           AND link.affiliate_member_id=CASE WHEN p.role='affiliate' THEN p.id ELSE me.id END
           AND link.manager_member_id=CASE WHEN p.role='affiliate_manager' THEN p.id ELSE me.id END)
         OR (p.role='buying_head' AND me.role='affiliate') OR (me.role='buying_head' AND p.role='affiliate')
     ))))
`;
// Each side is indexed by its own identity. Rows lose visibility as soon as either grant changes.
const visible=directory+`, visible AS (
  SELECT m.*,m.rowid AS seq,p.id AS peer_id,p.label AS peer_label,0 AS incoming
    FROM lg_core_comms_messages m,ctx,me JOIN peers p
    WHERE m.workspace_id=ctx.w AND m.sender_id=me.storage_id AND m.sender_revision=me.rev AND m.recipient_id=p.storage_id AND m.recipient_revision=p.rev
  UNION ALL
  SELECT m.*,m.rowid AS seq,p.id AS peer_id,p.label AS peer_label,1 AS incoming
    FROM lg_core_comms_messages m,ctx,me JOIN peers p
    WHERE m.workspace_id=ctx.w AND m.recipient_id=me.storage_id AND m.recipient_revision=me.rev AND m.sender_id=p.storage_id AND m.sender_revision=p.rev
)`;
function statement(db:D1Database,a:Reader,sql:string,...binds:Param[]){
  if(!a.ownerMailboxKey)throw new RequestDenied(503,'comms_owner_identity','Messaging identity unavailable.');
  return db.prepare(sql).bind(a.workspaceId,self(a),a.membershipRevision??0,a.userId,a.ownerMailboxKey,...binds);
}
// The messenger and the legacy private inbox share one directory and one
// visibility query. The larger feature surface never widens either grant.
export function correspondence(db:D1Database,a:Reader,sql:string,...binds:Param[]){
  return statement(db,a,visible+sql,...binds)
}
const unreadSql=visible+` SELECT count(CASE WHEN kind='chat' THEN 1 END) AS chat,count(CASE WHEN kind='mail' THEN 1 END) AS mail
  FROM visible WHERE incoming=1 AND read_at IS NULL AND removed_at IS NULL`;
// Reuse the conversation ACL for the bell, including both membership
// revisions. Neither a preview nor a private subject leaves this query.
export function unreadConversations(db:D1Database,a:Reader){
  return statement(db,a,visible+`, ranked AS (
    SELECT id,kind,thread_id,created_at,peer_label,
      count(*) OVER (PARTITION BY thread_id) AS unread,
      row_number() OVER (PARTITION BY thread_id ORDER BY created_at DESC,seq DESC) AS position
    FROM visible v WHERE incoming=1 AND read_at IS NULL AND removed_at IS NULL
      AND (kind<>'chat' OR NOT EXISTS(SELECT 1 FROM lg_chat_state st WHERE st.workspace_id=v.workspace_id AND
        st.seat=? AND st.target=json_array('peer',v.peer_id,v.sender_revision) AND st.muted=1))
  ) SELECT id,kind,thread_id AS thread,created_at AS at,peer_label AS name,unread FROM ranked
    WHERE position=1 ORDER BY created_at DESC,id LIMIT 10`,chatSeat(a));
}
type Counts={chat:number;mail:number};
type Contact={id:string;label:string;role:AppRole;revision?:number};
type Thread={id:string;peerId:string;peerLabel:string;subject:string|null;peerRole?:AppRole;peerRevision?:number};
type Summary=Thread & {preview:string;updatedAt:string;unread:number};
type Message={id:string;threadId:string;senderId:string;body:string;createdAt:string;readAt:string|null};
type Draft={revision:number;recipientId:string|null;threadId:string|null;subject:string;body:string};
type Recipient={id:string;label:string;revision:number;threadId:string|null}
export type CommsView={recipient?:Recipient;selfId:string;contacts:Contact[];moreContacts:boolean;threads:Summary[];moreThreads:boolean;
  selected:Thread|null;messages:Message[];moreMessages:boolean;unread:Counts;draft:Draft|null};
const emptyDraft:Draft={revision:0,recipientId:null,threadId:null,subject:'',body:''};
const draftGuard='workspace_id=(SELECT w FROM ctx) AND actor_id=(SELECT native FROM ctx) AND scope=?';

export async function readCommsUnread(db:D1Database,a:Actor):Promise<Counts>{
  await a.validate(db);
  const counts=await statement(db,a,unreadSql).first<Counts>();
  await a.validate(db);
  return counts??{chat:0,mail:0};
}
export async function readComms(db:D1Database,a:Actor,raw:unknown,optionsForNative?:{includeRevision:true}):Promise<CommsView>{
  const p=parse(options.safeParse(raw)),limit=30;
  await a.validate(db);
  if(p.peer&&(p.kind!=='chat'||p.threadId))throw bad()
  const recipient=p.peer?await statement(db,a,visible+` SELECT p.id,p.label,p.rev AS revision,
    (SELECT v.thread_id FROM visible v WHERE v.peer_id=p.id AND v.kind='chat' ORDER BY seq DESC LIMIT 1) AS threadId
    FROM peers p WHERE p.id=?`,p.peer).first<Recipient>():null
  if(p.peer&&!recipient)throw inaccessible()
  if(recipient?.threadId)p.threadId=recipient.threadId
  const contacts=statement(db,a,directory+` SELECT id,label,role${optionsForNative?.includeRevision?',rev AS revision':''} FROM peers WHERE instr(lower(label),lower(?))>0
      ORDER BY label,id LIMIT ? OFFSET ?`,p.q,limit+1,(p.contactPage-1)*limit);
  const threads=statement(db,a,visible+`, ranked AS (
    SELECT v.*,row_number() OVER (PARTITION BY thread_id ORDER BY seq DESC) AS pos,
      count(CASE WHEN incoming=1 AND read_at IS NULL THEN 1 END) OVER (PARTITION BY thread_id) AS unread,
      max(CASE WHEN incoming=? THEN 1 ELSE 0 END) OVER (PARTITION BY thread_id) AS in_folder
    FROM visible v WHERE kind=? AND removed_at IS NULL
  ) SELECT thread_id AS id,peer_id AS peerId,peer_label AS peerLabel,subject,substr(body,1,180) AS preview,created_at AS updatedAt,unread
    FROM ranked WHERE pos=1 AND (kind='chat' OR in_folder=1) ORDER BY seq DESC LIMIT ? OFFSET ?`,
    p.folder==='inbox'?1:0,p.kind,limit+1,(p.page-1)*limit);
  const requests=[contacts,threads,statement(db,a,unreadSql)];
  if(p.kind==='mail')requests.push(statement(db,a,visible+` SELECT d.revision,p.id AS recipientId,
    CASE WHEN EXISTS(SELECT 1 FROM visible v WHERE v.thread_id=d.thread_id AND v.kind='mail' AND v.peer_id=p.id) THEN d.thread_id END AS threadId,
    d.subject,d.body FROM lg_core_comms_drafts d LEFT JOIN peers p ON p.storage_id=d.recipient_id AND p.rev=d.recipient_revision
    WHERE `+draftGuard,scope(a)));
  if(p.threadId)requests.push(
    // Bind a native reply to the selected thread, even when the other
    // member is not among the 30 people on the current directory page.
    statement(db,a,visible+` SELECT v.thread_id AS id,v.peer_id AS peerId,v.peer_label AS peerLabel,v.subject
      ${optionsForNative?.includeRevision?',p.role AS peerRole,p.rev AS peerRevision':''}
      FROM visible v${optionsForNative?.includeRevision?' JOIN peers p ON p.id=v.peer_id':''}
      WHERE v.kind=? AND v.thread_id=? LIMIT 1`,p.kind,p.threadId),
    statement(db,a,visible+` SELECT id,thread_id AS threadId,CASE WHEN incoming=1 THEN peer_id ELSE (SELECT me FROM ctx) END AS senderId,body,created_at AS createdAt,read_at AS readAt FROM visible
      WHERE kind=? AND thread_id=? AND removed_at IS NULL ORDER BY seq DESC LIMIT ? OFFSET ?`,p.kind,p.threadId,limit+1,(p.messagePage-1)*limit));
  const results=await db.batch(requests);
  await a.validate(db);
  const available=results[0].results as Contact[], summaries=results[1].results as Summary[], unread=results[2].results[0] as Counts;
  const index=p.kind==='mail'?4:3;
  const selected=p.threadId?(results[index].results[0] as Thread|undefined):null;
  if(p.threadId&&!selected)throw inaccessible();
  const messages=p.threadId?results[index+1].results as Message[]:[];
  if(recipient&&!await statement(db,a,directory+' SELECT 1 FROM peers WHERE id=? AND rev=?',recipient.id,recipient.revision).first())throw inaccessible()
  return {...(recipient?{recipient}:{}),selfId:self(a),contacts:available.slice(0,limit),moreContacts:available.length>limit,threads:summaries.slice(0,limit),moreThreads:summaries.length>limit,
    selected:selected??null,messages:messages.slice(0,limit).reverse(),moreMessages:messages.length>limit,unread,
    draft:p.kind==='mail'?(results[3].results[0] as Draft|undefined)??emptyDraft:null};
}

const draftColumns='(workspace_id,actor_id,scope,revision,recipient_id,recipient_revision,thread_id,subject,body)';
const updateDraft=` ON CONFLICT(workspace_id,actor_id,scope) DO UPDATE SET revision=excluded.revision,
  recipient_id=excluded.recipient_id,recipient_revision=excluded.recipient_revision,thread_id=excluded.thread_id,subject=excluded.subject,body=excluded.body`;
async function writeDraft(db:D1Database,a:Actor,p:z.infer<typeof save>|z.infer<typeof discard>){
  const draft=p.action==='save_draft'?p:{recipientId:undefined,threadId:undefined,body:'',subject:''};
  if(draft.threadId&&!draft.recipientId)throw bad();
  const recipient=draft.recipientId??null,thread=draft.threadId??null,grant=scope(a);
  const change=statement(db,a,visible+` INSERT INTO lg_core_comms_drafts`+draftColumns+`
    SELECT ctx.w,ctx.native,?,?,p.storage_id,p.rev,?,?,? FROM ctx JOIN me LEFT JOIN peers p ON p.id=?
    WHERE coalesce((SELECT revision FROM lg_core_comms_drafts WHERE `+draftGuard+`),0)=? AND (? IS NULL OR p.id IS NOT NULL)
      AND (? IS NULL OR EXISTS(SELECT 1 FROM visible v WHERE v.thread_id=? AND v.kind='mail' AND v.peer_id=p.id))`+updateDraft,
    grant,p.revision+1,thread,draft.subject,draft.body,recipient,grant,p.revision,recipient,thread,thread);
  const result=await change.run();
  if(!result.meta.changes)throw stale();
  return {revision:p.revision+1};
}
export async function sendMessage(db:D1Database,a:Actor,p:z.infer<typeof send>,file?:StoredFile){
  const newMail=p.kind==='mail'&&!p.threadId;
  if(p.kind!=='chat'&&(p.reply!==undefined||p.draftVersion!==undefined||file))throw bad()
  if(p.draftVersion!==undefined&&p.recipientRevision===undefined)throw bad()
  if(newMail!==Boolean(p.subject)||(p.kind==='chat'&&p.draftRevision!==undefined))throw bad();
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([
    p.kind,p.recipientId,p.threadId??null,p.subject??null,p.body,p.draftRevision??null,
    ...(p.reply||file?[p.reply??null,fileTag(file)]:[])])));
  const fingerprint=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  const id=crypto.randomUUID(),at=new Date().toISOString(),grant=scope(a),thread=p.threadId??null;
  const fence=a.mobileGrant?membershipFence(a):{sql:'1=1',values:[]};
  const write=statement(db,a,visible+`, selected AS (
    SELECT thread_id,subject FROM visible WHERE kind=? AND peer_id=? AND (? IS NULL OR thread_id=?) ORDER BY seq DESC LIMIT 1)
    INSERT INTO lg_core_comms_messages(id,workspace_id,kind,thread_id,sender_id,sender_revision,recipient_id,recipient_revision,actor_id,
      request_id,fingerprint,subject,body,created_at,reply,search_text,attachment)
    SELECT ?,ctx.w,?,CASE WHEN ?='chat' OR ? IS NOT NULL THEN coalesce((SELECT thread_id FROM selected),?) ELSE ? END,
      me.storage_id,me.rev,p.storage_id,p.rev,ctx.native,?,?,CASE WHEN ? IS NULL THEN ? ELSE (SELECT subject FROM selected) END,?,?,?,?,?
    FROM ctx JOIN me JOIN peers p ON p.id=? AND (? IS NULL OR p.rev=?)
    WHERE (? IS NULL OR EXISTS(SELECT 1 FROM selected))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM visible v WHERE v.kind='chat' AND v.id=? AND v.peer_id=p.id AND
          v.thread_id=(SELECT thread_id FROM selected) AND v.removed_at IS NULL)) AND
      (? IS NULL OR coalesce((SELECT revision FROM lg_core_comms_drafts WHERE `+draftGuard+`),0)=?)
      AND ${fence.sql}
    ON CONFLICT(workspace_id,actor_id,request_id) DO NOTHING`,
    p.kind,p.recipientId,thread,thread,id,p.kind,p.kind,thread,id,id,p.requestId,fingerprint,thread,p.subject??null,p.body,at,
    p.reply??null,p.kind==='chat'?searchable(p.body,file):null,file?JSON.stringify(file):null,
    p.recipientId,p.recipientRevision??null,p.recipientRevision??null,
    thread,p.reply??null,p.reply??null,p.draftRevision??null,grant,p.draftRevision??null,...fence.values);
  const batch=[write];
  if(p.draftVersion!==undefined)batch.push(consumeDraft(db,a,{peer:p.recipientId,revision:p.recipientRevision!},p.requestId,p.draftVersion))
  if(p.draftRevision!==undefined)batch.push(statement(db,a,directory+` INSERT INTO lg_core_comms_drafts`+draftColumns+`
    SELECT w,native,?,?,NULL,NULL,NULL,'','' FROM ctx WHERE EXISTS(SELECT 1 FROM lg_core_comms_messages m WHERE m.id=? AND m.workspace_id=ctx.w)`+updateDraft,grant,p.draftRevision+1,id));
  batch.push(statement(db,a,visible+` SELECT id,thread_id AS threadId,fingerprint FROM visible WHERE actor_id=? AND request_id=? AND incoming=0`,a.userId,p.requestId));
  const rows=await db.batch(batch),receipt=rows.at(-1)!.results[0] as {id:string;threadId:string;fingerprint:string}|undefined;
  if(!receipt){
    if(p.draftRevision!==undefined){
      const current=await statement(db,a,directory+' SELECT revision FROM lg_core_comms_drafts WHERE '+draftGuard,grant).first<{revision:number}>();
      if((current?.revision??0)!==p.draftRevision)throw stale();
    }
    throw inaccessible();
  }
  if(receipt.fingerprint!==fingerprint)throw stale();
  return {id:receipt.id,threadId:receipt.threadId,replayed:receipt.id!==id};
}
async function markRead(db:D1Database,a:Actor,p:z.infer<typeof mark>){
  const fence=a.mobileGrant?membershipFence(a):{sql:'1=1',values:[]};
  const anchor=' SELECT seq FROM visible WHERE kind=? AND thread_id=? AND id=? AND '+fence.sql;
  const rows=await db.batch([
    statement(db,a,visible+anchor,p.kind,p.threadId,p.throughId,...fence.values),
    statement(db,a,visible+` UPDATE lg_core_comms_messages SET read_at=? WHERE id IN (
      SELECT id FROM visible WHERE incoming=1 AND read_at IS NULL AND kind=? AND thread_id=? AND seq<=(`+anchor+`))`,
      new Date().toISOString(),p.kind,p.threadId,p.kind,p.threadId,p.throughId,...fence.values)]);
  if(!rows[0].results.length)throw inaccessible();
  return {ok:true};
}
export async function mutateComms(db:D1Database,a:Actor,raw:unknown,bus?:Pick<Fetcher,'fetch'>){
  const p=parse(action.safeParse(raw));
  await a.validate(db);
  const result=p.action==='send'?await sendMessage(db,a,p):p.action==='read'?await markRead(db,a,p):await writeDraft(db,a,p);
  await a.validate(db);
  if(bus&&(p.action==='send'||p.action==='read')&&p.kind==='chat'){
    const peer=await correspondence(db,a,` SELECT peer_id AS peer,
      CASE WHEN incoming=1 THEN sender_revision ELSE recipient_revision END AS revision
      FROM visible WHERE id=? AND kind='chat'`,p.action==='send'&&'id' in result?String(result.id):p.action==='read'?p.throughId:'')
      .first<{peer:string;revision:number}>().catch(()=>null)
    if(peer)await signalChat(bus,a,peer)
  }
  return result;
}
export async function handleCoreComms(req:Request,db:D1Database,a:Actor,bus?:Pick<Fetcher,'fetch'>){
  const url=new URL(req.url);
  if(url.pathname!=='/api/core/comms')return null;
  if(req.method==='GET')return Response.json(await readComms(db,a,Object.fromEntries(url.searchParams)));
  if(req.method==='POST'){
    const result=await mutateComms(db,a,await req.json().catch(()=>null),bus);
    return Response.json(result,{status:'replayed' in result&&!result.replayed?201:200});
  }
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
