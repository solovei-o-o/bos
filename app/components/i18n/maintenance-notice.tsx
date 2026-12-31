'use client'

import {ukText} from '../i18n/uk.ts'
import { Info } from 'lucide-react'
import { useEffect, useState } from 'react'
import { releasePath, type ProductionRelease } from '../../lib/production-release'
import type { Locale } from './core'
import './maintenance-notice.css'

const message = {uk:ukText('Скоро будет короткая техническая пауза. Обновляем CRM.'),
  en: 'A short maintenance break is planned while we update the CRM.',
  ru: 'Скоро будет короткая техническая пауза. Обновляем CRM.',
  he: 'צפויה הפסקת תחזוקה קצרה בזמן עדכון מערכת ה-CRM.',
}

export function MaintenanceNotice({locale}: {locale: Locale}) {
  const [active, setActive] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let nextCheck = 0
    let lastCheck = 0
    async function refresh(onReturn = false) {
      const now = Date.now()
      if (document.hidden || now < nextCheck && (!onReturn || now - lastCheck < 45_000)) return
      lastCheck = now
      nextCheck = now + 45_000
      try {
        const response = await fetch(releasePath, {signal: controller.signal, cache: 'no-store'})
        if (!response.ok) return
        const release: ProductionRelease = await response.json()
        if (controller.signal.aborted) return
        const noticeIsActive = release.maintenanceNotice === true
        setActive(noticeIsActive)
        if (!noticeIsActive) nextCheck = now + 5 * 60_000
      } catch { /* Keep the visible notice until connectivity returns. */ }
    }
    void refresh()
    const timer = setInterval(() => void refresh(), 45_000)
    const onVisibility = () => void refresh(true)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <div role="status">
    {active && <div className="crm-maintenance-notice"><Info size={17} aria-hidden="true"/><span>{message[locale]}</span></div>}
  </div>
}
