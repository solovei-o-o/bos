import type {ResolvedSiteActor} from './accounts.ts';

export const workspace='leadgen-sites-v1';
export const projects=['00000000-0000-4000-8000-5783cbb445c4','00000000-0000-4000-8000-97acf235353a'];
const recipient='00000000-0000-4000-8000-68215698d875';

// Controls this single read-only historical ledger. The live channel
// membership fence must also be checked when serving the request.
export function historyEligible(actor:ResolvedSiteActor){
  return actor.workspaceId===workspace && ((actor.role==='admin'&&actor.appRole==='owner') ||
    (actor.membershipId===recipient&&actor.appRole==='affiliate'&&projects.every(p=>actor.projectIds.includes(p))));
}
