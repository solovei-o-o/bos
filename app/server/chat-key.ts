import {createHash} from 'node:crypto'
import type {ResolvedSiteActor} from './accounts.ts'
import {chatTarget,type Attachment,type ChatTarget} from '../lib/messenger.ts'

type Identity=Pick<ResolvedSiteActor,'appRole'|'membershipId'|'membershipRevision'|'userId'|'workspaceId'|'ownerMailboxKey'>
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
export const chatSeat=(a:Identity)=>digest(JSON.stringify([a.workspaceId,a.userId,a.appRole==='owner'?a.ownerMailboxKey:a.membershipId,a.membershipRevision??0]))
export type StoredFile=Attachment&{key:string;hash:string}
export const fileTag=(file?:StoredFile)=>file?[file.name,file.type,file.size,file.hash]:null
export const searchable=(s:string,file?:Attachment)=>[s,file?.name].filter(Boolean).join(' ').normalize('NFKC').toLowerCase()

// Deleting the exact draft must not erase a newer draft written on another
// device. Also invalidate queued saves based on its previous version.
export function consumeDraft(db:D1Database,a:Identity,to:ChatTarget,nonce:string,version:number){
  return db.prepare(`INSERT INTO lg_chat_state(workspace_id,seat,target,version)
    SELECT ?,?,?,?+1 WHERE changes()=1
    ON CONFLICT(workspace_id,seat,target) DO UPDATE SET draft='',draft_mentions=NULL,reply=NULL,nonce=NULL,
      updated_at=NULL,version=version+1 WHERE version=? OR nonce=?`)
    .bind(a.workspaceId,chatSeat(a),chatTarget(to),version,version,nonce)
}
