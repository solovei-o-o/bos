'use client'

import {useEffect, useState, type ReactNode} from 'react'
import {api, jsonBody} from '../api'
import {useLivePanel} from '../use-live-panel'
import {useBrowser} from '../use-browser'
import type {Session} from '../leadgen/types'
import {AppearanceContext, type Theme} from './context'
import {usePlatformAccent} from './platform-accent'
import {useIosGesturesEnabled} from '../ios-kit/preferences'

type Saved = {theme:Theme}
const endpoint = '/api/core/display-preferences'
const deviceKey = 'leadgen-display-theme'

function deviceTheme(): Theme {
  try {
    const saved = localStorage.getItem(deviceKey)
    if (saved==='system' || saved==='light') return saved
  } catch { /* Use the default when storage is unavailable. */ }
  return 'dark'
}

export function DisplayProvider({session,children}:{session?:Session;children:ReactNode}) {
  const scope=[session?.tenantId,session?.userId,session?.scopeId,session?.appRole].join(':')
  return <ScopedDisplay key={scope} signedIn={!!session?.appRole}>{children}</ScopedDisplay>
}

function ScopedDisplay({signedIn,children}:{signedIn:boolean;children:ReactNode}) {
  const gestures = useIosGesturesEnabled()
  const [accent] = usePlatformAccent()
  const {data,error:loadFailed,reload,replace}=useLivePanel<Saved>(signedIn?endpoint:null,{poll:0})
  const [choice,setChoice]=useState<Theme>()
  const browser=useBrowser()
  const theme=signedIn?data?.theme??'dark':choice??(browser?deviceTheme():'dark')
  const [saving,setSaving] = useState(false)
  const [failed,setFailed] = useState(false)

  useEffect(()=>{
    document.documentElement.dataset.officeGestures = gestures ? 'on' : 'off'
  },[gestures])
  useEffect(()=>{
    document.documentElement.dataset.platformAccent = accent
  },[accent])
  useEffect(()=>{
    const match = window.matchMedia('(prefers-color-scheme: light)')
    const apply = ()=>{
      document.documentElement.dataset.officeTheme = theme==='system' ? (match.matches?'light':'dark') : theme
    }
    apply()
    match.addEventListener('change',apply)
    return ()=>match.removeEventListener('change',apply)
  },[theme])

  async function changeTheme(next: Theme) {
    if (saving || next===theme) return
    setFailed(false)
    if (!signedIn) {
      setChoice(next)
      try { localStorage.setItem(deviceKey,next) } catch { /* Keep the selection for this session. */ }
      return
    }
    setSaving(true)
    try {
      const record = await api<Saved>(endpoint,{method:'POST',...jsonBody({theme:next})})
      replace(record)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return <AppearanceContext.Provider value={{theme,saving,failed,loadFailed,reload,change:changeTheme}}>
    {children}
  </AppearanceContext.Provider>
}
