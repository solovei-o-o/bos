import {z} from 'zod'
import {audit,body,conflict,fail,input,invalid,type Team,type TeamEnv} from '../access.ts'
import {authenticate,seal,unpack} from '../sealed.ts'
import {api,groupId,ts} from './network.ts'
import {checkRoom,conversations,thread} from './channels.ts'
import {session,slackStatus,disconnect,type Slack} from './grant.ts'
import {icons,type SlackWrite} from '../../../lib/slack.ts'
const stamp=z.uuid(),cursor=z.string().max(1600).optional()
const id=z.uuid(),base={stamp,id,channel:groupId}
const incoming=z.discriminatedUnion('action',[
  z.object({action:z.literal('disconnect'),stamp}).strict(),
  z.object({action:z.literal('list'),stamp,cursor}).strict(),
  z.object({action:z.literal('room'),stamp,channel:groupId,root:ts.optional(),cursor}).strict(),
  z.object({action:z.literal('send'),...base,text:body(3000),root:ts.optional(),external:z.boolean()}).strict(),
  z.object({action:z.literal('update'),...base,ts,text:body(3000),external:z.boolean()}).strict(),
  z.object({action:z.literal('remove'),...base,ts,external:z.boolean()}).strict(),
  z.object({action:z.literal('react'),...base,ts,icon:z.enum(Object.keys(icons)),enabled:z.boolean(),external:z.boolean()}).strict()
])
type Command=Extract<z.output<typeof incoming>,{id:string}>
const escaped=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const receipt=z.object({ts,channel:groupId})
const table='lg_bos_slack_writes'
async function post(g:Slack,p:Command){
  const channel=p.channel
  if(p.action==='react'){
    await api(p.enabled?'reactions.add':'reactions.remove',g.access,{name:p.icon,channel,timestamp:p.ts},z.object({}),g.team)
    return {ok:true}
  }
  const result=p.action==='remove'?
    await api('chat.delete',g.access,{channel,ts:p.ts},receipt,g.team):
    p.action==='update'?await api('chat.update',g.access,{channel,ts:p.ts,text:escaped(p.text),parse:'none',link_names:false},receipt,g.team):
    await api('chat.postMessage',g.access,{channel,text:escaped(p.text),mrkdwn:false,unfurl_links:false,unfurl_media:false,
      parse:'none',client_msg_id:p.id,...p.root?{thread_ts:p.root}:{}},receipt,g.team)
  if(result.channel!==channel||p.action!=='send'&&result.ts!==p.ts)throw conflict()
  return {ok:true,ts:result.ts}
}
async function write(t:Team,env:TeamEnv,g:Slack,p:Command):Promise<SlackWrite>{
  const {db,workspace}=t
  const target=await checkRoom(g,p.channel)
  if(!!target.is_ext_shared!==p.external)throw conflict()
  const scope=['slack/receipt',workspace,g.seat,p.id]
  const signature=authenticate(env,scope,JSON.stringify(p))
  const key=[workspace,g.seat,p.id]
  await t.validate()
  const now=Date.now()
  const [,result]=await db.batch([
    db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE started_at<? LIMIT 100)`).bind(now-30*86400000),
    db.prepare(`INSERT INTO ${table}(workspace_id,seat,id,fingerprint,started_at)
      SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM lg_bos_slack_grants WHERE workspace_id=? AND seat=? AND stamp=?)
      AND ${t.fence.sql} ON CONFLICT DO NOTHING`)
      .bind(...key,signature,now,workspace,g.seat,g.stamp,...t.fence.values)
  ])
  if(!result.meta.changes){
    const r=await db.prepare(`SELECT fingerprint,result FROM ${table} WHERE workspace_id=? AND seat=? AND id=?`)
      .bind(...key).first<{fingerprint:string;result:string|null}>()
    if(r?.fingerprint!==signature)throw conflict()
    if(!r.result)throw fail(409,'slack_unknown','Slack ще не підтвердив попередню дію. Перевір розмову перед повтором.')
    return {...JSON.parse(unpack(env,[...scope,signature],r.result)) as SlackWrite,replayed:true}
  }
  // An ambiguous timeout stays unresolved, never delivered automatically a
  // second time. A known rate limit or ACL denial was rejected before posting.
  let answer:SlackWrite
  try{
    await t.validate()
    answer=await post(g,p)
  }catch(error){
    if([403,429].includes((error as {status?:number}).status??0))
      await db.prepare(`DELETE FROM ${table} WHERE workspace_id=? AND seat=? AND id=? AND fingerprint=? AND result IS NULL`)
        .bind(...key,signature).run()
    throw error
  }
  await db.batch([db.prepare(`UPDATE ${table} SET result=? WHERE workspace_id=? AND seat=? AND id=? AND fingerprint=?`)
    .bind(seal(env,[...scope,signature],JSON.stringify(answer)),...key,signature),audit(t,'slack.'+p.action,p.id)])
  return answer
}
export async function slack(req:Request,t:Team,env:TeamEnv){
  if(new URL(req.url).search)throw invalid()
  if(req.method==='GET')return slackStatus(t,env)
  const p=await input(req,incoming)
  if(p.action==='disconnect')return disconnect(t,env,p.stamp)
  const g=await session(t,env,p.stamp)
  if(p.action==='list')return conversations(g,p.cursor)
  if(p.action==='room')return thread(t,g,p.channel,p.root,p.cursor)
  return write(t,env,g,p)
}
