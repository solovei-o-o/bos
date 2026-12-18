'use client'

import {useEffect, useRef} from 'react'
import type {MouseEvent, PointerEvent} from 'react'
import {useIosGesturesEnabled} from './preferences'
import {finishSwipe, startSwipe, updateSwipe, type LayoutDirection, type SwipeStep} from './swipe-motion'

type Options = {
  direction: LayoutDirection
  onSwipe: (step: SwipeStep) => void
  disabled?: boolean
  allowLinks?: boolean
  allowButtons?: boolean
}

const editing = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"]'

/** Apply only to a designated touch surface with touch-action: pan-y pinch-zoom. */
export function useHorizontalSwipe<T extends HTMLElement>({direction, onSwipe, disabled, allowLinks, allowButtons}: Options) {
  const enabled = useIosGesturesEnabled()
  const active = useRef<{
    id: number
    motion: NonNullable<ReturnType<typeof startSwipe>>
    stopListening: () => void
  } | null>(null)
  const suppressClickUntil = useRef(0)

  function clear() {
    active.current?.stopListening()
    active.current = null
  }
  useEffect(() => {
    if (!enabled || disabled) clear()
    return clear
  }, [enabled, disabled])

  function onPointerDown(event: PointerEvent<T>) {
    suppressClickUntil.current = 0
    if (active.current) {
      clear()
      return
    }
    if (!enabled || disabled || event.defaultPrevented || !event.isPrimary ||
        event.pointerType !== 'touch' || event.button !== 0 || !(event.target instanceof Element)) return
    const document = event.currentTarget.ownerDocument
    const window = document.defaultView
    if (!window || document.getSelection()?.isCollapsed === false ||
        event.target.closest(editing) || document.activeElement?.matches(editing)) return
    if ((!allowLinks && event.target.closest('a[href], [role="link"]')) ||
        (!allowButtons && event.target.closest('button, [role="button"]')) ||
        event.target.closest('[aria-disabled="true"], :disabled, [data-swipe-ignore]')) return
    const motion = startSwipe({x: event.clientX, y: event.clientY}, window.innerWidth, event.timeStamp)
    if (!motion) return
    const id = event.pointerId
    // A second finger can land outside this row or bar. Listen only for the duration of this contact.
    function anotherContact(other: globalThis.PointerEvent) {
      if (other.pointerType === 'touch' && other.pointerId !== id) clear()
    }
    document.addEventListener('pointerdown', anotherContact, true)
    active.current = {id, motion, stopListening: () => document.removeEventListener('pointerdown', anotherContact, true)}
  }

  function onPointerMove(event: PointerEvent<T>) {
    if (active.current?.id !== event.pointerId) return
    updateSwipe(active.current.motion, {x: event.clientX, y: event.clientY}, event.timeStamp)
  }

  function onPointerUp(event: PointerEvent<T>) {
    const current = active.current
    if (!current || current.id !== event.pointerId) return
    clear()
    if (!enabled || disabled || event.defaultPrevented || event.currentTarget.ownerDocument.getSelection()?.isCollapsed === false) return
    const step = finishSwipe(current.motion, {x: event.clientX, y: event.clientY}, event.timeStamp, direction)
    if (step) {
      suppressClickUntil.current = performance.now() + 700
      onSwipe(step)
    }
  }

  function onClickCapture(event: MouseEvent<T>) {
    // A touch swipe on a link can be followed by a browser-generated click. Keyboard activation has detail 0.
    if (event.detail && performance.now() < suppressClickUntil.current) {
      suppressClickUntil.current = 0
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return {onPointerDown, onPointerMove, onPointerUp, onPointerCancel: clear, onLostPointerCapture: clear, onClickCapture}
}
