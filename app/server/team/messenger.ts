import {requireRoom} from './room-access.ts'
import {isSpace} from '../../lib/team.ts'
import {checkedNames,mentionSchema,resolveNames} from './mentions.ts'
import {signalChat} from './chat-events.ts'
import {z} from 'zod'
import {chatSeat,searchable,type StoredFile} from '../chat-key.ts'
import {highlightLimit,reactions,type ChatTarget} from '../../lib/messenger.ts'
import {body,conflict,forbidden,input,invalid,now,unavailable,type Team,type TeamEnv} from './access.ts'
import {canHighlight,chatSQL,destination,findChat,readMessenger,revision,searchOptions} from './messenger-feed.ts'

const common={to:destination},record={...common,id:z.guid()}
const actions=z.discriminatedUnion('action',[
  searchOptions,
  z.object({...common,action:z.literal('receipt'),nonce:z.uuid()}).strict(),
  z.object({...common,action:z.literal('pin'),enabled:z.boolean()}).strict(),
  z.object({...common,action:z.literal('archive'),enabled:z.boolean()}).strict(),
  z.object({...record,action:z.literal('highlight'),revision,enabled:z.boolean()}).strict(),
  z.object({...common,action:z.literal('mute'),enabled:z.boolean()}).strict(),
  z.object({...common,action:z.literal('typing'),enabled:z.boolean()}).strict(),
  z.object({...common,action:z.literal('draft'),mentions:mentionSchema,version:revision,nonce:z.uuid(),
    text:z.string().max(8000).refine(s=>!/\p{Cc}/u.test(s.replace(/[\n\t\r]/g,''))),reply:z.guid().nullable()}).strict(),
  z.object({...record,action:z.literal('react'),icon:z.enum(reactions).nullable()}).strict(),
  z.object({...record,action:z.literal('save'),enabled:z.boolean()}).strict(),
  z.object({...record,action:z.literal('edit'),mentions:mentionSchema,revision,body:body(8000)}).strict(),
  z.object({...record,action:z.literal('remove'),revision}).strict()
])
type Change=z.infer<typeof actions>
const kindOf=(to:ChatTarget)=>'room' in to?'room':'dm'
export async function messenger(req:Request,t:Team,env:TeamEnv){
  if(req.method==='GET')return readMessenger(req,t)
  const p=await input(req,actions)
  if(p.action==='search')return findChat(t,p)
  if(p.action==='receipt'){
    // A dropped ACK is not a reason to resend. Check only this author's
    // outgoing idempotency key under the current grant and exact destination.
    // This read does not mark anything as seen or notify any other device.
    const delivered='room' in p.to?
      `SELECT 1 FROM lg_team_messages m WHERE m.id=? AND m.workspace_id=ctx.w
        AND m.channel=a.room AND m.member_id=ctx.me AND m.sender_scope=access.seat`:
      `SELECT 1 FROM visible v WHERE v.kind='chat' AND v.incoming=0 AND v.peer_id=a.peer
        AND v.actor_id=ctx.native AND v.request_id=?`
    const row=await chatSQL(t,p.to)(` SELECT EXISTS(${delivered}) AS sent FROM allowed a,ctx,access`,
      [p.nonce],true).first<{sent:number}>()
    if(!row)throw unavailable()
    return {sent:row.sent===1}
  }
  const result=await change(t,env,p)
  const personal=p.action==='archive'||p.action==='save'||p.action==='draft'||p.action==='mute'||p.action==='pin'
  await signalChat(env.ASTRA_CHAT,t.actor,personal?undefined:p.to,personal||p.action==='typing'||p.action==='react')
  return result
}
async function change(t:Team,env:TeamEnv,p:Exclude<Change,{action:'search'|'receipt'}>){
  const {fence,workspace,db}=t
  const sql=chatSQL(t,p.to),kind=kindOf(p.to),seat=chatSeat(t.actor)
  if('room' in p.to&&['typing','draft','edit'].includes(p.action))requireRoom(t,p.to.room,true)
  if(p.action==='archive'){
    // A new message brings a conversation back. Muted threads stay in the
    // archive. This never changes receipts or the other side's preferences.
    const result=await sql(` INSERT INTO lg_chat_state(workspace_id,seat,target,archived_through)
      SELECT ctx.w,access.seat,a.ref,CASE WHEN ? THEN coalesce((SELECT max(seq) FROM lines),0) END
      FROM allowed a,ctx,access WHERE ${fence.sql}
      ON CONFLICT(workspace_id,seat,target) DO UPDATE SET archived_through=excluded.archived_through`,
      [Number(p.enabled),...fence.values]).run()
    if(!result.meta.changes)throw unavailable()
    return {ok:true}
  }
  if(p.action==='highlight'){
    if(!('room' in p.to)||!canHighlight(t,p.to))throw forbidden()
    const result=await (p.enabled?sql(` INSERT INTO lg_chat_highlights(workspace_id,channel,message_id,revision,pinned_by,pinned_at)
      SELECT ctx.w,a.room,m.id,m.revision,access.seat,? FROM allowed a,ctx,access
        JOIN lg_team_messages m ON m.workspace_id=ctx.w AND m.channel=a.room AND m.removed_at IS NULL
      WHERE m.id=? AND m.revision=? AND ${fence.sql}
        AND (SELECT count(*) FROM lg_chat_highlights h WHERE h.workspace_id=ctx.w AND h.channel=a.room AND h.message_id<>m.id)<?
      ON CONFLICT(workspace_id,channel,message_id) DO UPDATE SET revision=excluded.revision
        WHERE revision=excluded.revision`,[now(),p.id,p.revision,...fence.values,highlightLimit],true):
      sql(` DELETE FROM lg_chat_highlights WHERE workspace_id=? AND channel IN (SELECT room FROM allowed)
        AND message_id=? AND revision=? AND ${fence.sql}`,[workspace,p.id,p.revision,...fence.values],true)).run()
    if(!result.meta.changes)throw conflict()
    return {ok:true}
  }
  if(p.action==='pin'||p.action==='mute'){
    const pin=p.action==='pin',field=pin?'pinned_at':'muted'
    const result=await sql(` INSERT INTO lg_chat_state(workspace_id,seat,target,${field})
      SELECT ctx.w,access.seat,a.ref,? FROM allowed a,ctx,access WHERE ${fence.sql}
      ON CONFLICT(workspace_id,seat,target) DO UPDATE SET ${field}=excluded.${field}`,
      [pin?p.enabled?now():null:Number(p.enabled),...fence.values],true).run()
    if(!result.meta.changes)throw unavailable()
    return {ok:true}
  }
  if(p.action==='typing'){
    // A short-lived hint to the participants in this specific conversation.
    // No online log, keystrokes or cross-channel presence.
    const at=Date.now()
    const result=await sql(` INSERT INTO lg_chat_activity(workspace_id,channel,member_id,grant_rev,name,expires)
      SELECT ctx.w,a.activity,ctx.me,ctx.rev,access.author,? FROM allowed a,ctx,access WHERE ${fence.sql}
      ON CONFLICT(workspace_id,channel,member_id) DO UPDATE SET expires=excluded.expires,
        name=excluded.name,grant_rev=excluded.grant_rev`,[p.enabled?at+5400:0,...fence.values],true).run()
    if(!result.meta.changes)throw unavailable()
    return {ok:true}
  }
  if(p.action==='draft')return saveDraft(t,p)
  if(p.action==='save'||p.action==='react'){
    const reaction=p.action==='react'
    const field=reaction?'reaction':'saved_at'
    const result=await db.batch([
      sql(` INSERT INTO lg_chat_marks(workspace_id,seat,kind,message_id,${field})
        SELECT ctx.w,access.seat,l.kind,l.id,? FROM lines l,ctx,access WHERE l.id=? AND ${fence.sql}
        ON CONFLICT(workspace_id,kind,message_id,seat) DO UPDATE SET ${field}=excluded.${field}`,
        [reaction?p.icon:p.enabled?now():null,p.id,...fence.values]),
      db.prepare(`DELETE FROM lg_chat_marks WHERE workspace_id=? AND seat=? AND kind=? AND message_id=?
        AND reaction IS NULL AND saved_at IS NULL`).bind(workspace,seat,kind,p.id)
    ])
    if(!result[0].meta.changes)throw unavailable()
    return {ok:true}
  }
  if(p.action==='edit'&&(kind==='room'?p.body.length>4000:p.mentions?.length))throw invalid()
  const table=kind==='room'?'lg_team_messages':'lg_core_comms_messages'
  const moderate=p.action==='remove'&&'room' in p.to&&isSpace(p.to.room)&&canHighlight(t,p.to)
  const allowed=moderate?'1':'editable=1'
  const source=await sql(' SELECT revision,attachment FROM lines WHERE id=? AND '+allowed,[p.id])
    .first<{revision:number;attachment:string|null}>()
  if(!source)throw unavailable()
  if(source.revision!==p.revision)throw conflict()
  const file:StoredFile|undefined=source.attachment?JSON.parse(source.attachment):undefined
  const remove=p.action==='remove'
  if(kind==='room'&&!remove&&await db.prepare('SELECT 1 FROM lg_chat_polls WHERE workspace_id=? AND message_id=?').bind(workspace,p.id).first())throw forbidden()
  const names=p.action==='edit'&&'room' in p.to?await resolveNames(t,p.to.room,p.body,p.mentions):{stored:null,guard:'1',values:[]}
  const set=remove?"removed_at=?,body='',search_text=NULL,attachment=NULL,reply=NULL":"edited_at=?,body=?,search_text=?"
  const statements=[sql(` UPDATE ${table} SET ${set},${kind==='room'?'mentions=?,':''}revision=revision+1
    WHERE workspace_id=? AND id=? AND revision=? AND removed_at IS NULL AND id IN
      (SELECT l.id FROM lines l WHERE l.id=? AND ${moderate?'1':'l.editable=1'}) AND ${fence.sql} AND ${names.guard}`,
    [now(),...(remove?[]:[p.body,searchable(p.body,file)]),...(kind==='room'?[names.stored]:[]),workspace,p.id,p.revision,p.id,...fence.values,...names.values])]
  if(kind==='room')statements.push(db.prepare('DELETE FROM lg_chat_highlights WHERE workspace_id=? AND message_id=? AND revision=? AND changes()=1')
    .bind(workspace,p.id,p.revision))
  if(remove)statements.push(db.prepare('DELETE FROM lg_chat_marks WHERE workspace_id=? AND kind=? AND message_id=? AND EXISTS (SELECT 1 FROM '+table+' WHERE workspace_id=? AND id=? AND removed_at IS NOT NULL)')
    .bind(workspace,kind,p.id,workspace,p.id))
  if(kind==='room'&&remove)for(const relation of ['lg_chat_polls','lg_chat_ballots']){
    statements.push(db.prepare(`DELETE FROM ${relation} WHERE workspace_id=? AND message_id=? AND EXISTS
      (SELECT 1 FROM lg_team_messages WHERE workspace_id=? AND id=? AND removed_at IS NOT NULL)`).bind(workspace,p.id,workspace,p.id))
  }
  const [result]=await db.batch(statements)
  if(!result.meta.changes)throw conflict()
  if(remove&&file&&env.BUCKET)await env.BUCKET.delete(file.key).catch(()=>undefined)
  return {ok:true,revision:p.revision+1}
}

async function saveDraft(t:Team,p:Extract<Change,{action:'draft'}>){
  if('room' in p.to?p.text.length>4000:p.mentions?.length)throw invalid()
  const names=checkedNames(p.text,p.mentions)
  const sql=chatSQL(t,p.to),{fence}=t
  const changed=!!p.text||!!p.reply
  // A request can be retried verbatim after a lost response. A later edit
  // always carries a new nonce, even if the current text happens to match.
  const [write,read]=await t.db.batch<{nonce:string|null;version:number;draft:string;draft_mentions:string|null;reply:string|null}>([
    sql(` INSERT INTO lg_chat_state(workspace_id,seat,target,draft,draft_mentions,reply,nonce,version,updated_at)
      SELECT ctx.w,access.seat,a.ref,?,?,?,?,?+1,? FROM allowed a,ctx,access
      WHERE ${fence.sql} AND (? IS NULL OR EXISTS(SELECT 1 FROM lines WHERE id=?))
      AND (?=0 OR EXISTS(SELECT 1 FROM lg_chat_state s WHERE s.workspace_id=ctx.w AND s.seat=access.seat AND s.target=a.ref))
      ON CONFLICT(workspace_id,seat,target) DO UPDATE SET draft=excluded.draft,draft_mentions=excluded.draft_mentions,reply=excluded.reply,
        nonce=excluded.nonce,version=excluded.version,updated_at=excluded.updated_at WHERE version=?`,
    [p.text,names,p.reply,p.nonce,p.version,changed?now():null,...fence.values,p.reply,p.reply,p.version,p.version]),
    sql(` SELECT s.nonce,s.version,s.draft,s.draft_mentions,s.reply FROM allowed a,ctx,access LEFT JOIN lg_chat_state s
      ON s.workspace_id=ctx.w AND s.seat=access.seat AND s.target=a.ref`,[],true),
  ])
  const row=read.results[0]
  if(!row)throw unavailable()
  const replay=row.nonce===p.nonce&&row.version===p.version+1&&row.draft===p.text&&row.draft_mentions===names&&row.reply===p.reply
  if(!write.meta.changes&&!replay){
    if((row.version??0)!==p.version)throw conflict()
    throw unavailable()
  }
  return {version:p.version+1}
}
