import {useEffect,useRef,useState} from 'react'
import {launchers} from '../../../../lib/team-navigation'
import {serverSeat} from '../../../../lib/server-seat'
import {useI18n} from '../../../i18n'
import {send,team} from '../../../requests'
import type {Session} from '../../../leadgen/types'
import {readSession} from '../../../leadgen/api'
import {wakePins,watchPins} from '../../pin-updates'
import type {Desk} from '../../tools'
import type {Area} from '../activity'
import {office} from '../orbit/window'
import {instruments,type Instrument} from '../orbit/stations'

type Preferences=NonNullable<Desk['preferences']>
type Catalog={apps:Instrument[];preferences:Desk['preferences'];shortcuts:Instrument[];fixed:Set<string>;personal:Set<string>}
function catalog(apps:Instrument[],preferences:Desk['preferences']):Catalog{
  const {permanent,configurable,pins}=launchers(apps.map(a=>a.page),serverSeat,preferences?.pins)
  const fixed=new Set(permanent.map(p=>p.id))
  const personal=new Set(configurable.filter(p=>p.id!=='overview'&&!p.contextual&&/^[a-zA-Z][a-zA-Z-]{0,39}$/.test(p.id)).map(p=>p.id))
  const shortcuts=[...fixed,...pins.filter(id=>personal.has(id))].flatMap(id=>apps.filter(a=>a.page.id===id))
  return {apps,preferences,shortcuts,fixed,personal}
}
// Both the app gallery in Orbit and the web list share one canonical,
// role-scoped directory. Never restore a raw address from the search bar.
async function read(session:Session,ids:Area[],signal:AbortSignal){
  const [desk,now]=await Promise.all([office<Desk>('/api/team/desk',signal),readSession(signal)])
  if(now.tenantId!==session.tenantId||now.userId!==session.userId||now.appRole!==session.appRole||
    now.membershipRole!==session.membershipRole||now.scopeId!==session.scopeId||
    !desk.role||now.appRole!==desk.role)throw Error('session changed')
  return catalog(instruments(now,desk,ids),desk.preferences)
}
export async function directory(session:Session,ids:Area[],signal:AbortSignal){
  return (await read(session,ids,signal)).apps
}
type Result='conflict'|'failed'|'full'
export type FastApps={
  shortcuts:Instrument[]
  status:(id:string)=>'fixed'|'on'|'off'|undefined
  toggle:(id:string)=>void
  saving?:string
  notice?:Result
  dismiss:()=>void
}
export function useCatalog(session:Session,ids:Area[],packageTag?:string){
  const {locale}=useI18n()
  const scope=JSON.stringify([session.tenantId,session.userId,session.appRole,session.membershipRole,session.scopeId,ids,packageTag])
  const [state,set]=useState<{scope:string;value:Catalog|null}>()
  const [attempt,retry]=useState(0)
  const [notice,report]=useState<Result>()
  const [saving,pending]=useState<string>()
  const busy=useRef(false)
  const value=state?.scope===scope?state.value:undefined
  const reload=()=>retry(v=>v+1)
  useEffect(()=>{
    // This tab already has the confirmed row after its own successful save.
    return watchPins(()=>{if(!busy.current)reload()})
  },[])
  useEffect(()=>{
    const ac=new AbortController()
    read(session,ids,ac.signal).then(result=>{
      if(!ac.signal.aborted)set(prev=>prev?.scope===scope&&prev.value&&
        (prev.value.preferences?.revision??0)>(result.preferences?.revision??0)
        ?{scope,value:catalog(result.apps,prev.value.preferences)}:{scope,value:result})
    },()=>{if(!ac.signal.aborted)set({scope,value:null})})
    return ()=>ac.abort()
  },[scope,session,attempt])
  const status:FastApps['status']=id=>value?.fixed.has(id)?'fixed':value?.personal.has(id)?
    value.shortcuts.some(a=>a.page.id===id)?'on':'off':undefined
  async function toggle(id:string){
    const mode=status(id)
    if(!value||busy.current||!mode||mode==='fixed')return
    const pref=value.preferences??{language:locale,layout:'list' as const,pins:[],revision:0}
    // Preserve entries from Classic that have no surface here (e.g. space).
    // Only the user can remove an earlier selection to make room.
    const pins=mode==='on'?pref.pins.filter(p=>p!==id&&!(id==='numbers'&&p==='core-telephony')):[id,...pref.pins]
    if(pins.length>6){report('full');return}
    busy.current=true;pending(id);report(undefined)
    try{
      const saved=await send<Preferences>(team+'preferences',{...pref,pins})
      if(saved?.revision!==pref.revision+1||!Array.isArray(saved.pins))throw Error('unconfirmed')
      set(prev=>prev?.scope===scope&&prev.value&&(prev.value.preferences?.revision??0)<=saved.revision?
        {scope,value:catalog(prev.value.apps,saved)}:prev)
      wakePins()
    }catch(error){
      report((error as {status?:number})?.status===409?'conflict':'failed')
      reload()
    }finally{busy.current=false;pending(undefined)}
  }
  const quick:FastApps={shortcuts:value?.shortcuts??[],status,toggle,saving,notice,dismiss:()=>report(undefined)}
  return {apps:value?value.apps:value,reload,quick}
}
