import {mentionChoices,mentionInbox,presentNames,shareReaders} from './mentions.ts'
import {z} from 'zod'
import {buyingLead} from '../../lib/team-roles.ts'
import {deliveryTarget} from './control.ts'
import {digest,chatSeat,type StoredFile} from '../chat-key.ts'
import {correspondence} from '../core-comms.ts'
import {chatTarget,type Attachment,type ChatHit,type ChatLine,type ChatTarget,type Conversation,
  highlightLimit,type Highlight,type ChatDiscussion,type TaskChat,type DialogList,type Matches,type Reaction,type Timeline} from '../../lib/messenger.ts'
import {roomFence} from './room-access.ts'
import {isSpace,departments,type SpaceId} from '../../lib/team.ts'
import {forbidden,invalid,parse,unavailable,type Team} from './access.ts'
import {visibleRooms} from './messages.ts'

const positive=z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)
export const revision=z.number().int().nonnegative().max(2147483646)
const room=z.union([z.enum(['general',...departments]),z.custom<SpaceId>(isSpace)])
export const destination=z.union([z.object({room}).strict(),z.object({peer:z.string().min(1).max(160),revision}).strict()])
const query=z.object({
  room:room.optional(),people:z.literal('1').optional(),peer:z.string().min(1).max(160).optional(),revision:z.coerce.number().int().nonnegative().optional(),
  shareTo:z.string().min(1).max(160).optional(),grant:z.coerce.number().int().nonnegative().max(2147483646).optional(),
  share:z.guid().optional(),postRevision:z.coerce.number().int().min(0).max(2147483646).optional(),
  task:z.string().trim().min(1).max(160).optional(),discussion:z.guid().optional(),
  thread:z.guid().optional(),before:positive.optional(),after:positive.optional(),around:z.guid().optional(),
  limit:z.coerce.number().int().min(1).max(400).default(100),
}).strict()
export const searchOptions=z.object({action:z.literal('search'),to:destination.optional(),
  filter:z.enum(['all','saved','attention','media','files','voice']).default('all'),
  q:z.string().trim().max(120).default(''),page:z.number().int().min(1).max(2000).default(1)}).strict()
type Filter=z.infer<typeof searchOptions>
type Bind=string|number|null

// All entries are joined through a permitted channel or the exact same pair of
// current membership revisions as mail and private messaging. Nothing here
// can select company email, the assistant's notebook or another user's drafts.
const topics=`, access(seat,author,rooms,target,inbox) AS (VALUES(?,?,?,?,?)),
  topics(ref,room,peer,rev,label,role,activity) AS (
    SELECT json_array('room',r.value),r.value,NULL,NULL,r.value,NULL,json_array('room',r.value)
      FROM access,json_each(access.rooms) r
    UNION ALL SELECT json_array('peer',p.id,p.rev),NULL,p.id,p.rev,p.label,p.role,
      json_array('direct',min(p.storage_id,me.storage_id),max(p.storage_id,me.storage_id),
        CASE WHEN p.storage_id<me.storage_id THEN p.rev ELSE me.rev END,
        CASE WHEN p.storage_id<me.storage_id THEN me.rev ELSE p.rev END)
      FROM peers p,me
  ), allowed AS (
    SELECT topics.* FROM topics,access WHERE (access.target IS NULL OR topics.ref=access.target) AND __GRANT__
  )`
const lines=`, lines(ref,kind,seq,id,at,author,mine,body,reply,revision,edited,attachment,read,unread,thread,editable,search,sender,scope,tags,attention) AS (
    SELECT a.ref,'room',m.seq,m.id,m.created_at,m.author,m.member_id=ctx.me AND coalesce(m.sender_scope,access.seat)=access.seat,
      m.body,m.reply,m.revision,m.edited_at,m.attachment,0,m.member_id<>ctx.me AND m.seq>coalesce(r.seq,0),NULL,
      m.member_id=ctx.me AND m.sender_scope=access.seat,coalesce(m.search_text,lower(m.body)),m.member_id,m.sender_scope,m.mentions,
      m.member_id<>ctx.me AND (coalesce(instr(m.mentions,access.inbox),0)>0 OR
        (m.reply IS NOT NULL AND EXISTS(SELECT 1 FROM lg_team_messages q
          WHERE q.id=m.reply AND q.workspace_id=ctx.w AND q.channel=m.channel AND q.removed_at IS NULL AND q.sender_scope=access.seat)))
    FROM allowed a,ctx,access JOIN lg_team_messages m ON m.workspace_id=ctx.w AND m.channel=a.room
      LEFT JOIN lg_team_read r ON r.workspace_id=ctx.w AND r.member_id=ctx.me AND r.channel=m.channel
    WHERE m.removed_at IS NULL
    UNION ALL
    SELECT a.ref,'dm',v.seq,v.id,v.created_at,CASE WHEN v.incoming=1 THEN a.label ELSE access.author END,
      v.incoming=0,v.body,v.reply,v.revision,v.edited_at,v.attachment,v.read_at IS NOT NULL,
      v.incoming=1 AND v.read_at IS NULL,v.thread_id,v.incoming=0 AND v.actor_id=ctx.native,coalesce(v.search_text,lower(v.body)),NULL,NULL,NULL,0
    FROM allowed a,access,ctx JOIN visible v ON a.peer=v.peer_id WHERE kind='chat' AND removed_at IS NULL
  )`
export function chatSQL(t:Team,to?:ChatTarget){
  if(to&&'room' in to&&!visibleRooms(t).includes(to.room))throw forbidden()
  const params=[chatSeat(t.actor),t.name,JSON.stringify(visibleRooms(t)),to?chatTarget(to):null,mentionInbox(t.actor)]
  const check=to&&'room' in to?roomFence(t,to.room):{sql:'1',values:[]}
  return (text:string,args:Bind[]=[],summary=false)=>correspondence(t.db,t.actor,topics.replace('__GRANT__',check.sql)+(summary?'':lines)+text,...params,...check.values,...args)
}

type Raw={ref:string;label:string;role:string|null;thread:string|null;at:string|null;preview:string|null;sender:string|null;
  mine:number;read:number;attachment:string|null;unread:number|null;pinned:string|null;muted:number;archived:number;
  attention:number|null;draft_mentions:string|null;draft:string|null;version:number;nonce:string|null;updated:string|null;parent:string|null;parentName:string|null;quote:string|null;
  typing:string;total:number}
function fileOf(raw:string|null):Attachment|undefined{
  if(!raw)return
  const {name,type,size}=JSON.parse(raw) as StoredFile
  return {name,type,size}
}
function decode(ref:string):ChatTarget{
  const [kind,id,rev]=JSON.parse(ref)
  return kind==='room'?{room:id}:{peer:id,revision:rev}
}
function rowOf(r:Raw,t:Team):Conversation{
  const to=decode(r.ref),space='room' in to?t.spaces.get(to.room):undefined
  return {to,space,label:space?.title??r.label,role:r.role??undefined,thread:r.thread??undefined,at:r.at??undefined,
    preview:r.preview??undefined,sender:r.sender??undefined,mine:!!r.mine,read:!!r.read,attachment:fileOf(r.attachment),
    unread:r.unread??0,attention:r.attention||undefined,pinned:r.pinned??undefined,muted:!!r.muted,archived:r.archived?true:undefined,typing:JSON.parse(r.typing),
    draft:{text:r.draft??'',mentions:r.draft_mentions?JSON.parse(r.draft_mentions):undefined,at:r.updated,nonce:r.nonce,version:r.version??0,
      quote:r.parent?{id:r.parent,author:r.parentName!,body:r.quote??''}:undefined}}
}
function summaries(t:Team,to:ChatTarget|undefined,limit:number,readers?:string[]){
  // No contact data or profile keys in previews. A deleted or inaccessible
  // quote disappears everywhere, including in drafts and saved results.
  return chatSQL(t,to)(`, last AS (
    SELECT ref,max(seq) AS head,sum(unread) AS unread,sum(attention AND unread) AS attention FROM lines GROUP BY ref
  ) SELECT a.ref,a.label,a.role,m.thread,m.at,substr(m.body,1,150) AS preview,m.author AS sender,m.mine,m.read,
      m.attachment,l.unread,l.attention,s.draft_mentions,s.pinned_at AS pinned,s.muted,
      s.archived_through IS NOT NULL AND (s.muted=1 OR coalesce(l.head,0)<=s.archived_through) AS archived,s.draft,s.version,s.nonce,s.updated_at AS updated,
      p.id AS parent,p.author AS parentName,substr(p.body,1,150) AS quote,
      (SELECT json_group_array(x.name) FROM (
        SELECT e.name FROM lg_chat_activity e LEFT JOIN lg_members u ON u.workspace_id=e.workspace_id AND u.id=e.member_id
        WHERE e.workspace_id=ctx.w AND e.channel=a.activity AND e.member_id<>ctx.me AND e.expires>?
          AND (e.member_id='@owner' OR (u.status='active' AND e.grant_rev=u.revision))
        ORDER BY e.expires DESC LIMIT 3
      ) x) AS typing,count(*) OVER () AS total
    FROM allowed a,ctx,access LEFT JOIN last l ON l.ref=a.ref LEFT JOIN lines m ON m.ref=a.ref AND m.seq=l.head
      LEFT JOIN lg_chat_state s ON s.workspace_id=ctx.w AND s.seat=access.seat AND s.target=a.ref
      LEFT JOIN lines p ON p.ref=a.ref AND p.id=s.reply
    ${readers?'WHERE a.ref IN (SELECT value FROM json_each(?))':''}
    ORDER BY s.pinned_at DESC,CASE WHEN s.updated_at>coalesce(m.at,'') THEN s.updated_at ELSE m.at END DESC,
      a.room IS NOT NULL DESC,a.label,a.ref LIMIT ?`,[Date.now(),...readers?[JSON.stringify(readers)]:[],limit])
}
export async function chatList(t:Team,limit:number):Promise<DialogList>{
  const {results}=await summaries(t,undefined,limit).all<Raw>()
  const total=results[0]?.total??0
  return {rows:results.map(r=>rowOf(r,t)),more:total>results.length,total}
}

type RawLine={poll:string|null;votes:number;mode:'single'|'multiple';closed:string|null;tags:string|null;attention:number;owners:string|null;peer:string|null;native:string|null;roleRev:number|null;scope:string|null;answers:number;seq:number;id:string;at:string;author:string;mine:number;body:string;revision:number;edited:string|null;read:number;
  parent:string|null;parentName:string|null;quote:string|null;parentMine:number;reactions:string;saved:number;attachment:string|null;editable:number}
function lineOf(t:Team,m:RawLine):ChatLine{
  // A department member is not necessarily a permitted DM contact. An old
  // name or a row authored under an earlier grant is never a routing hint.
  const key=m.peer==='@owner'?t.actor.ownerMailboxKey:m.peer
  const subject=m.owners?(JSON.parse(m.owners) as [string,string][]).find(([email])=>'@owner/'+digest(email)===key)?.[1]:m.native
  const contact=!m.mine&&m.peer&&subject&&m.roleRev!==null&&m.scope===digest(JSON.stringify([t.workspace,subject,key,m.roleRev]))
    ?{peer:m.peer,revision:m.roleRev}:undefined
  const groups=new Map<Reaction,{icon:Reaction;n:number;me:boolean}>()
  for(const [icon,mine] of JSON.parse(m.reactions) as [Reaction,number][]){
    const row=groups.get(icon)??{icon,n:0,me:false}
    row.n++;row.me||=!!mine;groups.set(icon,row)
  }
  const poll=m.poll?{mode:m.mode,closed:!!m.closed,votes:m.votes,options:
    (JSON.parse(m.poll) as [string,number,number][]).map(([text,count,mine])=>({text,count,chosen:!!mine}))}:undefined
  return {id:m.id,poll,contact,mentions:presentNames(m.tags,t.actor,!!m.editable),attention:m.attention?true:undefined,answers:m.answers||undefined,seq:m.seq,at:m.at,mine:!!m.mine,body:m.body,author:m.author,revision:m.revision,
    edited:m.edited,read:!!m.read,editable:!!m.editable,saved:!!m.saved,file:fileOf(m.attachment),reactions:[...groups.values()],
    quote:m.parent?{id:m.parent,author:m.parentName!,body:m.quote!,mine:!!m.parentMine}:undefined}
}
type Options=z.infer<typeof query>
async function target(t:Team,o:Options):Promise<ChatTarget>{
  if(o.room)return {room:o.room}
  if(o.peer&&o.revision!==undefined)return {peer:o.peer,revision:o.revision}
  const found=await correspondence(t.db,t.actor,` SELECT p.id AS peer,p.rev AS revision FROM peers p WHERE `+
    (o.peer?'p.id=?':"EXISTS(SELECT 1 FROM visible v WHERE v.kind='chat' AND v.thread_id=? AND v.peer_id=p.id)"),o.peer??o.thread!).first<{peer:string;revision:number}>()
  if(!found)throw unavailable()
  return found
}
const content=`, totals AS (SELECT ref,reply,count(*) answers FROM lines WHERE reply IS NOT NULL GROUP BY ref,reply)
      SELECT v.seq,v.id,v.at,v.author,v.mine,v.body,v.revision,v.edited,v.read,v.editable,v.attachment,v.tags,v.attention,
        pol.mode,pol.closed_at AS closed,
        CASE WHEN pol.message_id IS NOT NULL THEN (SELECT count(DISTINCT b.seat) FROM lg_chat_ballots b
          WHERE b.workspace_id=ctx.w AND b.message_id=v.id) END votes,
        CASE WHEN pol.message_id IS NOT NULL THEN (SELECT json_group_array(json_array(o.value,
          (SELECT count(*) FROM lg_chat_ballots b WHERE b.workspace_id=ctx.w AND b.message_id=v.id AND b.choice=o.key),
          EXISTS(SELECT 1 FROM lg_chat_ballots b WHERE b.workspace_id=ctx.w AND b.message_id=v.id AND b.seat=access.seat AND b.choice=o.key)))
          FROM json_each(pol.options) o) END poll,
        h.id AS peer,h.native,h.rev AS roleRev,v.scope,c.answers,
        CASE WHEN h.id='@owner' THEN (SELECT json_group_array(json_array(o.email,o.subject))
          FROM lg_owner_chatgpt_identity o WHERE o.workspace_id=ctx.w) END owners,
        p.id AS parent,p.author AS parentName,substr(p.body,1,150) AS quote,p.mine AS parentMine,
        EXISTS(SELECT 1 FROM lg_chat_marks k WHERE k.workspace_id=ctx.w AND k.kind=v.kind AND k.message_id=v.id AND
          k.seat=access.seat AND k.saved_at IS NOT NULL) AS saved,
        (SELECT json_group_array(json_array(reaction,seat=access.seat)) FROM lg_chat_marks k WHERE k.workspace_id=ctx.w
          AND k.kind=v.kind AND k.message_id=v.id AND reaction IS NOT NULL) AS reactions
      FROM viewport v,access,ctx LEFT JOIN lines p ON p.ref=v.ref AND p.id=v.reply
      LEFT JOIN lg_chat_polls pol ON v.kind='room' AND pol.workspace_id=ctx.w AND pol.message_id=v.id
      LEFT JOIN peers h ON v.sender=h.id AND v.kind='room'
      LEFT JOIN totals c ON v.ref=c.ref AND v.id=c.reply`

async function discussion(t:Team,o:Options):Promise<ChatDiscussion>{
  const to=await target(t,o)
  const id=o.discussion!
  // Expand only visible links within this room or this exact pair. Removed
  // ancestors break the path. UNION also terminates a malformed reply loop.
  const {results}=await chatSQL(t,to)(`, branch(id) AS (
      SELECT id FROM lines WHERE id=? UNION SELECT l.id FROM lines l JOIN branch b ON l.reply=b.id
    ), viewport AS (SELECT l.* FROM lines l JOIN branch b ON b.id=l.id WHERE l.id=? OR l.seq>?
      ORDER BY l.id=? DESC,l.seq LIMIT 32)
    ${content} ORDER BY v.id=? DESC,v.seq`,[id,id,o.after??0,id,id]).all<RawLine>()
  if(results[0]?.id!==id)throw unavailable()
  return {head:lineOf(t,results[0]),replies:results.slice(1,31).map(l=>lineOf(t,l)),more:results.length>31}
}

async function assigned(t:Team,id:string):Promise<TaskChat>{
  const task=await deliveryTarget(t,id)
  const to=await target(t,{peer:task.assignee,limit:1})
  const {results}=await summaries(t,to,1).all<Raw>()
  if(!results[0])throw unavailable()
  const latest=await deliveryTarget(t,id)
  if(latest.assignee!==task.assignee||latest.title!==task.title||latest.due!==task.due)throw unavailable()
  return {task,rows:[rowOf(results[0],t)],total:1,more:false}
}
// Financial approval and general chat moderation are independent. Only team
// leaders in their actual department and full workspace roles can announce.
export function canHighlight(t:Team,to:ChatTarget){
  if('room' in to&&isSpace(to.room))return ['creator','admin'].includes(t.spaces.get(to.room)?.role??'')
  return 'room' in to&&(t.full||to.room===t.department&&(
    (to.room==='buying'&&buyingLead(t.actor))||
    (['garage','adu','calls'].includes(to.room)&&t.actor.appRole==='sales_head')))
}
export async function timeline(t:Team,o:Options):Promise<Timeline>{
  const to=await target(t,o)
  const sql=chatSQL(t,to)
  const cursor=o.before?'seq<? ORDER BY seq DESC LIMIT 60':o.after?'seq>? ORDER BY seq LIMIT 60':
    o.around?`seq>=coalesce((SELECT min(seq) FROM (SELECT seq FROM lines WHERE seq<=(SELECT seq FROM lines WHERE id=?) ORDER BY seq DESC LIMIT 25)),9223372036854775807)
      ORDER BY seq LIMIT 60`:'1 ORDER BY seq DESC LIMIT 60'
  const direction=o.before??o.after??o.around
  const [meta,window,bounds,pinned]=await t.db.batch([
    summaries(t,to,1),
    sql(`, viewport AS (SELECT * FROM lines WHERE ${cursor})${content} ORDER BY v.seq`,direction?[direction]:[]),
    sql(' SELECT min(seq) AS low,max(seq) AS high,(SELECT id FROM lines WHERE unread=1 ORDER BY seq LIMIT 1) AS first FROM lines'),
    ...('room' in to?[sql(` SELECT m.id,m.author,m.created_at AS at,m.revision,
        coalesce(nullif(substr(m.body,1,220),''),json_extract(m.attachment,'$.name'),'') AS body
      FROM allowed a,ctx JOIN lg_chat_highlights h ON h.workspace_id=ctx.w AND h.channel=a.room
        JOIN lg_team_messages m ON m.workspace_id=h.workspace_id AND m.channel=h.channel AND m.id=h.message_id
          AND m.revision=h.revision AND m.removed_at IS NULL ORDER BY h.pinned_at DESC,m.seq DESC LIMIT ?`,
      [highlightLimit],true)]:[]),
  ])
  if(!meta.results[0])throw unavailable()
  const rows=window.results as RawLine[]
  if(o.around&&!rows.some(m=>m.id===o.around))throw unavailable()
  const row=rowOf(meta.results[0] as Raw,t),edge=bounds.results[0] as {low:number;high:number;first:string|null}
  return {row,canHighlight:canHighlight(t,to),highlights:pinned?.results as Highlight[]|undefined,
    lines:rows.map(l=>lineOf(t,l)),older:!!rows.length&&edge.low<rows[0].seq,newer:!!rows.length&&edge.high>rows.at(-1)!.seq,
    firstUnread:edge.first??undefined}
}
export async function readMessenger(req:Request,t:Team){
  const o=parse(query,Object.fromEntries(new URL(req.url).searchParams))
  const targets=[o.room,o.peer,o.thread].filter(Boolean).length
  const cursors=[o.before,o.after,o.around].filter(Boolean).length
  if(targets>1||cursors>1||!targets&&cursors||o.revision!==undefined&&!o.peer)throw invalid()
  if(o.share||o.postRevision!==undefined||o.shareTo||o.grant!==undefined){
    if(!o.share||!o.room||o.people||o.task||o.discussion||cursors)throw invalid()
    if(!!o.shareTo!==(o.grant!==undefined))throw invalid()
    const allowed=await shareReaders(t,o.room)
    const readers=o.shareTo?allowed.filter(ref=>ref===chatTarget({peer:o.shareTo!,revision:o.grant!})):allowed
    const [post,directory]=await t.db.batch([
      chatSQL(t,{room:o.room})(` SELECT id FROM lines,ctx WHERE id=? AND (? IS NULL OR revision=?) AND ${t.fence.sql}`,
        [o.share,o.postRevision??null,o.postRevision??null,...t.fence.values]),
      summaries(t,undefined,400,readers),
    ])
    if(!post.results.length)throw unavailable()
    const rows=directory.results as Raw[],total=rows[0]?.total??0
    return {rows:rows.map(r=>rowOf(r,t)),more:rows.length<total,total}
  }
  if(o.people){
    if(!o.room||o.discussion||o.task||cursors)throw invalid()
    return mentionChoices(t,o.room)
  }
  if(o.task){
    if(targets||o.discussion||cursors)throw invalid()
    return assigned(t,o.task)
  }
  if(o.discussion){
    if(!targets||o.around||o.before)throw invalid()
    return discussion(t,o)
  }
  return targets?timeline(t,o):chatList(t,o.limit)
}

export async function findChat(t:Team,filter:Filter):Promise<Matches>{
  const {q,to}=filter
  if(!q&&filter.filter==='all')throw invalid()
  const needle=q.normalize('NFKC').toLowerCase()
  const media="json_extract(l.attachment,'$.type')"
  const rule={all:'1',attention:'l.attention=1',saved:`EXISTS(SELECT 1 FROM lg_chat_marks k WHERE k.workspace_id=ctx.w
    AND k.kind=l.kind AND k.message_id=l.id AND k.seat=access.seat AND k.saved_at IS NOT NULL)`,
    files:media+" NOT LIKE 'image/%' AND "+media+" NOT LIKE 'audio/%'",
    media:media+" LIKE 'image/%'",voice:media+" LIKE 'audio/%'"}[filter.filter]
  const rows=await chatSQL(t,to)(` SELECT l.ref,l.id,l.at,l.author,l.mine,substr(l.body,1,300) AS body,l.attachment
    FROM lines l,ctx,access WHERE ${rule} AND (?='' OR instr(l.search,?) OR instr(l.body,?) OR instr(l.body,?)
      OR instr(lower(l.author),?)) ORDER BY l.at DESC,l.id LIMIT 31 OFFSET ?`,
    [needle,needle,q,needle.charAt(0).toUpperCase()+needle.slice(1),needle,(filter.page-1)*30])
    .all<{ref:string;id:string;at:string;author:string;mine:number;body:string;attachment:string|null}>()
  const hits=rows.results.slice(0,30).map(({ref,mine,attachment,...m}):ChatHit=>({...m,to:decode(ref),mine:!!mine,file:fileOf(attachment)}))
  return {hits,more:rows.results.length>30}
}
