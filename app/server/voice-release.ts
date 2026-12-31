import {RequestDenied} from './identity.ts'

export const releasePath='/api/internal/voice-release'
const publicKey='h9aV3ZTqmD8pLLQlxMPo9rqfs65lSw6UzNydB0KrIDw='
export const outboundOpen="NOT EXISTS (SELECT 1 FROM lg_voice_release WHERE id=1 AND until>unixepoch())"
export async function paused(db:D1Database){
  return !!await db.prepare("SELECT 1 FROM lg_voice_release WHERE id=1 AND until>unixepoch()").first()
}
export async function requireOpen(db:D1Database){
  if(await paused(db))throw new RequestDenied(409,'voice_release','CRM update in progress. Outbound calls will resume shortly.')
}

// Separate from the read-only diagnostics key. No arbitrary duration or workspace input.
export async function releaseGate(req:Request,db:D1Database,key=publicKey){
  const u=new URL(req.url),sig=req.headers.get('X-Release-Signature')??''
  const m=/^\?action=(lock|unlock)&owner=([a-f0-9]{32})&stamp=(\d{13})$/.exec(u.search)
  const deny=()=>new Response(null,{status:404})
  if(req.method!=='POST'||u.origin!=='https://workspace.invalid'||u.pathname!==releasePath||!m||
    !/^[a-f0-9]{128}$/.test(sig)||Math.abs(Date.now()-Number(m[3]))>15000)return deny()
  const verifier=await crypto.subtle.importKey('raw',Uint8Array.from(atob(key),c=>c.charCodeAt(0)),'Ed25519',false,['verify'])
  if(!await crypto.subtle.verify('Ed25519',verifier,Uint8Array.from(sig.match(/../g)!,x=>parseInt(x,16)),
    new TextEncoder().encode('POST '+req.url)))return deny()
  const [,action,owner,stamp]=m
  const row=action==='lock'?await db.prepare(`INSERT INTO lg_voice_release(id,owner,until,stamp)
    VALUES(1,?,unixepoch()+150,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,until=excluded.until,stamp=excluded.stamp
    WHERE stamp<excluded.stamp AND until<=unixepoch() AND owner<>excluded.owner RETURNING until`)
    .bind(owner,Number(stamp)).first():await db.prepare(`UPDATE lg_voice_release SET until=0,stamp=?
    WHERE id=1 AND owner=? AND stamp<? RETURNING until`).bind(Number(stamp),owner,Number(stamp)).first()
  return Response.json(row??{error:'conflict'},{status:row?200:409,headers:{'Cache-Control':'no-store'}})
}
