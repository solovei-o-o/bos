import {resolveSiteActor} from '../server/accounts.ts';
import {outcomeForStatus,recordOutcome} from './service.ts';
import type {Workflow} from './model.ts';

const paths = new Map<string,Workflow>([
  ['/api/core/planning','planning'], ['/api/core/goals','goals'], ['/api/core/handoffs','handoffs'],
]);
export function isMeasuredWrite(request:Request) {
  return request.method === 'POST' && paths.has(new URL(request.url).pathname);
}
export async function observeWorkflow(request:Request,env:Cloudflare.Env,status:number) {
  if (!env.DB || !isMeasuredWrite(request)) return;
  const outcome = outcomeForStatus(status);
  if (!outcome) return;
  const actor = await resolveSiteActor(request,env);
  await recordOutcome(env.DB,actor,paths.get(new URL(request.url).pathname)!,outcome);
}
