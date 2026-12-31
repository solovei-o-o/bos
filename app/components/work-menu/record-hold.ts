// Native links, controls, selected text and editable content keep their own touch behavior.
const nativeInteraction = 'a[href],button,input,textarea,select,summary,label,[contenteditable]:not([contenteditable=false]),[role=button],[role=link],img,video,[data-work-menu-panel]'
const movementTolerance = 10
const holdDelay = 550
type Contact = { target: Element; id: number; x: number; y: number }

/** Opens the same record menu as its visible ellipsis. No default action is suppressed on an ordinary tap or scroll. */
export function installRecordHold(enabled: boolean, open: (target: Element, point: { x: number; y: number }) => boolean) {
  let contact: Contact | undefined
  let timer: number | undefined
  let consumeClick = false
  let lastTouch = -Infinity

  function cancel() {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    contact = undefined
  }

  function openHeld() {
    const pending = contact
    cancel()
    if (!pending?.target.isConnected || window.getSelection()?.toString()) return false
    consumeClick = open(pending.target, { x: pending.x, y: pending.y })
    return consumeClick
  }

  function down(event: PointerEvent) {
    cancel()
    consumeClick = false
    if (event.pointerType !== 'touch') { lastTouch = -Infinity; return }
    lastTouch = performance.now()
    if (!enabled || !event.isPrimary || event.button !== 0 || event.defaultPrevented || !(event.target instanceof Element)) return
    const target = event.target
    const record = target.closest('[data-work-record]')
    const holdTarget=target.closest('[data-record-hold],[data-work-jump]')
    const control=target.closest(nativeInteraction)
    if (window.getSelection()?.toString()||control&&control!==holdTarget) return
    if (!holdTarget?.hasAttribute('data-work-jump')&&!record?.querySelector('[data-work-menu-type=record]'))return
    contact = { target, id: event.pointerId, x: event.clientX, y: event.clientY }
    timer = window.setTimeout(openHeld, holdDelay)
  }

  function move(event: PointerEvent) {
    if (contact?.id === event.pointerId && Math.hypot(event.clientX - contact.x, event.clientY - contact.y) > movementTolerance) cancel()
  }

  function end(event: PointerEvent) {
    if (event.pointerType === 'touch') lastTouch = performance.now()
    if (contact?.id === event.pointerId) cancel()
  }

  function click(event: MouseEvent) {
    // Some browsers send a compatibility click on finger-up, sometimes to the new dialog's backdrop.
    if (!consumeClick || event.detail === 0) return
    consumeClick = false
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  document.addEventListener('pointerdown', down)
  document.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('pointerup', end)
  document.addEventListener('pointercancel', end)
  document.addEventListener('scroll', cancel, true)
  document.addEventListener('visibilitychange', cancel)
  document.addEventListener('click', click, true)
  window.addEventListener('blur', cancel)

  return {
    touchContext(event: MouseEvent) {
      const pointerType = 'pointerType' in event ? event.pointerType : ''
      // Safari versions dispatching mouse events still follow the original touch pointer.
      const fromTouch = pointerType === 'touch' || (!pointerType && performance.now() - lastTouch < 1200)
      if (!fromTouch) return false
      if (consumeClick || (contact && openHeld())) event.preventDefault()
      return true
    },
    dispose() {
      cancel()
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', end)
      document.removeEventListener('scroll', cancel, true)
      document.removeEventListener('visibilitychange', cancel)
      document.removeEventListener('click', click, true)
      window.removeEventListener('blur', cancel)
    },
  }
}
