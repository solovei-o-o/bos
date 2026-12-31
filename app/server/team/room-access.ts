import {departments,isSpace,type Department,type Room} from '../../lib/team.ts'
import {canPost,type Space} from '../../lib/messenger.ts'
import {forbidden,type Team} from './access.ts'

type Policy={full:boolean;department:Department;spaces?:ReadonlyMap<string,Space>}
// Private groups never inherit department or workspace rights. Named
// participants can read their group's topics. Revocation applies to all tabs.
export function visibleRooms(t:Policy):Room[]{
  return ['general',t.department,...(t.full?departments.filter(d=>d!==t.department):[]),
    ...Array.from(t.spaces?.values()??[],s=>s.id)]
}
type Audience=Pick<Team,'workspace'|'key'|'owner'>&{
  actor:Pick<Team['actor'],'membershipRevision'|'userId'|'ownerMailboxKey'>
}
export const participantKey=(t:Audience)=>t.owner?t.actor.ownerMailboxKey!:t.actor.userId
export async function memberSpaces(db:D1Database,t:Audience){
  const results=await db.prepare(`WITH roster AS (
    SELECT p.channel,p.role FROM lg_chat_participants p
    WHERE p.workspace_id=? AND p.member_id=? AND p.grant_rev=? AND p.principal=?
  ), mine AS (
    SELECT s.*,r.role FROM roster r JOIN lg_chat_spaces s ON s.workspace_id=? AND s.channel=r.channel
      AND s.closed_at IS NULL
  ), sizes AS (
    SELECT p.channel,count(*) AS n FROM lg_chat_participants p JOIN mine h ON h.channel=p.channel
      AND h.workspace_id=p.workspace_id
      LEFT JOIN lg_members m ON m.workspace_id=p.workspace_id AND m.id=p.member_id
    WHERE p.member_id='@owner' OR (m.user_id=p.principal AND m.revision=p.grant_rev AND m.status='active')
    GROUP BY p.channel
  ) SELECT s.channel AS id,s.parent_channel AS parent,s.kind,s.title,s.description,h.role,
    CASE WHEN h.writers='admins' THEN h.writers ELSE s.writers END writers,s.accent,s.revision,c.n AS count
    FROM mine h JOIN sizes c ON c.channel=h.channel JOIN lg_chat_spaces s
      ON s.workspace_id=h.workspace_id AND coalesce(s.parent_channel,s.channel)=h.channel AND s.closed_at IS NULL
    ORDER BY s.created_at,s.channel`)
    .bind(t.workspace,t.key,t.actor.membershipRevision??0,participantKey(t),t.workspace).all<Space>()
  return new Map<string,Space>(results.results.map(r=>[r.id,r]))
}
export async function loadSpaces(t:Team,changing=false){
  const rows=await memberSpaces(t.db,t)
  for(const [id,space] of rows)t.spaces.set(id,space)
  if(!changing&&rows.size){
    // On a removal, demotion or closure in the middle of a read, discard
    // the response (including any search, attachment or draft metadata).
    t.endChecks.add(async()=>{
      const latest=await memberSpaces(t.db,t)
      for(const [id,s] of rows)if(latest.get(id)?.revision!==s.revision||latest.get(id)?.role!==s.role)throw forbidden()
    })
  }
}
export function requireRoom(t:Team,id:Room,write=false){
  if(!visibleRooms(t).includes(id)||write&&!canPost(t.spaces.get(id)))throw forbidden()
}
// Checked in the same statement that writes a message, not only at request
// entry. Every roster change increments the parent revision atomically.
export function roomFence(t:Team,id:Room){
  if(!isSpace(id))return {sql:'1',values:[]}
  const space=t.spaces.get(id)
  if(!space)throw forbidden()
  const parent=space.parent?t.spaces.get(space.parent):space
  if(!parent)throw forbidden()
  return {sql:`EXISTS(SELECT 1 FROM lg_chat_spaces a JOIN lg_chat_spaces b ON b.workspace_id=a.workspace_id
    AND b.channel=coalesce(a.parent_channel,a.channel)
    JOIN lg_chat_participants g ON g.workspace_id=b.workspace_id AND g.channel=b.channel
    WHERE a.workspace_id=? AND a.channel=? AND a.revision=? AND a.closed_at IS NULL AND b.closed_at IS NULL
    AND b.revision=? AND g.member_id=? AND g.grant_rev=? AND g.principal=? AND g.role=?)`,
    values:[t.workspace,id,space.revision,parent.revision,t.key,t.actor.membershipRevision??0,participantKey(t),space.role]}
}
