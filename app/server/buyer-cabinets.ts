import {fullWorkspace} from '../lib/team-roles.ts';
import { membershipFence, type ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';

import { buyerChannels, buyerMembership, buyingForbidden as forbidden, isBuyerChannel, type BuyerChannel } from './buyer-channels.ts';

type BuyerRole = 'affiliate' | 'buying_head';

export async function listBuyerCabinets(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  if (!fullWorkspace(actor)) throw forbidden();
  if (request.method !== 'GET') return new Response(null, {status:405, headers:{...privateHeaders, Allow:'GET'}});
  await actor.validate(db);
  const {results: buyers} = await db.prepare(`SELECT id,name FROM lg_members
    WHERE workspace_id=? AND ${buyerMembership} ORDER BY name COLLATE NOCASE,id`)
    .bind(actor.workspaceId).all<{id:string;name:string}>();
  await actor.validate(db);
  return Response.json({buyers}, {headers:privateHeaders});
}

// The selected membership determines whose data is shown. Authorization and mutation auditing
// continue to use the signed-in actor. The write fence rechecks the buyer's grant in the transaction.
export async function resolveBuyerCabinet(request: Request, db: D1Database, actor: ResolvedSiteActor) {
  const params = new URL(request.url).searchParams;
  const ids = params.getAll('buyerId');
  const channels = params.getAll('channel');
  if(channels.length>1 || (channels.length && (!isBuyerChannel(channels[0]) || ids.length))) {
    throw new RequestDenied(400,'buying_selection','Select one valid source cabinet.');
  }
  if (ids.length>1 || (ids.length===1 && (!ids[0] || ids[0].length>160))) {
    throw new RequestDenied(400, 'buying_selection', 'Select a valid buyer cabinet.');
  }
  await actor.validate(db);
  const fence = membershipFence(actor);
  if (channels.length) {
    const channel=channels[0] as BuyerChannel;
    const owner=fullWorkspace(actor);
    const memberId=actor.membershipId;
    if(!owner && ((!memberId || !['affiliate','buying_head'].includes(actor.appRole)))) throw forbidden();
    const channelFence=owner ? fence : {
      sql:fence.sql+' AND EXISTS(SELECT 1 FROM lg_buyer_channel_members grant_row WHERE grant_row.workspace_id=? AND grant_row.channel_id=? AND grant_row.member_id=?)',
      values:[...fence.values,actor.workspaceId,channel,memberId!],
    };
    if(!owner && !await db.prepare('SELECT 1 WHERE '+channelFence.sql).bind(...channelFence.values).first()) throw forbidden();
    const projectIds=owner ? (await db.prepare('SELECT DISTINCT project_id AS id FROM lg_buyer_channel_sources WHERE workspace_id=? AND channel_id=?')
      .bind(actor.workspaceId,channel).all<{id:string}>()).results.map(p=>p.id) : actor.projectIds;
    return {workspaceId:actor.workspaceId,appRole:owner?'owner' as const:actor.appRole,membershipId:memberId??'@owner',projectIds,
      channel,fence:channelFence};
  }
  if (!fullWorkspace(actor)) {
    if ((actor.appRole !== 'affiliate' && actor.appRole !== 'buying_head') || !actor.membershipId ||
        (ids.length && ids[0] !== actor.membershipId)) throw forbidden();
    return {workspaceId:actor.workspaceId, appRole:actor.appRole, membershipId:actor.membershipId,
      projectIds:actor.projectIds, channel:null, fence};
  }
  if (!ids.length) throw new RequestDenied(400, 'buying_selection', 'Select a buyer cabinet.');
  const member = await db.prepare(`SELECT id,app_role AS appRole,project_ids_json AS projects,revision FROM lg_members
    WHERE workspace_id=? AND id=? AND ${buyerMembership}`).bind(actor.workspaceId, ids[0])
    .first<{id:string;appRole:BuyerRole;projects:string;revision:number}>();
  if (!member) throw new RequestDenied(404, 'buying_cabinet_missing', 'Buyer cabinet unavailable.');
  const grants:unknown=JSON.parse(member.projects);
  return {workspaceId:actor.workspaceId, appRole:member.appRole, membershipId:member.id,
    channel:null, projectIds:Array.isArray(grants)?grants.filter((id): id is string=>typeof id==='string'):[],
    fence:{sql:`${fence.sql} AND EXISTS (SELECT 1 FROM lg_members target_member
      WHERE target_member.workspace_id=? AND target_member.id=? AND target_member.app_role=?
        AND target_member.status='active' AND target_member.revision=?)`,
      values:[...fence.values, actor.workspaceId, member.id, member.appRole, member.revision]}};
}


export type BuyerCabinet = Awaited<ReturnType<typeof resolveBuyerCabinet>>;
export const cabinetKey = (buyer: BuyerCabinet) => buyer.channel ? 'channel:' + buyer.channel : 'member:' + buyer.membershipId;

// Both the report and campaign editor use the same immutable CRM source and project grants.
export function buyerSources(buyer:BuyerCabinet) {
  const join=buyer.channel ? 'JOIN lg_buyer_channel_sources b ON b.workspace_id=s.workspace_id AND b.project_id=s.project_id AND b.source_id=s.id' :
    'JOIN lg_ops_partners b ON b.workspace_id=s.workspace_id AND b.project_id=s.project_id AND b.source_id=s.id AND b.team_id=s.team_id';
  const selection=buyer.channel?'b.channel_id=?':`b.affiliate_member_id=? AND NOT EXISTS (
    SELECT 1 FROM lg_buyer_channel_sources assigned_source WHERE assigned_source.workspace_id=s.workspace_id AND assigned_source.source_id=s.id)`;
  const selected=buyer.channel??buyer.membershipId;
  const channel=buyer.channel ? buyerChannels.find(c=>c.id===buyer.channel)!.name : null;
  return {sql:`SELECT s.workspace_id AS workspaceId,s.id,s.name,s.project_id AS projectId,s.team_id AS teamId,
    p.name AS project,COALESCE(?,t.name) AS channel,(s.active=1 AND t.active=1 AND p.active=1) AS active
    FROM lg_sources s JOIN lg_teams t ON t.id=s.team_id AND t.workspace_id=s.workspace_id
    JOIN lg_projects p ON p.id=s.project_id AND p.workspace_id=s.workspace_id ${join}
    WHERE s.workspace_id=? AND ${selection} AND s.project_id IN (SELECT value FROM json_each(?)) AND ${buyer.fence.sql}`,
    values:[channel,buyer.workspaceId,selected,JSON.stringify(buyer.projectIds),...buyer.fence.values]};
}

// Attribution is read-only. Campaign editing, spend, and intake still require their original source grants.
export function buyerReportScope(buyer:BuyerCabinet) {
  return buyerReportScopeFromSources(buyerSources(buyer),buyer.channel==='meta',buyer);
}

export function buyerReportScopeFromSources(sources:ReturnType<typeof buyerSources>,includeMeta:boolean,
  _viewer:Pick<BuyerCabinet,'workspaceId'|'membershipId'|'appRole'> | ResolvedSiteActor) {
  // Additional mappings are explicit configuration of this company.
  const legacy=includeMeta ? `, mapped_meta AS (
    SELECT a.workspaceId,a.projectId,a.id AS reportSourceId,s.id AS sourceId,s.team_id AS teamId,r.form_id AS formId,r.subid
    FROM authorized a JOIN lg_buyer_report_sources r
      ON r.workspace_id=a.workspaceId AND r.project_id=a.projectId AND r.channel_id='meta'
    JOIN lg_sources s ON s.workspace_id=r.workspace_id AND s.project_id=r.project_id AND s.id=r.source_id
    WHERE EXISTS (SELECT 1 FROM lg_buyer_channel_sources channel
      WHERE channel.workspace_id=a.workspaceId AND channel.project_id=a.projectId AND channel.source_id=a.id AND channel.channel_id='meta')
      AND NOT EXISTS (SELECT 1 FROM lg_buyer_channel_sources assigned
        WHERE assigned.workspace_id=r.workspace_id AND assigned.source_id=r.source_id))` : '';
  return {sql:`WITH authorized AS (SELECT DISTINCT * FROM (${sources.sql}))${legacy},
    report_sources AS (
      SELECT workspaceId,projectId,id AS reportSourceId,id AS sourceId,teamId,NULL AS formId,NULL AS subid FROM authorized
      ${includeMeta?'UNION ALL SELECT * FROM mapped_meta':''}),
    attributed_leads AS (
      SELECT l.*,r.reportSourceId FROM report_sources r JOIN lg_leads l
        ON l.workspace_id=r.workspaceId AND l.project_id=r.projectId AND l.team_id=r.teamId AND l.source_id=r.sourceId
        AND (r.formId IS NULL OR (l.is_test=0 AND l.facebook_form_id=r.formId AND l.subid=r.subid
          AND l.external_id GLOB 'fb-[0-9]*' AND substr(l.external_id,4) NOT GLOB '*[^0-9]*')))`,
    values:sources.values};
}

export function buyerCampaignScope(buyer:BuyerCabinet) {
  const sources=buyerSources(buyer);
  return {sql:`c.workspace_id=? AND ${buyer.channel?'1=1':'c.buyer_member_id=?'}
    AND c.source_id IN (SELECT id FROM (${sources.sql}))`,
    values:[buyer.workspaceId,...(buyer.channel?[]:[buyer.membershipId]),...sources.values]};
}
