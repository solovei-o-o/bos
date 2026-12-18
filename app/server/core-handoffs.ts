import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';
import { launchGoalId } from './core-onboarding.ts';
import { operatingPlanId } from './core-budget.ts';

type Actor = ResolvedSiteActor;
type Param = string | number | null;
const size = 30;
const key = z.string().trim().min(1).max(160);
const pageNo = z.coerce.number().int().positive().max(10000).default(1);
const options = z.object({subjectId:key.optional(),page:pageNo,subjectPage:pageNo,recipientPage:pageNo}).strict();
const requests = ['status_request','blocker_check','review_request'] as const;
const answers = ['acknowledged','on_track','needs_help','ready_for_review','no_update'] as const;
const request = z.object({requestId:z.guid(),subjectId:key,recipientId:key,code:z.enum(requests)}).strict();
const reply = z.object({requestId:z.guid(),handoffId:key,code:z.enum(answers)}).strict();
const self = (a:Actor) => a.appRole==='owner' ? '@owner' : a.membershipId || '';
const bad = () => new RequestDenied(422,'handoff_input','Проверьте данные запроса.');
const unavailable = () => new RequestDenied(404,'handoff_unavailable','Запись или получатель недоступны.');
const conflict = () => new RequestDenied(409,'handoff_changed','Обмен изменился. Обновите список.');
const query = (db:D1Database,sql:string,...params:Param[])=>db.prepare(sql).bind(...params);
async function all<T>(db:D1Database,sql:string,...params:Param[]) {return (await query(db,sql,...params).all<T>()).results;}
const parse = <T>(result:z.ZodSafeParseResult<T>):T => {if (!result.success)throw bad();return result.data;};

// Subject IDs in the exchange table are opaque text. A person's membership revision is
// the same access fence used by CRM writes. A new grant cannot reopen an older inbox.
const catalog = `WITH workspace(id) AS (VALUES (?)),
  people(id,label,role,grants,grant_revision) AS (
    SELECT '@owner','@owner','owner','[]',0 UNION ALL
    SELECT m.id,m.name,m.app_role,m.project_ids_json,m.revision FROM lg_members m
    JOIN workspace w ON w.id=m.workspace_id WHERE m.status='active' AND m.user_id IS NOT NULL
  ), launch AS (
    SELECT g.workspace_id,g.updated_at FROM lg_core_goals g JOIN workspace w ON w.id=g.workspace_id
    WHERE g.id='${launchGoalId}' AND g.stage='active'
  ), subjects(workspace_id,id,kind,title,participant,node_id,assignee_id,updated_at) AS (
    SELECT e.workspace_id,e.id,e.kind,e.title,NULL,e.node_id,e.assignee_id,e.updated_at
    FROM lg_core_plan_entries e JOIN workspace w ON w.id=e.workspace_id WHERE e.kind IN ('task','sprint')
    UNION ALL
    SELECT l.workspace_id,'launch/onboarding/'||p.id||'/'||p.grant_revision,'onboarding',
      'Team onboarding',p.label,NULL,p.id,l.updated_at FROM launch l CROSS JOIN people p
    UNION ALL
    SELECT l.workspace_id,'launch/budget/${operatingPlanId}','budget','Company operating budget and financial plan',
      NULL,NULL,NULL,l.updated_at FROM launch l
    WHERE EXISTS(SELECT 1 FROM lg_core_budget_versions v WHERE v.workspace_id=l.workspace_id AND v.plan_id='${operatingPlanId}')
  )`;

function permitted(person:'a'|'b') {
  const leadership=`${person}.role IN ('owner','admin')`;
  return `(CASE e.kind
    WHEN 'onboarding' THEN (${leadership} OR e.assignee_id=${person}.id)
    WHEN 'budget' THEN ${person}.role IN ('owner','admin','finance')
    ELSE (${leadership} OR (
      (e.assignee_id=${person}.id OR (e.kind='sprint' AND EXISTS (SELECT 1 FROM lg_core_plan_entries task
        WHERE task.workspace_id=e.workspace_id AND task.sprint_id=e.id AND task.node_id=e.node_id
        AND task.kind='task' AND task.assignee_id=${person}.id)))
      AND (${person}.role IN ('finance','tech') OR NOT EXISTS(SELECT 1 FROM lg_core_node_projects n WHERE n.workspace_id=e.workspace_id AND n.node_id=e.node_id)
        OR EXISTS (SELECT 1 FROM lg_core_node_projects n JOIN json_each(${person}.grants) g ON g.value=n.project_id
          WHERE n.workspace_id=e.workspace_id AND n.node_id=e.node_id)))) END)`;
}
const pair = `a.id<>b.id AND ${permitted('a')} AND ${permitted('b')}
  AND (e.kind<>'onboarding' OR e.assignee_id IN (a.id,b.id))
  AND (a.role<>'finance' OR b.role IN ('owner','admin','finance'))
  AND (b.role<>'finance' OR a.role IN ('owner','admin','finance'))`;
const eventFrom = `FROM lg_core_handoffs h JOIN subjects e ON e.workspace_id=h.workspace_id AND e.id=h.subject_id
  JOIN people a ON a.id=h.sender_id JOIN people b ON b.id=h.recipient_id`;
type SubjectKind = 'task'|'sprint'|'onboarding'|'budget';
type Subject = {id:string;title:string;kind:SubjectKind;participant:string|null};
type Person = {id:string;label:string};
type Exchange = {id:string;subjectId:string;title:string;kind:SubjectKind;participant:string|null;code:typeof requests[number];sentAt:string;channel:'dot'|'site';
  senderId:string;sender:string;recipientId:string;recipient:string;
  answer:typeof answers[number]|null;answeredAt:string|null;answerChannel:'dot'|'site'|null};
export async function readCoreHandoffs(db:D1Database,actor:Actor,opts:unknown={}) {
  const filter=parse(options.safeParse(opts)),id=self(actor),workspace=actor.workspaceId;
  await actor.validate(db);
  const subjectsFrom=`FROM subjects e JOIN people a ON a.id=? WHERE e.workspace_id=? AND ${permitted('a')}`;
  const subjects=await all<Subject>(db,catalog+` SELECT e.id,e.title,e.kind,e.participant ${subjectsFrom} ORDER BY
      CASE WHEN (e.kind='onboarding' AND e.assignee_id=a.id) OR e.kind='budget' THEN 0 WHEN e.kind='onboarding' THEN 2 ELSE 1 END,
      e.updated_at DESC,e.id LIMIT ? OFFSET ?`,
    workspace,id,workspace,size+1,(filter.subjectPage-1)*size);
  const selected=filter.subjectId ? await query(db,catalog+` SELECT e.id,e.title,e.kind,e.participant ${subjectsFrom} AND e.id=?`,
    workspace,id,workspace,filter.subjectId).first<Subject>() : null;
  if(filter.subjectId && !selected)throw unavailable();
  const [recipients,items]=await Promise.all([
    selected ? all<Person>(db,catalog+` SELECT b.id,b.label FROM subjects e JOIN people a ON a.id=? CROSS JOIN people b
      WHERE e.workspace_id=? AND e.id=? AND ${pair} ORDER BY b.label,b.id LIMIT ? OFFSET ?`,
      workspace,id,workspace,selected.id,size+1,(filter.recipientPage-1)*size) : Promise.resolve([]),
    all<Exchange>(db,catalog+` SELECT h.id,e.id AS subjectId,e.title,e.kind,e.participant,h.code,h.created_at AS sentAt,h.channel,
      a.id AS senderId,a.label AS sender,b.id AS recipientId,b.label AS recipient,
      r.code AS answer,r.created_at AS answeredAt,r.channel AS answerChannel ${eventFrom}
      LEFT JOIN lg_core_handoffs r ON r.workspace_id=h.workspace_id AND r.reply_to=h.id
      WHERE h.workspace_id=? AND h.reply_to IS NULL AND (h.sender_id=? OR h.recipient_id=?) AND ${pair}
      ORDER BY h.created_at DESC,h.id DESC LIMIT ? OFFSET ?`,workspace,workspace,id,id,size+1,(filter.page-1)*size)
  ]);
  await actor.validate(db);
  return {selfId:id,subjects:subjects.slice(0,size),moreSubjects:subjects.length>size,selected,
    recipients:recipients.slice(0,size),moreRecipients:recipients.length>size,exchanges:items.slice(0,size),more:items.length>size};
}
type Write = 'request'|'reply';
export async function writeHandoff(db:D1Database,actor:Actor,action:Write,input:unknown,channel:'site'|'dot') {
  const p=action==='reply'?parse(reply.safeParse(input)):parse(request.safeParse(input));
  const sender=self(actor),ws=actor.workspaceId,id=crypto.randomUUID(),at=new Date().toISOString();
  await actor.validate(db);
  const fence=membershipFence(actor);
  const insert=` INSERT INTO lg_core_handoffs(id,workspace_id,subject_id,sender_id,recipient_id,actor_id,channel,code,reply_to,request_id,created_at)
    SELECT ?,e.workspace_id,e.id,a.id,b.id,?,?,?,`;
  const header=[ws,id,actor.userId,channel,p.code] as const;
  if ('handoffId' in p) {
    await query(db,catalog+insert+`h.id,?,? FROM lg_core_handoffs h
      JOIN subjects e ON e.id=h.subject_id AND e.workspace_id=h.workspace_id
      JOIN people a ON a.id=h.recipient_id JOIN people b ON b.id=h.sender_id
      WHERE h.workspace_id=? AND h.id=? AND h.reply_to IS NULL AND a.id=? AND ${pair} AND ${fence.sql}
      ON CONFLICT DO NOTHING`,...header,p.requestId,at,ws,p.handoffId,sender,...fence.values).run();
  } else {
    await query(db,catalog+insert+`NULL,?,? FROM subjects e JOIN people a ON a.id=? JOIN people b ON b.id=?
      WHERE e.workspace_id=? AND e.id=? AND ${pair} AND ${fence.sql}
      ON CONFLICT DO NOTHING`,...header,p.requestId,at,sender,p.recipientId,ws,p.subjectId,...fence.values).run();
  }
  // Also scope replay reads. Old mutation receipts cannot restore permissions after assignment changes.
  const saved=await query(db,catalog+` SELECT h.id,h.subject_id AS subjectId,h.recipient_id AS recipientId,h.code,h.reply_to AS replyTo,h.channel
    ${eventFrom} WHERE h.workspace_id=? AND h.actor_id=? AND h.request_id=? AND h.sender_id=? AND ${pair}`,
    ws,ws,actor.userId,p.requestId,sender).first<{id:string;subjectId:string;recipientId:string;code:string;replyTo:string|null;channel:string}>();
  await actor.validate(db);
  if(!saved) {
    if ('handoffId' in p) {
      const answered=await query(db,catalog+` SELECT h.id ${eventFrom} WHERE h.workspace_id=? AND h.id=? AND b.id=?
        AND h.reply_to IS NULL AND ${pair} AND EXISTS(SELECT 1 FROM lg_core_handoffs r WHERE r.workspace_id=h.workspace_id AND r.reply_to=h.id)`,
        ws,ws,p.handoffId,sender).first();
      if(answered)throw conflict();
    }
    throw unavailable();
  }
  if(saved.code!==p.code || saved.channel!==channel || ('handoffId' in p ? saved.replyTo!==p.handoffId :
    saved.replyTo!==null || saved.subjectId!==p.subjectId || saved.recipientId!==p.recipientId)) throw conflict();
  return {id:saved.id,replayed:saved.id!==id};
}
export async function handleCoreHandoffs(req:Request,db:D1Database,a:Actor) {
  const url=new URL(req.url);
  if(url.pathname!=='/api/core/handoffs')return null;
  if(req.method==='GET')return Response.json(await readCoreHandoffs(db,a,Object.fromEntries(url.searchParams)));
  if(req.method==='POST'){
    const {action,...input}=parse(z.object({action:z.enum(['request','reply'])}).passthrough().safeParse(await req.json().catch(()=>null)));
    const value=await writeHandoff(db,a,action,input,'site');
    return Response.json(value,{status:value.replayed?200:201});
  }
  return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
}
const string={type:'string',minLength:1,maxLength:160},number={type:'integer',minimum:1,maximum:10000};
const tool=(name:string,description:string,properties:Record<string,unknown>,required:string[],readOnlyHint:boolean)=>({
  name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},annotations:{readOnlyHint,destructiveHint:false,idempotentHint:true}
});
export const handoffTools=[
  tool('crm_core_handoffs','Read my private Dot inbox and available subjects: planning work, the current launch goal’s personal onboarding and the company financial plan. Use the returned subjectId to list authorized recipients. Participant is the onboarding member’s display name.',{subjectId:string,page:number,subjectPage:number,recipientPage:number},[],true),
  tool('crm_core_handoff_request','Ask one authorized Dot for a status, blocker check or review on a shared subject. Choose live subjectId and recipientId from crm_core_handoffs. Reuse the same UUID on retry. An inbox request asks for a verified update and does not complete onboarding, approve a budget or update a task.',{subjectId:string,recipientId:string,requestId:{type:'string',format:'uuid'},code:{type:'string',enum:requests}},['subjectId','recipientId','requestId','code'],false),
  tool('crm_core_handoff_reply','Reply once to an incoming internal Dot request using a verified result or no_update. Use its request ID as handoffId and a new stable UUID as requestId. Replies are recorded, do not change the task status, and cannot give access to other records.',{handoffId:string,requestId:{type:'string',format:'uuid'},code:{type:'string',enum:answers}},['handoffId','requestId','code'],false),
];
export function executeHandoffTool(name:string,args:unknown,db:D1Database,a:Actor) {
  switch(name){
    case 'crm_core_handoffs':return readCoreHandoffs(db,a,args);
    case 'crm_core_handoff_request':return writeHandoff(db,a,'request',args,'dot');
    case 'crm_core_handoff_reply':return writeHandoff(db,a,'reply',args,'dot');
    default:throw unavailable();
  }
}
