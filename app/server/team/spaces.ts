import {z} from 'zod'
import {accents,canManage,type RoomInfo,type RosterMember,type Space} from '../../lib/messenger.ts'
import {isSpace,type SpaceId} from '../../lib/team.ts'
import {correspondence} from '../core-comms.ts'
import {audit,conflict,forbidden,input,invalid,line,now,parse,type Team,type TeamEnv} from './access.ts'
import {roomFence} from './room-access.ts'
import {signalChat} from './chat-events.ts'

const id=z.custom<SpaceId>(isSpace)
const head={room:id,revision:z.number().int().positive()}
const reference=z.object({peer:line(160),revision:z.number().int().nonnegative()}).strict()
const members=z.array(reference).max(128).refine(entries=>new Set(entries.map(p=>p.peer)).size===entries.length)
const design={title:line(64),description:z.string().trim().max(360).regex(/^[^\p{Cc}]*$/u).default(''),accent:z.enum(accents)}
const change=z.discriminatedUnion('action',[
  z.object({action:z.literal('create'),id:z.uuid(),kind:z.enum(['group','channel']),...design,members}).strict(),
  z.object({action:z.literal('topic'),id:z.uuid(),...head,...design}).strict(),
  z.object({action:z.literal('edit'),...head,...design,writers:z.enum(['all','admins'])}).strict(),
  z.object({action:z.literal('invite'),...head,members}).strict(),
  z.object({action:z.literal('role'),...head,target:reference,role:z.enum(['admin','member','creator'])}).strict(),
  z.object({action:z.literal('remove'),...head,target:reference}).strict(),
  z.object({action:z.literal('leave'),...head}).strict(),
  z.object({action:z.literal('close'),...head}).strict(),
])
type Change=z.infer<typeof change>
function get(t:Team,r:SpaceId){
  const space=t.spaces.get(r)
  if(!space)throw forbidden()
  return space
}
async function info(t:Team,space:Space):Promise<RoomInfo>{
  const root=space.parent??space.id
  const {results}=await correspondence(t.db,t.actor,`
    SELECT p.id AS peer,p.rev AS revision,p.label,r.role,p.id=ctx.me AS mine
    FROM ctx,lg_chat_participants r JOIN people p ON r.member_id=p.id AND r.grant_rev=p.rev
      AND r.principal=coalesce(p.native,p.storage_id)
    WHERE r.workspace_id=ctx.w AND r.channel=? AND `+(space.kind==='channel'&&space.role==='member'?
      "p.id=ctx.me":"1")+" ORDER BY CASE r.role WHEN 'creator' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,p.label",root)
    .all<Omit<RosterMember,'me'>&{mine:number}>()
  return {space,members:results.map(({mine,...m})=>({...m,me:!!mine})),topics:[...t.spaces.values()].filter(s=>s.parent===root)}
}
// A selected name is a reference to a current direct contact. No arbitrary
// employee ids, guest links, stored e-mail or loose name matching.
const inviteCheck=`(SELECT count(*) FROM peers p JOIN json_each(?) e
  ON p.id=json_extract(e.value,'$.peer') AND p.rev=json_extract(e.value,'$.revision'))=?`
function insertRoster(t:Team,channel:SpaceId,mutation:string,at:string,list:z.infer<typeof members>,self:boolean){
  return correspondence(t.db,t.actor,` INSERT INTO lg_chat_participants
    (workspace_id,channel,member_id,grant_rev,principal,role,since)
    SELECT ctx.w,?,x.id,x.rev,coalesce(x.native,x.storage_id),x.permission,? FROM ctx,(
      SELECT me.*,'creator' permission FROM me WHERE ?
      UNION ALL SELECT p.*,'member' permission FROM peers p JOIN json_each(?) e
        ON p.id=json_extract(e.value,'$.peer') AND p.rev=json_extract(e.value,'$.revision')
    ) x WHERE EXISTS(SELECT 1 FROM lg_chat_spaces h WHERE h.workspace_id=ctx.w AND h.channel=? AND h.mutation=?)
    ON CONFLICT(workspace_id,channel,member_id) DO UPDATE SET principal=excluded.principal,grant_rev=excluded.grant_rev,
      role=excluded.role,since=excluded.since WHERE grant_rev<>excluded.grant_rev OR principal<>excluded.principal`,
    channel,at,Number(self),JSON.stringify(list),channel,mutation)
}
async function create(t:Team,p:Extract<Change,{action:'create'|'topic'}>){
  const channel:SpaceId=`s-${p.id}`
  const topic=p.action==='topic',parent=topic?get(t,p.room):null
  if(topic&&(!parent||parent.kind!=='group'||!canManage(parent)))throw forbidden()
  if(topic&&parent?.revision!==p.revision)throw conflict()
  const list=topic?[]:p.members
  const kind=topic?'topic':p.kind
  const {db,fence}=t
  const scope=parent?roomFence(t,parent.id):{sql:'1',values:[]}
  const at=now(),stamp=crypto.randomUUID()
  if(t.spaces.has(channel))throw conflict()
  const write=correspondence(db,t.actor,` INSERT INTO lg_chat_spaces
    (workspace_id,channel,parent_channel,kind,title,description,accent,writers,revision,mutation,created_at,updated_at)
    SELECT ctx.w,?,?,?,?,?,?,?,1,?,?,? FROM ctx,me
    WHERE ${fence.sql} AND ${scope.sql} AND ${inviteCheck}
      AND (SELECT count(*) FROM lg_chat_spaces s WHERE s.workspace_id=ctx.w AND s.parent_channel=? AND s.closed_at IS NULL)<40
      AND (SELECT count(*) FROM lg_chat_participants m JOIN lg_chat_spaces s ON s.workspace_id=m.workspace_id AND s.channel=m.channel
        WHERE m.workspace_id=ctx.w AND m.member_id=ctx.me AND m.role='creator' AND s.closed_at IS NULL)<100
    ON CONFLICT DO NOTHING`,channel,parent?.id??null,kind,p.title,p.description,p.accent,kind==='channel'?'admins':'all',
    stamp,at,at,...fence.values,...scope.values,JSON.stringify(list),list.length,parent?.id??null)
  const [result]=await db.batch([write,audit(t,'chat.'+kind+'.create',channel,{size:list.length}),
    ...topic?[]:[insertRoster(t,channel,stamp,at,list,true)]])
  if(!result.meta.changes)throw conflict()
  return channel
}

async function update(t:Team,p:Exclude<Change,{action:'create'|'topic'}>){
  const space=get(t,p.room)
  if(space.revision!==p.revision)throw conflict()
  const close=p.action==='close',leave=p.action==='leave'
  if(space.parent&&p.action!=='edit'&&!close)throw forbidden()
  if(!leave&&!canManage(space))throw forbidden()
  if((close&&!space.parent||p.action==='role')&&space.role!=='creator')throw forbidden()
  if(leave&&space.role==='creator')throw forbidden()
  if(p.action==='edit'&&space.kind==='channel'&&p.writers!=='admins')throw invalid()
  const {db,workspace,fence}=t
  const target=leave?{peer:t.key,revision:t.actor.membershipRevision??0}:'target' in p?p.target:undefined
  if(target&&!leave&&target.peer===t.key)throw forbidden()
  const list=p.action==='invite'?p.members:[]
  if(p.action==='invite'&&(!list.length||space.count+list.length>256))throw invalid()
  const at=now(),stamp=crypto.randomUUID()
  const scope=roomFence(t,space.id)
  const title=p.action==='edit'?p.title:space.title
  const description=p.action==='edit'?p.description:space.description
  const accent=p.action==='edit'?p.accent:space.accent
  const writers=p.action==='edit'?p.writers:space.writers
  const check=target?` AND EXISTS(SELECT 1 FROM lg_chat_participants r JOIN people u ON u.id=r.member_id AND u.rev=r.grant_rev
      AND coalesce(u.native,u.storage_id)=r.principal WHERE r.workspace_id=? AND r.channel=? AND r.member_id=?
      AND r.grant_rev=? AND r.role<>'creator' AND (r.role='member' OR ?))`:''
  const first=correspondence(db,t.actor,` UPDATE lg_chat_spaces SET title=?,description=?,accent=?,writers=?,updated_at=?,
    revision=revision+1,mutation=?,closed_at=? WHERE workspace_id=? AND channel=? AND revision=? AND closed_at IS NULL
      AND ${fence.sql} AND ${scope.sql} AND ${inviteCheck} ${check}`,
    title,description,accent,writers,at,stamp,close?at:null,workspace,space.id,p.revision,
    ...fence.values,...scope.values,JSON.stringify(list),list.length,
    ...target?[workspace,space.id,target.peer,target.revision,Number(leave||space.role==='creator')]:[])
  const actions=[first,audit(t,'chat.'+p.action,space.id,{target:target?.peer,count:list.length,revision:p.revision+1,
    role:p.action==='role'?p.role:undefined})]
  const guard='EXISTS(SELECT 1 FROM lg_chat_spaces WHERE workspace_id=? AND channel=? AND mutation=?)'
  const args=[workspace,space.id,stamp]
  if(p.action==='invite')actions.push(insertRoster(t,space.id,stamp,at,list,false))
  if(target){
    if(p.action==='role'){
      if(p.role==='creator')actions.push(db.prepare(`UPDATE lg_chat_participants SET role='admin' WHERE workspace_id=? AND channel=?
        AND member_id=? AND ${guard}`).bind(workspace,space.id,t.key,...args))
      actions.push(db.prepare(`UPDATE lg_chat_participants SET role=? WHERE workspace_id=? AND channel=? AND member_id=?
        AND grant_rev=? AND ${guard}`).bind(p.role,workspace,space.id,target.peer,target.revision,...args))
    }else{
      actions.push(db.prepare(`DELETE FROM lg_chat_participants WHERE workspace_id=? AND channel=? AND member_id=? AND grant_rev=?
        AND ${guard}`).bind(workspace,space.id,target.peer,target.revision,...args))
      actions.push(db.prepare(`DELETE FROM lg_chat_activity WHERE workspace_id=? AND member_id=? AND channel IN
        (SELECT json_array('room',channel) FROM lg_chat_spaces WHERE workspace_id=? AND (channel=? OR parent_channel=?))
        AND ${guard}`).bind(workspace,target.peer,workspace,space.id,space.id,...args))
    }
  }
  const [result]=await db.batch(actions)
  if(!result.meta.changes)throw conflict()
  return space.id
}

export async function spaces(req:Request,t:Team,env:TeamEnv){
  if(req.method==='GET'){
    const {room}=parse(z.object({room:id}).strict(),Object.fromEntries(new URL(req.url).searchParams))
    return info(t,get(t,room))
  }
  const p=await input(req,change)
  const room=p.action==='create'||p.action==='topic'?await create(t,p):await update(t,p)
  await signalChat(env.ASTRA_CHAT,t.actor,{room:p.action==='topic'?p.room:room})
  if(env.ASTRA_CHAT){
    const targets='members' in p?p.members:'target' in p?[p.target]:[]
    for(const ref of targets.slice(0,15))await signalChat(env.ASTRA_CHAT,t.actor,ref,true)
  }
  return {room}
}
