import {membershipFence,type ResolvedSiteActor} from './accounts.ts';

/** Current internal community access to the project row aliased p. Evaluate inside each protected statement. */
export function communityProjectScope(a:ResolvedSiteActor){
  const member=membershipFence(a);
  if(['owner','admin','tech','finance'].includes(a.appRole))return member;
  if(a.appRole==='affiliate'||!a.membershipId)return {sql:'0',values:[]};
  return {
    sql:member.sql+` AND EXISTS(SELECT 1 FROM lg_members current_member,json_each(current_member.project_ids_json) grant_id
      WHERE current_member.workspace_id=p.workspace_id AND current_member.id=? AND grant_id.value=p.id)`,
    values:[...member.values,a.membershipId],
  };
}
