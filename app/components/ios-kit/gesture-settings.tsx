'use client'

import {registerLanguages} from '../i18n/uk.ts'
import { useId } from 'react'
import { useI18n } from '../i18n'
import { setIosGesturesEnabled, useIosGesturesEnabled } from './preferences'

const copy = registerLanguages({
  en: {title:'Touch gestures',note:'On this device'},
  ru: {title:'Управление жестами',note:'На этом устройстве'},
  he: {title:'מחוות מגע',note:'במכשיר הזה'},
})

export function GestureSettings() {
  const { locale } = useI18n()
  const text = copy[locale]
  const enabled = useIosGesturesEnabled()
  const description = useId()
  return <div className="ios-gesture-settings">
    <label className="ios-switch-row">
      <span><strong>{text.title}</strong><small id={description}>{text.note}</small></span>
      <input type="checkbox" role="switch" aria-label={text.title} aria-describedby={description}
        checked={enabled} onChange={event => setIosGesturesEnabled(event.currentTarget.checked)} />
      <span className="ios-switch-track" aria-hidden="true" />
    </label>
  </div>
}
