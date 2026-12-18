import type {ConversationDrafts} from './conversation-drafts'
import {words} from '../../lib/journey'
import type {Inquiry,DeskFilter} from './types'
import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react'
import {ChevronRight,MessagesSquare,PhoneIncoming,X} from 'lucide-react'
import type {Companion} from '../../lib/astra'
import {quiet,useFeedback} from '../team/feedback'
import {useI18n} from '../i18n'
import {api,jsonBody} from '../api'
import './signal.css'

type Ring={room?:string;id:string;unassigned?:boolean}
type Counts={rooms:number;unread:number;unclaimed:number;due:number;signing:number;call:Ring|null}
type Feed={filters?:{current?:DeskFilter};drafts?:ConversationDrafts;counts?:Counts;open:(href:string)=>unknown;pilot?:Companion}
export const ServiceFeed=createContext<Feed|null>(null)
const signal='bos:service-updated'
export function observed(){window.dispatchEvent(new Event(signal))}
export function useService(allowed:boolean){
  const [data,set]=useState<Counts>()
  useEffect(()=>{
    if(!allowed){set(undefined);return}
    let watching=true,busy=false,timer=0,again=false,errors=0
    const stop=new AbortController()
    const refresh=async()=>{
      clearTimeout(timer)
      if(!watching||document.hidden)return
      if(busy){again=true;return}
      busy=true
      try{
        const value=await api<Counts>('/api/bos/clients',{method:'POST',...jsonBody({action:'signals'}),signal:stop.signal})
        if(!watching)return
        set(previous=>JSON.stringify(previous)===JSON.stringify(value)?previous:value)
        errors=0
      }catch{
        if(watching){set(undefined);errors++}
      }finally{
        busy=false
        if(watching)timer=window.setTimeout(refresh,again?100:errors?Math.min(errors*7000,60000):document.hasFocus()?4200:9500)
        again=false
      }
    }
    window.addEventListener(signal,refresh)
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('focus',refresh)
    void refresh()
    return ()=>{watching=false;clearTimeout(timer);stop.abort();window.removeEventListener(signal,refresh)
      document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh)}
  },[allowed])
  return allowed?data:undefined
}
const home='/crm?view=service'
function useNames(){
  const {locale}=useI18n()
  return {
    uk:['Клієнтські діалоги','Вхідний дзвінок','Відкрити','Приховати','З сайту та CRM'],
    ru:['Диалоги с клиентами','Входящий звонок','Открыть','Скрыть','С сайта и CRM'],
    en:['Client conversations','Incoming call','Open','Hide','From the site and CRM'],
    he:['שיחות לקוחות','שיחה נכנסת','פתיחה','הסתרה','מהאתר וממערכת המכירות']
  }[locale]
}
export function ServiceContact({unreadOnly=false}:{unreadOnly?:boolean}){
  const feed=useContext(ServiceFeed),v=feed?.counts
  const [name,incoming,,,line]=useNames()
  if(!feed||unreadOnly&&!v?.unread)return null
  return <button className="bc-contact" data-bs="messenger-customers" type="button"
    onClick={()=>feed.open(home+(v?.call?.room?'&case='+v.call.room:unreadOnly?'&folder=unread':''))}>
    <i>{v?.call?<PhoneIncoming size={17}/>:<MessagesSquare size={17}/>}</i>
    <span><b>{name}</b><small>{v?.call?incoming:line}</small></span>
    {v?.unread?<em>{v.unread>99?'99+':v.unread}</em>:<ChevronRight size={15}/>}
  </button>
}

export function ServiceRing({current}:{current:string|null}){
  const feed=useContext(ServiceFeed),call=feed?.counts?.call
  const {device,cue}=useFeedback()
  const [hide,dismiss]=useState<string>()
  const previous=useRef<string|undefined>(undefined)
  const [name,incoming,open,close]=useNames()
  const muted=quiet(device)||!device.topics.includes('calls')
  const show=call&&!muted&&call.id!==hide&&(!call.room||call.room!==current)
  useEffect(()=>{
    if(!show||previous.current===call?.id)return
    previous.current=call?.id;cue('incoming')
  },[show,call?.id,cue])
  if(!feed||!show||!device.banner)return null
  return <aside role="status" className="bc-incoming" data-bs="service-ring">
    <PhoneIncoming size={18}/><span>{incoming}<small>{name}</small></span>
    <button type="button" data-bs="ring-open" onClick={()=>{
      if(feed.open(home+(call.room?'&case='+call.room:'&folder=unclaimed')))dismiss(call.id)
    }}>{open}</button>
    <button type="button" aria-label={close} onClick={()=>dismiss(call.id)}><X size={15}/></button>
  </aside>
}


// The contact action shares the workspace navigator and honours the current
// record's draft guard. No tab or login token travels in the URL.
export function InquiryLink({id,disabled}:{id:string;disabled:boolean}){
  const feed=useContext(ServiceFeed)
  const tr=words(useI18n().locale)
  const [item,set]=useState<Inquiry|null>(null)
  const enabled=!!feed
  useEffect(()=>{
    if(!enabled)return
    const stop=new AbortController()
    api<{origin:Inquiry|null}>('/api/bos/clients',{method:'POST',signal:stop.signal,...jsonBody({action:'inquiry',lead:id})})
      .then(v=>{if(!stop.signal.aborted)set(v.origin)}).catch(()=>{if(!stop.signal.aborted)set(null)})
    return ()=>stop.abort()
  },[id,enabled])
  if(!feed||item?.lead.id!==id)return null
  const url=home+'&case='+(item.room&&!item.take?item.room:'link&inquiry='+encodeURIComponent(id))
  return <button type="button" className="lr-secondary" data-bs="customer-chat" disabled={disabled} onClick={()=>feed.open(url)}>
    <MessagesSquare size={16} aria-hidden/>
    {item.room?tr('Діалог із клієнтом','Диалог с клиентом','Customer chat','שיחת לקוח'):
      tr('Почати діалог','Начать диалог','Start a conversation','פתיחת שיחה')}
  </button>
}
