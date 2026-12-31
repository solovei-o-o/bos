'use client'

import {preferenceUpdates} from '../../lib/browser-events.ts'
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

const subscribe=preferenceUpdates([storageKey],changeEvent,()=>{sessionValue=undefined})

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
