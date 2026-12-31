import {createContext,useContext,useLayoutEffect,useState} from 'react'
import {ArrowUpRight,Scan,Inbox} from 'lucide-react'
import {listenToAgents,type AgentCue} from '../../../../lib/agent-cues'
import {clientName} from '../../../../lib/frontier'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Area} from '../activity'

export const AgentSignal=createContext<AgentCue|undefined>(undefined)
export function useAgentReceipt(id?:string){
  const [last,show]=useState<AgentCue>()
  useLayoutEffect(()=>{
    show(undefined)
    if(!id)return
    let token:number|undefined
    const reset=()=>{show(undefined);window.clearTimeout(token)}
    const off=listenToAgents(cue=>{
      reset()
      if(!document.hidden){show(cue);token=window.setTimeout(reset,6800)}
    })
    document.addEventListener('visibilitychange',reset)
    return ()=>{off();window.clearTimeout(token);document.removeEventListener('visibilitychange',reset)}
  },[id])
  return last
}
export const agentRoom:Record<AgentCue['area'],Area>={work:'plan',sales:'leads',traffic:'traffic'}
export const agentVerb=(item:AgentCue,w:ReturnType<typeof words>)=>item.review?
  w('На перевірку','На проверку','For review','לבדיקה'):w('Зведення отримано','Сводка получена','Summary read','הסיכום נקרא')
const clocks=new Map<string,Intl.DateTimeFormat>()
export function ReadTime({at,full=false}:{at:number;full?:boolean}){
  const {locale}=useI18n()
  const key=locale+(full?'d':'t')
  if(!clocks.has(key))clocks.set(key,new Intl.DateTimeFormat(locale,{
    dateStyle:full?'medium':undefined,timeStyle:'medium',hourCycle:'h23'
  }))
  return <time dir="auto" dateTime={new Date(at).toISOString()}>{clocks.get(key)!.format(at)}</time>
}
export const agentArea=(area:AgentCue['area'],w:ReturnType<typeof words>)=>({
  work:w('Завдання','Задачи','Tasks','משימות'),sales:'CRM',traffic:w('Трафік','Трафик','Traffic','תנועה')
})[area]
export function AgentStatus({open,busy}:{open?:()=>void;busy:boolean}){
  const cue=useContext(AgentSignal)
  const w=words(useI18n().locale)
  if(!cue)return null
  const area=agentArea(cue.area,w)
  const Icon=cue.review?Inbox:Scan
  return <div role="status" aria-atomic="true" className="orb-agent-tick" data-mcp-client={cue.client}>
    <Icon aria-hidden/><span><bdi>{clientName[cue.client]}</bdi> · {agentVerb(cue,w)} · {area} · <ReadTime at={cue.at}/></span>
    {open&&<button type="button" disabled={busy} onClick={open}>MCP <ArrowUpRight/></button>}
  </div>
}
