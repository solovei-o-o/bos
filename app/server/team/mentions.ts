import {z} from 'zod'
import {mentionLimit,mentionsIn,type Mention,type MentionChoice,type MentionView} from '../../lib/mentions.ts'
import {isSpace,type Room} from '../../lib/team.ts'
import {memberScope,type ResolvedSiteActor} from '../accounts.ts'
import {digest} from '../chat-key.ts'
import {correspondence} from '../core-comms.ts'
import {conflict,forbidden,invalid,staffAccess,type Team} from './access.ts'
import {visibleRooms} from './room-access.ts'

export const mentionSchema=z.array(z.object({
  handle:z.string().regex(/^[\p{L}\p{M}\p{N}_]{1,48}$/u),ref:z.string().regex(/^[a-f0-9]{64}$/)
}).strict()).max(mentionLimit).optional()

type Person={id:string;label:string;app_role:string;revision:number;project_ids_json:string;user_id:string|null;status:string;department:string|null;profile:number}
type Entry=MentionChoice&{inbox:string;person:Person}
type Stored=Mention&{inbox:string}
type Reader=Pick<ResolvedSiteActor,'workspaceId'|'userId'|'membershipId'|'membershipRevision'|'appRole'|'ownerMailboxKey'>
const mailbox=(space:string,id:string,revision:number,native:string|null)=>digest(JSON.stringify(['mentions',space,id,revision,native]))
export function mentionInbox(a:Reader){
  return a.appRole==='owner'?mailbox(a.workspaceId,a.ownerMailboxKey!,0,null):
    mailbox(a.workspaceId,a.membershipId!,a.membershipRevision!,a.userId)
}

async function candidates(t:Team,room:Room):Promise<Entry[]>{
  if(!visibleRooms(t).includes(room))throw forbidden()
  // Reuse the direct directory, then narrow it to active readers of this room.
  // Full roles, project grants and department transfers use the same rules as a
  // sign-in. Only display data and a room-specific opaque selector leave here.
  const extra=t.spaces.get(room)
  const {results}=await correspondence(t.db,t.actor,` SELECT p.id,p.label,p.role AS app_role,p.rev AS revision,
    p.grants AS project_ids_json,p.native AS user_id,'active' AS status,s.department,coalesce(s.revision,0) AS profile
    FROM peers p,ctx LEFT JOIN lg_team_profiles s ON s.workspace_id=ctx.w AND s.member_id=p.id
    WHERE ${t.fence.sql} AND (? IS NULL OR EXISTS(SELECT 1 FROM lg_chat_participants m WHERE m.workspace_id=ctx.w
      AND m.channel=? AND m.member_id=p.id AND m.grant_rev=p.rev AND m.principal=coalesce(p.native,p.storage_id)))
    ORDER BY p.label,p.id`,...t.fence.values,extra?.id??null,extra?.parent??extra?.id??null).all<Person>()
  const people=results.flatMap(person=>{
    const owner=person.id==='@owner'
    if(!owner){
      const actor=memberScope(person)
      if(!actor||actor.role==='supervisor')return []
      const profile=person.department?{department:person.department,approver:false}:null
      if(!isSpace(room)&&!visibleRooms(staffAccess(actor,profile)).includes(room))return []
    }
    const inbox=mailbox(t.workspace,owner?t.actor.ownerMailboxKey!:person.id,person.revision,person.user_id)
    const label=owner?'Founder':person.label
    const ref=digest(JSON.stringify([room,inbox,person.profile,label]))
    const handle=Array.from((label.normalize('NFKC').split('·',1)[0].match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)??[]).join('_')||'member').slice(0,30).join('')
    return [{handle,label,ref,inbox,person}]
  })
  const counts=new Map<string,number>()
  for(const row of people){
    const key=row.handle.toLowerCase()
    counts.set(key,(counts.get(key)??0)+1)
  }
  for(const row of people)if((counts.get(row.handle.toLowerCase())??0)>1)row.handle+='_'+row.ref.slice(0,8)
  return people
}
// Offering a personal reply must satisfy both direct-message permissions and
// read access to the original room. Do not derive either from a display name.
export async function shareReaders(t:Team,room:Room){
  return (await candidates(t,room)).map(({person})=>JSON.stringify(['peer',person.id,person.revision]))
}
export async function mentionChoices(t:Team,room:Room):Promise<{people:MentionChoice[]}>{
  return {people:(await candidates(t,room)).map(({handle,label,ref})=>({handle,label,ref}))}
}
export function checkedNames(text:string,names?:Mention[]){
  if(!names?.length)return null
  if(new Set(names.map(m=>m.handle)).size!==names.length||new Set(names.map(m=>m.ref)).size!==names.length||
     mentionsIn(text,names)?.length!==names.length)throw invalid()
  return JSON.stringify(names)
}
// In addition to directory lookup, recheck the recipient grant in the SQL
// write. A stale draft cannot notify a replacement, a namesake or a new team.
export async function resolveNames(t:Team,room:Room,text:string,names?:Mention[]){
  if(!checkedNames(text,names))return {stored:null,guard:'1',values:[]}
  const people=await candidates(t,room)
  const selected=names!.map(name=>{
    const row=people.find(p=>p.ref===name.ref&&p.handle===name.handle)
    if(!row)throw conflict()
    return row
  })
  const stored=JSON.stringify(selected.map(({handle,ref,inbox})=>({handle,ref,inbox})))
  const values=[JSON.stringify(selected.map(p=>p.person))]
  const guard=`NOT EXISTS(SELECT 1 FROM json_each(?) r WHERE NOT EXISTS (
    SELECT 1 FROM peers u,ctx LEFT JOIN lg_team_profiles f ON f.workspace_id=ctx.w AND f.member_id=u.id
    WHERE u.id=json_extract(r.value,'$.id') AND u.rev=json_extract(r.value,'$.revision')
      AND u.native IS json_extract(r.value,'$.user_id') AND u.label=json_extract(r.value,'$.label')
      AND u.role=json_extract(r.value,'$.app_role') AND u.grants=json_extract(r.value,'$.project_ids_json')
      AND coalesce(f.revision,0)=json_extract(r.value,'$.profile') AND f.department IS json_extract(r.value,'$.department')
    ))`
  return {stored,guard,values}
}
export function presentNames(raw:string|null,reader:Reader,editable:boolean):MentionView[]|undefined{
  if(!raw)return
  const self=mentionInbox(reader)
  return (JSON.parse(raw) as Stored[]).map(p=>({handle:p.handle,mine:p.inbox===self,...editable?{ref:p.ref}:{}}))
}
