'use client'
export {notifyInbox,useInboxRefresh} from './events'
import {Blocks,Check,CheckCheck,DoorOpen,Globe2,Headphones,House,Landmark,Layers,Settings2,Users,Megaphone,Hash} from 'lucide-react'
import {api} from '../../api'
import {chatTarget,roomFromText,taskFromText,sharePath,type ChatTarget,type Conversation,type DialogList,type SharedPost} from '../../../lib/messenger'
import {kyivDay,dayOffset,isSpace,roomLabel,type Room} from '../../../lib/team'
import {ui} from '../../i18n/interface'
import {t} from '../astra-text'
import {clockText,dateText,team} from '../tools'

export const chats=team+'messenger'
export const roomPath=(room:Room)=>team+'messages?room='+room
export const direct='/api/core/comms'
export async function shareRecipient(post:SharedPost,to:ChatTarget,signal?:AbortSignal){
  if(!('peer' in to))return
  const response=await api<DialogList>(chats+sharePath(post,to),{signal})
  return response.rows.find(row=>chatTarget(row.to)===chatTarget(to))
}
export function previewText(text:string){
  const link=taskFromText(text)
  const post=roomFromText(text)
  if(post)return text.slice(0,-post.link.length).trimEnd()||t('imSeePost')
  return link?text.slice(0,-link.length).trimEnd()||t('imLinkTask'):text
}
export const pretty=(name:string)=>name==='@owner'?'Founder':name
export const display=(r:Conversation)=>'room' in r.to?(r.space?.title??ui(roomLabel(r.to.room))):pretty(r.label)
export const writing=(row:Conversation)=>row.typing.map(pretty).join(', ')+' '+t(row.typing.length===1?'imTyping':'imMulti')
export const when=(at:string)=>kyivDay(new Date(at))===kyivDay()?clockText(at):dateText(at)
export const separator=(at:string)=>{
  const day=kyivDay(new Date(at))
  return day===kyivDay()?t('imNow'):day===dayOffset(kyivDay(),-1)?t('imYesterday'):dateText(at,true)
}
export const optionsFor=(to:ChatTarget)=>'room' in to?{room:to.room}:{recipient:to.peer,revision:to.revision}
export function Counts({n}:{n:number}){
  return n>0?<span className="ym-count">{n>99?'99+':n}</span>:null
}
export function Receipt({seen}:{seen:boolean}){
  const Icon=seen?CheckCheck:Check
  return <Icon className="im-receipt" data-seen={seen} size={16} aria-label={t(seen?'imSeen':'imSent')}/>
}
const icons={general:Globe2,buying:Layers,finance:Landmark,operations:Blocks,tech:Settings2,calls:Headphones,garage:DoorOpen,adu:House,management:Users}
export function Avatar({row}:{row:Conversation}){
  const label=display(row)
  const group='room' in row.to?row.to.room:null,Icon=!group?null:!isSpace(group)?icons[group]:
    row.space?.kind==='channel'?Megaphone:row.space?.kind==='topic'?Hash:Users
  const id=chatTarget(row.to)
  let n=0
  for(const c of id)n=(31*n+c.charCodeAt(0))%7
  return <i aria-hidden className="im-avatar" data-accent={row.space?.accent} data-swatch={group==='general'?0:n}>
    {Icon?<Icon size={22}/>:label.split(' · ')[0].trim().split(/\s+/u).slice(0,2).map(v=>[...v][0]).join('').toUpperCase()}
  </i>
}
