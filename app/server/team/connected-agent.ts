import {nativePulse} from './frontier.ts'
const isRoot=(t:Team,e:TeamEnv)=>t.owner&&!!t.actor.email&&t.actor.email.toLowerCase()===e.LEADGEN_OWNER_EMAIL?.toLowerCase()
import {preferences} from './privacy.ts'
import {recordEnv} from './private-records.ts'
import {seal,unpack} from './sealed.ts'
import {z} from 'zod'
import {providers,maxPrompt,maxContext,queueAge,timeout,ttl,type Availability,type Connected,type Turn,type Usage} from '../../lib/connected-agents.ts'
import {body,conflict,forbidden,input,invalid,sha,type Team} from './access.ts'
import {teamGatewayEnabled} from '../retired-assistant.ts'
import type {TeamEnv} from './access.ts'
import {containsCredential} from '../../lib/private-text.ts'
import {messageRequest} from '../../lib/message-request.ts'

const uuid=z.uuid()
const proof={device:uuid,secret:z.string().regex(/^[a-f0-9]{64}$/)}
const count=z.number().int().min(0).max(1000000000)
const engine=z.enum(providers)
const modelId=z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/i)
const commands=z.discriminatedUnion('action',[
  z.object({action:z.literal('display'),service:z.enum(['mail','calendar','drive']),stage:z.enum(['profile','search','preview'])}).strict(),
  z.object({action:z.literal('attach'),...proof,engines:z.array(engine).min(1).max(3),replace:z.uuid().nullable(),work:z.literal(true).optional(),brain:z.object({model:modelId,persistent:z.boolean()}).strict().optional()}).strict(),
  z.object({action:z.literal('work'),device:uuid,enabled:z.boolean()}).strict(),
  z.object({action:z.literal('mirror'),...proof,id:uuid,since:z.number().int().positive(),started:z.number().int().positive(),
    finished:z.number().int().positive(),prompt:body(6000),answer:body(16000)}).strict(),
  z.object({action:z.literal('pulse'),...proof,watch:uuid.optional()}).strict(),
  z.object({action:z.literal('ask'),id:uuid,device:uuid,engine,persistent:modelId.optional(),prompt:body(maxPrompt),context:z.union([z.literal(''),body(maxContext)])}).strict(),
  z.object({action:z.literal('complete'),...proof,id:uuid,answer:body(16000),model:z.string().regex(/^[\w./-]{1,96}$/),
    input:count.optional(),output:count.optional(),cached:count.optional()}).strict(),
  z.object({action:z.literal('failed'),...proof,id:uuid}).strict(),
  z.object({action:z.literal('cancel'),id:uuid}).strict(),
  z.object({action:z.literal('forget'),id:uuid}).strict(),
  z.object({action:z.literal('disconnect'),device:uuid}).strict()
])
type Device={device:string;proof:string;engines:string;seen:number}
type Key={device:string;secret:string}
export const principal=(t:Team)=>sha(JSON.stringify(['astra-model/1',t.workspace,t.key,t.actor.userId,t.actor.membershipRevision??0]))
const identify=(t:Team,p:Key)=>sha(JSON.stringify([principal(t),p.device,p.secret]))
const turns='lg_astra_turns',links='lg_astra_connections'
const scope='workspace_id=? AND seat=?'
const fields='id,engine,state,prompt,context,answer,model,input,output,cached,requested_at requested,started_at started,finished_at finished'
const active="state IN ('waiting','running')"
async function device(t:Team){
  return t.db.prepare('SELECT device,proof,engines,updated_at seen FROM '+links+' WHERE '+scope)
    .bind(t.workspace,principal(t)).first<Device>()
}
// Keep the capability and the opt-in boundary in the same atomic registration.
// Legacy clients list only known provider names and never opt into this route.
function workStart(link:Device|null){
  const stamp=link?.engines.split(',').find(e=>/^day:(?:0|\d{13})$/.test(e))
  return stamp===undefined?undefined:Number(stamp.slice(4))
}
const workList=(list:string[],since?:number)=>[...list.filter(k=>!k.startsWith('day:')),...since===undefined?[]:['day:'+since]].join(',')
function capabilities(link:Device|null,time:number){
  if(!link||time-link.seen>=ttl||workStart(link)===0||!link.engines.split(',').includes('codex'))return
  const found=link.engines.split(',').map(tag=>/^brain:([01]):([a-z0-9][a-z0-9._-]{0,79})$/i.exec(tag)).find(Boolean)
  return found?{model:found[2],persistent:found[1]==='1'}:undefined
}
// During queueing this slot holds a requested capability, never a usage
// receipt. Only successful jobs may report the actual provider model.
const pending=(id?:string)=>id?'@persistent:'+id:null
const exposed=(link:Device|null,time:number):Availability=>({
  brain:capabilities(link,time),
  device:link?.device??null,seen:link?.seen??null,
  ...workStart(link)!==undefined?{work:workStart(link)?'auto' as const:'paused' as const}:{},
  engines:link&&time-link.seen<ttl?providers.filter(k=>link.engines.split(',').includes(k)&&(k!=='codex'||workStart(link)!==0)):[]
})
const scopeFor=(t:Team,id:string,column:string)=>['turn',t.workspace,principal(t),id,column]
const encode=(t:Team,id:string,column:string,value:string)=>value?seal(recordEnv(t),scopeFor(t,id,column),value):''
function decode<T extends {id:string;prompt:string;context:string;answer?:string|null}>(t:Team,row:T):T{
  const field=(key:string,value:string)=>value.startsWith('ym1.')?unpack(recordEnv(t),scopeFor(t,row.id,key),value):value
  return {...row,prompt:field('prompt',row.prompt),context:field('context',row.context),...(row.answer?{answer:field('answer',row.answer)}:{})}
}
function lifetime(r:Turn,time:number):Turn{
  if((r.state==='waiting'&&r.requested<=time-queueAge)||(r.state==='running'&&r.started!==null&&r.started<=time-timeout))
    return {...r,state:'expired'}
  return r
}
async function read(t:Team,params:URLSearchParams,time:number):Promise<Connected>{
  const before=Number(params.get('before')??time+60000)
  if(!Number.isSafeInteger(before)||before<=0)throw invalid()
  const [link,prefs,page]=await Promise.all([device(t),preferences(t),
    t.db.prepare('SELECT '+fields+' FROM '+turns+' WHERE '+scope+' AND hidden=0 AND requested_at<? ORDER BY requested_at DESC,id DESC LIMIT 21')
      .bind(t.workspace,principal(t),before).all<Turn>()])
  return {...exposed(link,time),attachments:prefs.flags.attachments,messages:page.results.slice(0,20).reverse().map(r=>lifetime(decode(t,r.state==='done'?r:{...r,model:null}),time)),earlier:page.results.length===21}
}
async function measured(t:Team,time:number){
  if(!t.owner)throw forbidden()
  const from=time-30*86400000
  const summary=await t.db.prepare(`SELECT e.member_id member, CASE WHEN e.member_id='@owner' THEN 'Founder' ELSE COALESCE(m.name,'—') END name,
    e.engine,COUNT(*) requests,SUM(e.state='done') completed,SUM(e.input IS NOT NULL AND e.output IS NOT NULL) observed,
    SUM(CASE WHEN e.output IS NOT NULL THEN e.input END) input,SUM(CASE WHEN e.input IS NOT NULL THEN e.output END) output,
    SUM(CASE WHEN e.output IS NOT NULL AND e.input IS NOT NULL THEN e.cached END) cached,
    ROUND(AVG(CASE WHEN e.state='done' THEN e.finished_at-e.started_at END)) average,
    SUM(e.state='running' AND e.started_at>?) running FROM lg_astra_turns e LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.id=e.member_id
    WHERE e.workspace_id=? AND e.requested_at>=? GROUP BY e.member_id,e.engine ORDER BY MAX(e.requested_at) DESC LIMIT 300`)
    .bind(time-timeout,t.workspace,from).all<Usage>()
  return {from,at:time,rows:summary.results}
}
const alive=`((state='waiting' AND requested_at>?) OR (state='running' AND started_at>?))`
const event=(t:Team,action:string,id:string,extra:object={})=>t.db.prepare(`INSERT INTO lg_access_audit
  (id,workspace_id,actor_id,action,target_id,data_json,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1`)
  .bind(crypto.randomUUID(),t.workspace,t.actor.userId,'team.model.'+action,id,JSON.stringify(extra),new Date().toISOString())

export async function connectedAgent(req:Request,t:Team,env:TeamEnv){
  if(!teamGatewayEnabled(env)||t.actor.mobileGrant)throw forbidden()
  const {workspace,db,fence}=t,seat=principal(t),now=Date.now()
  const me=[workspace,seat] as const
  if(req.method==='GET'){
    const p=new URL(req.url).searchParams
    if(p.get('view')==='usage')return measured(t,now)
    if(t.owner&&!isRoot(t,env)){
      // Keep all workspace permissions. The owner's private Mac agent is
      // only available to the pinned, authenticated owner of this installation.
      if(p.get('view')==='desktop')throw forbidden()
      const empty={engines:[],device:null,seen:null}
      return p.get('view')==='link'?{seat,owner:false,pinned:false,restricted:true,...empty}:
        {...empty,messages:[],earlier:false,attachments:false}
    }
    if(p.get('view')==='draft'){
      const id=uuid.safeParse(p.get('id'))
      if(!id.success)throw invalid()
      const row=await db.prepare('SELECT '+fields+' FROM '+turns+' WHERE '+scope+' AND id=? AND hidden=0')
        .bind(...me,id.data).first<Turn>()
      if(!row)throw forbidden()
      const result=lifetime(decode(t,row),now)
      await t.validate()
      return {id:result.id,state:result.state,answer:result.answer,engine:result.engine}
    }
    if(p.get('view')==='desktop'){
      if(p.getAll('view').length!==1||p.getAll('area').length>1||[...p.keys()].some(k=>k!=='view'&&k!=='area'))throw invalid()
      return {seat,...await nativePulse(t,env,p.get('area'))}
    }
    if(p.get('view')==='link')return {seat,owner:t.owner,pinned:isRoot(t,env),...exposed(await device(t),now)}
    return read(t,p,now)
  }
  if(t.owner&&!isRoot(t,env))throw forbidden()
  const p=await input(req,commands)
  if(p.action==='display'){
    // This returns no Google credential or mailbox. A local read needs a
    // matching ChatGPT account in the signed Mac client. No personal search,
    // resource identifier or result passes through the company's server.
    if(!env.BOS_OWNER_PIN||t.actor.authMethod!=='chatgpt')throw forbidden()
    const email=t.owner?null:await db.prepare(`SELECT lower(chatgpt_email) FROM lg_members
        WHERE workspace_id=? AND id=? AND status='active' AND user_id=? AND chatgpt_subject IS NOT NULL`)
      .bind(workspace,t.key,t.actor.userId).first<string>()
    if(!t.owner&&!email)throw forbidden()
    const displayKey=t.owner?'owner':sha(JSON.stringify(['bos.display/1',seat,email]))
    await t.validate()
    const r=await db.prepare(`INSERT INTO lg_access_audit
      (id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,?,?,?,?,?,? WHERE ${fence.sql}`)
      .bind(crypto.randomUUID(),workspace,t.actor.userId,'team.display.'+p.stage,p.service,'{}',new Date().toISOString(),...fence.values).run()
    if(r.meta.changes!==1)throw forbidden()
    return {ok:true,seat,displayKey}
  }
  const link=await device(t)
  const allowed=exposed(link,now)
  const args=[now-queueAge,now-timeout] as const
  const guarded=`EXISTS(SELECT 1 FROM ${links} WHERE ${scope} AND device=? AND proof=?)`
  const commit=async(statement:D1PreparedStatement,action:string,id:string,extra:object={})=>{
    const [r]=await db.batch([statement,event(t,action,id,extra)])
    if(!r.meta.changes)throw conflict()
    return {ok:true}
  }
  // A named seat may approve its own Mac and day thread. The owner pin
  // check above, authenticated seat, device proof and role revision remain
  // mandatory on every read, reservation and completion.
  if(p.action==='attach'){
    if(p.replace!==(link?.device??null))throw conflict()
    if(new Set(p.engines).size!==p.engines.length)throw forbidden()
    // Another registered computer cannot take a pending request. A change
    // of device requires naming the previous registration and a fresh ID.
    if(link?.device===p.device&&link.proof!==identify(t,p))throw forbidden()
    if(p.work&&!p.engines.includes('codex'))throw forbidden()
    if(p.brain&&!p.engines.includes('codex'))throw invalid()
    const profile=p.brain?['brain:'+(p.brain.persistent?'1':'0')+':'+p.brain.model]:[]
    const engines=workList([...p.engines,...profile],p.work?(workStart(link)??now):undefined)
    const next=identify(t,p)
    const set=link?
      db.prepare(`UPDATE ${links} SET device=?,proof=?,engines=?,updated_at=? WHERE ${scope} AND device=? AND proof=? AND engines=? AND ${fence.sql}`)
        .bind(p.device,next,engines,now,...me,link.device,link.proof,link.engines,...fence.values):
      db.prepare(`INSERT INTO ${links}(workspace_id,seat,device,proof,engines,updated_at) SELECT ?,?,?,?,?,? WHERE ${fence.sql}
        ON CONFLICT(workspace_id,seat) DO NOTHING`).bind(...me,p.device,next,engines,now,...fence.values)
    const [changed]=await db.batch([set,event(t,'attach',p.device,{engines:p.engines}),
      db.prepare(`UPDATE ${turns} SET state='cancelled',finished_at=? WHERE ${scope} AND ${active} AND device<>? AND ${guarded}`)
        .bind(now,...me,p.device,...me,p.device,next)])
    if(!changed.meta.changes)throw conflict()
    return {ok:true,device:p.device,seat}
  }
  if(p.action==='work'){
    if(!link||link.device!==p.device||workStart(link)===undefined)throw forbidden()
    if(!!workStart(link)===p.enabled)return {ok:true}
    const update=db.prepare(`UPDATE ${links} SET engines=? WHERE ${scope} AND device=? AND proof=? AND engines=? AND ${fence.sql}`)
      .bind(workList(link.engines.split(','),p.enabled?now:0),...me,p.device,link.proof,link.engines,...fence.values)
    const [result]=await db.batch([update,event(t,p.enabled?'resume':'pause',p.device),db.prepare(
      `UPDATE ${turns} SET state='cancelled',finished_at=? WHERE changes()=1 AND ${scope} AND device=? AND engine='codex' AND ${active}`)
      .bind(now,...me,p.device)])
    if(!result.meta.changes)throw conflict()
    return {ok:true}
  }
  if(p.action==='disconnect'){
    if(link?.device!==p.device)throw conflict()
    const [gone]=await db.batch([
      db.prepare(`DELETE FROM ${links} WHERE ${scope} AND device=? AND ${fence.sql}`).bind(...me,p.device,...fence.values),
      db.prepare(`UPDATE ${turns} SET state='cancelled',finished_at=? WHERE changes()=1 AND ${scope} AND device=? AND ${active}`)
        .bind(now,...me,p.device),
      db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
        SELECT ?,?,?,'team.model.disconnect',?,'{}',? WHERE NOT EXISTS(SELECT 1 FROM ${links} WHERE ${scope}) AND ${fence.sql}`)
        .bind(crypto.randomUUID(),workspace,t.actor.userId,p.device,new Date().toISOString(),...me,...fence.values)])
    if(!gone.meta.changes)throw conflict()
    return {ok:true}
  }
  if(p.action==='cancel'||p.action==='forget'){
    const change=p.action==='cancel'?"state='cancelled',finished_at=?":"hidden=1,prompt='',context='',answer=NULL"
    const where=p.action==='cancel'?active:"(NOT "+alive+")"
    return commit(db.prepare(`UPDATE ${turns} SET ${change} WHERE ${scope} AND id=? AND hidden=0 AND ${where} AND ${fence.sql}`)
      .bind(...(p.action==='cancel'?[now]:[]),...me,p.id,...(p.action==='forget'?args:[]),...fence.values),p.action,p.id)
  }
  if(p.action==='ask'){
    if(!link||allowed.device!==p.device||!allowed.engines.includes(p.engine))throw conflict()
    if(p.persistent&&(p.engine!=='codex'||!allowed.brain?.persistent||allowed.brain.model!==p.persistent))throw conflict()
    if(p.engine==='research'&&p.context||messageRequest(p.prompt))throw invalid()
    if(containsCredential(p.prompt)||containsCredential(p.context))throw invalid()
    if(p.context&&!(await preferences(t)).flags.attachments)throw forbidden()
    const stored=await db.prepare(`SELECT engine,prompt,context,device,state,model FROM ${turns} WHERE ${scope} AND id=?`)
      .bind(...me,p.id).first<Pick<Turn,'engine'|'prompt'|'context'|'state'|'model'>&{device:string}>()
    if(stored){
      const existing=decode(t,{...stored,id:p.id})
      if((!['waiting','running'].includes(existing.state)||existing.model===pending(p.persistent))&&existing.device===p.device&&existing.prompt===p.prompt&&existing.context===p.context&&existing.engine===p.engine)return {ok:true}
      throw conflict()
    }
    return commit(db.prepare(`INSERT INTO ${turns}(workspace_id,seat,id,member_id,device,engine,state,prompt,context,model,requested_at)
      SELECT ?,?,?,?,?,?,'waiting',?,?,?,? WHERE ${guarded} AND EXISTS(SELECT 1 FROM ${links} WHERE ${scope} AND engines=?) AND ${fence.sql}
      AND NOT EXISTS(SELECT 1 FROM ${turns} WHERE ${scope} AND (${alive} OR requested_at>=?))`)
      .bind(...me,p.id,t.key,p.device,p.engine,encode(t,p.id,'prompt',p.prompt),encode(t,p.id,'context',p.context),pending(p.persistent),now,...me,p.device,link.proof,...me,link.engines,...fence.values,...me,...args,now),
      'ask',p.id,{engine:p.engine,shared:!!p.context})
  }
  if(!link||link.device!==p.device||link.proof!==identify(t,p))throw forbidden()
  const paired=[...me,p.device,link.proof]
  const since=workStart(link)
  if(p.action==='mirror'){
    // Only a paired Mac can report a completed local turn. This path can
    // never create a waiting request, execute a tool, or re-open a tombstone.
    if(!since||since!==p.since||!allowed.engines.includes('codex'))throw forbidden()
    if(containsCredential(p.prompt)||containsCredential(p.answer))throw invalid()
    if(p.started<=since||p.finished<p.started||p.finished>now+5000||messageRequest(p.prompt))throw invalid()
    const insert=db.prepare(`INSERT INTO ${turns}(workspace_id,seat,id,member_id,device,engine,state,prompt,context,answer,model,requested_at,started_at,finished_at)
      SELECT ?,?,?,?,?,'codex','done',?,'',?,'codex-work',?,?,?
      WHERE EXISTS(SELECT 1 FROM ${links} WHERE ${scope} AND device=? AND proof=? AND engines=?) AND ${fence.sql}
      ON CONFLICT(workspace_id,seat,id) DO NOTHING`)
      .bind(...me,p.id,t.key,p.device,encode(t,p.id,'prompt',p.prompt),encode(t,p.id,'answer',p.answer),
        p.started,p.started,p.finished,...paired,link.engines,...fence.values)
    await t.validate()
    const [result]=await db.batch([insert,event(t,'mirror',p.id,{engine:'codex'})])
    if(!result.meta.changes){
      const ok=await db.prepare(`SELECT 1 FROM ${turns} WHERE ${scope} AND id=? AND model='codex-work' AND started_at=? AND ${guarded} AND ${fence.sql}`)
        .bind(...me,p.id,p.started,...paired,...fence.values).first()
      if(!ok)throw conflict()
    }
    return {ok:true,seat}
  }
  if(p.action==='pulse'){
    const ping=db.prepare(`UPDATE ${links} SET updated_at=? WHERE ${scope} AND device=? AND proof=? AND engines=? AND ${fence.sql}`)
      .bind(now,...paired,link.engines,...fence.values)
    if(p.watch){
      const [ok,task]=await db.batch([ping,db.prepare(`SELECT 1 FROM ${turns} WHERE ${scope} AND device=? AND id=? AND state='running' AND started_at>? AND ${guarded}`)
        .bind(...me,p.device,p.watch,now-timeout,...paired)])
      if(!ok.meta.changes)throw forbidden()
      return {ok:true,running:task.results.length===1,seat}
    }
    // UPDATE RETURNING is the hand-off. A retry cannot execute the same
    // question or incur a second model charge, even after a client crash.
    const fetch=db.prepare(`UPDATE ${turns} SET state='running',started_at=? WHERE changes()=1 AND ${scope} AND device=? AND state='waiting'
      AND requested_at>? AND engine IN (SELECT value FROM json_each(?)) RETURNING id,engine,prompt,context,model`)
      .bind(now,...me,p.device,now-queueAge,JSON.stringify(link.engines.split(',').filter(k=>k!=='codex'||since!==0)))
    const [ok,job]=await db.batch([ping,fetch])
    if(!ok.meta.changes)throw forbidden()
    const row=job.results[0] as {id:string;prompt:string;context:string;model:string|null}|undefined
    const persistent=row?.model?.startsWith('@persistent:')?row.model.slice(12):undefined
    const cap=capabilities({...link,seen:now},now)
    if(row&&((row.context&&!(await preferences(t)).flags.attachments)||(persistent&&(!cap?.persistent||cap.model!==persistent)))){
      await db.prepare(`UPDATE ${turns} SET state='cancelled',finished_at=? WHERE ${scope} AND id=? AND device=? AND state='running'`)
        .bind(now,...me,row.id,p.device).run()
      return {ok:true,task:null,seat}
    }
    // On restart continue from the last receipt, including hidden ones.
    const last=since&&!row?await db.prepare(`SELECT MAX(started_at) latest FROM ${turns} WHERE ${scope} AND model='codex-work'`)
      .bind(...me).first<number>('latest'):null
    const {model,...task}=row??{model:null,id:'',prompt:'',context:''}
    return {ok:true,task:row?{...decode(t,task),...persistent?{persistent}:{}}:null,seat,...since!==undefined?{since,after:Math.max(since,last??0)}:{}}
  }
  if(p.action==='complete'&&containsCredential(p.answer))throw invalid()
  if(p.action==='complete'&&p.cached!==undefined&&(p.input===undefined||p.cached>p.input))throw invalid()
  const ok=p.action==='complete'
  const completion=ok?[encode(t,p.id,'answer',p.answer),p.model,p.input??null,p.output??null,p.cached??null]:[null,null,null,null,null]
  return commit(db.prepare(`UPDATE ${turns} SET state=?,answer=?,model=?,input=?,output=?,cached=?,finished_at=?
    WHERE ${scope} AND device=? AND id=? AND state='running' AND started_at>? AND ${guarded} AND ${fence.sql}`)
    .bind(ok?'done':'failed',...completion,now,...me,p.device,p.id,now-timeout,...paired,...fence.values),p.action,p.id)
}

// Review a completed answer in place. Deleting it from the conversation
// removes access here too. Never copy model text to an operations record.
export async function completedTurn(t:Team,env:TeamEnv,id:string){
  if(!teamGatewayEnabled(env)||t.actor.mobileGrant)throw forbidden()
  if(t.owner&&!isRoot(t,env))throw forbidden()
  const row=await t.db.prepare('SELECT '+fields+' FROM '+turns+' WHERE '+scope+" AND id=? AND state='done' AND hidden=0")
    .bind(t.workspace,principal(t),id).first<Turn>()
  if(!row?.answer)throw forbidden()
  return decode(t,row)
}
