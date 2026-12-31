'use client'

import {useEffect,useState} from 'react'
import {financeDay,financeTimeZone} from '../../lib/traffic-report-view'

// Refresh the allowed through-date on returning to a tab and after LA midnight.
// Keep the report dates visible and unchanged while somebody is editing.
export function useFinanceClock(deviceZone=financeTimeZone) {
  const [stamp,setStamp]=useState(()=>Date.now())
  useEffect(()=>{
    const tick=()=>{
      if(!document.hidden) {
        const now=Date.now()
        setStamp(previous=>financeDay(now)===financeDay(previous) && financeDay(now,deviceZone)===financeDay(previous,deviceZone)?previous:now)
      }
    }
    const timer=window.setInterval(tick,60000)
    document.addEventListener('visibilitychange',tick)
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',tick)}
  },[deviceZone])
  return stamp
}
