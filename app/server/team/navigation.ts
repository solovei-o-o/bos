import {z} from 'zod';
import {deskSearch} from '../desk-search.ts';
import {buyerChannels} from '../buyer-channels.ts';
import {buyerCampaignScope,buyerSources,resolveBuyerCabinet} from '../buyer-cabinets.ts';
import {personalPlanningScope,planningCatalog} from '../core-planning.ts';
import {conflict,input,line,now,parse,type Team} from './access.ts';

const prefs=z.object({
  pins:z.array(z.string().regex(/^[a-zA-Z][a-zA-Z-]{0,39}$/)).max(6).refine(ids=>new Set(ids).size===ids.length),
  language:z.enum(['uk','ru','he','en']),layout:z.enum(['list','board']),
  revision:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER-1),
}).strict();

export async function getPreferences(t:Team){
  const row=await t.db.prepare('SELECT pins,language,layout,revision FROM lg_team_preferences WHERE workspace_id=? AND member_id=?')
    .bind(t.workspace,t.key).first<{pins:string;language:string;layout:string;revision:number}>();
  return row?parse(prefs,{...row,pins:JSON.parse(row.pins)}):null;
}

export async function savePreferences(req:Request,t:Team){
  const p=await input(req,prefs);
  const {workspace,key,db,fence}=t;
  // Preferences belong only to this membership. Values are never grants.
  const result=await db.prepare(`INSERT INTO lg_team_preferences(workspace_id,member_id,pins,language,layout,revision,updated_at)
      SELECT ?,?,?,?,?,?,? WHERE ${fence.sql} AND (?=0 OR EXISTS(SELECT 1 FROM lg_team_preferences
        WHERE workspace_id=? AND member_id=? AND revision=?))
      ON CONFLICT(workspace_id,member_id) DO UPDATE SET pins=excluded.pins,language=excluded.language,layout=excluded.layout,
        updated_at=excluded.updated_at,revision=excluded.revision WHERE lg_team_preferences.revision=?`)
    .bind(workspace,key,JSON.stringify(p.pins),p.language,p.layout,p.revision+1,now(),...fence.values,
      p.revision,workspace,key,p.revision,p.revision).run();
  if(!result.meta.changes)throw conflict();
  return {...p,revision:p.revision+1};
}

export async function personalSources(t:Team){
  const {actor,db}=t;
  if(!actor.membershipId||(actor.appRole!=='affiliate'&&actor.appRole!=='buying_head'))return false;
  const scope=buyerSources({workspaceId:t.workspace,appRole:actor.appRole,membershipId:actor.membershipId,
    projectIds:actor.projectIds,channel:null,fence:t.fence});
  return !!await db.prepare(`SELECT 1 FROM (${scope.sql}) LIMIT 1`).bind(...scope.values).first();
}

export async function advertisingChannels(t:Team){
  if(!t.buyer)return [];
  if(t.full)return buyerChannels.map(c=>c.id);
  const rows=await t.db.prepare('SELECT channel_id AS id FROM lg_buyer_channel_members WHERE workspace_id=? AND member_id=?')
    .bind(t.workspace,t.key).all<{id:string}>();
  return buyerChannels.filter(c=>rows.results.some(row=>row.id===c.id)).map(c=>c.id);
}

// The finder returns titles and record IDs only. Tasks use the planner scope
// and campaigns re-use the exact same source grants as the tracker.
export async function findRecords(req:Request,t:Team){
  const {query}=await input(req,z.object({query:line(100)}).strict());
  const {actor,db,workspace}=t;
  const {nodes}=await planningCatalog(db,actor);
  const visible=t.full||actor.appRole==='admin'?{sql:'1',args:[]}:personalPlanningScope(actor);
  const taskSearch=deskSearch(['e.title','e.id'],query);
  const match=deskSearch(['c.name','c.id'],query);
  const campaigns=async(channel:string)=>{
    const u=new URL(req.url);
    u.search=channel?'?channel='+channel:'';
    const scope=buyerCampaignScope(await resolveBuyerCabinet(new Request(u),db,actor));
    const results=await db.prepare(`SELECT c.id,c.name FROM lg_garage_campaigns c
      WHERE ${scope.sql} AND ${match.sql} ORDER BY c.name,c.id LIMIT 6`)
      .bind(...scope.values,...match.values).all<{id:string;name:string}>();
    return results.results.map(r=>({...r,channel}));
  };
  const scopes=await advertisingChannels(t);
  const [tasks,ads]=await Promise.all([
    db.prepare(`SELECT e.id,e.title,e.end_date AS day,e.status FROM lg_core_plan_entries e
      WHERE e.workspace_id=? AND e.node_id IN (SELECT value FROM json_each(?)) AND e.kind='task'
      AND ${visible.sql} AND ${taskSearch.sql} ORDER BY e.status='done',e.end_date DESC,e.id LIMIT 8`)
      .bind(workspace,JSON.stringify(nodes.map(n=>n.id)),...visible.args,...taskSearch.values)
      .all<{id:string;title:string;day:string;status:string}>(),
    Promise.all([...scopes,...(t.buyer&&!t.full?['']:[])].map(campaigns)),
  ]);
  if(!t.full&&scopes.join()!==(await advertisingChannels(t)).join())throw conflict();
  return {tasks:tasks.results,campaigns:ads.flat().slice(0,10)};
}
