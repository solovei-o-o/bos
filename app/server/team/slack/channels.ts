import {z} from 'zod'
import {fail,type Team} from '../access.ts'
import {api,denied,groupId,nameFor,profile,remoteId,ts} from './network.ts'
import type {Slack} from './grant.ts'
import type {SlackMessage,SlackRoom,SlackRooms,SlackThread} from '../../../lib/slack.ts'

const member=z.object({id:groupId,name:z.string().optional(),is_private:z.boolean().optional(),is_open:z.boolean().optional(),
  is_archived:z.boolean().optional(),is_member:z.boolean().optional(),is_shared:z.boolean().optional(),is_ext_shared:z.boolean().optional(),
  is_im:z.boolean().optional(),is_mpim:z.boolean().optional(),user:remoteId.optional(),unread_count_display:z.number().int().optional()})
const meta=z.object({next_cursor:z.string().max(1600).optional()}).optional()
const page=z.object({channels:z.array(member).max(220),response_metadata:meta})
type Channel=z.output<typeof member>
// Render Slack's user-provided text as characters. Never interpret a block as
// HTML, auto-load an avatar/tracking URL or run an instruction as the pilot.
function plain(text:string){
  return text.slice(0,16000)
    .replace(/<https?:\/\/[^>|]+\|([^>]{1,600})>/gu,'$1')
    .replace(/<#\w+\|([^>]+)>/gu,'#$1').replace(/<@([UW]\w+)>/gu,'@$1')
    .replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&')
}
function room(r:Channel,names:Map<string,string>):SlackRoom{
  return {id:r.id,external:!!r.is_ext_shared,archived:!!r.is_archived,unread:r.unread_count_display,
    name:r.is_im&&r.user?names.get(r.user)||r.user:r.name?.slice(0,110)||r.id,peer:r.is_im?r.user:undefined,
    kind:r.is_im?'direct':r.is_mpim?'group':r.is_private?'private':'channel'}
}
async function namesFor(g:Slack,ids:(string|undefined)[]){
  const names=new Map<string,string>()
  const unique=[...new Set(ids.filter((v):v is string=>!!v&&remoteId.safeParse(v).success))].slice(0,10)
  for(let i=0;i<unique.length;i+=4)await Promise.all(unique.slice(i,i+4).map(async id=>{
    const p=await profile(g.access,id,g.team).catch(()=>null)
    if(p&&!p.deleted&&p.id===id)names.set(id,nameFor(p))
  }))
  return names
}
const list=(g:Slack,cursor='',types='public_channel,private_channel,mpim,im',limit=50)=>
  api('users.conversations',g.access,{exclude_archived:true,types,cursor,limit},page,g.team)

export async function conversations(g:Slack,cursor?:string):Promise<SlackRooms>{
  const data=await list(g,cursor)
  const rooms=data.channels.filter(r=>!r.is_archived&&r.is_member!==false&&(!r.is_im||r.is_open!==false))
  const names=await namesFor(g,rooms.filter(r=>r.is_im).map(r=>r.user))
  return {rooms:rooms.map(r=>room(r,names)),next:data.response_metadata?.next_cursor||undefined}
}
async function memberOnly(g:Slack,r:Channel){
  if(r.is_member===true)return
  if(r.is_member===false)throw denied()
  // DMs and some legacy private groups omit is_member. An accessible public
  // channel is not enough. Require exact membership in the caller's own list.
  let cursor=''
  for(let turn=0;turn<8;turn++){
    const data=await list(g,cursor,r.is_im?'im':r.is_mpim?'mpim':r.is_private?'private_channel':'public_channel',200)
    if(data.channels.some(v=>v.id===r.id&&v.is_member!==false&&!v.is_archived&&(!v.is_im||v.is_open!==false)))return
    cursor=data.response_metadata?.next_cursor??''
    if(!cursor)break
  }
  throw denied()
}
export async function checkRoom(g:Slack,id:string){
  const {channel}=await api('conversations.info',g.access,{channel:id},z.object({channel:member}),g.team)
  if(channel.id!==id||channel.is_archived||channel.is_im&&channel.is_open===false)throw denied()
  await memberOnly(g,channel)
  return channel
}

const message=z.object({type:z.string().optional(),subtype:z.string().optional(),ts,user:z.string().optional(),text:z.string().default(''),
  username:z.string().optional(),bot_profile:z.object({name:z.string().optional()}).optional(),bot_id:z.string().optional(),
  thread_ts:ts.optional(),reply_count:z.number().int().nonnegative().optional(),edited:z.unknown().optional(),
  hidden:z.boolean().optional(),files:z.array(z.object({name:z.string().optional(),title:z.string().optional()})).optional(),
  reactions:z.array(z.object({name:z.string(),count:z.number().int().min(0),users:z.array(z.string()).optional()})).optional()})
const history=z.object({messages:z.array(message),response_metadata:meta})
export async function thread(t:Team,g:Slack,id:string,root?:string,cursor=''):Promise<SlackThread>{
  const target=await checkRoom(g,id)
  await t.validate()
  const batch=await api(root?'conversations.replies':'conversations.history',g.access,
    {channel:id,limit:40,cursor,...root?{ts:root}:{}},history,g.team)
  const current=batch.messages.filter(m=>!m.hidden&&!['tombstone','message_deleted','message_changed'].includes(m.subtype??'')&&
    (!root||m.thread_ts===root||m.ts===root))
  const names=await namesFor(g,[target.user,...current.map(m=>m.user)])
  const items:SlackMessage[]=current.map(m=>({
    ts:m.ts,when:new Date(Number(m.ts)*1000).toISOString(),author:(m.user&&names.get(m.user)||m.bot_profile?.name||m.username||m.user||'Slack').slice(0,96),
    text:plain(m.text),mine:!m.bot_id&&m.user===g.user,edited:!!m.edited,responses:m.reply_count??0,
    files:(m.files??[]).slice(0,10).map(f=>(f.title||f.name||'File').slice(0,140)),
    reactions:(m.reactions??[]).slice(0,24).map(r=>({name:r.name.slice(0,64),count:r.count,mine:!!r.users?.includes(g.user)}))
  })).sort((a,b)=>Number(a.ts)-Number(b.ts))
  if(root&&!cursor&&!items.some(i=>i.ts===root))throw fail(404,'slack_thread','Гілка недоступна.')
  return {room:room(target,names),messages:items.filter(i=>i.ts!==root),
    root:root?items.find(i=>i.ts===root):undefined,next:batch.response_metadata?.next_cursor||undefined}
}
