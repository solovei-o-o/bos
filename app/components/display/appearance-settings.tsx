'use client'

import {useContext, useId} from 'react'
import {Monitor, Moon, Settings, Sun} from 'lucide-react'
import {useI18n} from '../i18n'
import {GestureSettings} from '../ios-kit/gesture-settings'
import {AppearanceContext} from './context'
import {translated, words} from './copy'
import {platformAccents, usePlatformAccent} from './platform-accent'
import {useSettingsDisclosure} from './settings-disclosure'

const themes = [
  {id:'dark',icon:Moon}, {id:'light',icon:Sun}, {id:'system',icon:Monitor},
] as const
const accentIds = Object.keys(platformAccents) as (keyof typeof platformAccents)[]

export function PlatformAccentSettings({buyer = false}:{buyer?:boolean}) {
  const {locale} = useI18n()
  const language = buyer ? 'en' : locale
  const [accent,changeAccent] = usePlatformAccent()
  const name = useId()
  return <fieldset className="platform-accents">
    <legend>{translated(language,words.accent)}</legend>
    <div>{accentIds.map(id=><label key={id} data-accent-swatch={id}>
      <input type="radio" name={name} value={id} checked={accent===id} onChange={()=>changeAccent(id)}/>
      <span aria-hidden="true"/>
      {platformAccents[id][language]}
    </label>)}</div>
  </fieldset>
}

export function AppearanceSettings({platform = false, gestures = false}:{platform?:boolean;gestures?:boolean}) {
  const {locale} = useI18n()
  const appearance = useContext(AppearanceContext)
  if (!appearance) return null
  return <div className="appearance-settings">
    <fieldset className="ma-themes">
      <legend>{translated(locale,words.theme)}</legend>
      <div>{themes.map(({id,icon:Icon})=><button key={id} type="button" disabled={appearance.saving}
        aria-pressed={appearance.theme===id} onClick={()=>void appearance.change(id)}>
        <Icon size={16} aria-hidden="true"/>{translated(locale,words[id])}
      </button>)}</div>
      {appearance.loadFailed && <small role="alert">{translated(locale,words.settingsError)}{' '}
        <button type="button" onClick={appearance.reload}>{translated(locale,words.retry)}</button>
      </small>}
      {appearance.failed && <small role="alert">{translated(locale,words.saveError)}</small>}
    </fieldset>
    {platform && <PlatformAccentSettings/>}
    {gestures && <GestureSettings/>}
  </div>
}

export function AppearanceMenu({platform = false, gestures = false}:{platform?:boolean;gestures?:boolean}) {
  const {locale} = useI18n()
  const {panel,trigger,setOpen} = useSettingsDisclosure()
  const label = translated(locale,words.settings)
  return <details className="appearance-menu" ref={panel} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary ref={trigger} title={label} aria-label={label}><Settings size={18} aria-hidden="true"/></summary>
    <div className="appearance-menu-panel"><AppearanceSettings platform={platform} gestures={gestures}/></div>
  </details>
}
