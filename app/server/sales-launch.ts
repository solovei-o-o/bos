import { utcDateTime } from './date-time.ts';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { normalizedEmail, privateHeaders, RequestDenied } from './identity.ts';

const id = z.guid();
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const planSchema = z.object({
  releaseId: id, expiresAt: utcDateTime, teamId: id,
  buyingHead: z.object({ memberId: id, sourceId: id }).strict().optional(),
  projects: z.array(z.object({
    id, name: z.string().min(1).max(120), node: z.string().min(1).max(80), sourceId: id,
    create: z.object({
      sourceName: z.string().min(1).max(120), niche: z.string().min(1).max(80),
      keyHash: digest, keySuffix: z.string().regex(/^[a-f0-9]{4}$/),
      fields: z.array(z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{0,47}$/), label: z.string().min(1).max(100), type:z.enum(['text','number','boolean']), required:z.boolean() }).strict()).max(30),
    }).strict().optional(),
    manager: z.object({
      id, login: z.string().regex(/^[a-z0-9._-]{3,80}$/), email: z.string().email().max(254), name: z.string().min(1).max(120),
      salt: z.string().regex(/^[0-9a-f]{32}$/), verifier: digest,
    }).strict(),
  }).strict()).min(1).max(10),
}).strict();
const ws = 'leadgen-sites-v1', service='service:sales-launch';
const conflict = () => new RequestDenied(409,'sales_launch_conflict','Launch configuration conflicts with existing records.');
const disabled = () => new RequestDenied(503,'sales_launch_disabled','Sales launch is unavailable.');

// Called only after the existing release-key and empty-body checks. All values are
// supplied by the deployment. An HTTP caller cannot submit staff, roles or secrets.
export async function applySalesLaunch(db:D1Database, raw:string, ownerEmail?:string) {
  if (raw.length>24000) throw disabled();
  let data: unknown;
  try {data=JSON.parse(raw)} catch {throw disabled()}
  const parsed=planSchema.safeParse(data);
  if(!parsed.success) throw disabled();
  const plan=parsed.data, expires=Date.parse(plan.expiresAt), at=new Date().toISOString();
  if(expires<=Date.now() || expires>Date.now()+6*3600_000 || !normalizedEmail(ownerEmail)
     || plan.projects.some(p=>!normalizedEmail(p.manager.email)||normalizedEmail(p.manager.email)===normalizedEmail(ownerEmail))) throw disabled();
  const head = plan.buyingHead;
  const existing = head && plan.projects.find(project => !project.create && project.sourceId === head.sourceId);
  if (head && (!existing || plan.projects.filter(project => project.create).length !== 1)) throw disabled();
  const fingerprint=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  const prior=await db.prepare('SELECT payload_hash FROM lg_ops_requests WHERE workspace_id=? AND created_by=? AND request_id=?')
      .bind(ws,service,plan.releaseId).first<{payload_hash:string}>();
  if(prior&&prior.payload_hash!==fingerprint)throw conflict();
  const response=(replayed:boolean)=>Response.json({replayed,projects:plan.projects.map(p=>({id:p.id,sourceId:p.sourceId,managerId:p.manager.id}))},{status:replayed?200:201,headers:privateHeaders});
  if(prior)return response(true);
  const receipt=crypto.randomUUID();
  const prerequisites=['julianday(?)>julianday(\'now\')','EXISTS(SELECT 1 FROM lg_teams WHERE workspace_id=? AND id=? AND active=1)',
    '(SELECT count(*) FROM lg_members WHERE workspace_id=?) + ? <= 500'];
  const binds:(string|number)[]=[plan.expiresAt,ws,plan.teamId,ws,plan.projects.length];
  if (head && existing) {
    prerequisites.push(`EXISTS (
      SELECT 1 FROM lg_ops_partners b
      JOIN lg_members m ON m.workspace_id=b.workspace_id AND m.id=b.affiliate_member_id
      JOIN lg_sources s ON s.workspace_id=b.workspace_id AND s.id=b.source_id
        AND s.team_id=b.team_id AND s.project_id=b.project_id
      WHERE b.workspace_id=? AND m.id=? AND b.source_id=? AND b.project_id=? AND b.team_id=?
        AND m.app_role='buying_head' AND m.status IN ('pending','active') AND s.active=1
        AND EXISTS (SELECT 1 FROM json_each(m.project_ids_json) WHERE value=b.project_id)
    )`);
    binds.push(ws, head.memberId, head.sourceId, existing.id, plan.teamId);
  }
  const q=(sql:string,...args:(string|number|null)[])=>db.prepare(sql).bind(...args);
  const hasReceipt='EXISTS(SELECT 1 FROM lg_ops_requests WHERE id=? AND workspace_id=? AND created_by=? AND request_id=?)';
  const inserted=(table:string,cols:string,values:(string|number|null)[])=>q(
    'INSERT INTO '+table+'('+cols+') SELECT '+values.map(()=>'?').join(',')+' WHERE '+hasReceipt,...values,receipt,ws,service,plan.releaseId);
  const rows:D1PreparedStatement[]=[];
  for(const project of plan.projects){
    const m=project.manager;
    prerequisites.push('NOT EXISTS(SELECT 1 FROM lg_sales_routing WHERE workspace_id=? AND project_id=?)');
    binds.push(ws,project.id);
    if(project.create){
      const c=project.create;
      prerequisites.push('NOT EXISTS(SELECT 1 FROM lg_projects WHERE workspace_id=? AND name=? COLLATE NOCASE)',
        'NOT EXISTS(SELECT 1 FROM lg_core_node_projects WHERE workspace_id=? AND project_id=?)',
        'EXISTS(SELECT 1 FROM lg_core_nodes WHERE workspace_id=? AND id=?)');
      binds.push(ws,project.name,ws,project.id,ws,project.node);
      rows.push(inserted('lg_projects','id,workspace_id,name,niche,active,qualification_json,duplicate_window_days,revision,created_at,updated_at',
        [project.id,ws,project.name,c.niche,1,JSON.stringify(c.fields),30,1,at,at]),
        // Known offer names are linked by lg_core_link_new_offer in the same transaction.
        q(`INSERT INTO lg_core_node_projects(workspace_id,project_id,node_id,mutation_id)
          SELECT ?,?,?,? WHERE ${hasReceipt}
          ON CONFLICT(workspace_id,project_id) DO UPDATE SET node_id=excluded.node_id,mutation_id=excluded.mutation_id`,
          ws,project.id,project.node,receipt,receipt,ws,service,plan.releaseId),
        inserted('lg_sources','id,workspace_id,project_id,team_id,name,mode,zip_codes_json,active,revision,created_at,updated_at',[project.sourceId,ws,project.id,plan.teamId,c.sourceName,'confirmation','[]',1,1,at,at]),
        inserted('lg_intake_keys','workspace_id,source_id,key_hash,key_suffix,active,revision,created_at,updated_at',[ws,project.sourceId,c.keyHash,c.keySuffix,1,1,at,at]));
      if (head) {
        rows.push(q(`UPDATE lg_members SET project_ids_json=json_insert(project_ids_json,'$[#]',?),
          revision=revision+1,last_mutation_id=?,updated_at=?
          WHERE workspace_id=? AND id=? AND NOT EXISTS (SELECT 1 FROM json_each(project_ids_json) WHERE value=?)
            AND ${hasReceipt}`,
          project.id,receipt,at,ws,head.memberId,project.id,receipt,ws,service,plan.releaseId),
          inserted('lg_ops_partners','id,workspace_id,project_id,affiliate_member_id,manager_member_id,team_id,source_id,created_by,created_at,updated_at',
            [crypto.randomUUID(),ws,project.id,head.memberId,null,plan.teamId,project.sourceId,service,at,at]),
          inserted('lg_access_audit','id,workspace_id,actor_id,action,target_id,data_json,created_at',
            [crypto.randomUUID(),ws,service,'launch.buying_project.assigned',head.memberId,
              JSON.stringify({projectId:project.id,sourceId:project.sourceId,existingSourceId:head.sourceId,releaseId:plan.releaseId}),at]));
      }
    }else{
      prerequisites.push('EXISTS(SELECT 1 FROM lg_sources s JOIN lg_projects p ON p.id=s.project_id AND p.workspace_id=s.workspace_id WHERE s.workspace_id=? AND s.id=? AND s.team_id=? AND p.id=? AND p.name=? COLLATE NOCASE AND s.active=1 AND p.active=1)');
      binds.push(ws,project.sourceId,plan.teamId,project.id,project.name);
    }
    rows.push(inserted('lg_members','id,workspace_id,email,name,app_role,status,project_ids_json,revision,created_by,created_at,updated_at',
      [m.id,ws,normalizedEmail(m.email)!,m.name,'manager','pending',JSON.stringify([project.id]),1,service,at,at]),
      inserted('lg_password_credentials','workspace_id,member_id,login,salt,verifier,version',[ws,m.id,m.login,m.salt,m.verifier,crypto.randomUUID()]),
      inserted('lg_sales_routing','workspace_id,project_id,member_id,revision',[ws,project.id,m.id,1]),
      inserted('lg_access_audit','id,workspace_id,actor_id,action,target_id,data_json,created_at',
        [crypto.randomUUID(),ws,service,'launch.sales_manager.provisioned',m.id,JSON.stringify({projectId:project.id,sourceId:project.sourceId,releaseId:plan.releaseId}),at]));
  }
  try{
    const batch=await db.batch([q('INSERT INTO lg_ops_requests(id,workspace_id,request_id,created_by,action,payload_hash,target_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE '+prerequisites.join(' AND ')+' ON CONFLICT(workspace_id,created_by,request_id) DO NOTHING',
      receipt,ws,plan.releaseId,service,'sales_launch',fingerprint,plan.teamId,at,...binds),...rows]);
    if(batch[0].meta.changes)return response(false);
    const saved=await q('SELECT payload_hash FROM lg_ops_requests WHERE workspace_id=? AND request_id=? AND created_by=?',ws,plan.releaseId,service).first<{payload_hash:string}>();
    if(saved?.payload_hash===fingerprint)return response(true);
    throw conflict();
  }catch(err){if(/constraint|unique/i.test(String(err)))throw conflict(); throw err}
}
