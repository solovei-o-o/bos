import type { RecordingVisibility } from '../lib/recording-visibility.ts'
import {membershipFence,type ResolvedSiteActor as Actor} from './accounts.ts'
import {buyerReportScope} from './buyer-cabinets.ts'
import {buyerChannels,buyerMembership,type BuyerChannel} from './buyer-channels.ts'
import {RequestDenied} from './identity.ts'
import {leadScope} from './leadgen.ts'

const unavailable=()=>new RequestDenied(404,'buyer_check_unavailable','Select an available buyer and lead.')

// Answer one reachability question without issuing a playback ticket, impersonating
// the selected member, listing anyone's full grants or contacting either carrier.
export async function recordingVisibility(db:D1Database,actor:Actor,leadId:string,buyerId?:string):Promise<RecordingVisibility>{
  if(actor.role!=='admin'||!['admin','owner'].includes(actor.appRole))throw unavailable()
  await actor.validate(db)
  const scope=leadScope(actor,'l'),fence=membershipFence(actor),w=actor.workspaceId
  // Same staff boundary as sign-in settings. Only an owner may inspect a buying head.
  const roster=actor.appRole==='owner'?buyerMembership:"status='active' AND app_role='affiliate'"
  const subject=`FROM (SELECT id,name,app_role,workspace_id,project_ids_json FROM lg_members WHERE ${roster}) m
    JOIN lg_leads l ON l.workspace_id=m.workspace_id
    WHERE l.id=? AND l.workspace_id=? AND ${scope.sql} AND ${fence.sql}`
  const args=[leadId,w,...scope.args,...fence.values]
  if(!buyerId){
    const buyers=await db.prepare(`SELECT m.id,m.name ${subject} ORDER BY m.name COLLATE NOCASE,m.id`)
      .bind(...args).all<{id:string;name:string}>()
    await actor.validate(db)
    return {buyers:buyers.results}
  }
  const selected=await db.prepare(`SELECT l.project_id project,m.app_role role ${subject} AND m.id=?`)
    .bind(...args,buyerId).first<{project:string;role:'affiliate'|'buying_head'}>()
  if(!selected)throw unavailable()

  // Reuse the very same source/team/legacy-form predicates as the real list and audio
  // routes. The outer statement checks current membership, desk, channel and lead
  // together. No data from a different lead or another buyer can leave the query.
  const cases=([null,...buyerChannels.map(c=>c.id)] as (BuyerChannel|null)[]).map(channel=>{
    const permission=channel?{
      sql:`EXISTS(SELECT 1 FROM lg_buyer_channel_members access
        WHERE access.workspace_id=? AND access.channel_id=? AND access.member_id=?)`,
      values:[w,channel,buyerId]
    }:fence
    const scope=buyerReportScope({workspaceId:w,appRole:selected.role,membershipId:buyerId,
      projectIds:[selected.project],channel,fence:permission})
    return {sql:`WHEN EXISTS (${scope.sql} SELECT 1 FROM authorized a JOIN attributed_leads candidate
        ON candidate.workspace_id=a.workspaceId AND candidate.reportSourceId=a.id AND candidate.project_id=a.projectId
        WHERE candidate.id=l.id AND candidate.is_test=0) THEN ?`,args:[...scope.values,channel??'personal']}
  })
  const access=await db.prepare(`SELECT CASE
      WHEN l.is_test=1 THEN 'test'
      WHEN NOT EXISTS (SELECT 1 FROM json_each(m.project_ids_json) WHERE type='text' AND value=l.project_id) THEN 'desk'
      ${cases.map(c=>c.sql).join('\n')}
      ELSE 'source' END AS result
    ${subject} AND m.id=? AND m.app_role=? AND l.project_id=?`)
    .bind(...cases.flatMap(c=>c.args),...args,buyerId,selected.role,selected.project)
    .first<{result:'test'|'desk'|'source'|'personal'|BuyerChannel}>()
  await actor.validate(db)
  if(!access)throw unavailable()
  return {result:access.result}
}
