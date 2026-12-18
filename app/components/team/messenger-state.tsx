'use client'
import {messageId,roomPathAt,type SharedPost} from '../../lib/messenger'
import {useChatEvents} from './chat/events'
import {Outbox} from './chat/outbox'
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {t} from './astra-text'
import {taskPath,type TaskChat} from '../../lib/messenger'
import type {MessageRequest} from '../../lib/message-request'
import {assistantChat} from '../../lib/assistant'
import type {LayoutChange} from '../../lib/workspace-agent'
import type {Handoff} from '../../lib/prepared'
import type {Room} from '../../lib/team'

export type ThreadChoice={telegram?:boolean;slack?:boolean;room?:Room;at?:string;recipient?:string;revision?:number;thread?:string;list?:boolean;tour?:boolean;people?:boolean;pane?:string;assistant?:boolean;draft?:string}
export const messengerEvent='ym:messenger'
export function openMessenger(target:ThreadChoice={}){
  window.dispatchEvent(new CustomEvent<ThreadChoice>(messengerEvent,{detail:target}))
}
export function chatLink(to:ThreadChoice){
  if(to.telegram)return '/crm?view=chat&mode=telegram'
  if(to.slack)return '/crm?view=chat&mode=slack'
  if(to.room)return roomPathAt(to.room,to.at)
  if(to.recipient)return '/crm?view=chat&mode=personal&peer='+encodeURIComponent(to.recipient)+
    (to.revision===undefined?'':'&revision='+to.revision)
  if(to.thread)return '/crm?view=chat&mode=personal&thread='+encodeURIComponent(to.thread)
  if(to.people)return '/crm?view=chat&mode=personal'
  if(to.tour)return '/crm?view=chat&mode=choose'
  if(to.list)return '/crm?view=chat'
  return assistantChat+(to.pane?'&pane='+encodeURIComponent(to.pane):'')
}
export function selection(params:URLSearchParams,rooms:Room[]):ThreadChoice{
  const room=params.get('room'),mode=params.get('mode')
  if(mode==='telegram')return {telegram:true}
  if(mode==='slack')return {slack:true}
  if(mode==='personal'){
    const recipient=params.get('peer')??undefined,revision=params.get('revision')
    if(revision!==null&&(!recipient||!/^\d{1,10}$/u.test(revision)))return {people:true}
    return {people:true,recipient,thread:params.get('thread')??undefined,...(revision===null?{}:{revision:Number(revision)})}
  }
  if(mode==='choose')return {list:true,tour:true}
  if(room){
    const at=messageId(params.get('at'))
    return rooms.includes(room as Room)?{room:room as Room,...(at?{at}:{})}:{list:true}
  }
  return mode==='copilot'||params.has('pane')?{assistant:true,pane:params.get('pane')??undefined}:{list:true}
}

type Quote={id:string;body:string;author:string}
type Draft={text:string;quote?:Quote;id:string;intent?:string;via?:string}
export type MessageOffer={note:MessageRequest;post?:SharedPost;task?:TaskChat['task'];accepted?:()=>void;cancelled?:()=>void}
function useStateForSeat(enabled:boolean){
  const [addressed,compose]=useState<MessageOffer>()
  const live=useChatEvents(enabled)
  const [layout,planLayout]=useState<LayoutChange>()
  const [prepared,prepare]=useState<Handoff>()
  const [drafts,change]=useState(new Map<string,Draft>())
  const [slack,openSlack]=useState<{stamp:string;channel:string;root?:string}>()
  const last=useRef<ThreadChoice>({list:true})
  const recall=useCallback(()=>last.current,[])
  const remember=useCallback((next:ThreadChoice)=>{last.current=next},[])
  const [outbox]=useState(()=>new Outbox())
  useEffect(()=>outbox.attach(),[outbox])
  // Room changes and the drawer only change presentation. Warn on an actual
  // document exit, never on the workspace's reversible in-page navigation.
  useEffect(()=>{
    if(!drafts.size)return
    const guard=(e:BeforeUnloadEvent)=>{if(e.isTrusted){e.preventDefault();e.returnValue=''}}
    window.addEventListener('beforeunload',guard)
    return ()=>window.removeEventListener('beforeunload',guard)
  },[drafts.size])
  useEffect(()=>{
    if(!prepared)return
    const timer=window.setTimeout(()=>prepare(old=>old===prepared?undefined:old),30000)
    return ()=>clearTimeout(timer)
  },[prepared])
  useEffect(()=>{
    if(!layout)return
    const timer=window.setTimeout(()=>planLayout(undefined),12000)
    return ()=>clearTimeout(timer)
  },[layout])
  return {live,slack,openSlack,addressed,compose,drafts,change,recall,remember,outbox,prepared,prepare,layout,planLayout}
}
const State=createContext<ReturnType<typeof useStateForSeat>|null>(null)
export function MessengerState({children,events}:{children:ReactNode;events:boolean}){
  const value=useStateForSeat(events)
  return <State.Provider value={value}>{children}</State.Provider>
}
export function useMessenger(){
  const data=useContext(State)
  if(!data)throw Error('Missing workspace messenger')
  return data
}
export function useDiscussTask(){
  const {compose}=useMessenger()
  return ({id,title,assignee,due}:TaskChat['task'],name:string)=>{
    const text=t('dsQuestion').replace('{task}',()=>title)
    const link=taskPath(id,due)
    compose({task:{id,title,assignee,due},note:{name:name||'Founder',text:link?text+'\n'+link:text}})
  }
}
// Only in this signed-in seat's render tree. No drafts in localStorage, URLs,
// notifications or another recipient's composer. An old send receipt can only
// clear the exact draft that was sent, including after a presentation change.
export function useThreadDraft(key:string){
  const {drafts,change}=useMessenger()
  const d=drafts.get(key)
  function edit(value:Partial<Draft>){
    const id=crypto.randomUUID()
    change(old=>{
      const map=new Map(old),current={text:'',...old.get(key),...value,id}
      if(!current.text&&!current.quote&&!current.intent)map.delete(key)
      else map.set(key,current)
      return map
    })
  }
  function sent(){
    change(old=>{
      if(old.get(key)?.id!==d?.id)return old
      const map=new Map(old);map.delete(key);return map
    })
  }
  return {text:d?.text??'',quote:d?.quote,intent:d?.intent,requestId:d?.id,set:(text:string)=>edit({text}),
    via:d?.via,route:(via?:string)=>edit({via}),type:(text:string,via?:string)=>edit({text,via:d?.text?d.via:via}),
    reply:(quote?:Quote)=>edit({quote}),choose:(intent?:string)=>edit({intent}),sent}
}

// Consume once on editor mount, within this seat and only for its target
// action. Normal opens, replies and edits never inherit a previous request.
export function usePrepared(id:Handoff['id'],active=true){
  const {prepared,prepare}=useContext(State)??{}
  const [initial]=useState(()=>active&&prepared?.id===id?prepared:undefined)
  useEffect(()=>{
    if(initial)prepare?.(old=>old===initial?undefined:old)
  },[initial,prepare])
  return initial
}
