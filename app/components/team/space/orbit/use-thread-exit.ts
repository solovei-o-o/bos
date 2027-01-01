import {useLayoutEffect} from 'react'
import {words,type Language} from '../../../../lib/journey'
import {guardDraft} from '../../../draft-guard'
import type {ThreadBuffer} from './thread-drafts'

export function useThreadExit(drafts:ThreadBuffer,lang:Language){
  useLayoutEffect(()=>{
    let leaving=false
    const pending=()=>!leaving&&drafts.current.unsettled
    const unguard=guardDraft(true,pending)
    function check(event:Event){
      if(event.defaultPrevented||!pending())return
      if(!window.confirm(words(lang)('Після виходу чернетки тредів зникнуть. Вийти?',
        'После выхода черновики тредов исчезнут. Выйти?',
        'Signing out will discard your thread drafts. Sign out?',
        'יציאה תמחק את הטיוטות בשרשורים. לצאת?')))event.preventDefault()
    }
    const start=()=>{leaving=true}
    const cancel=()=>{leaving=false}
    window.addEventListener('ym:before-logout',check)
    window.addEventListener('ym:logout',start)
    window.addEventListener('ym:logout-cancelled',cancel)
    return ()=>{
      unguard()
      window.removeEventListener('ym:before-logout',check)
      window.removeEventListener('ym:logout',start)
      window.removeEventListener('ym:logout-cancelled',cancel)
    }
  },[drafts,lang])
}
