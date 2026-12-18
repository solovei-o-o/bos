import type {ResolvedSiteActor} from './accounts.ts';

// Optional, reviewed imports of a closed book. A new installation has none.
// Keep ledger IDs on the server. No identity or project comes from the URL.
// A matching live channel membership is required again at request time.
type ClosedBook={
  workspace:string;recipient:string;projects:[string,string];cabinet:string;
  wallet:string;topup:string;capturedAt:string;firstSource:string;secondSource:string;
  firstEntries:[string,string];secondEntry:string;
};
const archived:readonly ClosedBook[]=[];

export function historyEligible(actor:ResolvedSiteActor){
  return archived.find(({workspace,recipient,projects})=>
    actor.workspaceId===workspace && ((actor.role==='admin'&&actor.appRole==='owner') ||
    (actor.membershipId===recipient&&actor.appRole==='affiliate'&&projects.every(p=>actor.projectIds.includes(p)))));
}
