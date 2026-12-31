import type {ResolvedSiteActor} from '../accounts.ts'
import {allowCache,entryLimit,firstLoad,validator} from '../../lib/cache-policy.ts'
import {privateHeaders} from '../identity.ts'
import {forbidden,json,type Team,type TeamEnv} from './access.ts'
import {hasKey,authenticate} from './sealed.ts'
import {cookieValue,sha,teamCookie} from './session.ts'

function name(req:Request,t:Team,purpose:string){
  const token=cookieValue(req,teamCookie)
  if(!token||t.actor.mobileGrant)return null
  return [purpose,new URL(req.url).origin,t.workspace,t.key,t.actor.userId,
    String(t.actor.membershipRevision??0),String(t.revision),sha(token)]
}
// Only an authenticated page in the current session can unseal its drafts.
// The returned material is a key for that one purpose, not a session secret.
export async function resume(req:Request,t:Team,env:TeamEnv){
  const scope=name(req,t,'local-call/1')
  if(!scope||req.method!=='POST'||new URL(req.url).search||!hasKey(env))throw forbidden()
  await t.validate()
  const key=authenticate(env,scope,'call-desk').slice(0,64)
  return json({key})
}
// Device preferences outlive a login. Use a distinct key per active actor,
// installation, origin and seat. Never return it when mirroring record data.
export function deviceSecret(request:Request,a:ResolvedSiteActor,env:TeamEnv){
  const url=new URL(request.url)
  if(url.pathname!=='/api/leadgen/session'||url.search!=='?device=1'||!hasKey(env)||a.mobileGrant)return
  return authenticate(env,['device-ui/1',url.origin,a.workspaceId,a.tenantId,a.membershipId??'owner',a.userId],
    a.ownerMailboxKey??'member').slice(0,64)
}
export function revalidated(req:Request,t:Team,env:TeamEnv,data:unknown){
  const asked=req.headers.get('x-bos-if-current')
  if(req.method!=='GET'||!asked||!hasKey(env)||asked!==firstLoad&&!validator.test(asked))return json(data)
  const scope=name(req,t,'cache-revision/1')
  const url=new URL(req.url),route=url.pathname+url.search
  if(!scope||!allowCache(route))return json(data)
  const body=JSON.stringify(data)
  if(!body||body.length<384||body.length>entryLimit)return json(data)
  const tag='"bc1-'+authenticate(env,[...scope,route],body)+'"'
  const headers={...privateHeaders,'X-Bos-Revision':tag}
  // Recompute after the handler, current membership and message ACL checks,
  // even for an exact match. A revocation must win over a cache hit.
  // WebKit can consume a 304 inside its HTTP cache before JavaScript
  // sees it. A private validator plus 204 is unambiguous on all engines.
  return asked===tag?new Response(null,{status:204,headers}):
    new Response(body,{headers:{...headers,'Content-Type':'application/json'}})
}
