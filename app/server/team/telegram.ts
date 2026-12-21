// Optional, dedicated Telegram Bot API inbox. Polling also works for a
// self-hosted company without a public webhook. No personal session import.
// The CRM's existing sales bot and webhook are never reconfigured here.
import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import {audit,body,conflict,fail,forbidden,input,invalid,line,unavailable,type Team,type TeamEnv} from './access.ts'
import {authenticate,hasKey,seal,unpack} from './sealed.ts'
import {isRoot} from './frontier.ts'

const ref=z.string().regex(/^[a-f0-9]{48}$/)
const botToken=line(96).regex(/^\d{6,15}:[A-Za-z0-9_-]{30,70}$/)
const actions=z.discriminatedUnion('action',[
  z.object({action:z.literal('managed_start')}).strict(),
  z.object({action:z.literal('managed_accept'),handle:line(32).regex(/^\w{4,32}$/)}).strict(),
  z.object({action:z.literal('activate')}).strict(),
  z.object({action:z.literal('connect'),token:botToken,dedicated:z.literal(true)}).strict(),
  z.object({action:z.literal('rotate'),stamp:ref,token:botToken}).strict(),
  z.object({action:z.literal('disconnect'),stamp:ref}).strict(),
  z.object({action:z.literal('pair')}).strict(),
  z.object({action:z.literal('confirm'),ticket:ref}).strict(),
  z.object({action:z.literal('unlink')}).strict(),
  z.object({action:z.literal('sync'),room:ref.optional()}).strict(),
  z.object({action:z.literal('send'),room:ref,epoch:ref.optional(),id:z.uuid(),text:body(4000),reply:ref.optional()}).strict()
])
const table='ym_native_inbox'
const day=86400000,expires=8*60000
type DB=D1Database
type Row={channel:string;kind:string;item:string;at:number;revision:number;box:string}
type Token=string|((method:string,args:object)=>Promise<{ok?:boolean;result?:unknown;error_code?:number}>)
type Bot={id:number;name:string;key:string;token:Token;managed?:boolean;first:number;next?:number;retry?:number;last?:number}
type Profile={uid:number;name:string;owner:string;since:number}
type Room={chat:number;label:string;since:number;topic?:number;group:boolean}
type Post={id:number;author:string;text:string;at:number;sender?:number;mine?:string;edited?:number}
type Who={id:number;is_bot?:boolean;username?:string;first_name?:string;last_name?:string}
type Entry={message_id:number;date:number;text?:string;from?:Who;edit_date?:number;message_thread_id?:number;is_topic_message?:boolean;
  chat:{id:number;title?:string;type:string;has_protected_content?:boolean};forward_origin?:unknown;has_protected_content?:boolean;
  sender_chat?:unknown;via_bot?:unknown;is_automatic_forward?:boolean}
type ChangedMember={date:number;chat:{id:number;type:string};new_chat_member:{user:Who;status:string;is_member?:boolean}}
type Update={update_id:number;message?:Entry;edited_message?:Entry;my_chat_member?:ChangedMember;chat_member?:ChangedMember}
type Endpoint='getMe'|'getWebhookInfo'|'getChatMember'|'getUpdates'|'sendMessage'
type Env=TeamEnv&{DB:DB}
const issue=(code:string,status=502)=>fail(status,'tg_'+code,'Telegram · '+code)
const numeric=(id:unknown):id is number=>Number.isSafeInteger(id)&&!!id
const clean=(value:string)=>value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').trim().slice(0,90)
const label=(p:Who)=>clean([p.first_name,p.last_name].filter(Boolean).join(' '))||clean(p.username??'')||'Telegram'
const validBot=(p:Who)=>numeric(p?.id)&&p.is_bot&&typeof p.username==='string'&&/^[\w]{4,32}$/u.test(p.username)
const secret=/(?:\b\d{6,15}:[\w-]{30,70}\b|__Host-leadgen_session[\w-]*=|-----BEGIN [^-\n]*PRIVATE KEY-----|\bBearer\s+\S{12,}|\bsk-(?:proj-|ant-)?\w[\w-]{18,})/i
const opaque=(env:TeamEnv,...args:(string|number)[])=>authenticate(env,['tg','v1'],JSON.stringify(args)).slice(0,48)
const principal=(env:TeamEnv,t:Team)=>opaque(env,'seat',t.workspace,t.key,t.actor.userId,t.actor.membershipRevision??0)
const boxKey=(r:Omit<Row,'box'>)=>['tg.v1',r.channel,r.kind,r.item,String(r.at),String(r.revision)]
const decode=<T>(env:TeamEnv,r:Row):T=>JSON.parse(unpack(env,boxKey(r),r.box))
const get=(db:DB,channel:string,kind:string,item:string)=>db.prepare(
  'SELECT * FROM '+table+' WHERE channel=? AND kind=? AND item=?').bind(channel,kind,item).first<Row>()
const host=(e:TeamEnv,w:string)=>opaque(e,'company',w)
const readBot=(e:Env,w:string)=>get(e.DB,host(e,w),'bot','current')
const filter=(bot:Bot)=>({sql:'EXISTS(SELECT 1 FROM '+table+" WHERE channel=? AND kind='bot' AND item='current' AND revision=?)",
  values:[bot.key,bot.first]})
function put(e:Env,channel:string,kind:string,item:string,value:unknown,at=Date.now(),revision=1,guard?:{sql:string;values:(number|string|null)[]},overwrite=true){
  const box=seal(e,boxKey({channel,kind,item,at,revision}),JSON.stringify(value))
  return e.DB.prepare(`INSERT INTO ${table}(channel,kind,item,at,revision,box) SELECT ?,?,?,?,?,?
    WHERE ${guard?.sql??'1'} ON CONFLICT(channel,kind,item) DO ${overwrite?
    'UPDATE SET box=excluded.box,at=excluded.at,revision=excluded.revision':'NOTHING'}`)
    .bind(channel,kind,item,at,revision,box,...guard?.values??[])
}
const owner=(t:Team,e:TeamEnv)=>t.owner&&(e.BOS_OWNER_PIN?isRoot(t,e):!!t.actor.email&&t.actor.email.toLowerCase()===e.LEADGEN_OWNER_EMAIL?.toLowerCase())
const workspaceGuard=(t:Team,bot:Bot)=>({sql:'('+t.fence.sql+') AND '+filter(bot).sql,values:[...t.fence.values,...filter(bot).values]})
const bucket=(e:TeamEnv,bot:Bot)=>opaque(e,'inbox',bot.key,bot.id,bot.first)
const roomKey=(e:TeamEnv,bot:Bot,chat:number,topic?:number)=>opaque(e,'room',bucket(e,bot),chat,topic??0)
const person=(e:TeamEnv,id:number)=>opaque(e,'telegram',id)
const title=(bot:Bot,from?:string)=>from??'@'+bot.name
const challenge=(e:TeamEnv,raw:string)=>opaque(e,'invite',raw)
const isControl=(s:string)=>/^\/(?:start|bos|bos_off|bos_join)(?:@[\w]+)?(?:\s|$)/iu.test(s)

function scopedBot(e:Env,saved:Row){
  const b=decode<Bot>(e,saved)
  if(b.managed){
    const gateway=e.BOS_BOT_MANAGER
    if(!gateway)throw issue('unavailable',503)
    // Runtime-only capability, omitted by JSON serialization. No Bot API
    // credentials for managed bots are persisted in the workspace.
    b.token=(method,args)=>gateway.invoke(b.id,method,args)
  }
  return b
}
async function api<T>(key:Token,name:Endpoint,params:object={}):Promise<T>{
  let payload:{ok?:boolean;result?:T;error_code?:number}
  try{
    if(typeof key==='function')payload=await key(name,params) as typeof payload
    else{
    const r=await fetch('https://api.telegram.org/bot'+key+'/'+name,{method:'POST',redirect:'manual',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(params),signal:AbortSignal.timeout(6500)})
    if((r.status>=300&&r.status<400)||Number(r.headers.get('content-length'))>2_600_000)throw Error()
    payload=await r.json() as typeof payload
    }
  }catch{throw issue('network')}
  // Never log a Telegram URL, a third-party response or a token.
  if(payload?.ok!==true||payload.result===undefined){
    const n=payload?.error_code
    throw n===401?issue('credentials',422):n===409?issue('busy',409):n===429?issue('wait',429):
      n===403||n===400?issue('access',403):issue('network')
  }
  return payload.result
}
async function member(bot:Bot,chat:number,id:number){
  const m=await api<{user:Who;status:string;is_member?:boolean;can_send_messages?:boolean}>(bot.token,'getChatMember',{chat_id:chat,user_id:id})
  const admin=m.user?.id===id&&['administrator','creator'].includes(m.status)
  const ok=m.user?.id===id&&(admin||m.status==='member'||m.status==='restricted'&&m.is_member===true)
  return {ok,admin,write:ok&&(m.status!=='restricted'||m.can_send_messages===true)}
}
async function checkRoom(bot:Bot,r:Room,profile:Profile){
  if(!r.group)return r.chat===profile.uid
  const botInfo=await member(bot,r.chat,bot.id)
  if(!botInfo.admin)throw forbidden()
  const current=await member(bot,r.chat,profile.uid)
  if(!current.ok)throw forbidden()
  return current.write
}
async function storeLine(e:Env,bot:Bot,key:string,message:Entry,mine?:string){
  const content=message.text?.trim()
  if(!numeric(message.message_id)||!numeric(message.date)||!content||content.length>4096||secret.test(content)||isControl(content))return
  const at=message.date*1000
  const value:Post={id:message.message_id,at,author:mine?title(bot):label(message.from!),text:content,
    ...mine?{mine}:{sender:message.from!.id},edited:message.edit_date}
  const group=bucket(e,bot),kind='line:'+key,id=opaque(e,'message',key,message.message_id)
  const guard=filter(bot)
  if(message.edit_date){
    guard.sql+=' AND EXISTS(SELECT 1 FROM '+table+' WHERE channel=? AND kind=? AND item=? AND revision<?)'
    guard.values.push(group,kind,id,message.edit_date)
  }
  await put(e,group,kind,id,value,at,message.edit_date??1,guard,!!message.edit_date).run()
}
// getChatMember protects each read. Membership events also invalidate dormant
// subscriptions so leaving and rejoining cannot expose the gap in between.
async function revoke(e:Env,bot:Bot,change:ChangedMember,self:boolean){
  const {chat,date,new_chat_member:m}=change
  if(!numeric(chat?.id)||!numeric(date)||!numeric(m?.user?.id)||date*1000<bot.first-1000)return
  if(self&&(m.user.id!==bot.id||m.status==='administrator'||m.status==='creator'))return
  if(!self&&!['left','kicked'].includes(m.status)&&!(m.status==='restricted'&&!m.is_member))return
  const group=bucket(e,bot),db=e.DB
  if(chat.type==='private'){
    if(!self||!['kicked','left'].includes(m.status))return
    const uid=person(e,chat.id),id=await get(db,group,'identity',uid)
    if(!id)return
    const profile=decode<Profile>(e,id),who=profile.owner
    if(profile.uid!==chat.id||profile.since>date*1000+999)return
    await db.prepare(`DELETE FROM ${table} WHERE channel=? AND
      ((kind IN ('pending','candidate','seat') AND item=?) OR kind=? OR (kind='identity' AND item=?) OR kind=?)
      AND EXISTS(SELECT 1 FROM ${table} WHERE channel=? AND kind='identity' AND item=? AND box=?)`)
      .bind(group,who,'view:'+who,uid,'line:'+roomKey(e,bot,chat.id),group,uid,id.box).run()
    return
  }
  if(!['group','supergroup'].includes(chat.type))return
  if(!self){
    const row=await get(db,group,'identity',person(e,m.user.id))
    if(!row)return
    const view='view:'+decode<Profile>(e,row).owner
    const rooms=await db.prepare('SELECT * FROM '+table+' WHERE channel=? AND kind=?').bind(group,view).all<Row>()
    const keys=rooms.results.filter(r=>decode<Room>(e,r).chat===chat.id&&r.at<date*1000+1000).map(r=>r.item)
    if(keys.length)await db.prepare('DELETE FROM '+table+' WHERE channel=? AND kind=? AND item IN (SELECT value FROM json_each(?)) AND at<?')
      .bind(group,view,JSON.stringify(keys),date*1000+1000).run()
    return
  }
  // The bot lost admin access. Require a fresh /bos in each topic and
  // discard cached group text even if no bOS member opens the messenger.
  const rooms=await db.prepare("SELECT * FROM "+table+" WHERE channel=? AND kind='group'").bind(group).all<Row>()
  const keys=rooms.results.filter(r=>decode<Room>(e,r).chat===chat.id&&r.at<date*1000+1000).map(r=>r.item)
  if(keys.length)await db.prepare(`DELETE FROM ${table} WHERE channel=? AND
    ((item IN (SELECT value FROM json_each(?)) AND (kind='group' OR kind LIKE 'view:%'))
      OR kind IN (SELECT 'line:'||value FROM json_each(?)))`).bind(group,JSON.stringify(keys),JSON.stringify(keys)).run()
}
async function ingest(e:Env,bot:Bot,u:Update){
  if(u.my_chat_member)return revoke(e,bot,u.my_chat_member,true)
  if(u.chat_member)return revoke(e,bot,u.chat_member,false)
  const msg=u.message??u.edited_message
  const chat=msg?.chat,from=msg?.from
  if(!msg||!chat||!numeric(chat.id)||!numeric(msg.message_id)||!numeric(msg.date)||msg.date*1000<bot.first-1000)return
  const topic=chat.type!=='private'&&msg.is_topic_message&&numeric(msg.message_thread_id)?msg.message_thread_id:undefined
  if(!from||from.is_bot||!numeric(from.id)||!msg.text||typeof msg.text!=='string'||msg.forward_origin||
    msg.has_protected_content||chat.has_protected_content||msg.is_automatic_forward||msg.sender_chat||msg.via_bot||
    msg.text.length>4096||!msg.text.trim()||secret.test(msg.text)||u.edited_message&&isControl(msg.text.trim())){
    if(u.edited_message&&numeric(msg.edit_date)){
      // An edit that can no longer be displayed must not leave the previous
      // version visible. Ordinary deletions have no Bot API event.
      const k=roomKey(e,bot,chat.id,topic)
      await e.DB.prepare('DELETE FROM '+table+' WHERE channel=? AND kind=? AND item=? AND revision<=?')
        .bind(bucket(e,bot),'line:'+k,opaque(e,'message',k,msg.message_id),msg.edit_date).run()
    }
    return
  }
  const direct=chat.type==='private'&&chat.id===from.id
  if(!direct&&!['group','supergroup'].includes(chat.type))return
  const group=bucket(e,bot),command=msg.text.trim(),db=e.DB
  const code=/^\/start (b1_[\w-]{32})$/.exec(command)
  if(direct&&!msg.edit_date&&code){
    const id=challenge(e,code[1]),row=await get(db,group,'invite',id)
    if(!row||row.at+expires<Date.now())return
    const {who}=decode<{who:string}>(e,row)
    const invited=await get(db,group,'pending',who)
    if(!invited||decode<{id:string}>(e,invited).id!==id)return
    const guard=filter(bot)
    guard.sql+=' AND EXISTS(SELECT 1 FROM '+table+" WHERE channel=? AND kind='invite' AND item=?)"
    guard.values.push(group,id)
    const profile:Profile={owner:who,uid:from.id,name:label(from),since:Date.now()}
    await db.batch([put(e,group,'candidate',who,{profile,ticket:id},row.at,1,guard),
      db.prepare('DELETE FROM '+table+" WHERE channel=? AND kind='invite' AND item=?").bind(group,id)])
    return
  }
  const identity=await get(db,group,'identity',person(e,from.id))
  const profile=identity?decode<Profile>(e,identity):null
  if(direct&&(!profile||msg.date*1000<profile.since-1000))return
  const key=roomKey(e,bot,chat.id,topic)
  const enabled=direct?null:await get(db,group,'group',key)
  if(!direct&&!msg.edit_date&&isControl(command)){
    const match=/^\/(bos|bos_join|bos_off)(?:@([\w]+))?$/i.exec(command)
    if(!profile||!match||match[2]&&match[2].toLowerCase()!==bot.name.toLowerCase())return
    const botInfo=await member(bot,chat.id,bot.id)
    if(!botInfo.admin)return
    const m=await member(bot,chat.id,from.id)
    if(!m.ok||match[1]!=='bos_join'&&!m.admin||match[1]==='bos_join'&&!enabled)return
    if(match[1]==='bos_off'){
      await db.prepare('DELETE FROM '+table+" WHERE channel=? AND ((item=? AND (kind='group' OR kind LIKE 'view:%')) OR kind=?)")
        .bind(group,key,'line:'+key).run()
      return
    }
    const since=msg.date*1000
    const room:Room={chat:chat.id,label:clean(chat.title??'Telegram')+(topic?' · #'+topic:''),group:true,topic,since}
    const guard=filter(bot)
    // Retrying a delivery cannot move the user's visibility window backwards.
    await db.batch([...(m.admin&&!enabled?[put(e,group,'group',key,room,since,1,guard,false)]:[]),
      put(e,group,'view:'+profile.owner,key,room,since,1,guard,false)])
    return
  }
  if(isControl(command)||!direct&&(!enabled||msg.date*1000<enabled.at))return
  await storeLine(e,bot,key,msg)
}

// Serialize inbound batches with a short lease. Only a completed batch
// advances the offset. Duplicate update and message IDs are idempotent.
export async function syncTelegram(e:Env,workspace:string,clock=Date.now()){
  if(!hasKey(e))return
  const db=e.DB,saved=await readBot(e,workspace)
  if(!saved||saved.at>clock-6000)return
  const bot=scopedBot(e,saved)
  if((bot.retry??0)>clock)return
  const lease={...bot,retry:clock+50000}
  const lock=db.prepare('UPDATE '+table+" SET box=?,at=? WHERE channel=? AND kind='bot' AND item='current' AND revision=? AND at=?")
    .bind(seal(e,boxKey({...saved,at:clock}),JSON.stringify(lease)),clock,saved.channel,saved.revision,saved.at)
  if(!(await lock.run()).meta.changes)return
  const group=bucket(e,bot)
  let caught=false
  try{
    const updates=await api<Update[]>(bot.token,'getUpdates',{offset:bot.next??0,limit:15,timeout:0,allowed_updates:['message','edited_message','my_chat_member','chat_member']})
    if(!Array.isArray(updates)||updates.length>15)throw issue('updates')
    for(const u of updates) {
      if(!Number.isSafeInteger(u.update_id)||u.update_id<(bot.next??0))continue
      try{await ingest(e,bot,u)}catch(error){
        // An ineligible room command must not block all subsequent users.
        if((error as {status?:number}).status!==403)throw error
      }
      bot.next=u.update_id+1
    }
    bot.last=clock
    delete bot.retry
    await db.prepare('DELETE FROM '+table+` WHERE channel=? AND (
      (kind IN ('pending','candidate','invite') AND at<?) OR (kind LIKE 'line:%' AND at<?)
      OR (kind LIKE 'sent:%' AND at<?))`).bind(group,clock-expires,clock-14*day,clock-30*day).run()
  }catch{bot.retry=clock+30000;caught=true}
  const next=caught?{...bot,next:decode<Bot>(e,saved).next}:bot
  await db.prepare('UPDATE '+table+" SET box=? WHERE channel=? AND kind='bot' AND item='current' AND revision=? AND at=?")
    .bind(seal(e,boxKey({...saved,at:clock}),JSON.stringify(next)),saved.channel,saved.revision,clock).run()
  if(caught)throw issue('sync')
}

export async function telegram(req:Request,t:Team,env:TeamEnv){
  if(!hasKey(env)||!env.BOS_AGENT_STAMP||t.actor.mobileGrant||new URL(req.url).search)throw forbidden()
  const p=req.method==='GET'?null:await input(req,actions)
  const db=t.db,e:Env={...env,DB:db},canConfigure=owner(t,e),who=principal(e,t)
  const saved=await readBot(e,t.workspace)
  const prepared=canConfigure&&e.ASTRA_OFFICE_SOURCE===true?botToken.safeParse(e.BOS_TELEGRAM_BOOTSTRAP).data:undefined
  const gateway=e.BOS_BOT_MANAGER
  if(p?.action==='managed_start'||p?.action==='managed_accept'){
    if(!canConfigure||saved||!gateway)throw forbidden()
    await t.validate()
    const slot=await gateway.step(p.action==='managed_start'?'reserve':'status')
    if(p.action==='managed_start')return {ok:true}
    const id=slot.id
    if(slot.stage!=='ready'||!numeric(id)||id<0||slot.handle!==p.handle)throw conflict()
    const invoke:Token=(method,args)=>gateway.invoke(id,method,args)
    const me=await api<Who>(invoke,'getMe')
    if(!validBot(me)||id!==me.id||me.username!.toLowerCase()!==slot.handle.toLowerCase())throw conflict()
    const hook=await api<{url:string}>(invoke,'getWebhookInfo')
    if(hook?.url!=='')throw issue('busy',409)
    await t.validate()
    const key=host(e,t.workspace),now=Date.now()
    const bot:Bot={key,token:invoke,managed:true,name:me.username!,id,first:now}
    const [w]=await db.batch([put(e,key,'bot','current',bot,now,now,t.fence,false),audit(t,'telegram.connect','managed')])
    if(!w.meta.changes)throw conflict()
    return {ok:true}
  }
  if(p?.action==='connect'||p?.action==='activate'){
    if(gateway)throw forbidden()
    if(!canConfigure||saved)throw forbidden()
    const token=p.action==='activate'?prepared:p.token
    if(!token)throw forbidden()
    const me=await api<Who>(token,'getMe')
    if(!validBot(me)||me.id!==Number(token.split(':')[0]))throw issue('credentials',422)
    const hook=await api<{url:string;pending_update_count:number}>(token,'getWebhookInfo')
    if(hook?.url!==''||hook.pending_update_count!==0)throw issue('busy',409)
    const key=host(e,t.workspace),now=Date.now()
    const bot:Bot={key,token,name:me.username!,id:me.id,first:now}
    const [w]=await db.batch([put(e,key,'bot','current',bot,now,now,t.fence,false),audit(t,'telegram.connect','bot')])
    if(!w.meta.changes)throw conflict()
    return {ok:true}
  }
  if(!saved){
    if(p)throw unavailable()
    if(canConfigure&&gateway){
      const {stage,handle,url,until}=await gateway.step('status')
      return {enabled:false,canConfigure,linked:false,rooms:[],manager:{stage,handle,url,until}}
    }
    return {enabled:false,canConfigure,linked:false,rooms:[],...prepared?{prepared:true}:{}}
  }
  const bot=scopedBot(e,saved),group=bucket(e,bot)
  if(p?.action==='rotate'){
    if(bot.managed||!canConfigure||p.stamp!==group||bot.id!==Number(p.token.split(':')[0]))throw forbidden()
    const me=await api<Who>(p.token,'getMe')
    if(!validBot(me)||me.id!==bot.id)throw issue('credentials',422)
    const hook=await api<{url:string}>(p.token,'getWebhookInfo')
    if(hook?.url!=='')throw issue('busy',409)
    // Never change the inbox key or replay offset. Fence out an in-flight
    // sync with the old token by superseding its timestamp and sealed box.
    const row=await readBot(e,t.workspace)
    if(!row||row.revision!==saved.revision)throw conflict()
    const current=decode<Bot>(e,row)
    if(current.id!==me.id||current.token!==bot.token)throw conflict()
    if(current.token===p.token)return {ok:true}
    const at=Math.max(Date.now(),row.at+1)
    const value={...current,token:p.token,name:me.username!,retry:undefined}
    const box=seal(e,boxKey({...row,at}),JSON.stringify(value))
    const [changed]=await db.batch([db.prepare('UPDATE '+table+" SET box=?,at=? WHERE channel=? AND kind='bot' AND item='current' AND revision=? AND box=? AND "+t.fence.sql)
      .bind(box,at,row.channel,row.revision,row.box,...t.fence.values),audit(t,'telegram.rotate','bot')])
    if(!changed.meta.changes)throw conflict()
    return {ok:true}
  }
  if(p?.action==='disconnect'){
    if(!canConfigure||p.stamp!==group)throw forbidden()
    const [q]=await db.batch([db.prepare('DELETE FROM '+table+" WHERE channel=? AND kind='bot' AND item='current' AND revision=? AND "+t.fence.sql)
      .bind(bot.key,bot.first,...t.fence.values),audit(t,'telegram.disconnect','bot'),
      db.prepare('DELETE FROM '+table+' WHERE channel=? AND changes()=1').bind(group)])
    if(!q.meta.changes)throw conflict()
    return {ok:true}
  }
  const guard=workspaceGuard(t,bot)
  const bound=await get(db,group,'seat',who)
  const profile=bound?decode<Profile>(e,bound):null
  if(p?.action==='pair'){
    if(profile)throw conflict()
    const raw='b1_'+randomBytes(24).toString('base64url'),now=Date.now()
    const id=challenge(e,raw)
    await db.batch([db.prepare('DELETE FROM '+table+" WHERE channel=? AND kind='candidate' AND item=?").bind(group,who),
      put(e,group,'pending',who,{id},now,1,guard),put(e,group,'invite',id,{who},now,1,guard,false)])
    return {url:'https://t.me/'+bot.name+'?start='+raw,until:now+expires}
  }
  if(p?.action==='confirm'){
    const row=await get(db,group,'candidate',who),old=await get(db,group,'pending',who)
    if(!row||!old||profile||row.at+expires<Date.now()||decode<{id:string}>(e,old).id!==p.ticket)throw forbidden()
    const candidate=decode<{profile:Profile;ticket:string}>(e,row)
    if(candidate.ticket!==p.ticket||candidate.profile.owner!==who)throw forbidden()
    const info=candidate.profile,room:Room={chat:info.uid,since:info.since,group:false,label:title(bot)}
    const first={sql:guard.sql+' AND NOT EXISTS(SELECT 1 FROM '+table+" WHERE channel=? AND kind='seat' AND item=?)",
      values:[...guard.values,group,who]}
    const after={sql:'changes()=1',values:[]}
    const [q]=await db.batch([
      put(e,group,'identity',person(e,info.uid),info,info.since,1,first,false),
      put(e,group,'seat',who,info,info.since,1,after,false),
      put(e,group,'view:'+who,roomKey(e,bot,info.uid),room,info.since,1,after,false),
      audit(t,'telegram.link',who),
      db.prepare('DELETE FROM '+table+" WHERE channel=? AND kind IN ('candidate','pending') AND item=? AND changes()=1").bind(group,who)])
    if(!q.meta.changes)throw conflict()
    return {ok:true}
  }
  if(p?.action==='unlink'){
    if(!profile)throw conflict()
    const [q]=await db.batch([db.prepare(`DELETE FROM ${table} WHERE channel=? AND
      ((kind IN ('pending','candidate','seat') AND item=?) OR kind=? OR (kind='identity' AND item=?) OR kind=?)
      AND ${guard.sql}`).bind(group,who,'view:'+who,person(e,profile.uid),'line:'+roomKey(e,bot,profile.uid),...guard.values),
      db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
        SELECT ?,?,?,'team.telegram.unlink',?,'{}',? WHERE changes()>0`)
        .bind(crypto.randomUUID(),t.workspace,t.actor.userId,who,new Date().toISOString())])
    if(!q.meta.changes)throw conflict()
    return {ok:true}
  }
  const pending=profile?null:await get(db,group,'pending',who)
  const waiting=pending&&pending.at+expires>Date.now()
  if(p?.action==='sync'&&(profile||waiting||canConfigure))await syncTelegram(e,t.workspace)
  const common={enabled:true,bot:bot.name,...(bot.managed?{managed:true}:{}),canConfigure,linked:!!profile,stamp:canConfigure?group:undefined,last:bot.last??null}
  if(!profile){
    if(p?.action==='send'||p?.action==='sync'&&p.room)throw forbidden()
    const row=waiting?await get(db,group,'candidate',who):null
    const candidate=row?decode<{profile:Profile;ticket:string}>(e,row):null
    return {...common,waiting:!!waiting,rooms:[],candidate:candidate?{name:candidate.profile.name,ticket:candidate.ticket}:undefined}
  }
  // Re-check the binding after remote calls, on every read and mutation.
  const live=async()=>{
    const fresh=await get(db,group,'seat',who)
    if(!fresh||fresh.box!==bound?.box||!(await readBot(e,t.workspace))||!(await db.prepare('SELECT 1 WHERE '+guard.sql).bind(...guard.values).first()))throw forbidden()
  }
  t.endChecks.add(live)
  const views=await db.prepare('SELECT * FROM '+table+' WHERE channel=? AND kind=? ORDER BY at DESC LIMIT 12')
    .bind(group,'view:'+who).all<Row>()
  const requested=p?.action==='send'||p?.action==='sync'?p.room:undefined
  let selected:{data:Room;item:string;write:boolean}|undefined
  const rooms:{id:string;name:string;write:boolean;group:boolean;epoch:string;at?:number;preview?:string}[]=[]
  for(const row of views.results){
    const r=decode<Room>(e,row)
    let write=false
    try{write=await checkRoom(bot,r,profile)}catch(error){
      if((error as {status?:number}).status!==403)throw error
      if(r.group)await db.prepare('DELETE FROM '+table+' WHERE channel=? AND kind=? AND item=? AND at=?')
        .bind(group,row.kind,row.item,row.at).run()
      continue
    }
    if(!r.group&&r.chat!==profile.uid)continue
    // Make a concurrent /bos_off, member removal or rejoin invalidate the
    // entire read before returning any previously authorized text.
    t.endChecks.add(async()=>{
      if((await get(db,group,row.kind,row.item))?.box!==row.box)throw forbidden()
    })
    if(requested===row.item)selected={data:r,item:row.item,write}
    const epoch=opaque(e,'view',group,who,row.item,row.at,row.box)
    const latest=await db.prepare('SELECT * FROM '+table+' WHERE channel=? AND kind=? AND at>=? ORDER BY at DESC,rowid DESC LIMIT 1')
      .bind(group,'line:'+row.item,Math.max(Date.now()-14*day,r.since-1000)).first<Row>()
    rooms.push({id:row.item,name:r.label,write,group:r.group,epoch,
      ...latest?{at:latest.at,preview:decode<Post>(e,latest).text.slice(0,140)}:{}})
  }
  if(requested&&!selected)throw forbidden()
  if(p?.action==='send'){
    if(!selected||!selected.write||secret.test(p.text)||p.text.startsWith('/'))throw forbidden()
    // Reject sends composed under a previous membership, even for the same chat.
    if(p.epoch&&rooms.find(r=>r.id===p.room)?.epoch!==p.epoch)throw forbidden()
    const nonce=opaque(e,'send',who,p.id)
    const previous=await get(db,group,'sent:'+who,nonce)
    const signature=opaque(e,'sent',p.room,p.text,p.reply??0)
    if(previous){
      const receipt=decode<{signature:string;ok?:boolean}>(e,previous)
      if(receipt.signature!==signature)throw conflict()
      if(!receipt.ok)throw issue('unknown',409)
      return {ok:true}
    }
    const reply=p.reply?await get(db,group,'line:'+p.room,p.reply):null
    if(p.reply&&(!reply||reply.at<selected.data.since-1000))throw invalid()
    const {chat,topic}=selected.data
    await t.validate()
    const at=Date.now()
    const claim=await put(e,group,'sent:'+who,nonce,{signature},at,1,guard,false).run()
    if(!claim.meta.changes)throw conflict()
    // Never auto-retry an inconclusive send. A user initiates every send.
    let sent:Entry
    try{
      sent=await api<Entry>(bot.token,'sendMessage',{chat_id:chat,text:p.text,link_preview_options:{is_disabled:true},
        protect_content:true,...topic?{message_thread_id:topic}:{},
        ...reply?{reply_parameters:{message_id:decode<Post>(e,reply).id,allow_sending_without_reply:false}}:{}})
    }catch{throw issue('unknown',409)}
    if(sent.chat?.id!==chat||!numeric(sent.message_id)||sent.from?.id!==bot.id||!sent.text)throw issue('unknown',409)
    await storeLine(e,bot,p.room,sent,who)
    await db.batch([put(e,group,'sent:'+who,nonce,{signature,ok:true},at,2,guard),audit(t,'telegram.send',nonce)])
    return {ok:true}
  }
  let lines:{id:string;at:number;text:string;author:string;mine:boolean;edited:boolean}[]=[]
  if(selected){
    const rows=await db.prepare('SELECT * FROM '+table+' WHERE channel=? AND kind=? AND at>=? ORDER BY at DESC,rowid DESC LIMIT 60')
      .bind(group,'line:'+selected.item,Math.max(Date.now()-14*day,selected.data.since-1000)).all<Row>()
    lines=rows.results.reverse().map(r=>{
      const value=decode<Post>(e,r)
      return {id:r.item,at:value.at,text:value.text,author:value.author,mine:value.mine===who||value.sender===profile.uid,edited:!!value.edited}
    })
  }
  return {...common,rooms,lines}
}
