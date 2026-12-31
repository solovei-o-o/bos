import {rawMail,teamContext,googleStatus,googleGrant} from '../core.mjs'
import {available,current,digest,isId,one,permit,stamp,rate,requireThat,validates} from './base.mjs'
import {publicSettings,staffCase,staffContext} from './reception.mjs'
import {collaborate} from './collaboration.mjs'
import {canBrowse} from './browse.mjs'

// A fixed, reviewed service message. No credentials, invitation tokens,
// generic recipients or user-supplied headers can enter the provider request.
const templates={
  uk:['Вітаємо','Ваш діалог із командою готовий. Напишіть, коли вам зручно поспілкуватися. Для входу на новому пристрої скористайтеся окремим запрошенням. Ми не просимо паролів чи кодів у листуванні.'],
  en:['Welcome','Your conversation with our team is ready. Let us know a good time to talk. Use your separate invitation to sign in on a new device. We will never ask for passwords or login codes in messages.'],
  ru:['Добро пожаловать','Ваш диалог с командой готов. Напишите, когда вам удобно пообщаться. Для входа на новом устройстве используйте отдельное приглашение. Мы не просим паролей или кодов в переписке.'],
  he:['ברוכים הבאים','השיחה עם הצוות מוכנה. כתבו מתי נוח לכם לדבר. לכניסה ממכשיר חדש השתמשו בהזמנה הנפרדת. לעולם לא נבקש סיסמאות או קודי כניסה בהתכתבות.']
}
export function greetingSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_welcome (
    n INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,room TEXT NOT NULL REFERENCES bos_rooms(id),channel TEXT NOT NULL,
    actor TEXT NOT NULL,proof TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,
    seq INTEGER,sender TEXT NOT NULL,language TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_welcome_by_channel ON bos_welcome(room,channel,n DESC);`)
}
const receipt=(row,seen,now)=>row?{
  status:row.status==='sending'&&row.created<=now-45000?'unknown':
    row.status==='posted'&&seen>=row.seq?'read':row.status,
  at:row.updated,sender:row.sender,language:row.language,number:row.n
}:null
function inspect(ctx,b,sender){
  const {db,room,staff}=ctx
  permit(staff&&canBrowse(ctx))
  const channel=b.channel,mail=channel==='mail'
  const {company}=publicSettings(ctx,true)
  const now=Date.now()
  const lead=available(db.prepare(`SELECT email,consent_allowed allowed FROM lg_leads l WHERE workspace_id=? AND id=?
    AND quality_status='valid' AND is_test=0 AND duplicate_of IS NULL AND confirmation_status<>'rejected'`).get(ctx.workspace,room.lead))
  const destination=lead.email?.toLowerCase().trim()
  const valid=typeof destination==='string'&&destination.length<=254&&/^[a-z0-9][a-z0-9._+%-]*@[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}$/.test(destination)
  const blocked=mail?(!room.manager?'assignment':!valid?'missing':!lead.allowed?'permission':!sender?'connect':null):null
  const [title,text]=templates[b.language]
  const subject=title+' · '+company,body=text+'\n\n'+company
  const from=mail?sender??'':ctx.label
  const to=mail?(blocked?'':destination):room.name
  const row=db.prepare('SELECT * FROM bos_welcome WHERE room=? AND channel=? ORDER BY n DESC LIMIT 1').get(room.id,channel)
  const seen=mail?0:db.prepare('SELECT seq FROM bos_reads WHERE room=? AND person=?').get(room.id,'guest/'+room.id)?.seq??0
  const last=receipt(row,seen,now)
  const availableAt=row?row.created+(mail?60000:15000):0
  const preview=digest(JSON.stringify([ctx.person,room.id,room.epoch,room.manager,room.lead_rev,channel,b.language,subject,body,to,from,last?.number??0,last?.status??null]))
  const data={channel,from,to,subject,body,preview,last,blocked,retry:Math.max(0,availableAt-now)}
  return data
}
function prior(ctx,b){
  const old=ctx.db.prepare('SELECT * FROM bos_welcome WHERE id=?').get(b.requestId)
  if(!old)return null
  current(old.room===ctx.room.id&&old.actor===ctx.person&&old.channel===b.channel&&old.proof===digest(JSON.stringify(b)))
  return {ok:true,replayed:true,status:receipt(old,0,Date.now()).status}
}
function reserve(ctx,b,sender){
  const {db,room,person,staff}=ctx
  const old=prior(ctx,b)
  if(old)return old
  const info=inspect(ctx,b,sender)
  permit(!info.blocked)
  current(b.preview===info.preview)
  const mail=b.channel==='mail'
  requireThat(info.last?.status!=='sending'&&!info.retry,429,'slow_down')
  requireThat(!info.last||b.repeat===true)
  requireThat(info.last?.status!=='unknown'||b.uncertain===true)
  const now=Date.now()
  requireThat(db.prepare('SELECT count(*) n FROM bos_welcome WHERE room=? AND channel=? AND created>?').get(room.id,b.channel,now-86400000).n<5,429,'slow_down')
  rate(ctx,'case.welcome',20)
  const seq=mail?null:collaborate(ctx,{action:'message',text:info.subject+'\n'+info.body}).seq
  db.prepare(`INSERT INTO bos_welcome(id,room,channel,actor,proof,status,created,updated,seq,sender,language)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(b.requestId,room.id,b.channel,person,digest(JSON.stringify(b)),mail?'sending':'posted',now,now,seq,info.from,b.language)
  stamp(db,staff,mail?'case.welcome.request':'case.welcome.posted')
  return mail?{reserved:true}:{ok:true,status:'posted'}
}
export async function greeting(req,base,b){
  const {env,db,workspace,staff}=base,mail=b.channel==='mail',sending=b.action==='sendGreeting'
  requireThat(isId(b.room)&&isId(b.requestId)&&one(b.channel,['room','mail'])&&typeof b.language==='string'&&Object.hasOwn(templates,b.language))
  const fields=['action','requestId','channel','language','room']
  requireThat(validates(b,sending?[...fields,'preview','confirm','repeat','uncertain','permitted']:fields))
  if(sending)requireThat(b.confirm===true&&(!mail||b.permitted===true)&&typeof b.preview==='string'&&/^[a-f0-9]{64}$/.test(b.preview))
  const scope=()=>{
    const ctx={...base,room:staffCase(base,b.room)}
    permit(canBrowse(ctx))
    return ctx
  }
  const initial=scope()
  if(!sending&&!mail)return inspect(initial,b)
  if(sending){
    const existing=prior(initial,b)
    if(existing)return existing
    if(!mail)return db.transaction(()=>reserve(scope(),b)).immediate()
    // Reject ineligible parties before any token renewal or provider call.
    permit(!inspect(initial,b,'check').blocked)
  }
  const team=await teamContext(env.DB,staff,env)
  const status=await googleStatus(team,env)
  const sender=status.configured&&status.connected.includes('mail')?status.email:undefined
  await team.validate()
  if(!sending)return inspect(scope(),b,sender)
  permit(sender)
  const planned=inspect(scope(),b,sender)
  current(planned.preview===b.preview)
  let result
  const api=await googleGrant(team,env,'mail',()=>{
    result=db.transaction(()=>reserve(scope(),b,sender)).immediate()
    if(!result.reserved)throw new Error('already handled')
  })
  current(api.email===sender)
  let state='unknown'
  try{
    const raw=rawMail({id:b.requestId,from:sender,to:planned.to,subject:planned.subject,body:planned.body})
    const reply=await api.call('/messages/send','POST',{raw})
    if(typeof reply?.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(reply.id))state='accepted'
  }catch(err){
    if(!result)throw err
    if(!result.reserved)return result
    // Only a definite provider refusal is safe to label rejected.
    if(['google_access','reconnect'].includes(err?.code))state='rejected'
  }
  db.transaction(()=>{
    db.prepare("UPDATE bos_welcome SET status=?,updated=? WHERE id=? AND status='sending'").run(state,Date.now(),b.requestId)
    stamp(db,staff,'case.welcome.'+state)
  }).immediate()
  const checked=await staffContext(req,env,workspace)
  permit(checked.session===base.session&&canBrowse({...checked,room:staffCase(checked,b.room)}))
  return {ok:true,status:state}
}
