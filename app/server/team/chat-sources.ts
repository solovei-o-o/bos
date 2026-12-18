import {z} from 'zod'
import {chatSeat} from '../chat-key.ts'
import {chatTarget,type ChatTarget} from '../../lib/messenger.ts'
import type {ChatSources,ChatSource} from '../../lib/chat-sources.ts'
import {audit,conflict,forbidden,input,invalid,type Team,type TeamEnv} from './access.ts'
import {chatSQL,destination} from './messenger-feed.ts'
import {hasKey,seal,unpack,authenticate} from './sealed.ts'
import {telegram} from './telegram.ts'
import {session,slackStatus} from './slack/grant.ts'
import {checkRoom} from './slack/channels.ts'
import {groupId} from './slack/network.ts'
import {signalChat} from './chat-events.ts'

const id=z.string().regex(/^[a-f0-9]{48}$/)
const target={to:destination.nullable(),version:z.number().int().min(0).max(2_000_000_000),hidden:z.boolean().optional()}
const change=z.discriminatedUnion('provider',[
  z.object({...target,provider:z.literal('telegram'),room:id,epoch:id}).strict(),
  z.object({...target,provider:z.literal('slack'),room:groupId,epoch:z.uuid()}).strict()
])
type Binding=z.infer<typeof change>
type Row={item:string;revision:number;box:string}
const table='ym_native_inbox',kind='chat-source.v1'
const aad=(seat:string,id:string,revision:number)=>[kind,seat,id,String(revision)]
async function allowed(t:Team,to:ChatTarget){
  const test=()=>chatSQL(t,to)(' SELECT 1 FROM allowed WHERE ref=?',[chatTarget(to)],true).first()
  if(!await test())throw forbidden()
  t.endChecks.add(async()=>{if(!await test())throw forbidden()})
}
// A link is a per-seat, revocable overlay. Only a source id, an ACL revision
// and the destination are sealed. Remote content stays out of team history,
// receipts, exports, notifications and assistant prompts.
export async function chatSources(req:Request,t:Team,env:TeamEnv):Promise<ChatSources|{ok:true}>{
  if(!hasKey(env)||!env.BOS_AGENT_STAMP||t.actor.mobileGrant||new URL(req.url).search)throw forbidden()
  const seat=authenticate(env,[kind,t.workspace],chatSeat(t.actor)).slice(0,48)
  const item=(provider:string,room:string)=>authenticate(env,[kind,seat,provider],room).slice(0,48)
  const result:ChatSources={rows:[],trouble:[]}
  const {db}=t
  const read=async()=>{
    const {results}=await db.prepare('SELECT item,revision,box FROM '+table+' WHERE channel=? AND kind=? ORDER BY at DESC LIMIT 48')
      .bind(seat,kind).all<Row>()
    return new Map(results.map(r=>[r.item,{...change.parse(JSON.parse(unpack(env,aad(seat,r.item,r.revision),r.box))),version:r.revision}]))
  }
  const tg=async()=>telegram(new Request(req.url),t,env)
  if(req.method!=='GET'){
    const p=await input(req,change)
    if(p.hidden&&p.to)throw invalid()
    if(p.to)await allowed(t,p.to)
    const key=item(p.provider,p.room),bindings=await read()
    if(p.provider==='telegram'){
      const info=await tg()
      if(!('rooms' in info)||!info.rooms?.some(r=>r.id===p.room&&r.epoch===p.epoch))throw forbidden()
    }else{
      const grant=await session(t,env,p.epoch)
      if(!p.hidden)await checkRoom(grant,p.room)
    }
    const old=bindings.get(key)
    if((old?.version??0)!==p.version)throw conflict()
    if(!old&&bindings.size>=48)throw conflict()
    const revision=p.version+1
    const value=seal(env,aad(seat,key,revision),JSON.stringify(p))
    await t.validate()
    const {sql,values}=t.fence
    const mutation=p.hidden&&p.provider==='slack'?
      db.prepare(`DELETE FROM ${table} WHERE channel=? AND kind=? AND item=? AND revision=? AND ${sql}`)
        .bind(seat,kind,key,p.version,...values):
      db.prepare(`INSERT INTO ${table}(channel,kind,item,at,revision,box)
        SELECT ?,?,?,?,?,? WHERE ${sql} AND coalesce((SELECT revision FROM ${table} WHERE channel=? AND kind=? AND item=?),0)=?
        ON CONFLICT(channel,kind,item) DO UPDATE SET at=excluded.at,revision=excluded.revision,box=excluded.box
        WHERE revision=?`).bind(seat,kind,key,Date.now(),revision,value,...values,seat,kind,key,p.version,p.version)
    const [result]=await db.batch([mutation,audit(t,'chat.source.'+(p.hidden?'hide':p.to?'link':'separate'),key,{provider:p.provider})])
    if(!result.meta.changes)throw conflict()
    await signalChat(env.ASTRA_CHAT,t.actor,undefined,true)
    return {ok:true}
  }
  const bindings=await read()
  const visible=new Set((await chatSQL(t)(' SELECT ref FROM allowed',[],true).all<{ref:string}>()).results.map(r=>r.ref))
  const add=(row:Omit<ChatSource,'version'>,binding?:Binding)=>{
    const same=binding?.epoch===row.epoch
    const to=same&&binding?.to&&visible.has(chatTarget(binding.to))?binding.to:undefined
    result.rows.push({...row,version:binding?.version??0,to,hidden:same&&binding?.hidden||undefined})
  }
  // Fail closed independently so an outage never hides the internal inbox.
  try{
    const status=await tg()
    if('rooms' in status&&status.rooms){
      result.telegram=!!status.linked
      for(const r of status.rooms)add({provider:'telegram',room:r.id,name:r.name,group:r.group,epoch:r.epoch,at:r.at,preview:r.preview},
        bindings.get(item('telegram',r.id)))
    }
  }catch{result.trouble!.push('telegram')}
  try{
    const s=await slackStatus(t,env)
    if(s.available)result.slack=!!s.connected
    if(s.connected&&s.stamp){
      const current=[...bindings.values()].filter(b=>b.provider==='slack'&&b.epoch===s.stamp&&!b.hidden)
      if(current.length){
        const g=await session(t,env,s.stamp)
        for(const b of current){
          try{
            const r=await checkRoom(g,b.room)
            add({provider:'slack',room:r.id,epoch:b.epoch,group:!r.is_im,name:r.name?.slice(0,110)||r.user||r.id,unread:r.unread_count_display},b)
          }catch{if(!result.trouble!.includes('slack'))result.trouble!.push('slack')}
        }
      }
    }
  }catch{result.trouble!.push('slack')}
  result.rows.sort((a,b)=>(b.at??0)-(a.at??0))
  return result
}
