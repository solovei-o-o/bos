import {createContext,use,useCallback,useEffect,useState,type ComponentType} from 'react'
import {RefreshCw} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'

import {readChunk} from '../../../lib/view-loader'

export const BackToSpace=createContext<(()=>void)|undefined>(undefined)

function Retry({again}:{again:()=>void}){
  const w=words(useI18n().locale),back=use(BackToSpace)
  useEffect(()=>{
    window.addEventListener('online',again)
    return ()=>window.removeEventListener('online',again)
  },[again])
  return <div className="orb-stalled" role="alert" data-retry-view>
    <span>{w('Не завантажено частину інтерфейсу','Не загружена часть интерфейса','Part of this view did not load','חלק מהתצוגה לא נטען')}</span>
    <button type="button" onClick={again}><RefreshCw size={16}/> {w('Повторити','Повторить','Try again','ניסיון נוסף')}</button>
    {back&&<button type="button" onClick={back}>{w('До простору','В пространство','Return to space','חזרה למרחב')}</button>}
  </div>
}

export function viewChunk<P extends object>(read:()=>Promise<{default:ComponentType<P>}>){
  // The promise contains code only. Discard failed entries so that returning
  // from another view after a disconnect starts a new, bounded attempt.
  let shared:Promise<ComponentType<P>|null>|undefined
  return function View(props:P){
    const [,change]=useState(0)
    const page=shared??=readChunk(async()=>(await read()).default)
    const Loaded=use(page)
    const reset=useCallback(()=>{if(shared===page)shared=undefined},[page])
    useEffect(()=>Loaded?undefined:reset,[Loaded,reset])
    return Loaded?<Loaded {...props}/>:<Retry again={()=>{reset();change(n=>n+1)}}/>
  }
}
