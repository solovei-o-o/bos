import {useEffect,type Dispatch,type SetStateAction} from 'react'
import type {Area,Arrival,Notice} from '../activity'
import {arrivalWindow,presented,projectArrival,type Reading} from './arrival-window'

type Inputs={
  updates:Arrival[]
  enqueue:Dispatch<SetStateAction<Arrival[]>>
  screen?:Reading
  here?:Area
  local:boolean
  idle:boolean
  connected:boolean
  confirmation?:Notice
}

// Sidebar notification lifetimes are independent of the pilot's animation.
// A reader may see the reply on a compact screen without an active canvas.
export function useArrivals({updates,enqueue,screen,here,local,idle,connected,confirmation}:Inputs){
  const {first,other,more,fresh}=arrivalWindow(updates,screen,here,local)
  const showing=idle&&!!first&&!confirmation
  const just=confirmation??(showing?projectArrival(first,screen):undefined)
  useEffect(()=>{
    if(!screen||!fresh||!connected)return
    const present=()=>{if(!document.hidden)enqueue(q=>presented(q,screen))}
    present()
    document.addEventListener('visibilitychange',present)
    return ()=>document.removeEventListener('visibilitychange',present)
  },[screen?.room,screen?.thread,fresh,connected,enqueue])
  useEffect(()=>{
    if(!showing)return
    let timer:number|undefined
    const schedule=()=>{
      window.clearTimeout(timer)
      if(!document.hidden)timer=window.setTimeout(()=>enqueue(q=>q.filter(a=>a!==first)),more?3100:8000)
    }
    schedule()
    document.addEventListener('visibilitychange',schedule)
    return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',schedule)}
  },[showing,first,more,enqueue])
  return {just,first,showing,other}
}
