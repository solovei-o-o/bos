'use client'
import type {Page} from '../../lib/team-navigation'
import {createContext,useEffect,useEffectEvent,useRef} from 'react'

export const WorkspacePages=createContext<readonly Page[]>([])

// Keep the current record, filters and browser history in the panel that owns
// them. Notify the common navigation when a panel switches sections internally.
export function usePanel(tab:string,reload:()=>unknown,dirty=false){
  const initial=useRef(tab)
  const refresh=useEffectEvent(()=>{if(!dirty)void reload()})
  useEffect(()=>{
    function read(){refresh()}
    window.addEventListener('ym:refresh-panel',read)
    return ()=>window.removeEventListener('ym:refresh-panel',read)
  },[])
  useEffect(()=>{
    if(initial.current===tab)return
    initial.current=tab
    const url=new URL(location.href)
    const key=url.pathname.startsWith('/buyer')?'view':'tab'
    if(url.searchParams.get(key)!==tab){
      url.searchParams.set(key,tab)
      history.replaceState(history.state,'',url)
    }
    window.dispatchEvent(new Event('ym:section'))
  },[tab])
}
