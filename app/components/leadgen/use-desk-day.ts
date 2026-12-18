'use client'

import { useEffect, useState } from 'react'
import { clientDayBounds, clientWall } from '../../lib/callback-time'

const currentDay=()=>clientWall(Date.now()).slice(0,10)

/** Follow local calendar boundaries, including 23 and 25 hour days, without polling the server. */
export function useDeskDay() {
  const [day,setDay]=useState(currentDay)
  useEffect(()=>{
    let timer:number
    function schedule() {
      window.clearTimeout(timer)
      const now=Date.now()
      timer=window.setTimeout(change,Math.max(500,Date.parse(clientDayBounds(now).dayEnd)-now+100))
    }
    function change(){
      setDay(currentDay())
      schedule()
    }
    function resume(){if(document.visibilityState==='visible')change()}
    schedule()
    document.addEventListener('visibilitychange',resume)
    return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',resume)}
  },[])
  return day
}
