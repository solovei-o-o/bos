import {signalChat} from './chat-events.ts'
import {chatSeat,consumeDraft,digest,fileTag,searchable,type StoredFile} from '../chat-key.ts'
import { z } from 'zod';
import type {Room} from '../../lib/team.ts'
import type {Mention} from '../../lib/mentions.ts'
import {correspondence} from '../core-comms.ts'
import {mentionSchema,resolveNames} from './mentions.ts'
import {requireRoom,roomFence,visibleRooms} from './room-access.ts'
export {visibleRooms} from './room-access.ts'
import { body, conflict, forbidden, input, invalid, now, unavailable, type Team } from './access.ts';

export async function channels(t:Team){
  const rooms=visibleRooms(t);
  const rows=await t.db.prepare(`SELECT m.channel,count(*) AS unread FROM lg_team_messages m
    LEFT JOIN lg_team_read r ON r.workspace_id=m.workspace_id AND r.channel=m.channel AND r.member_id=?
    WHERE m.workspace_id=? AND m.removed_at IS NULL AND m.channel IN (SELECT value FROM json_each(?)) AND m.seq>coalesce(r.seq,0) AND m.member_id<>?
    GROUP BY m.channel`).bind(t.key,t.workspace,JSON.stringify(rooms),t.key).all<{channel:Room;unread:number}>();
  return rooms.map(id=>({id,space:t.spaces.get(id),unread:rows.results.find(row=>row.channel===id)?.unread??0}));
}
export async function messages(req:Request,t:Team,bus?:Pick<Fetcher,'fetch'>){
  const params=new URL(req.url).searchParams;
  const room=visibleRooms(t).find(id=>id===(params.get('room')??'general'));
  if(!room)throw forbidden();
  const {db,workspace,key,fence}=t;
  if(req.method==='GET'){
    const before=Number(params.get('before')??Number.MAX_SAFE_INTEGER);
    if(!Number.isSafeInteger(before)||before<1)throw invalid();
    const list=await db.prepare(`SELECT m.seq,m.id,m.author,m.member_id=? AS mine,m.body,m.created_at AS at,
      p.id AS parent,p.author AS parentName,substr(p.body,1,150) AS quote
      FROM lg_team_messages m LEFT JOIN lg_team_messages p
      ON p.workspace_id=m.workspace_id AND p.channel=m.channel AND p.id=m.reply AND p.removed_at IS NULL
      WHERE m.workspace_id=? AND m.channel=? AND m.removed_at IS NULL AND m.seq<? AND ${fence.sql} ORDER BY m.seq DESC LIMIT 61`)
      .bind(key,workspace,room,before,...fence.values).all<{seq:number;id:string;author:string;mine:number;body:string;at:string;parent:string|null;parentName:string|null;quote:string|null}>();
    return {room,more:list.results.length>60,messages:list.results.slice(0,60).reverse()};
  }
  const p=await input(req,z.discriminatedUnion('action',[
    z.object({action:z.literal('read'),seq:z.number().int().positive()}).strict(),
    z.object({action:z.literal('send'),id:z.uuid(),body:body(4000),mentions:mentionSchema,reply:z.uuid().nullable(),draftVersion:z.number().int().nonnegative().max(2147483646).optional()}).strict(),
  ]));
  if(p.action==='read'){
    await db.prepare(`INSERT INTO lg_team_read(workspace_id,member_id,channel,seq)
      SELECT workspace_id,?,channel,seq FROM lg_team_messages WHERE workspace_id=? AND channel=? AND seq=? AND ${fence.sql}
      ON CONFLICT(workspace_id,member_id,channel) DO UPDATE SET seq=max(excluded.seq,seq)`)
      .bind(key,workspace,room,p.seq,...fence.values).run();
    await signalChat(bus,t.actor)
    return {ok:true};
  }
  const result=await sendRoom(t,room,p)
  if(!result.replayed)await signalChat(bus,t.actor,{room})
  return result
}
type Outgoing={id:string;mentions?:Mention[];body:string;reply:string|null;draftVersion?:number;poll?:{mode:'single'|'multiple';options:string[]}}
export async function sendRoom(t:Team,room:Room,p:Outgoing,file?:StoredFile){
  requireRoom(t,room,true)
  const grant=roomFence(t,room)
  const {db,workspace,key,fence}=t
  const seat=chatSeat(t.actor)
  const names=await resolveNames(t,room,p.body,p.mentions)
  const hash=digest(JSON.stringify([seat,room,p.body,p.reply,fileTag(file),...names.stored?[names.stored]:[],...p.poll?[p.poll]:[]]))
  const text=` INSERT INTO lg_team_messages(id,workspace_id,channel,member_id,author,body,reply,created_at,
      fingerprint,sender_scope,search_text,attachment,mentions)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND ${grant.sql} AND ${names.guard}
      AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_team_messages WHERE workspace_id=? AND channel=? AND id=? AND removed_at IS NULL))
      ON CONFLICT(id) DO NOTHING`
  const values=[p.id,workspace,room,key,t.name,p.body,p.reply,now(),hash,seat,searchable(p.body,file),file?JSON.stringify(file):null,names.stored,
      ...fence.values,...grant.values,...names.values,p.reply,workspace,room,p.reply]
  const insert=names.stored?correspondence(db,t.actor,text,...values):db.prepare(text).bind(...values)
  const batch=[insert]
  if(p.draftVersion!==undefined)batch.push(consumeDraft(db,t.actor,{room},p.id,p.draftVersion))
  if(p.poll)batch.push(db.prepare(`INSERT INTO lg_chat_polls(workspace_id,channel,message_id,options,mode)
    SELECT workspace_id,channel,id,?,? FROM lg_team_messages WHERE workspace_id=? AND id=? AND fingerprint=? AND changes()=1`)
    .bind(JSON.stringify(p.poll.options),p.poll.mode,workspace,p.id,hash))
  batch.push(db.prepare('SELECT body,reply,fingerprint FROM lg_team_messages WHERE workspace_id=? AND channel=? AND member_id=? AND id=?')
    .bind(workspace,room,key,p.id))
  const rows=await db.batch<{body:string;reply:string|null;fingerprint:string|null}>(batch)
  const prior=rows.at(-1)!.results[0]
  if(!prior)throw unavailable()
  if(prior.fingerprint?prior.fingerprint!==hash:file||prior.body!==p.body||prior.reply!==p.reply)throw conflict()
  return {id:p.id,replayed:!rows[0].meta.changes}
}
