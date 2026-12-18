'use client'
import { createContext, useContext, useId, type ReactNode } from 'react'
import { Ellipsis, type LucideIcon } from 'lucide-react'

export type RecordItem={ label:string; icon:LucideIcon; run:()=>void; destructive?:boolean }
export type Items=(RecordItem|false|null|undefined)[]
type MenuContext = {
  render:(items:Items)=>ReactNode
  label: string
  recordLabel: string
  compact: boolean
  activeTrigger: HTMLElement | null
  panelId: string
  open: (trigger: HTMLElement, record: boolean, point?:{x:number;y:number}) => void
}

export const WorkMenuContext = createContext<MenuContext | null>(null)

export function WorkMenuButton({ items, name }: { record: true; items?:Items; name?:string }) {
  const menu = useContext(WorkMenuContext)
  const triggerId = useId()
  if (!menu) return null

  const label = name?menu.label+' · '+name:menu.recordLabel
  const expanded = menu.activeTrigger?.id === triggerId
  return <><button type="button" data-custom-items={items?'true':undefined} className="work-menu-trigger" id={triggerId} title={label} aria-label={label}
    data-work-menu-type="record" aria-haspopup={menu.compact ? 'dialog' : 'menu'}
    aria-expanded={expanded} aria-controls={expanded ? menu.panelId : undefined}
    onClick={event => {event.stopPropagation();menu.open(event.currentTarget, true)}}>
    <Ellipsis size={19} aria-hidden="true" />
  </button>{expanded&&items&&menu.render(items)}</>
}
