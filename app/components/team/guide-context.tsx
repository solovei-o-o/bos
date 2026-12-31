'use client'
import {createContext,useCallback,useContext,useEffect,useEffectEvent,useRef,useState,type ReactNode} from 'react'
import {type Guide,type GuidedTask} from '../../lib/guide'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {taskPath,useAstra} from './companion'
import {openLink,readError,refresh,send,team,useLoad} from './tools'
import {useFeedback} from './feedback'

type Action='hello'|'profile'|'seen'|'continue'|'draft'|'adjust'|'accept'|'drive'|'pause'|'resume'|'wish'|'clear'
type Submit=(base:Guide,action:Action,fields?:object)=>Promise<Guide|undefined>
type Context={guide?:Guide;local:boolean;busy:boolean;error?:string;submit:Submit;retry:()=>void;celebrate:boolean;arm:(on:boolean)=>void}
const PersonalGuide=createContext<Context|null>(null)
export const useGuide=()=>useContext(PersonalGuide)!
export function nextHint(job:GuidedTask){
  if(job.protected)return t('gdRequires')
  if(job.step)return t('gdStep')+' · '+job.step
  return job.report?t('gdReport'):t('gdConfirm').replace(t('done'),ui('Готово'))
}

export function GuideProvider({children}:{children:ReactNode}){
  const {query:{data:pet},member}=useAstra()
  const {notify,cue}=useFeedback()
  const {data,retry,error}=useLoad<Guide>(team+'guide',60000)
  const [saved,save]=useState<Guide>()
  const [busy,lock]=useState(false)
  const [celebrate,dance]=useState(false)
  const writing=useRef(false),ownTab=useRef(false),lastAuto=useRef('')
  const grade=useRef<number|undefined>(undefined)
  // A newer POST response can safely lead the next fetch. At equal revisions
  // prefer the server's latest permission-filtered task and message lists.
  const guide=saved&&!error&&(!data||saved.revision>data.revision)?saved:data
  const active=guide?.state.stage==='live'&&guide.state.mode==='on'&&!!guide.remaining
  const [local,setLocal]=useState(false)
  const arm=useCallback((on:boolean)=>{ownTab.current=on;setLocal(on)},[])
  useEffect(()=>{
    const bus=typeof BroadcastChannel==='function'?new BroadcastChannel('ym:companion:'+member):null
    if(bus)bus.onmessage=e=>{if(e.data==='changed'&&!document.hidden)retry()}
    return ()=>bus?.close()
  },[member,retry])
  const xp=pet?.progress.xp
  useEffect(()=>{
    const prev=grade.current
    grade.current=xp
    const cheer=xp!==undefined&&prev!==undefined&&prev<xp&&!document.hidden&&guide?.preferences.voice!=='silent'
    const start=window.setTimeout(()=>dance(cheer),0)
    const end=cheer?window.setTimeout(()=>dance(false),2950):undefined
    return ()=>{window.clearTimeout(start);window.clearTimeout(end)}
  },[xp,guide?.preferences.voice])
  const submit:Submit=useCallback(async(base,action,fields={})=>{
    if(writing.current)return
    writing.current=true;lock(true)
    try{
      const proof=['draft','drive','accept','resume'].includes(action)?{proof:base.proof}:{}
      const next=await send<Guide>(team+'guide',{day:base.day,revision:base.revision,action,...proof,...fields})
      save(next)
      if(!['seen','continue'].includes(action))cue(action==='draft'?'tap':'saved')
      if(action==='drive'||action==='resume'||action==='accept')arm(true)
      else if(['adjust','profile','pause','clear'].includes(action))arm(false)
      refresh()
      return next
    }catch(e){
      const isConflict=(e as {status?:number}).status===409
      if(action!=='drive'||!isConflict)notify(isConflict?t('gdChanged'):ui(readError(e)),'error')
      retry()
    }finally{writing.current=false;lock(false)}
  },[retry,notify,cue,arm])
  const follow=useEffectEvent(async(g:Guide)=>{
    if(!ownTab.current||document.hidden||writing.current||!g.next||!document.hasFocus())return
    const key=g.proof
    if(lastAuto.current===key)return
    lastAuto.current=key
    const next=await submit(g,'drive')
    if(!next){lastAuto.current='';return}
    if(!ownTab.current||!next.next||next.signal!=='focus'||document.hidden||!document.hasFocus())return
    // A second device may also be open. Navigate only in this originating
    // planner and never take focus away from a draft or another dialog.
    if(document.querySelector('.ym[data-page="plan"]')&&!document.querySelector('dialog[open]')&&
      !document.activeElement?.matches('input,select,textarea,[contenteditable=true]'))openLink(taskPath(next.next))
  })
  useEffect(()=>{
    if(!active)return
    const watch=window.setInterval(()=>{if(!document.hidden)retry()},8600)
    return ()=>window.clearInterval(watch)
  },[active,retry])
  useEffect(()=>{
    if(!active||!guide||error||!['follow','ready'].includes(guide.signal))return
    const id=window.setTimeout(()=>{void follow(guide)},370)
    return ()=>window.clearTimeout(id)
  },[active,guide,error])
  return <PersonalGuide.Provider value={{guide,local,busy,error,retry,submit,celebrate,arm}}>{children}</PersonalGuide.Provider>
}
