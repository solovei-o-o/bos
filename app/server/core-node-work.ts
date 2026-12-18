import {z} from 'zod';
import type {ResolvedSiteActor as Actor} from './accounts.ts';
import {communityProjectScope} from './core-community-scope.ts';
import {privateHeaders,RequestDenied} from './identity.ts';

type Param=string|number|null;
type Project={id:string;name:string;nodeId:string|null;nodeTitle:string|null;linkRevision:string|null};
type Draft={id:string;privateNote:string;teamUpdate:string;revision:number;postId:string|null;updatedAt:string};
type Result={id:string;revision:number;postId:string|null};
type Receipt=Result&{scopeKey:string;payloadHash:string};
const uuid=z.guid();
const projectId=z.string().trim().min(1).max(160);
const revision=z.number().int().min(0).max(2147483646);
const plain=(max:number)=>z.string().max(max).refine(v=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v));
const options=z.object({projectId:projectId.optional(),id:uuid.optional(),page:z.coerce.number().int().min(1).max(1000000).default(1)}).strict();
const common={projectId,scopeKey:z.string().regex(/^[0-9a-f]{64}$/),id:uuid,requestId:uuid,revision};
const writes=z.discriminatedUnion('action',[
  z.object({...common,action:z.literal('save'),privateNote:plain(4000),teamUpdate:plain(1200)}).strict(),
  z.object({...common,action:z.literal('publish'),teamUpdate:plain(1200)}).strict(),
]);
const invalid=()=>new RequestDenied(422,'node_work_input','Check the project, text and revision.');
const missing=()=>new RequestDenied(404,'node_work_missing','The project or personal draft is unavailable.');
const changed=()=>new RequestDenied(409,'node_work_conflict','Reload the current draft before making this change.');
const scopeChanged=()=>new RequestDenied(403,'node_work_scope_changed','Access changed. Reopen this project.');
const query=(db:D1Database,sql:string,args:Param[])=>db.prepare(sql).bind(...args);
async function digest(value:unknown){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function projects(a:Actor){
  if(a.appRole==='affiliate')throw new RequestDenied(403,'node_work_internal','This workspace is for internal project staff.');
  const scope=communityProjectScope(a);
  const from=` FROM lg_projects p LEFT JOIN lg_core_node_projects link ON link.workspace_id=p.workspace_id AND link.project_id=p.id
    LEFT JOIN lg_core_nodes n ON n.workspace_id=p.workspace_id AND n.id=link.node_id
    WHERE p.workspace_id=? AND p.active=1 AND ${scope.sql}`;
  return {from,args:[a.workspaceId,...scope.values]};
}
const projectFields='SELECT p.id,p.name,link.node_id AS nodeId,n.title AS nodeTitle,link.mutation_id AS linkRevision';
async function currentScope(a:Actor,p:Project){
  // Binds offline intents to their original principal, exact grant and node assignment.
  // This fingerprint only detects stale intent. The database checks the actual grant on every write.
  return digest(['node-work-v1',a.workspaceId,a.userId,a.appRole,a.membershipId??a.ownerMailboxKey,a.membershipRevision??0,p.id,p.nodeId,p.linkRevision]);
}
function guard(a:Actor,p:Project){
  const catalog=projects(a);
  return {sql:'EXISTS(SELECT 1'+catalog.from+' AND p.id=? AND link.node_id IS ? AND link.mutation_id IS ?)',
    args:[...catalog.args,p.id,p.nodeId,p.linkRevision]};
}
function visibleProject(p:Project){return {id:p.id,name:p.name,nodeId:p.nodeId,nodeTitle:p.nodeTitle};}
const draftScope='workspace_id=? AND author_id=? AND project_id=? AND scope_key=?';
const draftId=draftScope+' AND id=?';

export async function readNodeWork(db:D1Database,a:Actor,raw:unknown={}){
  await a.validate(db);
  const q=options.safeParse(raw);if(!q.success)throw invalid();
  const catalog=projects(a);
  const rows=(await query(db,projectFields+catalog.from+' ORDER BY p.name,p.id',catalog.args).all<Project>()).results;
  const selected=q.data.projectId?rows.find(p=>p.id===q.data.projectId):rows[0];
  if((q.data.projectId||q.data.id)&&!selected)throw missing();
  const base={projects:rows.map(visibleProject),projectId:selected?.id??null,page:q.data.page};
  if(!selected){await a.validate(db);return {...base,scopeKey:null,drafts:[],more:false};}
  const key=await currentScope(a,selected),fence=guard(a,selected);
  const values=[a.workspaceId,a.userId,selected.id,key,...(q.data.id?[q.data.id]:[])];
  const rowsOfWork=await query(db,'SELECT id,private_note AS privateNote,team_update AS teamUpdate,revision,post_id AS postId,updated_at AS updatedAt FROM lg_core_node_work WHERE '+
    (q.data.id?draftId:draftScope)+' AND '+fence.sql+' ORDER BY updated_at DESC,id DESC LIMIT 21 OFFSET ?',
    [...values,...fence.args,q.data.id?0:(q.data.page-1)*20]).all<Draft>();
  await a.validate(db);
  if(!await query(db,'SELECT 1 WHERE '+fence.sql,fence.args).first())throw scopeChanged();
  if(q.data.id&&!rowsOfWork.results.length)throw missing();
  return {...base,scopeKey:key,drafts:rowsOfWork.results.slice(0,20),more:rowsOfWork.results.length>20};
}

export async function writeNodeWork(db:D1Database,a:Actor,raw:unknown):Promise<Result>{
  await a.validate(db);
  const catalog=projects(a),parsed=writes.safeParse(raw);
  if(!parsed.success)throw invalid();
  const v=parsed.data;
  if(v.action==='save'&&!v.privateNote.trim()&&!v.teamUpdate.trim() || v.action==='publish'&&(!v.teamUpdate.trim()||v.revision===0))throw invalid();
  const project=await query(db,projectFields+catalog.from+' AND p.id=?',[...catalog.args,v.projectId]).first<Project>();
  if(!project)throw missing();
  if(v.scopeKey!==await currentScope(a,project))throw scopeChanged();
  const fence=guard(a,project);
  const owner=[a.workspaceId,a.userId],pk=[...owner,v.projectId,v.scopeKey,v.id],request=[...owner,v.requestId];
  const hash=await digest(v);
  const receipt=()=>query(db,'SELECT draft_id AS id,revision,post_id AS postId,scope_key AS scopeKey,payload_hash AS payloadHash FROM lg_core_node_work_receipts WHERE workspace_id=? AND author_id=? AND request_id=? AND '+fence.sql,[...request,...fence.args]).first<Receipt>();
  const outcome=(r:Receipt)=>{if(r.scopeKey!==v.scopeKey||r.payloadHash!==hash)throw changed();return {id:r.id,revision:r.revision,postId:r.postId};};
  const previous=await receipt();
  if(previous){await a.validate(db);return outcome(previous);}
  const where=v.revision===0?'NOT EXISTS(SELECT 1 FROM lg_core_node_work WHERE '+draftId+')':
    'EXISTS(SELECT 1 FROM lg_core_node_work WHERE '+draftId+' AND revision=? AND post_id IS NULL'+(v.action==='publish'?' AND team_update=?':'')+')';
  const expected=[...pk,...(v.revision?[v.revision]:[]),...(v.action==='publish'?[v.teamUpdate]:[])];
  const result:Result={id:v.id,revision:v.revision+1,postId:v.action==='publish'?crypto.randomUUID():null};
  const nonce=crypto.randomUUID(),at=new Date().toISOString();
  const ownReceipt='EXISTS(SELECT 1 FROM lg_core_node_work_receipts WHERE workspace_id=? AND author_id=? AND request_id=? AND nonce=?)';
  const accepted=[...request,nonce];
  // The receipt and its dependent operations commit together. Concurrent replays cannot win the same nonce.
  const batch=[query(db,`INSERT INTO lg_core_node_work_receipts(workspace_id,author_id,request_id,scope_key,payload_hash,nonce,draft_id,revision,post_id)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ${fence.sql} AND ${where} ON CONFLICT DO NOTHING`,
    [...request,v.scopeKey,hash,nonce,v.id,result.revision,result.postId,...fence.args,...expected])];
  if(v.action==='save'&&!v.revision){
    batch.push(query(db,`INSERT INTO lg_core_node_work(workspace_id,author_id,project_id,scope_key,id,private_note,team_update,revision,updated_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${ownReceipt}`,[...pk,v.privateNote,v.teamUpdate,result.revision,at,...accepted]));
  }else if(v.action==='save'){
    batch.push(query(db,`UPDATE lg_core_node_work SET private_note=?,team_update=?,revision=?,updated_at=? WHERE ${draftId} AND ${ownReceipt}`,
      [v.privateNote,v.teamUpdate,result.revision,at,...pk,...accepted]));
  }else{
    batch.push(query(db,`UPDATE lg_core_node_work SET post_id=?,revision=?,updated_at=? WHERE ${draftId} AND ${ownReceipt}`,
      [result.postId,result.revision,at,...pk,...accepted]));
    // Only the explicitly approved team field ever reaches the internal feed.
    batch.push(query(db,`INSERT INTO lg_core_posts(id,workspace_id,project_id,author_id,author,body,at)
      SELECT post_id,workspace_id,project_id,author_id,?,team_update,? FROM lg_core_node_work WHERE ${draftId} AND ${ownReceipt}`,
      [a.label,at,...pk,...accepted]));
  }
  await db.batch(batch);
  await a.validate(db);
  const saved=await receipt();if(saved)return outcome(saved);
  if(!await query(db,'SELECT 1 WHERE '+fence.sql,fence.args).first())throw scopeChanged();
  if(v.revision&&!await query(db,'SELECT 1 FROM lg_core_node_work WHERE '+draftId,pk).first())throw missing();
  throw changed();
}

export async function handleNodeWork(req:Request,db:D1Database,a:Actor){
  const url=new URL(req.url);if(url.pathname!=='/api/core/node-work')return null;
  if(req.method==='GET')return Response.json(await readNodeWork(db,a,Object.fromEntries(url.searchParams)),{headers:privateHeaders});
  if(req.method!=='POST')throw new RequestDenied(405,'node_work_method','Use GET or POST.');
  let data:unknown;try{data=await req.json();}catch{throw invalid();}
  return Response.json(await writeNodeWork(db,a,data),{headers:privateHeaders});
}

