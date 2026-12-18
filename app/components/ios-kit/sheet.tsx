'use client'
import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { useIosGesturesEnabled } from './preferences'
import { sheetPull } from './sheet-pull'
import './sheet.css'

type Pull = {
  pointerId: number
  start: { x: number; y: number; time: number }
  height: number
  sheet: HTMLElement
  handle: HTMLElement
}

const position = (event: ReactPointerEvent) => ({ x: event.clientX, y: event.clientY, time: event.timeStamp })

/** Place inside a dismissible dialog. Keep its normal close button and guarded close callback. */
export function SheetGrabber({ onDismiss }: { onDismiss: () => void }) {
  const enabled = useIosGesturesEnabled()
  const pull = useRef<Pull | null>(null)
  const reset = useCallback(() => {
    const current = pull.current
    if (!current) return
    pull.current = null
    current.sheet.removeAttribute('data-ios-sheet-dragging')
    current.sheet.style.removeProperty('--ios-sheet-pull')
    if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId)
  }, [])

  useEffect(() => {
    if (!enabled) return
    const anotherContact = (event: PointerEvent) => {
      if (pull.current && event.pointerId !== pull.current.pointerId) reset()
    }
    document.addEventListener('pointerdown', anotherContact, true)
    window.addEventListener('blur', reset)
    return () => {
      document.removeEventListener('pointerdown', anotherContact, true)
      window.removeEventListener('blur', reset)
      reset()
    }
  }, [enabled, reset])

  if (!enabled) return null

  function start(event: ReactPointerEvent<HTMLDivElement>) {
    if (pull.current || !event.isPrimary || event.button !== 0) return
    const handle = event.currentTarget
    const sheet = handle.closest<HTMLElement>('dialog, [role=dialog]')
    if (!sheet) return
    const height = sheet.getBoundingClientRect().height
    pull.current = { pointerId: event.pointerId, start: position(event), height, sheet, handle }
    // A browser supplies capture for active hardware pointers only.
    try { handle.setPointerCapture(event.pointerId) } catch { /* Detached or synthetic pointer. */ }
  }

  function track(event: ReactPointerEvent<HTMLDivElement>) {
    const current = pull.current
    if (!current || event.pointerId !== current.pointerId) return
    const { horizontal, offset } = sheetPull(current.start, position(event), current.height)
    if (horizontal) { reset(); return }
    if (offset || current.sheet.hasAttribute('data-ios-sheet-dragging')) {
      current.sheet.setAttribute('data-ios-sheet-dragging', '')
      current.sheet.style.setProperty('--ios-sheet-pull', Math.min(offset, current.height) + 'px')
    }
  }

  function release(event: ReactPointerEvent<HTMLDivElement>) {
    const current = pull.current
    if (!current || event.pointerId !== current.pointerId) return
    const { dismiss } = sheetPull(current.start, position(event), current.height)
    reset()
    if (dismiss) onDismiss()
  }

  return <div aria-hidden="true" className="ios-sheet-grabber" data-ios-sheet-grabber=""
    onPointerDown={start} onPointerMove={track} onPointerUp={release} onPointerCancel={reset} onLostPointerCapture={reset}>
    <span />
  </div>
}
