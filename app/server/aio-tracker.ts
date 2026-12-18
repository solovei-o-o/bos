import { aioSections as sections } from '../lib/aio-tracker.ts';
import type { ResolvedSiteActor } from './accounts.ts';
import { privateHeaders, RequestDenied } from './identity.ts';


// This assignment opens the buyer module. AIO authenticates the visitor and
// enforces its own tenant, object and role permissions inside the module.
export function canOpenAioTracker(actor: ResolvedSiteActor, assignedPrincipal?: string) {
  if (!assignedPrincipal) return false;
  if (actor.appRole === 'owner') {
    return assignedPrincipal === actor.workspaceId + '/owner/' + actor.userId;
  }
  return (actor.appRole === 'affiliate' || actor.appRole === 'buying_head') && !!actor.membershipId &&
    assignedPrincipal === actor.workspaceId + '/member/' + actor.membershipId;
}

export async function readAioTracker(request: Request, db: D1Database, actor: ResolvedSiteActor, assignedPrincipal?: string) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: 'GET' } });
  await actor.validate(db);
  if (!canOpenAioTracker(actor, assignedPrincipal)) {
    throw new RequestDenied(403, 'tracker_membership_required', 'This buying workspace has no AIO Tracker access.');
  }
  return Response.json({ sections }, { headers: privateHeaders });
}
