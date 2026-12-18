'use client'

import { useContext, useRef, type ReactNode } from 'react'
import { useI18n } from '../i18n'
import { WorkMenuContext } from '../work-menu/context'
import { useHorizontalSwipe } from './swipe'
import './row.css'

/** Opens the same scoped actions as the visible ellipsis. A swipe never invokes a record action. */
export function RecordActionRow({ children, className, label, tableRow = false }: {
  children: ReactNode
  className: string
  tableRow?: boolean
  label?: string
}) {
  const row = useRef<HTMLElement>(null)
  const menu = useContext(WorkMenuContext)
  const { dir } = useI18n()
  const gestures = useHorizontalSwipe<HTMLElement>({
    direction: dir,
    disabled: !menu || Boolean(menu.activeTrigger),
    onSwipe(step) {
      if (step !== 'next' || !row.current || !menu) return
      const trigger = row.current.querySelector<HTMLButtonElement>('[data-work-menu-type="record"]')
      if (trigger && !trigger.disabled) menu.open(trigger,true)
    },
  })
  const Tag = tableRow ? 'tr' : 'article'
  return <Tag {...gestures} ref={node=>{row.current=node}} className={className} data-work-record data-swipe-record data-work-record-label={label}>
    {children}
  </Tag>
}
