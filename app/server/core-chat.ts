import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { chatContext, chatScope, chatScopePredicate } from './core-chat-context.ts';
import { assignmentFacts, assignmentReference, chatFacts, knownIntent, type ChatIntent, type ChatLocale } from './core-chat-facts.ts';
import {aiosStatusSql,memberGrantSnapshot,visibleAiosReply,type AiosStatus} from './aios-agent.ts';
import { balanceAnswer, balanceChannels, balanceMessage, parseBalanceCommand, presentBalances, type ChatBalanceFields } from './chat-balance.ts';
import { prepareDecision, requireOwner, type DecisionEnvironment } from './owner-decisions.ts';
import { posting } from './core-finance.ts';
import { readSymbioticMine } from './symbiotic-monitor.ts';

type Actor = ResolvedSiteActor;
export type ChatMessage = {id:string;prompt:string;reply:string|null;createdAt:string;answeredAt:string|null;
  context:string|null;automation:AiosStatus|null;source:'crm'|'chatgpt'|'aios'|null;intent:ChatIntent|'ad_balance'|'ad_balance_review'|null;locale:ChatLocale|null} & ChatBalanceFields;
const columns = `c.request_id AS id,c.prompt,${visibleAiosReply} AS reply,c.created_at AS createdAt,c.answered_at AS answeredAt,c.context,c.reply_source AS source,c.intent,c.locale,${aiosStatusSql} AS automation`;
const pageSize=50;
const readInput=z.object({
  id:z.guid().optional(),before:z.string().max(40).datetime().optional(),beforeId:z.guid().optional(),
}).strict().refine(p=>Boolean(p.before)===Boolean(p.beforeId) && !(p.id&&p.before));
const messageInput=z.object({id:z.guid(),text:z.string().trim().min(1).max(3000),automate:z.boolean().optional(),
  context:z.string().min(1).max(100).optional(),locale:z.enum(['uk','en','ru','he']).optional(),intent:z.enum(['focus','tasks','updates','inbox','payments','profit']).optional()}).strict();
const replyInput=z.object({id:z.guid(),text:z.string().trim().min(1).max(12000)}).strict();
const conflict=()=>new RequestDenied(409,'core_chat_conflict','Message unavailable or changed. Refresh the conversation.');

function myThread(a:Actor) {
  return {where:'workspace_id=? AND user_id=? AND '+chatScopePredicate(a),args:[a.workspaceId,a.userId,chatScope(a)]};
}
// A stored receipt contains no task facts. Rebuild these replies against the current assignee and project grant on every delivery.
async function presentTaskReplies(db:D1Database,a:Actor,messages:ChatMessage[]) {
  const refs=messages.map(m=>m.source==='crm'&&m.intent===null?assignmentReference(m.prompt):null);
  if(!refs.some(Boolean))return messages;
  const {items}=await readSymbioticMine(db,a);
  return messages.map((m,i)=>{
    const ref=refs[i];
    return ref?{...m,reply:assignmentFacts(m.locale??ref.locale,items.find(item=>item.id===ref.id))}:m;
  });
}
async function messageById(db:D1Database,a:Actor,id:string) {
  const {where,args}=myThread(a);
  const message=await db.prepare('SELECT '+columns+' FROM lg_core_conversations c WHERE '+where+' AND request_id=?')
    .bind(...args,id).first<ChatMessage>();
  return message?(await presentBalances(db,a,await presentTaskReplies(db,a,[message])))[0]:null;
}
export async function readCoreChat(db:D1Database,a:Actor,raw:unknown={}) {
  const {id,before,beforeId}=readInput.parse(raw);
  await a.validate(db);
  if(id){
    const message=await messageById(db,a,id);
    await a.validate(db);
    if(!message)throw new RequestDenied(404,'chat_message_unavailable','Message unavailable.');
    return {messages:[message],oldestPending:message.reply===null?message:null,next:null};
  }
  const {where,args}=myThread(a);
  const base='SELECT '+columns+' FROM lg_core_conversations c WHERE '+where;
  const [history,pending]=await db.batch<ChatMessage>([
    db.prepare(base+(before?' AND (created_at,request_id)<(?,?)':'')+' ORDER BY created_at DESC,request_id DESC LIMIT ?')
      .bind(...args,...(before?[before,beforeId!]:[]),pageSize+1),
    db.prepare(base+' AND reply IS NULL ORDER BY created_at,request_id LIMIT 1').bind(...args),
  ]);
  const messages=await presentBalances(db,a,await presentTaskReplies(db,a,history.results.slice(0,pageSize))),last=messages.at(-1);
  await a.validate(db);
  const next=last&&history.results.length>pageSize?{before:last.createdAt,beforeId:last.id}:null;
  return {messages,oldestPending:pending.results[0]??null,next};
}
export async function replyToCoreChat(db:D1Database,a:Actor,raw:unknown){
  const {id,text}=replyInput.parse(raw);
  await a.validate(db);
  const {where,args}=myThread(a),fence=membershipFence(a);
  await db.prepare(`UPDATE lg_core_conversations SET reply=?,answered_at=?,reply_source='chatgpt',
    automation_state=CASE WHEN automation_job IS NOT NULL THEN 'cancelled' ELSE automation_state END,
    automation_lease=NULL,automation_until=NULL,automation_facts=NULL
    WHERE ${where} AND request_id=? AND reply IS NULL AND ${fence.sql}`)
    .bind(text,new Date().toISOString(),...args,id,...fence.values).run();
  const message=await messageById(db,a,id);
  await a.validate(db);
  if(!message || message.source!=='chatgpt' || message.reply!==text)throw conflict();
  return {message};
}
const balanceRequest=z.object({id:z.guid(),kind:z.enum(['ad_credit','ad_debit']),buyer:z.string(),
  nodeId:z.string(),amountMinor:z.number(),currency:z.string(),bookedOn:z.string(),reference:z.string()}).strict();

export async function prepareChatBalance(db:D1Database,a:Actor,env:DecisionEnvironment,raw:unknown){
  requireOwner(a);
  const {id,...input}=balanceRequest.parse(raw);
  await a.validate(db);
  const current=await messageById(db,a,id);
  if(!current||!balanceMessage(current))throw new RequestDenied(404,'balance_chat_missing','Choose an advertising balance request from your private Dot chat.');
  if(parseBalanceCommand(current.prompt)?.kind!==input.kind)throw new RequestDenied(422,'balance_direction','Use the credit or debit direction requested in the original message.');
  const values=posting.parse({...input,requestId:id});
  if(!(await balanceChannels(db,a)).some(c=>c.id===input.nodeId))throw new RequestDenied(422,'balance_channel','Choose an advertising channel in this workspace.');
  await prepareDecision(env,a,{id,kind:'book',values});
  const {where,args}=myThread(a),fence=membershipFence(a);
  await a.validate(db);
  await db.prepare(`UPDATE lg_core_conversations SET intent='ad_balance_review'
    WHERE ${where} AND request_id=? AND ${fence.sql}`).bind(...args,id,...fence.values).run();
  const message=await messageById(db,a,id);
  await a.validate(db);
  if(!message?.balanceDecision)throw conflict();
  return {message};
}
export async function sendCoreChat(db:D1Database,a:Actor,raw:unknown,env?:DecisionEnvironment){
  const p=messageInput.parse(raw),context=chatContext(p.context,a);
  const shortcut=p.intent??knownIntent(p.text)??null,locale=p.locale??null;
  const balance=shortcut?null:parseBalanceCommand(p.text);
  const intent=balance?'ad_balance':shortcut;
  const ref=intent?null:assignmentReference(p.text);
  const queue=p.automate===true && !intent && !ref;
  // Legacy clients sent only id + text, before intent recognition existed.
  const bareRequest=p.intent===undefined&&p.locale===undefined&&p.context===undefined;
  const matches=(message:ChatMessage)=>message.prompt===p.text && message.context===context && message.locale===locale &&
    ((message.intent===intent||message.intent==='ad_balance_review'&&intent==='ad_balance') && Boolean(message.automation)===queue ||
      // Preserve the scope and queue of receipts created before balance commands existed.
      (message.intent===null || message.intent==='ad_balance_review' && message.source==='aios') && (bareRequest||Boolean(balance)) && Boolean(message.automation)===(p.automate===true&&!ref));
  async function result(message:ChatMessage) {
    const d=message.balanceDraft;
    if(env&&message.intent==='ad_balance'&&!d?.possibleEntries?.length&&d?.buyer&&d.nodeId&&d.currency&&d.amountMinor&&d.reference){
      const {kind,amountMinor,currency,buyer,reference,bookedOn,nodeId}=d;
      const input={kind,amountMinor,currency,buyer,reference,bookedOn,nodeId};
      if(posting.safeParse({...input,requestId:p.id}).success)return prepareChatBalance(db,a,env,{id:p.id,...input});
    }
    return {message};
  }
  await a.validate(db);
  const previous=await messageById(db,a,p.id);
  if(previous){
    await a.validate(db);
    if(!matches(previous))throw conflict();
    return result(previous);
  }
  const reply=balance?balanceAnswer(p.text,locale,a.appRole==='owner'):shortcut?await chatFacts(db,a,shortcut,locale??'en'):ref?assignmentFacts(locale??ref.locale):null;
  const at=new Date().toISOString(),fence=membershipFence(a),{where,args}=myThread(a);
  await db.prepare(`INSERT INTO lg_core_conversations(workspace_id,user_id,request_id,prompt,access_scope,context,intent,locale,created_at,reply,answered_at,reply_source,
      automation_job,automation_state,automation_member,automation_role,automation_expires,automation_grants)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT ${memberGrantSnapshot} FROM lg_members m WHERE m.workspace_id=? AND m.id=?)
    WHERE ${fence.sql} AND (? IS NOT NULL OR
    (SELECT count(*) FROM lg_core_conversations c WHERE ${where} AND c.reply IS NULL
      AND (c.automation_job IS NULL OR (${aiosStatusSql}) IN ('queued','processing')))<100)
    ON CONFLICT(workspace_id,user_id,request_id) DO NOTHING`)
    .bind(a.workspaceId,a.userId,p.id,p.text,chatScope(a),context,intent,locale,at,reply,reply?at:null,reply?'crm':null,
      queue?crypto.randomUUID():null,queue?'queued':null,queue?(a.membershipId??null):null,queue?a.appRole:null,
      queue?new Date(Date.now()+24*60*60_000).toISOString():null,a.workspaceId,queue?(a.membershipId??null):null,
      ...fence.values,reply,...args).run();
  const message=await messageById(db,a,p.id);
  await a.validate(db);
  if(!message || !matches(message))throw conflict();
  return result(message);
}
