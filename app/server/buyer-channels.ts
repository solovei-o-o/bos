import {fullWorkspace} from '../lib/team-roles.ts';
import {historyEligible} from './buyer-history-access.ts';
import { consolidateMetaBuyerAsOwner, metaConsolidationAction, pendingMetaConsolidationBuyer } from './meta-buyer-consolidation.ts';
import { canOpenAioTracker } from './aio-tracker.ts';
import { z } from 'zod';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

export const buyerChannels = [
  {id:'meta', name:'Meta Ads'},
  {id:'google', name:'Google Ads'},
  {id:'chatgpt', name:'ChatGPT Ads'},
  {id:'tiktok', name:'TikTok Ads'},
] as const;
export type BuyerChannel = typeof buyerChannels[number]['id'];
export const buyerMembership = "status='active' AND app_role IN ('affiliate','buying_head')";
export const buyingForbidden = () => new RequestDenied(403, 'buying_forbidden', 'This buyer cabinet is outside your access.');
const channelPath = '/api/leadgen/buying/channels';
const method = (allowed:string) => new Response(null,{status:405,headers:{...privateHeaders,Allow:allowed}});
const json = (value:unknown) => Response.json(value,{headers:privateHeaders});
export function isBuyerChannel(id:string): id is BuyerChannel {
  return buyerChannels.some(channel => channel.id===id);
}

const pageSource = `FROM lg_core_pages page
  JOIN lg_projects p ON p.workspace_id=page.workspace_id AND p.id=page.project_id AND p.active=1
  JOIN lg_sources base ON base.workspace_id=p.workspace_id AND base.project_id=p.id
    AND base.id=json_extract(page.live,'$.sourceId') AND base.active=1
  JOIN lg_teams t ON t.workspace_id=p.workspace_id AND t.id=base.team_id AND t.active=1
  WHERE page.workspace_id=? AND page.live IS NOT NULL AND page.slug IN ('garage-door-service','adu-consultation')`;

// Copy the actual published form's delivery team and qualification rules. The unique project/channel
// constraint and transaction keep concurrent owner sessions from creating duplicate sources.
async function provision(db:D1Database, actor:ResolvedSiteActor) {
  const fence=membershipFence(actor);
  const pages=await db.prepare(`SELECT page.id AS page,p.id AS project ${pageSource} AND ${fence.sql} ORDER BY page.slug`)
    .bind(actor.workspaceId,...fence.values).all<{page:string;project:string}>();
  const at=new Date().toISOString();
  const statements:D1PreparedStatement[]=[db.prepare(`INSERT INTO lg_garage_domains(hostname,workspace_id)
    SELECT 'workspace.invalid',? WHERE EXISTS(SELECT 1 ${pageSource} AND page.slug='adu-consultation' AND ${fence.sql})
    ON CONFLICT(hostname) DO NOTHING`).bind(actor.workspaceId,actor.workspaceId,...fence.values)];
  for(const row of pages.results) for(const channel of buyerChannels) {
    const id=crypto.randomUUID();
    statements.push(db.prepare(`INSERT INTO lg_sources
      (id,workspace_id,project_id,team_id,name,mode,zip_codes_json,active,created_at,updated_at)
      SELECT ?,p.workspace_id,p.id,base.team_id,p.name||' · '||?,base.mode,base.zip_codes_json,1,?,?
      ${pageSource} AND page.id=? AND p.id=? AND ${fence.sql}
      AND NOT EXISTS (SELECT 1 FROM lg_buyer_channel_sources existing WHERE existing.workspace_id=p.workspace_id
        AND existing.project_id=p.id AND existing.channel_id=?)`)
      .bind(id,channel.name,at,at,actor.workspaceId,row.page,row.project,...fence.values,channel.id));
    statements.push(db.prepare(`INSERT INTO lg_buyer_channel_sources(workspace_id,project_id,channel_id,source_id)
      SELECT workspace_id,project_id,?,id FROM lg_sources WHERE workspace_id=? AND id=? AND changes()=1`)
      .bind(channel.id,actor.workspaceId,id));
  }
  if(statements.length) await db.batch(statements);
  await actor.validate(db);
  const sources=await db.prepare(`SELECT channel_id AS channelId,project_id AS projectId,source_id AS sourceId
    FROM lg_buyer_channel_sources WHERE workspace_id=? AND ${fence.sql} ORDER BY channel_id,project_id`)
    .bind(actor.workspaceId,...fence.values).all();
  return json({sources:sources.results});
}

export async function handleBuyerChannels(request:Request, db:D1Database, actor:ResolvedSiteActor, aioPrincipal?:string) {
  const path=new URL(request.url).pathname;
  const owner=fullWorkspace(actor);
  if (!owner && ((!['affiliate','buying_head'].includes(actor.appRole)) || !actor.membershipId)) throw buyingForbidden();
  await actor.validate(db);
  const fence=membershipFence(actor);
  if(path===channelPath) {
    if(request.method!=='GET') return method('GET');
    const tracker = canOpenAioTracker(actor, aioPrincipal) ? { tracker: true } : {};
    const assigned=await db.prepare(`SELECT channel_id AS channel,member_id AS member FROM lg_buyer_channel_members
      WHERE workspace_id=? AND (?=1 OR member_id=?) AND ${fence.sql} ORDER BY channel_id`)
      .bind(actor.workspaceId,Number(owner),actor.membershipId??'',...fence.values).all<{channel:string;member:string}>();
    const channels=buyerChannels.filter(c=>owner || assigned.results.some(a=>a.channel===c.id));
    const history=channels.some(c=>c.id==='meta')&&historyEligible(actor)?{history:true}:{};
    if(!owner) {
      const selected=channels.length===1 && actor.appRole==='affiliate' ? channels[0].id : null;
      const preferred=selected && await db.prepare(`SELECT channel_id FROM lg_buyer_cabinet_preferences p
        WHERE p.workspace_id=? AND p.member_id=? AND p.channel_id=?
          AND NOT EXISTS (SELECT 1 FROM lg_ops_partners own WHERE own.workspace_id=p.workspace_id
            AND own.affiliate_member_id=p.member_id AND NOT EXISTS (SELECT 1 FROM lg_buyer_channel_sources shared
              WHERE shared.workspace_id=own.workspace_id AND shared.source_id=own.source_id))
          AND ${fence.sql}`).bind(actor.workspaceId,actor.membershipId!,selected,...fence.values).first();
      await actor.validate(db);
      return json({channels,...history,...tracker,...(preferred ? {preferredChannel:selected} : {})});
    }
    const members=await db.prepare(`SELECT id,name FROM lg_members WHERE workspace_id=? AND ${buyerMembership} AND ${fence.sql}
      ORDER BY name COLLATE NOCASE,id`).bind(actor.workspaceId,...fence.values).all<{id:string;name:string}>();
    await actor.validate(db);
    return json({channels,...history,...tracker,consolidationBuyerId:pendingMetaConsolidationBuyer(members.results.map(member=>member.id)),buyers:members.results.map(member=>({...member,channels:assigned.results
      .filter(grant=>grant.member===member.id).map(grant=>grant.channel)}))});
  }
  if(!owner) throw buyingForbidden();
  if(path===channelPath+'/provision') return request.method==='POST' ? provision(db,actor) : method('POST');
  const route=path.slice(channelPath.length).match(/^\/(meta|google|chatgpt|tiktok)\/members\/([^/]{1,500})$/);
  if(!route) throw new RequestDenied(404,'buying_channel_missing','Buyer channel unavailable.');
  if(request.method!=='PUT') return method('PUT');
  let member:string;
  try { member=decodeURIComponent(route[2]); } catch { throw buyingForbidden(); }
  const body:unknown=await request.json().catch(()=>null);
  if (actor.appRole==='owner' && z.object({action:z.literal(metaConsolidationAction)}).strict().safeParse(body).success) {
    return json({status:await consolidateMetaBuyerAsOwner(db,{actor,request},route[1],member)});
  }
  const input=z.object({assigned:z.boolean()}).strict().safeParse(body);
  if(!member || member.length>160 || !input.success) {
    throw new RequestDenied(400,'buying_assignment_input','Select a valid buyer and assignment.');
  }
  const {assigned}=input.data;
  const channel=route[1];
  const valid=`EXISTS(SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND ${buyerMembership}) AND ${fence.sql}`;
  const args=[actor.workspaceId,member,...fence.values];
  const change=assigned ? db.prepare(`INSERT INTO lg_buyer_channel_members(workspace_id,channel_id,member_id)
    SELECT ?,?,? WHERE ${valid} ON CONFLICT DO NOTHING`) :
    db.prepare(`DELETE FROM lg_buyer_channel_members WHERE workspace_id=? AND channel_id=? AND member_id=? AND ${valid}`);
  const results=await db.batch([
    change.bind(actor.workspaceId,channel,member,...args),
    db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),actor.workspaceId,actor.userId,
      assigned?'buyer_channel.assign':'buyer_channel.remove',member,JSON.stringify({channel}),new Date().toISOString()),
    db.prepare(`SELECT 1 AS ok WHERE ${valid}`).bind(...args),
  ]);
  if(!results[2].results.length) throw new RequestDenied(404,'buying_cabinet_missing','Buyer cabinet unavailable.');
  return json({channel,memberId:member,assigned});
}
