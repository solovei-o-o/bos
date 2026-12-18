import { useEffect, useRef } from 'react'

/** One abortable refresh at a time; inactive tabs never issue background reads. */
export function useVisiblePolling(refresh: (signal: AbortSignal) => Promise<unknown>, enabled = true, loadRevision?:number) {
 const latest = useRef(refresh)
 useEffect(() => { latest.current = refresh }, [refresh])
 useEffect(() => {
  if (!enabled) return
  const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined
  async function tick(initial=false) {
   try { if (!document.hidden && (initial||document.hasFocus())) await latest.current(controller.signal) }
   catch { /* Foreground actions retain their own errors; polling retries on the next visible interval. */ }
   finally { if (!controller.signal.aborted) timer = setTimeout(() => void tick(), 10000) }
  }
  if(loadRevision!==undefined)void tick(true)
  else timer = setTimeout(() => void tick(), 10000)
  return () => { controller.abort(); if (timer) clearTimeout(timer) }
 }, [enabled,loadRevision])
}
