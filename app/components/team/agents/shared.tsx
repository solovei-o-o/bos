import {createContext,useContext,useEffect,useState} from 'react'
import {BookOpen,Bot,BriefcaseBusiness,Check,ClipboardList,Cloud,ContactRound,Database,FolderTree,Layers,LoaderCircle,Network,Router,Server,UsersRound,Workflow} from 'lucide-react'
import type {Agent,AgentAudience,Dashboard,Delivery,Group,Phase,Provider} from '../../../lib/agents/catalog'
import type {Language} from '../../../lib/journey'
import {api} from '../../api'
import {phrases,reason,type T} from './labels'
export {Icon,Btn,Pager,Panel} from '../identity/controls'
export const route='/api/bos/agents'
export const shapes={tasks:ClipboardList,studio:Workflow,leads:ContactRound,people:UsersRound,ledger:BookOpen,
  processes:Layers,registry:Database,core:Network}
export type Screen='map'|'activity'|'requests'|'services'
export type Editor={form:'dispatch'}|({form:'bundle';startPersonal?:boolean}&AgentAudience)|{form:'agent';node?:Agent;personal?:boolean}|{form:'provider';profile?:Provider}|
  {form:'forget';node?:Agent}|{form:'remove'|'switch';what:'agent'|'provider';id:string;name:string;enabled:boolean}|
  {form:'memory';node:Agent}|{form:'run';id:string}|{form:'request';id:string}
export type Action={action:string;[k:string]:unknown}
export type Receipt={ok?:boolean;state?:string;id:string;replayed?:boolean}
export type Space={
  data:Dashboard;t:T;l:ReturnType<typeof phrases>;locale:Language;busy:boolean;error:string
  change:(b:Action,success?:(r:Receipt)=>void)=>Promise<void>;notify:(msg:string)=>void
  open:(e?:Editor)=>void;select:(id:string)=>void;go:(s:Screen)=>void;close:()=>void;stamp:(s:string)=>string
  profiles:Map<string,Provider>;nodes:Map<string,Agent>;person:(id:string)=>string
}
export const Context=createContext<Space|null>(null)
export function useHub(){
  const ctx=useContext(Context)
  if(!ctx)throw Error('agent context')
  return ctx
}
export function Wait(){return <div className="ep-wait" role="status"><LoaderCircle size={18} className="ep-spin"/></div>}
export function Status({value}:{value:Phase|Delivery}){
  const {l}=useHub()
  return <span className="ah-status" data-phase={value}>
    {value==='ready'||value==='shared'?<Check size={14}/>:<i/>}{l.state[value]}</span>
}
export function ModuleIcon({area,person=false}:{area:Group;person?:boolean}){
  const Symbol=person?BriefcaseBusiness:shapes[area]??FolderTree
  return <span className="ah-icon" data-area={person?'person':area}><Symbol size={19}/></span>
}
export function ProviderIcon({kind}:{kind:Provider['kind']}){
  const Glyph=kind==='local'?Server:kind==='metrics'?Database:kind==='openrouter'?Router:kind==='openai'?Bot:Cloud
  return <span className="ah-icon" data-area={kind}><Glyph size={19}/></span>
}
export function Failure(){
  const {error}=useHub()
  return error?<div role="alert" className="ep-notice">{error}</div>:null
}
export function useResource<V>(query:string,refresh=0){
  const {t}=useHub()
  const [last,store]=useState<{key:string;payload?:V;error?:string}>()
  useEffect(()=>{
    const c=new AbortController()
    void api<V>(route+query,{cache:'no-store',signal:c.signal})
      .then(payload=>{if(!c.signal.aborted)store({key:query,payload})})
      .catch(e=>{if(!c.signal.aborted)store({key:query,error:reason(t,e)})})
    return ()=>c.abort()
  },[query,refresh,t])
  return last?.key===query?last:{payload:undefined,error:undefined}
}
