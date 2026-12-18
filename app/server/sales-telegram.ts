import {z} from 'zod'
import {aduPartnerDesk} from '../lib/adu-partner.ts'
import {membershipFence} from './accounts.ts'
import {numberOffset} from './desk-outcomes.ts'
import {boundMutationBody,privateHeaders,RequestDenied} from './identity.ts'
import type {LeadgenActor} from './leadgen.ts'
import {parseSaleReport} from './sale-report.ts'
import {commitSale,reportSchema,saleCandidates,saleReadiness} from './sales-close.ts'
import {beginBotTest,botTestStatus,handleBotTest} from './telegram-sold-test.ts'

export const telegramSalesPath='/api/admin/leadgen/telegram-sales'
export const telegramIncoming='/api/leadgen/telegram-sales/incoming'
type Config={username:string;secret_hash:string;revision:number;sender:string|null;invite_hash:string|null;
  invite_until:string|null;applicant:string|null;challenge_hash:string|null;attempts:number}
const config=(db:D1Database,w:string)=>db.prepare('SELECT * FROM lg_sales_telegram WHERE workspace_id=?').bind(w).first<Config>()
const json=(value:unknown)=>Response.json(value,{headers:privateHeaders})
const discard=()=>new Response(null,{status:204,headers:privateHeaders})
const random=()=>crypto.randomUUID().replaceAll('-','')
const hash=async (value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),
  n=>n.toString(16).padStart(2,'0')).join('')
const change=()=>new RequestDenied(409,'bot_changed','Bot settings changed. Refresh and retry.')
const invalid=()=>new RequestDenied(400,'bot_invalid','Check the settings and try again.')
const form=z.discriminatedUnion('action',[
  z.object({action:z.literal('connect'),token:z.string().regex(/^\d{6,14}:[\w-]{30,70}$/),revision:z.number().int().min(0)}).strict(),
  z.object({action:z.literal('invite'),revision:z.number().int().positive()}).strict(),
  z.object({action:z.literal('test'),revision:z.number().int().positive()}).strict(),
  z.object({action:z.literal('verify'),code:z.string().regex(/^\d{8}$/),revision:z.number().int().positive()}).strict(),
  z.object({action:z.literal('disable'),revision:z.number().int().positive()}).strict()
])

// Do not persist the BotFather token. Telegram accepts a Bot API method as a
// webhook reply. Never bubble a fetch error (which can contain the token URL).
async function botApi(http:typeof fetch,token:string,method:'getMe'|'getWebhookInfo'|'setWebhook',body:object={}){
  try{
    // Older Workers reject redirect: 'error' before making a request. Do not
    // follow a redirect or forward the token, even to another Telegram host.
    const r=await http('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',redirect:'manual',
      headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)})
    if(r.status===401||r.status===404)throw new RequestDenied(422,'bot_token','Telegram rejected this token.')
    if(r.status===429)throw new RequestDenied(429,'bot_throttled','Wait before retrying Telegram setup.')
    if(!r.ok||r.redirected)throw new Error('Telegram request failed')
    const data=await r.json() as {ok?:boolean;result?:unknown}
    if(r.ok&&data.ok&&data.result)return data.result
  }catch(err){
    if(err instanceof RequestDenied)throw err
    // Never log or propagate the provider's error, response body or URL.
  }
  if(method==='setWebhook')throw new RequestDenied(502,'bot_webhook','Telegram could not register the CRM webhook.')
  throw new RequestDenied(502,'bot_setup','Could not reach the Telegram Bot API.')
}

export async function telegramSetup(req:Request,db:D1Database,a:LeadgenActor & {mobileGrant?:{id:string;subjectHash:string;origin:string}},endpoint:string|null,http:typeof fetch=fetch){
  if(a.role!=='admin'||!['admin','owner'].includes(a.appRole??'')||a.mobileGrant)
    throw new RequestDenied(403,'bot_forbidden','Administrator access required.')
  const w=a.workspaceId, f=membershipFence(a)
  await a.validate?.(db)
  const current=await config(db,w)
  const at=new Date().toISOString()
  const status=(r:Config|null)=>({username:r?.username||null,revision:r?.revision??0,
    step:r?.sender?'active':!r?.username?'off':(r.invite_until??'')<=at?'expired':r.applicant?'verify':'invite',
    expiresAt:r?.invite_until??null})
  if(req.method==='GET')return json({...status(current),test:current?.username?await botTestStatus(db,w,current.revision):null})
  if(req.method!=='POST'||new URL(req.url).search)throw invalid()
  const parsed=form.safeParse(await req.json().catch(()=>null))
  if(!parsed.success)throw invalid()
  const input=parsed.data
  if((current?.revision??0)!==input.revision)throw change()
  if(input.action==='test'){
    if(!current?.username)throw invalid()
    const key=random()
    const test=await beginBotTest(db,w,current.revision,await hash(key),f)
    if(!test)throw change()
    return json({...status(current),test,testLink:`https://t.me/${current.username}?start=test_${key}`})
  }
  const update=async (assign:string,params:(string|number|null)[],extra='')=>{
    const saved=await db.prepare(`UPDATE lg_sales_telegram SET ${assign},updated_at=?,updated_by=?,revision=revision+1
      WHERE workspace_id=? AND revision=? AND ${f.sql} ${extra}`).bind(...params,at,a.userId,w,input.revision,...f.values).run()
    if(!saved.meta.changes)throw change()
  }
  const clear='sender=NULL,applicant=NULL,challenge_hash=NULL,invite_hash=NULL,invite_until=NULL,attempts=0'
  if(input.action==='disable'){
    await update(clear+",username='',secret_hash=''",[])
    await db.prepare('DELETE FROM lg_sale_prompts WHERE workspace_id=?').bind(w).run()
    return json(status(await config(db,w)))
  }
  if(input.action==='verify'){
    if(!current?.applicant||!current.invite_until||current.invite_until<=at||current.attempts>=5)throw invalid()
    const check=await hash(current.applicant+':'+input.code)
    if(current.challenge_hash!==check){
      await update('attempts=attempts+1,invite_until=CASE WHEN attempts>=4 THEN NULL ELSE invite_until END',[])
      throw new RequestDenied(400,'bot_code','Incorrect code. Refresh to check the invitation.')
    }
    await update('sender=applicant,applicant=NULL,challenge_hash=NULL,invite_hash=NULL,invite_until=NULL,attempts=0',[],
      "AND invite_until>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND attempts<5")
    return json(status(await config(db,w)))
  }
  const invite=random(),expires=new Date(Date.now()+15*60_000).toISOString(),inviteHash=await hash(invite)
  if(input.action==='connect'){
    if(!endpoint||current?.username)throw invalid()
    const url=new URL(telegramIncoming,endpoint).href
    if(!url.startsWith('https://'))throw invalid()
    const me=await botApi(http,input.token,'getMe') as {username?:string;is_bot?:boolean}
    if(!me.is_bot||!me.username||!/^\w{5,32}$/i.test(me.username))throw invalid()
    const prior=await botApi(http,input.token,'getWebhookInfo') as {url?:string}
    if(typeof prior.url!=='string')throw new RequestDenied(502,'bot_setup','Could not check the bot webhook.')
    if(prior.url&&prior.url!==url)throw new RequestDenied(409,'bot_in_use','Use a dedicated bot. This one has a different webhook.')
    const key=random()+random()
    await a.validate?.(db)
    if(await botApi(http,input.token,'setWebhook',{url,secret_token:key,allowed_updates:['message','callback_query'],
        max_connections:2,drop_pending_updates:false})!==true)throw invalid()
    const saved=await db.prepare(`INSERT INTO lg_sales_telegram
      (workspace_id,username,secret_hash,invite_hash,invite_until,updated_by,updated_at,revision)
      SELECT ?,?,?,?,?,?,?,1 WHERE ${f.sql} AND (?=0 OR EXISTS(SELECT 1 FROM lg_sales_telegram WHERE workspace_id=? AND revision=?))
      ON CONFLICT(workspace_id) DO UPDATE SET username=excluded.username,secret_hash=excluded.secret_hash,
        invite_until=excluded.invite_until,invite_hash=excluded.invite_hash,updated_at=excluded.updated_at,
        updated_by=excluded.updated_by,revision=lg_sales_telegram.revision+1
      WHERE lg_sales_telegram.revision=? AND lg_sales_telegram.username=''`)
      .bind(w,me.username,await hash(key),inviteHash,expires,a.userId,at,...f.values,input.revision,w,input.revision,input.revision).run()
    if(!saved.meta.changes)throw change()
  }else{
    if(!current?.username)throw invalid()
    await update('sender=NULL,applicant=NULL,challenge_hash=NULL,attempts=0,invite_hash=?,invite_until=?',[inviteHash,expires])
  }
  await db.prepare('DELETE FROM lg_sale_prompts WHERE workspace_id=?').bind(w).run()
  const fresh=await config(db,w)
  if(!fresh?.username||fresh.invite_hash!==inviteHash)throw change()
  return json({...status(fresh),link:`https://t.me/${fresh.username}?start=${invite}`})
}

const person=z.object({id:z.number().int().safe().positive(),is_bot:z.literal(false)})
const envelope=z.object({message_id:z.number().int().positive(),chat:z.object({id:z.number().int().safe().positive(),type:z.literal('private')})})
const incoming=z.union([
  z.object({message:envelope.extend({from:person,text:z.string().max(4096)}),callback_query:z.undefined().optional()}),
  z.object({callback_query:z.object({message:envelope,from:person,data:z.string().max(64)}),message:z.undefined().optional()})
])
const instructions='Send one completed job at a time.\nID: <customer number>\nDesk: GD or ADU\nTotal: 125$ cash\nNo parts\n\nCheck the customer ID and confirm the sale. To practice without a real sale, send /test.'
type Pending={id:string;lead_id:string;lead_revision:number;result_revision:number;report_json:string;expires_at:string}
export async function telegramWebhook(req:Request,db:D1Database,w:string,afterSale?:()=>void){
  const key=req.headers.get('X-Telegram-Bot-Api-Secret-Token')
  if(req.method!=='POST'||!key||!/^[a-f0-9]{64}$/.test(key)||new URL(req.url).search)return discard()
  const cfg=await config(db,w)
  if(!cfg?.username||cfg.secret_hash!==await hash(key))return discard()
  const bounded=await boundMutationBody(req,32768)
  const input=incoming.safeParse(await bounded.json().catch(()=>null))
  if(!input.success)return discard()
  const callback=input.data.callback_query, msg=input.data.message
  const chat=callback?.message.chat.id??msg?.chat.id,from=callback?.from.id??msg?.from.id
  if(!chat||chat!==from)return discard()
  const sender=await hash(key+':sender:'+from)
  const respond=(text:string,buttons?:{text:string;callback_data:string}[])=>json({
    method:callback?'editMessageText':'sendMessage',chat_id:chat,text,
    ...(callback?{message_id:callback.message.message_id}:{protect_content:true}),
    ...(buttons||callback?{reply_markup:{inline_keyboard:buttons?[buttons]:[]}}:{})
  })
  const at=new Date().toISOString()
  // Test links are deliberately independent of the one real sender invitation.
  // No test command (even a malformed one) may fall through to a real job.
  const command=msg?.text.trim()??''
  if(callback?.data.startsWith('test:')||/^\/(?:test\b|start(?:@\w+)?\s+test_)/i.test(command)){
    const link=/^\/start(?:@\w+)?\s+test_([a-f0-9]{32})$/.exec(command)?.[1]
    const direct=cfg.sender===sender&&/^\/test(?:@\w+)?$/i.test(command)
    const answer=await handleBotTest(db,w,cfg.revision,sender,{
      linkHash:link?await hash(link):undefined,direct,callback:callback?.data,
    })
    return answer?respond(answer.text,answer.buttons):discard()
  }
  if(cfg.sender!==sender){
    const invite=msg&&/^\/start(?:@\w+)? ([a-f0-9]{32})$/.exec(msg.text.trim())?.[1]
    if(!invite||cfg.sender||!cfg.invite_hash||cfg.invite_hash!==await hash(invite)||!cfg.invite_until||cfg.invite_until<=at)return discard()
    const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0')
    const claimed=await db.prepare(`UPDATE lg_sales_telegram SET applicant=?,invite_hash=NULL,challenge_hash=?
      WHERE workspace_id=? AND secret_hash=? AND sender IS NULL AND applicant IS NULL AND invite_hash=? AND invite_until>? AND revision=?`)
      .bind(sender,await hash(sender+':'+code),w,cfg.secret_hash,cfg.invite_hash,at,cfg.revision).run()
    return claimed.meta.changes?respond('Send this one-time code to your CRM administrator only. It expires with the invitation.\n'+code):discard()
  }
  const guard=`EXISTS(SELECT 1 FROM lg_sales_telegram tg WHERE tg.workspace_id=l.workspace_id
    AND tg.sender=? AND tg.revision=? AND tg.secret_hash=?)`
  const senderArgs=[sender,cfg.revision,cfg.secret_hash]
  const args=[...senderArgs]
  if(callback){
    const action=/^(sold|cancel):([a-f0-9]{32})$/.exec(callback.data)
    if(!action)return discard()
    const id=action[2]
    const pending=await db.prepare(`SELECT * FROM lg_sale_prompts WHERE workspace_id=? AND sender=? AND id=?`)
      .bind(w,sender,id).first<Pending>()
    if(!pending)return discard()
    const clear=()=>db.prepare('DELETE FROM lg_sale_prompts WHERE workspace_id=? AND sender=? AND id=?').bind(w,sender,id).run()
    if(action[1]==='cancel'||pending.expires_at<=at){
      const removed=await clear()
      return removed.meta.changes?respond(action[1]==='cancel'?'Cancelled.':'Confirmation expired. Send the report again.'):discard()
    }
    const [row]=await saleCandidates(db,w,{sql:'l.id=? AND '+guard,values:[pending.lead_id,...args]})
    if(!row||row.revision!==pending.lead_revision||row.result_revision!==pending.result_revision){
      await clear()
      return respond(row?.sold_at&&row.total_minor!=null?'Already recorded. No duplicate sale.':'Job changed. Check it and send the report again.')
    }
    const report=reportSchema.parse(JSON.parse(pending.report_json))
    try{
      await commitSale(db,row,{channel:'telegram',id:'tg:'+sender.slice(0,20),name:'Telegram',guard:{
        sql:guard+` AND EXISTS(SELECT 1 FROM lg_sale_prompts p WHERE p.workspace_id=l.workspace_id AND p.lead_id=l.id
          AND p.sender=? AND p.id=? AND p.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`,values:[...args,sender,id]}},
        report,!!row.sold_at)
    }catch(error){
      if(!(error instanceof RequestDenied))throw error
      await clear()
      return respond('Could not confirm. Check the job with the CRM administrator.')
    }
    afterSale?.()
    await clear()
    return respond(`Sold · #${row.customer} · ${row.project_id===aduPartnerDesk?'ADU':'Service A'}\nSaved in CRM.`)
  }
  if(!msg)return discard()
  const parsed=parseSaleReport(msg.text)
  if(!parsed)return respond(instructions)
  const conditions=[guard]
  if(parsed.customer){
    conditions.push('l.contact_id=(SELECT n.contact_id FROM lg_customer_numbers n WHERE n.workspace_id=l.workspace_id AND n.number=?)')
    args.push(parsed.customer-numberOffset)
  }
  if(parsed.phone){conditions.push('l.phone=?');args.push(parsed.phone)}
  if(parsed.projectId){conditions.push('l.project_id=?');args.push(parsed.projectId)}
  const rows=await saleCandidates(db,w,{sql:conditions.join(' AND '),values:args})
  if(rows.length!==1)return respond(rows.length?
    'Several jobs match. Include the customer ID and Desk: GD or Desk: ADU. If still ambiguous, close in CRM.':
    'No matching job. Check the customer ID, phone and desk.')
  const row=rows[0],state=saleReadiness(row)
  if(state==='sold'&&(!row.sold_at||row.total_minor!=null))return respond('This job is already sold. No duplicate sale.')
  if(state==='credit')return respond('The original booking manager needs to be confirmed in CRM by an administrator.')
  if(state!=='ready'&&state!=='sold')return respond('Check the appointment in CRM first. Only completed jobs can be sold.')
  if(row.final_price_minor!=null&&row.final_price_minor!==parsed.report.totalMinor)
    return respond('The total needs to be reviewed by the CRM administrator.')
  const id=random(),expires=new Date(Date.now()+10*60_000).toISOString()
  const [,saved]=await db.batch([
    db.prepare('DELETE FROM lg_sale_prompts WHERE workspace_id=? AND expires_at<=?').bind(w,at),
    db.prepare(`INSERT INTO lg_sale_prompts
      (id,workspace_id,sender,message_id,lead_id,lead_revision,result_revision,report_json,expires_at)
      SELECT ?,l.workspace_id,?,?,l.id,l.revision,?,?,? FROM lg_leads l
      WHERE l.workspace_id=? AND l.id=? AND l.revision=? AND ${guard}
      ON CONFLICT(workspace_id,sender,message_id) DO NOTHING`)
      .bind(id,sender,msg.message_id,row.result_revision,JSON.stringify(parsed.report),expires,w,row.id,row.revision,...senderArgs)
  ])
  if(!saved.meta.changes)return discard()
  const price=((parsed.report.totalMinor??0)/100).toFixed(2)
  return respond(`#${row.customer} · ${row.project_id===aduPartnerDesk?'ADU':'Service A'}\nUSD ${price}\n`+
    (row.sold_at?'Add this total to the existing sale?':'Confirm the appointment happened and the work is complete?')+
    '\nExpires in 10 minutes.',[
      {text:row.sold_at?'Add total':'Confirm Sold',callback_data:'sold:'+id},
      {text:'Cancel',callback_data:'cancel:'+id}])
}
