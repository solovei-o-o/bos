'use client'

import {createContext} from 'react'

export type Theme = 'dark' | 'light' | 'system'
export const AppearanceContext = createContext<{
  theme: Theme
  saving: boolean
  failed: boolean
  loadFailed: boolean
  reload: () => void
  change: (next: Theme) => Promise<void>
} | null>(null)
