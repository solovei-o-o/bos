import type {Mention,MentionView} from './mentions.ts'
import {isSpace,roomNames,type Room,type SpaceId} from './team.ts'

export const reactions=['👍','❤️','🔥','👏','😁','🎉','👀','🙏','😢','🤔','⚡','✅'] as const
export type Reaction=typeof reactions[number]
export type ChatTarget={room:Room}|{peer:string;revision:number}
export const chatTarget=(to:ChatTarget)=>'room' in to?JSON.stringify(['room',to.room]):JSON.stringify(['peer',to.peer,to.revision])
export const targetPath=(to:ChatTarget)=>'room' in to?'room='+to.room:'peer='+encodeURIComponent(to.peer)+'&revision='+to.revision
export type Attachment={name:string;type:string;size:number}
export type Quote={id:string;author:string;body:string;mine?:boolean}
export type SyncedDraft={text:string;mentions?:Mention[];quote?:Quote;nonce:string|null;version:number;at:string|null}
export const accents=['violet','sky','sea','rose','amber','indigo'] as const
export type Accent=typeof accents[number]
export type SpaceRole='creator'|'admin'|'member'
export type Space={id:SpaceId;parent:SpaceId|null;kind:'channel'|'group'|'topic';title:string;description:string;
  role:SpaceRole;writers:'all'|'admins';accent:Accent;revision:number;count:number}
export type RosterMember={peer:string;revision:number;label:string;role:SpaceRole;me:boolean}
export type RoomInfo={space:Space;members:RosterMember[];topics:Space[]}
export const canPost=(space?:Space)=>!space||space.role!=='member'||space.writers==='all'
export const canManage=(space?:Space)=>!!space&&space.role!=='member'
export type ChatPoll={mode:'single'|'multiple';closed:boolean;votes:number;options:{text:string;count:number;chosen:boolean}[]}
export type ChatFolder={id:string;title:string;revision:number;targets:string[]}
export type LaterMessage={id:string;body:string;due:string;revision:number;state:'queued'|'failed'|'sending';reply:string|null}
export type Conversation={
  space?:Space
  to:ChatTarget;label:string;role?:string;thread?:string;at?:string;preview?:string;sender?:string;mine?:boolean
  read?:boolean;attachment?:Attachment;unread:number;attention?:number;pinned?:string;muted:boolean;archived?:boolean;draft:SyncedDraft;typing:string[]
}
export type DialogList={folders?:ChatFolder[];rows:Conversation[];more:boolean;total:number}
export type ChatLine={
  poll?:ChatPoll;canRemove?:boolean
  id:string;seq:number;at:string;mine:boolean;author:string;body:string;edited:string|null;revision:number
  mentions?:MentionView[];attention?:boolean;contact?:{peer:string;revision:number};answers?:number
  quote?:Quote;file?:Attachment;read:boolean;reactions:{icon:Reaction;n:number;me:boolean}[];saved:boolean;editable:boolean
}
export type Highlight=Pick<ChatLine,'author'|'id'|'revision'|'body'|'at'>
export const highlightLimit=10
export type Timeline={canHighlight?:boolean;highlights?:Highlight[];row:Conversation;lines:ChatLine[];older:boolean;newer:boolean;firstUnread?:string}
export type ChatHit={to:ChatTarget;id:string;at:string;author:string;mine:boolean;body:string;file?:Attachment}
export type ChatDiscussion={head:ChatLine;replies:ChatLine[];more:boolean}
export type SharedPost={room:Room;id:string;revision?:number}
export function sharePath(post:SharedPost,recipient?:Extract<ChatTarget,{peer:string}>){
  const search=new URLSearchParams({room:post.room,share:post.id})
  if(post.revision!==undefined)search.set('postRevision',String(post.revision))
  if(recipient){search.set('shareTo',recipient.peer);search.set('grant',String(recipient.revision))}
  return '?'+search
}
export type TaskChat=DialogList&{task:{id:string;title:string;assignee:string;due:string}}
export type Matches={hits:ChatHit[];more:boolean}
export const maxFileBytes=5*1024*1024
export const types=['image/jpeg','image/png','image/webp','application/pdf','text/plain','text/csv','audio/webm','audio/mp4','audio/ogg'] as const
export const images=(type:string)=>type.startsWith('image/')
export const audioClip=(type:string)=>type.startsWith('audio/')
export const attachmentAccept=types.join(',')
export const iconFor=(type:string)=>images(type)?'📷':audioClip(type)?'🎙':'📎'
export const compactSize=(bytes:number)=>bytes<1024*1024?Math.max(1,Math.ceil(bytes/1024))+' KB':(bytes/(1024*1024)).toFixed(1)+' MB'

// Chat links open exactly one planner entry. No origin, return URL or free-form
// navigation parameter can be supplied by the sender.
export function taskPath(id:string,due:string){
  if(!/^[\w.-]{1,160}$/u.test(id)||!/^\d{4}-\d{2}-\d{2}$/u.test(due))return
  const day=new Date(due)
  if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==due)return
  return '/crm?view=plan&'+new URLSearchParams({entry:id,day:due})
}
export function taskFromText(text:string){
  const link=text.slice(text.lastIndexOf('\n')+1)
  if(!link.startsWith('/crm?view=plan&entry='))return
  const params=new URLSearchParams(link.slice(5))
  if(taskPath(params.get('entry')??'',params.get('day')??'')===link)return link
}

// Links carry neither author nor body. The room and exact message are
// resolved again for the reader. Ignore origins, general URLs and extras.
export const messageId=(s?:string|null)=>s&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(s)?s:undefined
export function roomPathAt(room:Room,at?:string){
  return '/crm?view=chat&room='+encodeURIComponent(room)+(messageId(at)?'&at='+at:'')
}
export function roomFromText(text:string){
  const link=text.slice(text.lastIndexOf('\n')+1)
  if(!link.startsWith('/crm?view=chat&room='))return
  const params=new URLSearchParams(link.slice(5)),room=params.get('room') as Room,at=messageId(params.get('at'))
  if(at&&(Object.hasOwn(roomNames,room)||isSpace(room))&&roomPathAt(room,at)===link)return {room,at,link}
}
