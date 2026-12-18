import type {ResolvedSiteActor} from '../accounts.ts'
import type {ChatTarget} from '../../lib/messenger.ts'
import {digest} from '../chat-key.ts'
import {forbidden,invalid,unavailable,type Team} from './access.ts'
import type {Room} from '../../lib/team.ts'

type Bus=Pick<Fetcher,'fetch'>
type Actor=Pick<ResolvedSiteActor,'membershipId'|'appRole'|'membershipRevision'|'workspaceId'|'ownerMailboxKey'>
function address(a:Actor,to?:ChatTarget){
  if(to&&'room' in to)return digest(JSON.stringify([a.workspaceId,'room',to.room]))
  const peer=to?.peer??(a.appRole==='owner'?'@owner':a.membershipId)
  const grant=to?.revision??a.membershipRevision??0
  return digest(JSON.stringify([a.workspaceId,'person',peer==='@owner'?a.ownerMailboxKey:peer,grant]))
}

// Best effort after a successful authorized mutation. An unavailable broker
// must not invalidate a receipt or cause the client to send another message.
// Only opaque, revision-scoped addresses reach the internal binding.
export async function signalChat(bus:Bus|undefined,a:Actor,to?:ChatTarget,quiet=false){
  if(!bus)return
  try{
    const keys=to&&'room' in to?[address(a,to)]:to?[address(a),address(a,to)]:[address(a)]
    const result=await bus.fetch('https://chat.internal/change',{method:'POST',body:JSON.stringify({keys,quiet})})
    await result.body?.cancel()
  }catch{/* Periodic reads reconcile missed changes. */}
}

export async function watchChat(req:Request,t:Team,rooms:Room[],bus?:Bus){
  if(!bus||req.method!=='GET')throw unavailable()
  const query=new URL(req.url).searchParams
  const since=query.get('since')??'',client=query.get('client')
  if(!client||!/^[a-f0-9]{32}$/u.test(client)||since&&!/^[a-f0-9]{64}$/u.test(since))throw invalid()
  if(!t.actor.ownerMailboxKey)throw forbidden()
  // No client-supplied recipient, channel, workspace, or subscription list.
  const keys=[address(t.actor),...rooms.map(room=>address(t.actor,{room}))]
  const response=await bus.fetch('https://chat.internal/watch',{method:'POST',
    body:JSON.stringify({keys,client,since}),signal:req.signal})
  if(!response.ok)throw unavailable()
  const cursor=await response.text()
  if(!/^[a-f0-9]{64}$/u.test(cursor))throw unavailable()
  // handleTeam revalidates both the session and department fence before
  // returning the opaque cursor. Messages always require a fresh read.
  return {cursor}
}
