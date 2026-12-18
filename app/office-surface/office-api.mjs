import { applyPlatinum, canonicalPlatinumRequest, initialPlatinumState, platinumCommands } from './lib/platinum-domain.mjs';

const reads = ['platinum.board','platinum.wallet'];
const roles = {
  founder: Object.keys(platinumCommands),
  lead: [...reads,'decision.record','scale.advance','appeal.submit','appeal.resolve','objective.create','sprint.create','sprint.close','work.create','work.carryover','work.submit','credits.reserve','credits.refund'],
  staff: [...reads,'work.submit','appeal.submit','credits.reserve','credits.refund'],
  reviewer: [...reads,'scale.advance','appeal.resolve','work.review','award.reverse','reward.define','credits.redeem','credits.reserve','credits.refund'],
};
const labels = {
  'decision.record':'Зафіксувати архітектурне рішення','scale.advance':'Погодити наступний етап проєкту',
  'appeal.submit':'Подати апеляцію','appeal.resolve':'Розглянути апеляцію',
  'objective.create':'Задати ціль проєкту','sprint.create':'Відкрити спринт','sprint.close':'Підбити підсумки спринту',
  'work.create':'Доручити роботу','work.carryover':'Перенести незавершену роботу','work.submit':'Подати доказ',
  'work.review':'Прийняти або повернути результат','award.reverse':'Скоригувати нарахування',
  'reward.define':'Додати позицію в каталог','credits.reserve':'Зарезервувати кредити','credits.redeem':'Підтвердити обмін',
  'credits.refund':'Повернути кредити','platinum.board':'Показати роботу проєкту','platinum.wallet':'Мій гаманець',
};
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/;
const own = (obj,k) => Object.hasOwn(obj,k);
const readSql = (db,sql,...args) => db.prepare(sql).bind(...args);
const fail = (code,message) => { throw Object.assign(new Error(message),{code}); };
const requireId = id => {if(typeof id!=='string'||!idPattern.test(id)) fail('invalid_input','Перевірте ідентифікатор.');return id;};
const summary = (ticket,request,expiresAt) => ({ticket,command:request.command,args:request.args,projectId:request.projectId,expiresAt});
export const json = (value,status=200) => new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function identity(request,env){
  const actor=env.PLATINUM_PRINCIPAL;
  if(!actor)fail('unauthenticated','Увійдіть до корпоративної CRM.');
  return actor;
}
async function principal(db,user,id){
  requireId(id);
  const member=await readSql(db,'SELECT role,revision FROM platinum_members WHERE project_id=? AND actor_id=?',id,user.actorId).first();
  const roleId=user.owner?'founder':member?.role;
  if(!own(roles,roleId))fail('forbidden','Доступ до цього проєкту не надано.');
  return {tenantId:'corporation',actorId:user.actorId,kind:'human',roleId,grants:[{projectId:id,commands:roles[roleId]}],membershipVersion:member?.revision??0};
}
async function stateFor(db,id){
  const row=await readSql(db,'SELECT payload FROM platinum_projects WHERE project_id=?',id).first();
  return row?JSON.parse(row.payload):initialPlatinumState('corporation',id);
}
async function session(db,user) {
  const rows=user.owner
    ? await db.prepare('SELECT project_id FROM platinum_members UNION SELECT project_id FROM platinum_projects').all()
    : await readSql(db,"SELECT project_id,role FROM platinum_members WHERE actor_id=? AND role!='disabled'",user.actorId).all();
  const projects=new Map();
  if(user.owner) projects.set('corporation','founder');
  for(const row of rows.results)projects.set(row.project_id,user.owner?'founder':row.role);
  return {...user,projects:Array.from(projects,([id,role])=>({id,role,commands:roles[role]})),labels,fields:platinumCommands};
}
async function board(db,user,id,kind='human'){
  const p={...await principal(db,user,id),kind},s=await stateFor(db,id);
  const read=command=>applyPlatinum(s,p,{projectId:id,requestId:'read',command,args:{}}).receipt.data;
  return {board:read('platinum.board'),wallet:read('platinum.wallet')};
}
async function assigned(db,req){
  if(req.command!=='work.create')return;
  const member=await readSql(db,'SELECT role FROM platinum_members WHERE project_id=? AND actor_id=?',req.projectId,req.args.assigneeId).first();
  if(!roles[member?.role]?.includes('work.submit'))fail('invalid_input','Спершу надайте виконавцю доступ до роботи в цьому проєкті.');
}
async function preview(db,user,{projectId,command,args}){
  if(reads.includes(command)||!own(platinumCommands,command))fail('invalid_input','Невідома зміна.');
  const p=await principal(db,user,projectId),s=await stateFor(db,projectId);
  const ticket=crypto.randomUUID(),req={projectId,command,args,requestId:ticket},canonical=canonicalPlatinumRequest(req);
  // Only a dry run. Nothing from its resulting state or receipt is persisted.
  applyPlatinum(s,{...p,confirmedRequest:canonical},req);await assigned(db,req);
  const now=Date.now(),expires=now+10*60*1000;
  await db.batch([readSql(db,'DELETE FROM platinum_tickets WHERE expires_at<?',now-86400000),
    readSql(db,'INSERT INTO platinum_tickets(ticket,actor_id,project_id,payload,expires_at) VALUES(?,?,?,?,?)',ticket,user.actorId,projectId,JSON.stringify(req),expires)]);
  return summary(ticket,req,expires);
}
async function ticketData(db,user,ticket){
  requireId(ticket);
  const row=await readSql(db,'SELECT payload,expires_at FROM platinum_tickets WHERE ticket=? AND actor_id=?',ticket,user.actorId).first();
  if(!row)fail('not_found','Чернетку не знайдено.');
  return {req:JSON.parse(row.payload),expires:row.expires_at};
}
async function confirm(db,user,ticket){
  const {req,expires}=await ticketData(db,user,ticket),{projectId,command,requestId}=req;
  for(let attempt=0;attempt<4;attempt++){
    const p=await principal(db,user,projectId),s=await stateFor(db,projectId);
    const next=applyPlatinum(s,{...p,confirmedRequest:canonicalPlatinumRequest(req)},req);
    if(!next.changed)return next.receipt;
    if(Date.now()>expires)fail('expired','Термін підтвердження вичерпано.');
    await assigned(db,req);
    const payload=JSON.stringify(next.state);
    if(new TextEncoder().encode(payload).length>900000)fail('capacity','Потрібне розширення сховища цього проєкту. Попередні записи збережено.');
    // Both project CAS and the current access revision are checked at the actual write.
    const guards=user.owner?[]:['EXISTS(SELECT 1 FROM platinum_members WHERE project_id=? AND actor_id=? AND role=? AND revision=?)'];
    const guardArgs=user.owner?[]:[projectId,user.actorId,p.roleId,p.membershipVersion];
    if(command==='work.create'){
      guards.push("EXISTS(SELECT 1 FROM platinum_members WHERE project_id=? AND actor_id=? AND role IN ('lead','staff'))");
      guardArgs.push(projectId,req.args.assigneeId);
    }
    const condition=guards.length?guards.join(' AND '):'1';
    const params=[next.state.version,payload,user.actorId,requestId,command];
    const operation=s.version===0
      ?readSql(db,'INSERT INTO platinum_projects(project_id,version,payload,last_actor,last_request,last_command) SELECT ?,?,?,?,?,? WHERE '+condition+' ON CONFLICT(project_id) DO NOTHING',projectId,...params,...guardArgs)
      :readSql(db,'UPDATE platinum_projects SET version=?,payload=?,last_actor=?,last_request=?,last_command=? WHERE project_id=? AND version=? AND '+condition,...params,projectId,s.version,...guardArgs);
    const applied=await operation.run();
    if(applied.meta.changes===1)return next.receipt;
  }
  fail('conflict','Стан змінився. Перегляньте актуальні дані.');
}
async function setMember(db,user,{projectId,actorId,role}){
  if(!user.owner)fail('forbidden','Зміна доступу належить власнику простору.');
  requireId(projectId);
  if(!/^u_[a-f0-9]{32}$/.test(actorId)||!['staff','lead','reviewer','disabled'].includes(role))fail('invalid_input','Перевірте ID учасника та роль.');
  await readSql(db,'INSERT INTO platinum_members(project_id,actor_id,role,changed_by) VALUES(?,?,?,?) ON CONFLICT(project_id,actor_id) DO UPDATE SET role=excluded.role,changed_by=excluded.changed_by,revision=platinum_members.revision+1 WHERE platinum_members.role!=excluded.role',projectId,actorId,role,user.actorId).run();
  return {projectId,actorId,role};
}
const statusCodes={unauthenticated:401,forbidden:403,not_found:404,invalid_input:400,expired:410,conflict:409,stale_version:409,invalid_state:409,insufficient_balance:409,capacity:507};
export function failure(err){return json({code:err.code??'internal',error:statusCodes[err.code]?err.message:'Операцію не завершено. Перевірте стан перед повтором.'},statusCodes[err.code]??500);}
export async function parseBody(request){
  if(!request.headers.get('content-type')?.includes('application/json'))fail('invalid_input','Потрібен JSON.');
  const maxCharacters = 16384;
  // A UTF-16 code unit needs at most three UTF-8 bytes, plus an optional BOM.
  const maxBytes = maxCharacters * 3 + 3;
  const decoder = new TextDecoder();
  let received = 0;
  let raw = '';
  for await (const chunk of request.body ?? []) {
    received += chunk.byteLength;
    if (received > maxBytes) fail('invalid_input', 'Запит завеликий.');
    raw += decoder.decode(chunk, { stream: true });
    if (raw.length > maxCharacters) fail('invalid_input', 'Запит завеликий.');
  }
  raw += decoder.decode();
  if (raw.length > maxCharacters) fail('invalid_input', 'Запит завеликий.');
  try {const body=JSON.parse(raw);if(body && !Array.isArray(body) && typeof body==='object')return body;} catch {}
  fail('invalid_input','Некоректний запит.');
}
export async function handleOfficeApi(request,env){
  try {
    const user=await identity(request,env),url=new URL(request.url),path=url.pathname,method=request.method,db=env.DB;
    if(method==='GET'){
      if(path==='/api/office/session')return json(await session(db,user));
      if(path==='/api/office/board')return json(await board(db,user,url.searchParams.get('projectId')));
      if(path==='/api/office/draft'){
        const ticket=url.searchParams.get('ticket'),{req,expires}=await ticketData(db,user,ticket);
        await principal(db,user,req.projectId);return json(summary(ticket,req,expires));
      }
    }
    if(method==='POST'){
      if(request.headers.get('origin')!==url.origin)fail('forbidden','Підтвердіть дію у власному кабінеті.');
      const body=await parseBody(request);
      if(path==='/api/office/preview')return json(await preview(db,user,body));
      if(path==='/api/office/confirm')return json(await confirm(db,user,body.ticket));
      if(path==='/api/office/member')return json(await setMember(db,user,body));
    }
    return json({error:'Маршрут недоступний.'},404);
  } catch(err){return failure(err);}
}
export const dotTools=[
 {name:'platinum_my_workspace',description:'Показати доступні проєкти та команди Dot для поточного користувача.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
 {name:'platinum_read_sprint',description:'Прочитати дозволені спринти, роботу та власний гаманець у вибраному проєкті.',inputSchema:{type:'object',properties:{projectId:{type:'string'}},required:['projectId'],additionalProperties:false}},
 {name:'platinum_prepare_action',description:'Підготувати точну проєктну дію до перегляду людиною. Відкрити повернуте посилання для підтвердження.',inputSchema:{type:'object',properties:{projectId:{type:'string'},command:{type:'string',enum:Object.keys(platinumCommands).filter(c=>!reads.includes(c))},args:{type:'object'}},required:['projectId','command','args'],additionalProperties:false}}
];
export async function callDot(request,env,name,args){
  const user=await identity(request,env);
  if(name==='platinum_my_workspace')return session(env.DB,user);
  if(name==='platinum_read_sprint')return board(env.DB,user,args.projectId,'agent');
  if(name==='platinum_prepare_action'){
    const draft=await preview(env.DB,user,args);
    return {...draft,reviewUrl:new URL('/office?ticket='+draft.ticket,request.url).href};
  }
  fail('invalid_input','Невідомий інструмент.');
}
