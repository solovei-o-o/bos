'use client'

import {useSyncExternalStore} from 'react'

const subscribe=()=>()=>{}

// Stable for the lifetime of this document. Keep SSR and first hydration identical.
export function useBrowser(){
  return useSyncExternalStore(subscribe,()=>true,()=>false)
}
