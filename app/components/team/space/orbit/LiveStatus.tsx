import {createContext,useContext} from 'react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {phaseNames,type Phase} from '../Signal'
import {PhaseIcon} from './OrbitControls'

// Only a public phase reaches a floating view. No channel identifier,
// prompt, result or extra network subscription goes into an application.
export const LivePhase=createContext<Phase|undefined>(undefined)
export function LiveStatus(){
  const phase=useContext(LivePhase)
  const {locale}=useI18n()
  if(!phase)return null
  const label='Codex · '+phaseNames(words(locale))[phase]
  return <span className="orb-phase" role="status" title={label} aria-label={label} data-native-phase={phase}>
    <PhaseIcon phase={phase}/><bdi>{label}</bdi>
  </span>
}
