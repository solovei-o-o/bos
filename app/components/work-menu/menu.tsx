'use client'
import {registerLanguages} from '../i18n/uk.ts'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {useFeedback} from '../team/feedback'
import { WorkMenuContext, type Items } from './context'
import { installRecordHold } from './record-hold'
import { SheetGrabber } from '../ios-kit/sheet'
import { useIosGesturesEnabled } from '../ios-kit/preferences'
import { useI18n } from '../i18n'
import './menu.css'

const copy = registerLanguages({
  en: { actions: 'Actions', record: 'Record actions', navigation: 'Go to', cancel: 'Cancel', empty: 'No actions available.' },
  ru: { actions: 'Действия', record: 'Действия с записью', navigation: 'Перейти', cancel: 'Отмена', empty: 'Доступных действий нет.' },
  he: { actions: 'פעולות', record: 'פעולות לרשומה', navigation: 'מעבר אל', cancel: 'ביטול', empty: 'אין פעולות זמינות.' },
})

const compactQuery = '(max-width: 700px)'
const nativeTargets = 'input, textarea, select, [contenteditable]:not([contenteditable=false]), img, video'
const recordSelector = '[data-work-record]'
type Selection = { trigger: HTMLElement; record: HTMLElement | null; x: number; y: number; compact: boolean }

function recordAction(element: HTMLElement, record: HTMLElement) {
  if (!element.isConnected || element.closest(recordSelector) !== record || element.closest('[hidden], [inert], [aria-hidden=true]')) return false
  if (!element.matches('button:not(:disabled), a[href], summary') || element.getAttribute('aria-disabled') === 'true') return false
  // Finance also exposes marked edit actions from its collapsed disclosure.
  return element.getClientRects().length > 0 || Boolean(element.closest('details:not([open])'))
}

function recordTitle(record: HTMLElement) {
  const heading = record.querySelector('[data-work-title], .ma-name, h1, h2, h3, h4, strong')
  return record.dataset.workRecordLabel?.trim() || heading?.textContent?.trim()
}

function actionLabel(el: HTMLElement) {
  const custom = el.dataset.recordAction
  return (custom && custom !== 'true' ? custom : undefined) || el.textContent?.trim() || el.getAttribute('aria-label') || el.title
}

export function WorkMenu({ children,quick }: { children: ReactNode;quick?:(id:string)=>Items }) {
  const {cue,device}=useFeedback()
  const { locale, dir } = useI18n()
  const t = copy[locale]
  const gestures = useIosGesturesEnabled()
  const id = useId()
  const [compact, setCompact] = useState(false)
  const [selection, select] = useState<Selection | null>(null)
  const [revision, refresh] = useState(0)
  const panel = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const query = window.matchMedia(compactQuery)
    const update = () => setCompact(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  const close = useCallback((restore = true) => {
    // Release the native modal before running an action that focuses an input or opens another dialog.
    const current=document.getElementById(id)
    if(current instanceof HTMLDialogElement&&current.open)current.close()
    select(null)
    if (restore && selection?.trigger.isConnected) selection.trigger.focus({ preventScroll: true })
  }, [selection,id])

  const show = useCallback((trigger: HTMLElement, isRecord: boolean, point?: { x: number; y: number }) => {
    const record = isRecord ? trigger.closest<HTMLElement>(recordSelector) : null
    if (isRecord ? !record : !trigger.dataset.workJump) return
    if(trigger.matches(':disabled')||trigger.closest('[inert]'))return
    cue('menu')
    const bounds = trigger.getBoundingClientRect()
    select({
      trigger, record, compact: window.matchMedia(compactQuery).matches,
      x: point ? point.x : dir === 'rtl' ? bounds.right : bounds.left,
      y: point ? point.y : bounds.bottom + 5,
    })
  }, [dir,cue])

  useEffect(() => {
    function activate(target: EventTarget | null, point?: { x: number; y: number }) {
      if (!(target instanceof Element) || target.closest(nativeTargets + ', [data-work-menu-panel]')) return false
      const button = target.closest<HTMLElement>('[data-work-menu-type],[data-work-jump]')
      const record = target.closest<HTMLElement>(recordSelector)
      const trigger = button || record?.querySelector<HTMLElement>('[data-work-menu-type=record]')
        || target.closest<HTMLElement>('button, [tabindex]')
      if (!trigger) return false
      if (record && !button && !record.querySelector('[data-record-action],[data-custom-items]')) return false
      const isRecord = button ? button.dataset.workMenuType === 'record' : Boolean(record)
      if ((!isRecord && !button?.dataset.workJump) || (target.closest('dialog') && !button && !record)) return false
      show(trigger, isRecord, point)
      return true
    }
    const hold = installRecordHold(gestures, activate)
    function context(event: MouseEvent) {
      if (hold.touchContext(event)) return
      if (event.defaultPrevented || event.shiftKey || window.getSelection()?.toString() || (event.target instanceof Element && event.target.closest('a[href]'))) return
      if (activate(event.target, { x: event.clientX, y: event.clientY })) event.preventDefault()
    }
    function shortcut(event: KeyboardEvent) {
      if (!event.defaultPrevented && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && activate(event.target)) event.preventDefault()
    }
    document.addEventListener('contextmenu', context)
    document.addEventListener('keydown', shortcut)
    return () => { hold.dispose(); document.removeEventListener('contextmenu', context); document.removeEventListener('keydown', shortcut) }
  }, [show, gestures])

  useLayoutEffect(() => {
    const element = panel.current
    if (!selection || !element) return
    if (selection.compact) element.showModal()
    else element.show()
    const first = element.querySelector<HTMLElement>('.work-menu-item, .work-menu-cancel') || element
    first.focus({ preventScroll: true })
    return () => { if (element.open) element.close() }
  }, [selection])

  useLayoutEffect(() => {
    const element = panel.current
    if (!selection || !element) return
    if (document.activeElement === document.body) {
      const next = element.querySelector<HTMLElement>('.work-menu-item, .work-menu-cancel') || element
      next.focus({ preventScroll: true })
    }
    if (selection.compact) return
    const bounds = element.getBoundingClientRect()
    const start = dir === 'rtl' ? selection.x - bounds.width : selection.x
    element.style.left = Math.max(8, Math.min(start, innerWidth - bounds.width - 8)) + 'px'
    element.style.top = Math.max(8, Math.min(selection.y, innerHeight - bounds.height - 8)) + 'px'
  }, [selection, dir, revision])

  useEffect(() => {
    if (!selection) return
    const { record, trigger } = selection
    const outside = (event: PointerEvent | WheelEvent) => {
      if (!selection.compact && event.target instanceof Node && !panel.current?.contains(event.target)) close(false)
    }
    const width = window.innerWidth, height = window.innerHeight
    const resize = () => {
      if (window.innerWidth === width && window.innerHeight === height) return
      if (!selection.compact || !window.matchMedia(compactQuery).matches) close()
    }
    const observer = new MutationObserver(changes => {
      if (!trigger.isConnected || (record && !record.isConnected)) { close(false); return }
      if (record && changes.some(change => record.contains(change.target) && !panel.current?.contains(change.target))) refresh(n => n + 1)
    })
    // Polling can remove or replace a card while its menu is open.
    observer.observe(document.body, { childList: true, subtree: true })
    if (record) observer.observe(record, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['disabled', 'aria-disabled', 'hidden', 'open', 'href', 'data-record-action'] })
    const scrolled = (event: Event) => {
      if (selection.compact || !(event.target instanceof Node) || !event.target.contains(trigger)) return
      // WebKit may still center the previously focused row after Shift+F10.
      // A visible record stays usable through that scroll and layout updates.
      // User gestures outside the menu dismiss immediately.
      const rect = trigger.getBoundingClientRect()
      const bounds = event.target instanceof Element ? event.target.getBoundingClientRect()
        : { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom ||
          rect.right <= bounds.left || rect.left >= bounds.right) close(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('wheel', outside, { passive: true })
    document.addEventListener('scroll', scrolled, true)
    window.addEventListener('resize', resize)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('wheel', outside)
      document.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('resize', resize)
    }
  }, [selection, close])

  function keyDown(event: ReactKeyEvent<HTMLDialogElement>) {
    if (!selection) return
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return }
    if (event.key === ' ' && event.target instanceof HTMLAnchorElement) { event.preventDefault(); event.target.click(); return }
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.work-menu-item, .work-menu-cancel'))
    if (!items.length) return
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Tab') {
      if (!selection.compact) { close(); return }
      if ((event.shiftKey && index <= 0) || (!event.shiftKey && index === items.length - 1)) {
        event.preventDefault()
        items[event.shiftKey ? items.length - 1 : 0].focus()
      }
      return
    }
    const next = event.key === 'ArrowDown' ? (index + 1) % items.length : event.key === 'ArrowUp' ? (index + items.length - 1) % items.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : -1
    if (next >= 0) { event.preventDefault(); items[next].focus() }
  }

  const record = selection?.record
  const actions = record ? Array.from(record.querySelectorAll<HTMLElement>('[data-record-action]')).filter(el => recordAction(el, record) && actionLabel(el)) : []
  const jump=selection?.trigger.dataset.workJump
  const title = record ? recordTitle(record) || t.record : jump ? selection?.trigger.getAttribute('aria-label') || t.navigation : t.navigation
  const itemRole = selection?.compact ? undefined : 'menuitem'
  function dismiss(event:React.SyntheticEvent){
    event.preventDefault();event.stopPropagation();close()
  }
  const render=(items:Items=[])=>selection&&createPortal(
      <dialog ref={panel} id={id} tabIndex={-1} data-work-menu-panel data-motion={device.motion} dir={dir} lang={locale} className={'work-action-menu ' + (selection.compact ? 'work-menu-sheet' : 'work-menu-popover')}
        role={selection.compact ? 'dialog' : 'menu'} aria-labelledby={id + '-title'} aria-modal={selection.compact || undefined}
        onCancel={dismiss} onKeyDown={keyDown}
        onBlur={event => { if (!selection.compact && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close(false) }}
        onClick={event => {
          event.stopPropagation()
          if (selection.compact && event.target === event.currentTarget) {
            const rect = event.currentTarget.getBoundingClientRect()
            if (event.clientY < rect.top || event.clientY > rect.bottom || event.clientX < rect.left || event.clientX > rect.right) close()
          }
        }}>
        {selection.compact && <SheetGrabber onDismiss={() => close()} />}
        <div className="work-menu-title" id={id + '-title'} dir="auto">{title}</div>
        <div className="work-menu-items">
          {items.map(item=>item&&<button type="button" key={item.label} role={itemRole} data-danger={item.destructive}
            className="work-menu-item" onClick={()=>{
              const available=selection.trigger.isConnected&&!selection.trigger.closest('[hidden],[inert]')&&!selection.trigger.matches(':disabled')
              close()
              if(available)item.run()
            }}><item.icon size={17} aria-hidden="true"/><span>{item.label}</span></button>)}
          {actions.map((el, index) => <button type="button" className="work-menu-item" role={itemRole} key={index}
            onClick={() => { const allowed = record && recordAction(el, record); close(); if (allowed) el.click() }}>{actionLabel(el)}</button>)}

          {!items.some(Boolean) && !actions.length && <p className="work-menu-empty">{t.empty}</p>}
        </div>
        {selection.compact && <button type="button" className="work-menu-cancel" onClick={() => close()}>{t.cancel}</button>}
      </dialog>,
      selection.trigger.closest('dialog[open]') || document.body
    )
  return <WorkMenuContext.Provider value={{label:t.actions,recordLabel:t.record,
    activeTrigger:selection?.trigger||null,compact,open:show,panelId:id,render}}>
    {children}
    {!selection?.trigger.dataset.customItems&&render(jump?quick?.(jump):[])}
  </WorkMenuContext.Provider>
}
