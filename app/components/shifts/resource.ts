import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api } from '../leadgen/types'
import { useVisiblePolling } from '../leadgen/polling'

// Filter changes, explicit refreshes and a successful mutation supersede any older read.
export function useShiftResource<T>(api: Api, path: string, live = false) {
  const sequence = useRef(0)
  const [result, setResult] = useState<{ path: string; data?: T; status?: number } | null>(null)
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const id = ++sequence.current
      await api<T>(path, { signal }).then(
        (data) => {
          if (!signal?.aborted && sequence.current === id) setResult({ path, data })
        },
        (error: unknown) => {
          if (!signal?.aborted && sequence.current === id)
            setResult({ path, status: (error as { status?: number })?.status || 500 })
        }
      )
    },
    [api, path]
  )
  useEffect(() => {
    const ctl = new AbortController()
    void refresh(ctl.signal)
    return () => {
      ctl.abort()
      // An aborted initial read cannot commit. A poll with an old path is
      // invalidated by the next refresh, and its result is never rendered here.
    }
  }, [refresh])
  useVisiblePolling(refresh, live)
  function replace(data: T) {
    sequence.current++
    setResult({ path, data })
  }
  return { result: result?.path === path ? result : null, lastData: result?.data, refresh, replace }
}
