'use client'

import {useSyncExternalStore} from 'react'

export const buyerAppearanceKey = 'buyer-appearance-v1'
const accentKey = 'bos.platform.accent'
const changeEvent = 'bos:platform-accent'
export const platformAccents = {
  platinum: {uk:'Платина',en:'Platinum',ru:'Платина',he:'פלטינה'},
  lavender: {uk:'Лаванда',en:'Lavender',ru:'Лаванда',he:'לבנדר'},
  terracotta: {uk:'Теракота',en:'Terracotta',ru:'Терракота',he:'טרקוטה'},
} as const
type Accent = keyof typeof platformAccents
const defaultAccent = 'platinum'
let localAccent: Accent | undefined

function normalize(value: unknown): Accent {
  return typeof value==='string' && Object.hasOwn(platformAccents,value) ? value as Accent : defaultAccent
}

function readAccent(): Accent {
  if (localAccent) return localAccent
  try {
    const saved = localStorage.getItem(accentKey)
    return normalize(saved ?? JSON.parse(localStorage.getItem(buyerAppearanceKey) ?? 'null')?.accent)
  } catch {
    return defaultAccent
  }
}

function subscribe(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key!==null && event.key!==accentKey && event.key!==buyerAppearanceKey) return
    localAccent = undefined
    notify()
  }
  window.addEventListener('storage',sync)
  window.addEventListener(changeEvent,notify)
  return () => {
    window.removeEventListener('storage',sync)
    window.removeEventListener(changeEvent,notify)
  }
}

function changeAccent(accent: Accent) {
  localAccent = accent
  try {
    localStorage.setItem(accentKey,accent)
    localAccent = undefined
  } catch { /* Keep the selection for this session. */ }
  window.dispatchEvent(new Event(changeEvent))
}

export function usePlatformAccent() {
  return [useSyncExternalStore(subscribe,readAccent,()=>defaultAccent),changeAccent] as const
}
