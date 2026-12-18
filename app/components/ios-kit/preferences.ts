'use client'

import { useSyncExternalStore } from 'react'

const storageKey = 'workspace.office.gestures'
const changeEvent = 'office:gesture-preference'
let sessionValue: boolean | undefined

function currentPreference() {
  if (sessionValue !== undefined) return sessionValue
  try {
    return window.localStorage.getItem(storageKey) !== 'off'
  } catch {
    return true
  }
}

function subscribe(notify: () => void) {
  function sync(event: StorageEvent) {
    if (event.key !== storageKey && event.key !== null) return
    sessionValue = undefined
    notify()
  }
  window.addEventListener('storage', sync)
  window.addEventListener(changeEvent, notify)
  return () => {
    window.removeEventListener('storage', sync)
    window.removeEventListener(changeEvent, notify)
  }
}

export function setIosGesturesEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(storageKey, enabled ? 'on' : 'off')
    sessionValue = undefined
  } catch {
    sessionValue = enabled
  }
  window.dispatchEvent(new Event(changeEvent))
}

export function useIosGesturesEnabled() {
  return useSyncExternalStore(subscribe, currentPreference, () => true)
}
