'use client'

import {useEffect} from 'react'

// Keep the request local to the view that requested it. Deferring the first
// read by one microtask skips obsolete mounts, including React's development
// probe. Callers handle request errors and ignore aborted responses.
export function useInitialRead(read:(signal:AbortSignal)=>Promise<unknown>, revision?:string) {
  useEffect(()=>{
    const request=new AbortController()
    queueMicrotask(()=>{if(!request.signal.aborted)void read(request.signal)})
    return ()=>request.abort()
  },[read,revision])
}
