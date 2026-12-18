import type {ResolvedSiteActor} from './accounts.ts';

export type AnswerAvailability={state:'online'|'offline'|'starting';lastSeenAt:string|null};

// Healthy means one recent successful poll or delivery. Three claims may take 210s each.
const offlineAfterMs=12*60_000;
export async function recordAnswerRunnerHeartbeat(db:D1Database,workspace:string){
  const now=Date.now();
  await db.prepare(`INSERT INTO lg_aios_runner_heartbeat(workspace_id,last_seen_at) VALUES(?,?)
    ON CONFLICT(workspace_id) DO UPDATE SET last_seen_at=excluded.last_seen_at
    WHERE lg_aios_runner_heartbeat.last_seen_at<=?`)
    .bind(workspace,new Date(now).toISOString(),new Date(now-60_000).toISOString()).run();
}
export async function readAnswerAvailability(db:D1Database,actor:ResolvedSiteActor):Promise<AnswerAvailability>{
  await actor.validate(db);
  const lastSeenAt=await db.prepare('SELECT last_seen_at FROM lg_aios_runner_heartbeat WHERE workspace_id=?')
    .bind(actor.workspaceId).first<string>('last_seen_at');
  await actor.validate(db);
  if(!lastSeenAt)return {state:'starting',lastSeenAt:null};
  return {state:Date.now()-Date.parse(lastSeenAt)<=offlineAfterMs?'online':'offline',lastSeenAt};
}
