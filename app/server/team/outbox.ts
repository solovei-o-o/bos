import {z} from 'zod'
import {chatTarget,type ChatTarget,type LaterMessage} from '../../lib/messenger.ts'
import {isSpace} from '../../lib/team.ts'
import {resolveLinkedCredential} from '../accounts.ts'
import {RequestDenied} from '../identity.ts'
import {sendMessage} from '../core-comms.ts'
import {chatSeat,digest} from '../chat-key.ts'
import {audit,body,conflict,context,forbidden,input,invalid,now,parse,unavailable,type Team,type TeamEnv} from './access.ts'
import {chatSQL,destination,revision} from './messenger-feed.ts'
import {loadSpaces,requireRoom,roomFence} from './room-access.ts'
import {signalChat} from './chat-events.ts'
import {sendRoom} from './messages.ts'
import {hasKey,seal,unpack} from './sealed.ts'

const common={to:destination,id:z.uuid(),revision}
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('list'),to:destination}).strict(),
  z.object({action:z.literal('schedule'),...common,body:body(4000),due:z.iso.datetime(),reply:z.guid().nullable().default(null)}).strict(),
  z.object({action:z.literal('cancel'),...common}).strict()
])
type Saved={workspace_id:string;seat:string;target:string;member_id:string;grant_rev:number;binding:string;id:string;created_at:string;
  due_at:string;body:string;state:LaterMessage['state'];reply:string|null;revision:number}
type Opened={body:string;to:ChatTarget;audience:string}
const table='lg_chat_outbox'
const sealedScope=(row:Pick<Saved,'workspace_id'|'seat'|'id'|'due_at'|'binding'>)=>['outbox',row.workspace_id,row.seat,row.id,row.due_at,row.binding]
const read=(env:TeamEnv,r:Saved)=>JSON.parse(unpack(env,sealedScope(r),r.body)) as Opened
const route=(t:Team,to:ChatTarget)=>digest(JSON.stringify([chatSeat(t.actor),chatTarget(to)]))
function audience(t:Team,to:ChatTarget){
  if(!('room' in to))return chatTarget(to)
  requireRoom(t,to.room,true)
  const space=t.spaces.get(to.room)
  if(!space)return to.room
  const parent=space.parent?t.spaces.get(space.parent):space
  // A roster change between scheduling and delivery can alter the intended
  // audience. Require the sender to review it before releasing to new people.
  return JSON.stringify([to.room,space.revision,parent?.revision])
}
export async function outbox(req:Request,t:Team,env:TeamEnv){
  if(t.actor.mobileGrant)throw forbidden()
  const params=new URL(req.url).searchParams
  const p=req.method==='GET'?parse(command,{action:'list',to:params.has('room')?{room:params.get('room')}:
    {peer:params.get('peer'),revision:Number(params.get('revision'))}}):await input(req,command)
  const {db,workspace,key,actor,fence}=t,seat=chatSeat(actor),target=route(t,p.to)
  const access=chatSQL(t,p.to)
  const reference=p.action==='schedule'?p.reply:null
  if(!await access(` SELECT 1 FROM allowed WHERE ? IS NULL OR EXISTS(SELECT 1 FROM lines WHERE id=?)`,[reference,reference]).first())throw unavailable()
  if(p.action==='list'){
    const {results}=await db.prepare(`SELECT * FROM ${table} WHERE workspace_id=? AND seat=? AND target=? ORDER BY due_at,id LIMIT 60`)
      .bind(workspace,seat,target).all<Saved>()
    return {items:results.map(r=>({id:r.id,revision:r.revision,body:read(env,r).body,due:r.due_at,state:r.state,reply:r.reply}))}
  }
  const args=[workspace,seat,target,p.id,p.revision]
  if(p.action==='cancel'){
    const [result]=await db.batch([db.prepare(`DELETE FROM ${table} WHERE workspace_id=? AND seat=? AND target=? AND id=?
      AND revision=? AND state<>'sending' AND ${fence.sql}`).bind(...args,...fence.values),audit(t,'chat.cancel',p.id)])
    if(!result.meta.changes)throw conflict()
  }else{
    const ms=Date.parse(p.due)
    if(!Number.isFinite(ms)||ms<=Date.now()+5000||ms>Date.now()+366*86400000)throw invalid()
    const due=new Date(ms).toISOString(),binding=crypto.randomUUID()
    const scope=sealedScope({id:p.id,seat,workspace_id:workspace,due_at:due,binding})
    const body=seal(env,scope,JSON.stringify({body:p.body,to:p.to,audience:audience(t,p.to)}))
    const guard='room' in p.to?roomFence(t,p.to.room):{sql:'1',values:[]}
    const write=p.revision?
      db.prepare(`UPDATE ${table} SET due_at=?,body=?,binding=?,reply=?,revision=revision+1,state='queued' WHERE
        workspace_id=? AND seat=? AND target=? AND id=? AND revision=? AND state<>'sending' AND ${fence.sql} AND ${guard.sql}`)
        .bind(due,body,binding,p.reply,...args,...fence.values,...guard.values):
      db.prepare(`INSERT INTO ${table}(workspace_id,seat,target,id,member_id,binding,grant_rev,created_at,due_at,state,body,reply,revision)
        SELECT ?,?,?,?,?,?,?,?,?,'queued',?,?,1 WHERE ${fence.sql} AND ${guard.sql} AND
        (SELECT count(*) FROM ${table} WHERE workspace_id=? AND seat=?)<60 ON CONFLICT DO NOTHING`)
        .bind(workspace,seat,target,p.id,key,binding,actor.membershipRevision??0,now(),due,body,p.reply,...fence.values,...guard.values,workspace,seat)
    const [r]=await db.batch([write,audit(t,'chat.schedule',p.id,{due})])
    if(!r.meta.changes)throw conflict()
  }
  await signalChat(env.ASTRA_CHAT,actor,undefined,true)
  return {ok:true}
}

type Recheck=(member:string,user:string)=>Promise<boolean>
async function sender(env:TeamEnv,db:D1Database,r:Saved,current?:Recheck){
  const owner=r.member_id==='@owner',memberId=owner?'owner':r.member_id
  const pair=owner?
    await db.prepare('SELECT subject AS id,email FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?')
      .bind(r.workspace_id,env.LEADGEN_OWNER_EMAIL??'').first<{id:string;email:string}>():
    await db.prepare("SELECT user_id AS id FROM lg_members WHERE workspace_id=? AND id=? AND revision=? AND status='active'")
      .bind(r.workspace_id,memberId,r.grant_rev).first<{id:string;email?:string}>()
  if(!pair?.id||env.ASTRA_TEAM_GATEWAY&&!current||current&&!await current(memberId,pair.id))throw forbidden()
  const actor=await resolveLinkedCredential(env,{memberId,userId:pair.id,ownerEmail:pair.email,validate:async store=>{
    if(store!==db)throw forbidden()
  }})
  if(chatSeat(actor)!==r.seat||actor.workspaceId!==r.workspace_id)throw forbidden()
  return context(db,actor,env)
}

export async function deliverLater(env:TeamEnv,current?:Recheck,time=Date.now()){
  const db=env.DB
  if(!db||!hasKey(env))return 0
  const stamp=new Date(time).toISOString()
  const due=await db.prepare(`SELECT * FROM ${table} WHERE due_at<=? AND (state='queued' OR (state='sending' AND lease_until<?))
    ORDER BY due_at,id LIMIT 10`).bind(stamp,time).all<Saved>()
  let sent=0
  for(const row of due.results){
    const token=crypto.randomUUID()
    const claim=await db.prepare(`UPDATE ${table} SET state='sending',lease=?,lease_until=?
      WHERE id=? AND revision=? AND due_at<=? AND (state='queued' OR state='sending' AND lease_until<?)`)
      .bind(token,time+120000,row.id,row.revision,stamp,time).run()
    if(!claim.meta.changes)continue
    try{
      const t=await sender(env,db,row,current)
      const {body,to,audience:original}=read(env,row)
      if('room' in to&&isSpace(to.room))await loadSpaces(t)
      if(route(t,to)!==row.target||audience(t,to)!==original)throw forbidden()
      await t.validate()
      // The outbox id is the existing messenger idempotency key. A crash
      // after application delivery but before this receipt cannot send twice.
      if('room' in to)await sendRoom(t,to.room,{id:row.id,body,reply:row.reply})
      else await sendMessage(db,t.actor,{action:'send',kind:'chat',recipientId:to.peer,recipientRevision:to.revision,requestId:row.id,body,reply:row.reply??undefined})
      await db.batch([db.prepare(`DELETE FROM ${table} WHERE id=? AND lease=?`).bind(row.id,token),audit(t,'chat.delivered',row.id)])
      sent++
      await signalChat(env.ASTRA_CHAT,t.actor,to)
    }catch(e){
      const blocked=e instanceof RequestDenied&&e.status<500
      await db.prepare(`UPDATE ${table} SET state=?,lease=NULL,lease_until=NULL WHERE id=? AND lease=?`)
        .bind(blocked?'failed':'queued',row.id,token).run()
    }
  }
  return sent
}
