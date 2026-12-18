import { useEffect, useState } from 'react'

// Keep form data inside the mounted editor. Parents only need to know whether
// changing the reporting range or leaving the view would destroy that editor.
export type FinanceFormState = 'editing' | 'saving' | null
export type FinanceFormListener = (state: FinanceFormState) => void

export function useFinanceFormState(state: FinanceFormState, notify?: FinanceFormListener) {
  useEffect(() => {
    notify?.(state)
    return () => notify?.(null)
  }, [state, notify])
}

export function useFinanceNavigation() {
  const [state, setState] = useState<FinanceFormState>(null)
  useEffect(() => {
    if (!state) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state])
  const canLeave = () => !state || (state === 'editing' &&
    window.confirm('Leave without saving your changes? Previously saved drafts will be kept.'))
  return { locked: !!state, saving: state === 'saving', canLeave, setState }
}
