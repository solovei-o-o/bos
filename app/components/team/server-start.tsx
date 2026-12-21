import {useEffect,useState} from 'react'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'

// The shell stays mounted across authentication, lazy imports and desk setup.
export function ServerStart(){
  const [slow,show]=useState(false)
  const w=words(useI18n().locale)
  useEffect(()=>{
    const timer=setTimeout(()=>show(true),15000)
    return ()=>clearTimeout(timer)
  },[])
  return <div data-bos-wait="">{slow&&<button type="button" onClick={()=>location.reload()}>
    {w('Повторити завантаження','Повторить загрузку','Reload workspace','טעינה מחדש')}</button>}</div>
}
