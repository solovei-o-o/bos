'use client'

import {useEffect, useRef, useState} from 'react'

export function useSettingsDisclosure() {
  const panel = useRef<HTMLDetailsElement>(null)
  const trigger = useRef<HTMLElement>(null)
  const [open,setOpen] = useState(false)

  useEffect(()=>{
    if (!open) return
    function outside(event: PointerEvent) {
      if (panel.current && !panel.current.contains(event.target as Node)) panel.current.open = false
    }
    function escape(event: KeyboardEvent) {
      if (event.key==='Escape' && panel.current?.open && !document.querySelector('dialog[open]')) {
        panel.current.open = false
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('keydown',escape)
    }
  },[open])

  function close() {
    if (panel.current?.open) panel.current.open = false
  }
  return {panel,trigger,setOpen,close}
}
