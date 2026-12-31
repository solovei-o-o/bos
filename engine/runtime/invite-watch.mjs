import {digest,token} from './rooms/base.mjs'

// A receipt can only describe the hand-off after an accepted password claim.
// It never authenticates the user, confirms the invitation or carries the link,
// email, password or activation code. Separate handles isolate office processes.
const offices=new WeakMap()
export function watchClaim(db,workspace,{id,expires}){
  let tickets=offices.get(db)
  if(!tickets)offices.set(db,tickets=new Map())
  const now=Date.now()
  for(const [key,value] of tickets)if(now>=value.until)tickets.delete(key)
  while(tickets.size>=256)tickets.delete(tickets.keys().next().value)
  const ticket=token()
  tickets.set(digest(ticket),{workspace,id,until:expires})
  return ticket
}
export function claimStatus(db,workspace,ticket){
  const key=digest(ticket),tickets=offices.get(db),entry=tickets?.get(key)
  if(!entry||entry.workspace!==workspace)return 'unavailable'
  const now=Date.now()
  if(now>=entry.until){tickets.delete(key);return 'unavailable'}
  if(entry.final)return entry.final
  // Other owner actions may already have pruned the used invitation. An
  // active seat is created atomically, using the original random ID.
  const row=db.prepare(`SELECT
    EXISTS (SELECT 1 FROM lg_members WHERE workspace_id=? AND id=? AND status='active') enabled,
    EXISTS (SELECT 1 FROM bos_crew_invites WHERE workspace=? AND id=?
      AND code_hash IS NOT NULL AND used IS NULL AND expires>?) pending`)
    .get(workspace,entry.id,workspace,entry.id,now)
  if(!row.enabled&&row.pending)return 'waiting'
  // Freeze the one result, so the receipt cannot track future seat changes.
  entry.final=row.enabled?'active':'closed'
  entry.until=Math.min(entry.until,now+60000)
  delete entry.id
  return entry.final
}
