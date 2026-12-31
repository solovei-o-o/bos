import {watchReads} from '../../lib/refresh-loop.ts'
import { useEffect, useRef } from 'react'

/** One abortable refresh at a time; inactive tabs never issue background reads. */
export function useVisiblePolling(refresh: (signal: AbortSignal) => Promise<unknown>, enabled = true, loadRevision?:number) {
 const latest = useRef(refresh)
 useEffect(() => { latest.current = refresh }, [refresh])
 useEffect(() => {
  if (!enabled) return
  let initial=loadRevision!==undefined
  return watchReads(async signal=>{
   if(!initial&&!document.hasFocus())return
   initial=false
   try { await latest.current(signal) }
   catch { /* Foreground actions report errors. Background reads retry on the next visible interval. */ }
  },10000,{delay:initial?undefined:10000}).stop
 }, [enabled,loadRevision])
}
