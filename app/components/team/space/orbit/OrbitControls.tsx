import {useEffect} from 'react'
import {Aperture,CheckCheck,CloudOff,Focus,Hand,LoaderCircle,Orbit,Pause,ScanLine,Sparkles,Waypoints} from 'lucide-react'
import type {Phase} from '../Signal'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'

const signs={
  ready:Sparkles,thinking:Orbit,acting:Aperture,checking:ScanLine,waiting:Hand,finished:CheckCheck,
  stopped:Pause,stale:CloudOff,error:CloudOff,connecting:LoaderCircle,offline:CloudOff,idle:Waypoints
} satisfies Record<Phase,typeof Sparkles>

export function PhaseIcon({phase}:{phase:Phase}){
  const Icon=signs[phase]
  return <Icon className="orbit-signal" aria-hidden/>
}

export function OrbitControls({active,change}:{active:boolean,change:(on:boolean)=>void}){
  const w=words(useI18n().locale)
  const title=w('Камера за Dot','Камера за Dot','Follow Dot','מעקב אחרי Dot')
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.isComposing||e.repeat||e.code!=='KeyF')return
      if(document.querySelector('dialog[open],[role=menu],.cw-lens[open],.cw-log,.cd-picker'))return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.closest('input,textarea,select,[role=textbox],[role=combobox]')))return
      e.preventDefault()
      change(!active)
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[active,change])
  return <button type="button" className="orbit-follow" title={title+' · F'} aria-keyshortcuts="F"
    aria-label={title} aria-pressed={active} onClick={()=>change(!active)}><Focus aria-hidden/></button>
}
