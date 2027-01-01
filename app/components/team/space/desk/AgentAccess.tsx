import {createContext,useContext,useEffect,useState,type ReactNode} from 'react'
import {listenToAgents} from '../../../../lib/agent-cues'
import {entry,type Control} from '../../../../lib/frontier'
import {localSeat} from '../../../../lib/server-seat'
import {useLoad} from '../../tools'

type Access=Pick<ReturnType<typeof useLoad<Control>>,'data'|'error'|'retry'|'revalidate'>
const Context=createContext<Access|undefined>(undefined)
export function useAccess(){
  const access=useContext(Context)
  if(!access)throw Error('Missing agent directory')
  return access
}

// One subscription for the authenticated desk and its 3D projection. Keep
// temporary failures out of active counters. Grant expiry uses server time
// plus elapsed time since the snapshot, even between two reads.
export function AgentAccess({active,children}:{active:boolean;children:ReactNode}){
  const enabled=localSeat&&active
  const {at,data,error,retry,revalidate}=useLoad<Control>(enabled?entry+'?part=desk':null,15000)
  const [,tick]=useState(0)
  useEffect(()=>enabled?listenToAgents(revalidate):undefined,[enabled,revalidate])
  const actual=data&&!error?data:undefined
  const end=actual&&at?Math.max(0,Date.now()-at)+actual.at:0
  const grants=actual?.grants.filter(g=>g.expires>end)??[]
  const next=grants.length?Math.min(...grants.map(g=>g.expires))-end:0
  useEffect(()=>{
    if(!next)return
    const id=window.setTimeout(()=>tick(n=>n+1),Math.min(next+1,1800000))
    return ()=>window.clearTimeout(id)
  },[next])
  const current=actual&&grants.length!==actual.grants.length?{...actual,grants}:actual
  return <Context.Provider value={{data:current,error,retry,revalidate}}>{children}</Context.Provider>
}
