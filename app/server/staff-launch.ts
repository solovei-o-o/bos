import {sha256Hex} from './sha256.ts'
import {prepareFor} from './bindings.ts'
import { utcDateTime } from './date-time.ts';
import {createHash,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {privateHeaders,RequestDenied} from './identity.ts';

const member=z.object({
  id:z.guid(), login:z.string().regex(/^[a-z0-9._-]{3,80}$/), role:z.enum(['manager','worker']),
  extraProjects:z.array(z.guid()).max(10).optional(),
  name:z.string().trim().min(1).max(100), salt:z.string().regex(/^[0-9a-f]{32}$/), verifier:z.string().regex(/^[0-9a-f]{64}$/),
}).strict();
const schema=z.object({id:z.guid(),project:z.guid(),expiresAt:utcDateTime,
  voice:z.object({providerId:z.guid(),managerId:z.guid(),extension:z.string().regex(/^\d{1,12}$/),shared:z.array(z.string().regex(/^\d{1,12}$/)).max(20)}).strict().optional(),
  keyHash:z.string().regex(/^[0-9a-f]{64}$/),members:z.array(member).min(1).max(10)}).strict();
const workspace='leadgen-sites-v1';
const actor='service:staff-launch';

// Deployment controls the entire plan. A caller can only apply it, once, while its key is valid.
export async function applyStaffLaunch(db:D1Database,raw:string|undefined,key:string){
  const denied=()=>new RequestDenied(403,'staff_launch_denied','Staff release unavailable.');
  if(!raw||raw.length>12000||!/^[0-9a-f]{64}$/.test(key))throw denied();
  let data:unknown;try{data=JSON.parse(raw)}catch{throw denied()}
  const plan=schema.safeParse(data);
  if(!plan.success)throw denied();
  const p=plan.data,expiry=Date.parse(p.expiresAt);
  if(expiry<=Date.now()||expiry>Date.now()+3600000||!timingSafeEqual(createHash('sha256').update(key).digest(),Buffer.from(p.keyHash,'hex')))throw denied();
  const q=prepareFor<string|number>(db);
  const response=(replayed:boolean)=>Response.json({created:p.members.length,replayed},{status:replayed?200:201,headers:privateHeaders});
  const logged=async()=>!!await q('SELECT id FROM lg_ops_requests WHERE workspace_id=? AND request_id=? AND created_by=?',workspace,p.id,actor).first();
  if(await logged())return response(true);
  const at=new Date().toISOString(),receipt=crypto.randomUUID();
  const fence='EXISTS(SELECT 1 FROM lg_ops_requests WHERE id=? AND created_by=? AND workspace_id=?)';
  const insert=(table:string,cols:string,...values:string[])=>q('INSERT INTO '+table+'('+cols+') SELECT '+values.map(()=>'?').join(',')+' WHERE '+fence,...values,receipt,actor,workspace);
  const statements=[q(`INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at)
    SELECT ?,?,?,?,'staff_launch',?,?,? WHERE EXISTS(SELECT 1 FROM lg_projects WHERE workspace_id=? AND id=? AND active=1)
    AND julianday(?)>julianday('now') AND (SELECT count(*) FROM lg_members WHERE workspace_id=?)+?<=500
    ON CONFLICT(workspace_id,created_by,request_id) DO NOTHING`,receipt,workspace,p.id,actor,sha256Hex(raw),p.project,at,workspace,p.project,p.expiresAt,workspace,p.members.length)];
  for(const m of p.members){
    const projects=Array.from(new Set([p.project,...(m.extraProjects||[])]));
    if(m.extraProjects?.length){
      if(m.role!=='worker')throw denied();
      for(const project of m.extraProjects){
        if(!await q('SELECT id FROM lg_projects WHERE workspace_id=? AND id=? AND active=1',workspace,project).first())throw denied();
      }
    }
    statements.push(insert('lg_members','id,workspace_id,email,name,app_role,status,project_ids_json,created_by,created_at,updated_at',
      m.id,workspace,m.login+'@staff.invalid',m.name,m.role,'pending',JSON.stringify(projects),actor,at,at),
      insert('lg_password_credentials','workspace_id,member_id,login,salt,verifier,version',workspace,m.id,m.login,m.salt,m.verifier,crypto.randomUUID()),
      insert('lg_access_audit','id,workspace_id,actor_id,action,target_id,data_json,created_at',crypto.randomUUID(),workspace,actor,'staff.provisioned',m.id,JSON.stringify({projects,role:m.role,releaseId:p.id}),at));
  }
  if(p.voice){
    const v=p.voice;
    if(!p.members.some(m=>m.id===v.managerId&&m.role==='manager')||v.shared.includes(v.extension)||new Set(v.shared).size!==v.shared.length)throw denied();
    statements.push(insert('lg_phone_providers','workspace_id,id,name,domain,kind',workspace,v.providerId,'VoiceMOM','192.0.2.83','voicemom'),
      insert('lg_phone_groups','workspace_id,project_id,provider_id',workspace,p.project,v.providerId),
      insert('lg_phone_lines','workspace_id,provider_id,extension,project_id,user_id',workspace,v.providerId,v.extension,p.project,'member/'+v.managerId));
    for(const extension of v.shared)statements.push(insert('lg_phone_lines','workspace_id,provider_id,extension,project_id',workspace,v.providerId,extension,p.project));
  }
  try{
    const result=await db.batch(statements);
    if(result[0].meta.changes)return response(false);
    if(await logged())return response(true);
  }catch(cause){if(!/constraint|unique/i.test(String(cause)))throw cause}
  throw new RequestDenied(409,'staff_launch_conflict','Account or project changed.');
}
